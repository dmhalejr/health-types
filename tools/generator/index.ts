import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { dirname, join } from 'path';
import { loadAliases, usableAliases } from './aliases';
import { deriveAlignment } from './alignment';
import { withBaseResources } from './bases';
import { deriveCodeBindings, toBindingMap } from './bindings';
import { deriveRequired } from './cardinality';
import {
  COMPAT_NAME,
  DATATYPES_NAME,
  emitBundle,
  emitBundleCompat,
  emitCompat,
  emitDefinition,
  emitIndex,
  emitReexport,
  EmitOptions,
  INDEX_HELPERS,
  INDEX_NAME,
} from './emit';
import {
  FhirVersion,
  isSupportedVersion,
  loadDefinitions,
  SUPPORTED_VERSIONS,
} from './load';
import {
  buildDefinitionModel,
  Definitions,
  entryResourceUnion,
  ModelOptions,
  objectDefinitionNames,
} from './model';
import { deriveReferenceTargets } from './references';
import { collectRefs, sharedNames } from './refs';
import { loadSpec } from './spec-index';
import { DefinitionModel, PropertyModel } from './types';

export interface GenerateTypesOptions extends EmitOptions, ModelOptions {
  /** File extension: `.d.ts` for the published package (default `.ts`). */
  extension?: '.ts' | '.d.ts';
  /** Generate only these definitions and everything they refer to, so the output compiles. */
  only?: string[];
}

const distance = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];

    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];

      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      previous = current;
    }
  }

  return row[b.length];
};

/** Known names that look like `name`: same letters in another case, or one or two edits away. */
export const suggestNames = (name: string, known: string[]): string[] =>
  known
    .filter(
      (candidate: string) =>
        candidate.toLowerCase() === name.toLowerCase() ||
        distance(candidate.toLowerCase(), name.toLowerCase()) <= 2,
    )
    .sort()
    .slice(0, 3);

/**
 * The definitions to generate for `roots`: the roots and, transitively, every
 * definition they import. The members of a union such as `ResourceList` are
 * not followed (every resource is reachable through it); `generateTypes`
 * lists only the generated ones in the union instead. Throws for a name the
 * version does not have.
 */
export const closureOf = (
  roots: string[],
  definitions: Definitions,
  options: ModelOptions = {},
): string[] => {
  const known = objectDefinitionNames(definitions);
  const unknown = roots.filter((name: string) => !known.includes(name));

  if (unknown.length > 0) {
    const hints = unknown
      .map((name: string) => {
        const similar = suggestNames(name, known);

        return similar.length > 0
          ? `"${name}" (did you mean ${similar.join(', ')}?)`
          : `"${name}"`;
      })
      .join(', ');

    throw new Error(`Unknown definition ${hints}`);
  }

  const seen = new Set<string>();
  const queue = [...roots];

  while (queue.length > 0) {
    const name = queue.pop() as string;

    if (!seen.has(name)) {
      seen.add(name);
      const model = buildDefinitionModel(name, definitions, options);

      if (!model.unionOf) queue.push(...collectRefs(model));
    }
  }

  return [...seen].sort();
};

/**
 * Empties a directory the generator wrote to, so files of an earlier run do
 * not linger. Refuses a directory holding anything but `.ts` files: that is
 * not ours to delete.
 */
export const cleanGeneratedDir = (dir: string): void => {
  if (!existsSync(dir)) return;

  const foreign = readdirSync(dir).filter(
    (entry: string) => !entry.endsWith('.ts'),
  );

  if (foreign.length > 0) {
    throw new Error(
      `Refusing to clean ${dir}: it holds files that are not generated .ts files (${foreign
        .slice(0, 3)
        .join(', ')}). Remove it yourself or choose another --out.`,
    );
  }

  rmSync(dir, { recursive: true, force: true });
};

/**
 * Runs `write` against a staging directory beside `dir`, then replaces `dir`
 * with it. If `write` throws, or `dir` holds files that are not ours, `dir`
 * is left exactly as it was.
 */
export const replaceGeneratedDir = <T>(
  dir: string,
  write: (staging: string) => T,
): T => {
  const staging = `${dir}.partial-${process.pid}`;

  mkdirSync(dirname(dir), { recursive: true });
  rmSync(staging, { recursive: true, force: true });

  try {
    const result = write(staging);

    cleanGeneratedDir(dir);
    renameSync(staging, dir);

    return result;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
};

/**
 * Writes `<outDir>/<Name>.ts` for every object or union definition (or for
 * `only` and what it needs) and returns the names written, sorted.
 */
export const generateTypes = (
  definitions: Definitions,
  outDir: string,
  {
    bindings,
    open,
    references,
    required,
    alignment,
    lineWidth,
    only,
    extension = '.ts',
  }: GenerateTypesOptions = {},
): string[] => {
  const names = only
    ? closureOf(only, definitions, {
        bindings,
        open,
        references,
        required,
        alignment,
      })
    : objectDefinitionNames(definitions).sort();

  const generated = new Set(names);

  mkdirSync(outDir, { recursive: true });
  names.forEach((name: string) => {
    const model = buildDefinitionModel(name, definitions, {
      bindings,
      open,
      references,
      required,
      alignment,
    });

    writeFileSync(
      join(outDir, `${name}${extension}`),
      emitDefinition(
        // A subset's union lists only what exists, so the files compile on their own.
        only && model.unionOf
          ? {
              ...model,
              unionOf: model.unionOf.filter((member: string) =>
                generated.has(member),
              ),
            }
          : model,
        { lineWidth },
      ),
    );
  });

  return names;
};

/**
 * Writes a whole release as two files and a file per type that re-exports its
 * name from one of them, so `health-types/R4/Patient` still resolves. The
 * datatypes are `<outDir>/datatypes<extension>`, which imports nothing; the
 * rest is `<outDir>/index<extension>`, which re-exports the datatypes. A
 * release without a resource union is `index` alone. Returns the names
 * written, sorted.
 */
export const generateBundle = (
  definitions: Definitions,
  outDir: string,
  {
    bindings,
    open,
    references,
    required,
    alignment,
    lineWidth,
    extension = '.ts',
  }: Omit<GenerateTypesOptions, 'only'> = {},
): string[] => {
  const names = objectDefinitionNames(definitions).sort();
  const union = entryResourceUnion(definitions);
  const models = names.map((name: string) =>
    buildDefinitionModel(name, definitions, {
      bindings,
      open,
      references,
      required,
      alignment,
    }),
  );
  const shared = new Set(sharedNames(models, union));
  const write = (name: string, source: string): void =>
    writeFileSync(join(outDir, `${name}${extension}`), source);

  mkdirSync(outDir, { recursive: true });
  names.forEach((name: string) =>
    write(
      name,
      emitReexport(name, shared.has(name) ? DATATYPES_NAME : INDEX_NAME),
    ),
  );

  if (shared.size > 0) {
    write(
      DATATYPES_NAME,
      emitBundle(
        models.filter((model: DefinitionModel) => shared.has(model.name)),
        undefined,
        { lineWidth },
      ),
    );
  }

  write(
    INDEX_NAME,
    emitBundle(
      models.filter((model: DefinitionModel) => !shared.has(model.name)),
      union,
      { lineWidth },
      [...shared],
    ),
  );

  return names;
};

export interface GenerateOptions extends EmitOptions {
  version: string;
  /** Only these definitions (and what they import); default all. */
  resources?: string[];
  /** Write `.d.ts` files, as in the published package (default `.ts`). */
  extension?: '.ts' | '.d.ts';
  /**
   * Write the release as one file with a re-export per type, which the
   * compiler loads faster than a file per type. Default: when writing `.d.ts`
   * files for a whole release, as the published package is.
   */
  bundle?: boolean;
  /** Empty `<out>/<version>` first, so files of an earlier run do not linger. */
  clean?: boolean;
  /** Directory the retriever downloaded schemas into (default `data`). */
  dataDir?: string;
  /** Output root; files go to `<out>/<version>/` (default `generated`). */
  out?: string;
  /**
   * The file of `@types/fhir` names the `compat` entry point is written from
   * (default `docs/migrating-from-types-fhir.json`); `false` writes none.
   */
  aliasFile?: string | false;
}

export interface Prepared {
  definitions: Definitions;
  /** Bindings, required fields and alignment derived from the version's own spec data. */
  options: GenerateTypesOptions;
}

/**
 * Reads one version's schema and spec data and derives everything the
 * generator applies on top of the schema: code unions, required fields and
 * the property alignment. Fails if any spec path does not map to a type.
 */
export const prepare = ({
  version,
  dataDir = 'data',
}: Pick<GenerateOptions, 'version' | 'dataDir'>): Prepared => {
  if (!isSupportedVersion(version)) {
    throw new Error(
      `Unsupported FHIR version "${version}". Supported: ${SUPPORTED_VERSIONS.join(
        ', ',
      )}`,
    );
  }

  const schema = loadDefinitions(dataDir, version as FhirVersion);
  const spec = loadSpec(dataDir, version);
  // From R4 on the schema leaves out the abstract `Resource` and `DomainResource`.
  const definitions = withBaseResources(schema, spec.structureDefinitions);
  const models = new Map<string, PropertyModel[]>();
  const propertiesOf = (name: string): PropertyModel[] => {
    if (!models.has(name)) {
      models.set(name, buildDefinitionModel(name, definitions).properties);
    }

    return models.get(name) as PropertyModel[];
  };

  const derived = deriveCodeBindings(
    spec.structureDefinitions,
    spec.terminology,
    propertiesOf,
    (name: string) => name in definitions,
  );

  if (derived.unresolved.length > 0) {
    throw new Error(
      `${version}: element paths with no generated property: ${derived.unresolved.join(
        ', ',
      )}`,
    );
  }

  const cardinality = deriveRequired(
    spec.structureDefinitions,
    propertiesOf,
    (name: string) => name in definitions,
  );

  if (cardinality.unresolved.length > 0) {
    throw new Error(
      `${version}: element paths with no generated property: ${cardinality.unresolved.join(
        ', ',
      )}`,
    );
  }

  const alignment = deriveAlignment(
    spec.structureDefinitions,
    propertiesOf,
    (name: string) => name in definitions,
  );

  if (alignment.conflicts.length > 0 || alignment.unresolved.length > 0) {
    throw new Error(
      `${version}: the specification lists some definitions inconsistently (${alignment.conflicts.join(
        ', ',
      )}) or names paths with no generated type (${alignment.unresolved.join(
        ', ',
      )})`,
    );
  }

  const union = entryResourceUnion(definitions);
  const referenced = deriveReferenceTargets(
    spec.structureDefinitions,
    propertiesOf,
    (name: string) => name in definitions,
    new Set(
      union ? buildDefinitionModel(union, definitions).unionOf ?? [] : [],
    ),
  );

  if (referenced.unresolved.length > 0) {
    throw new Error(
      `${version}: reference elements with no generated property: ${referenced.unresolved.join(
        ', ',
      )}`,
    );
  }

  return {
    definitions,
    options: {
      references: referenced.targets,
      bindings: toBindingMap(derived.bindings),
      open: new Set(derived.open),
      required: cardinality.required,
      alignment,
    },
  };
};

/** Generates all types for one FHIR version and returns the names written. */
export const generate = ({
  version,
  dataDir = 'data',
  out = 'generated',
  lineWidth,
  resources,
  clean = false,
  extension,
  bundle = extension === '.d.ts' && !resources,
  aliasFile,
}: GenerateOptions): string[] => {
  if (resources && resources.length === 0) {
    throw new Error(
      'No resources given: name at least one, or leave resources out to generate everything',
    );
  }

  if (bundle && resources) {
    throw new Error(
      'A subset of a release cannot be written as one file: leave resources or bundle out',
    );
  }

  const { definitions, options } = prepare({ version, dataDir });
  const outDir = join(out, version);

  if (resources) closureOf(resources, definitions, options); // fail before writing anything

  const write = (dir: string): string[] => {
    const names = bundle
      ? generateBundle(definitions, dir, { ...options, lineWidth, extension })
      : generateTypes(definitions, dir, {
          ...options,
          lineWidth,
          only: resources,
          extension,
        });

    // The entry point belongs to a whole release; a subset is a set of files.
    if (!resources) {
      const reserved = names.filter((name: string) =>
        [INDEX_NAME, COMPAT_NAME, DATATYPES_NAME, ...INDEX_HELPERS].includes(
          name,
        ),
      );

      if (reserved.length > 0) {
        throw new Error(
          `${version}: the entry point cannot be written, HL7 now defines ${reserved.join(
            ', ',
          )}`,
        );
      }

      if (!bundle) {
        writeFileSync(
          join(dir, `${INDEX_NAME}${extension ?? '.ts'}`),
          emitIndex(names, entryResourceUnion(definitions)),
        );
      }

      const known =
        aliasFile === false ? undefined : loadAliases(version, aliasFile);

      if (known) {
        writeFileSync(
          join(dir, `${COMPAT_NAME}${extension ?? '.ts'}`),
          bundle
            ? emitBundleCompat(usableAliases(known, names).aliases)
            : emitCompat(
                names,
                usableAliases(known, names).aliases,
                entryResourceUnion(definitions),
              ),
        );
      }
    }

    return names;
  };

  return clean ? replaceGeneratedDir(outDir, write) : write(outDir);
};
