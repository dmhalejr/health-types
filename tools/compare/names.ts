import { readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import type * as TypeScript from 'typescript';
import { loadSpec, SpecDefinition, SpecElement } from '../generator/spec-index';
import { installProject } from './index';
import { PACKAGES } from './packages';
import { STRICTNESS_RELEASES, StrictnessRelease } from './report';

/**
 * Writes docs/migrating-from-types-fhir.json: for every type `@types/fhir`
 * exports, the name of the same type in this package. The two packages name
 * nested (backbone) types differently, and no rule of spelling maps one to
 * the other, so each pair is found by following the same element path from
 * the resource in both packages with the compiler.
 */

const root = join(__dirname, '..', '..');
const THEIR_MODULE: Record<StrictnessRelease, string> = {
  STU3: 'r3',
  R4: 'r4',
  R4B: 'r4b',
  R5: 'r5',
};

export interface NameMap {
  /** Their name to ours, where the two differ. */
  renamed: Record<string, string>;
  /** Number of types with the same name in both packages. */
  same: number;
  /** Types `@types/fhir` exports that have no counterpart here, with the reason where known. */
  onlyThere: Record<string, string>;
  /** Types this package exports that `@types/fhir` does not. */
  onlyHere: string[];
}

/** Names that differ for a reason other than how nested types are named. */
const KNOWN: Record<string, string> = { FhirResource: 'ResourceList' };

const NO_BASE =
  'A base type no JSON carries. From R4 on this package has no such type: each resource and nested type declares its own properties.';

/** Why a type of `@types/fhir` has no counterpart here. */
const NOTES: Record<string, string> = {
  Resource: `${NO_BASE} For "any resource" use ResourceList, the union of every resource.`,
  DomainResource: `${NO_BASE} For "any resource" use ResourceList, the union of every resource.`,
  BackboneElement: NO_BASE,
  DataType: NO_BASE,
  CanonicalResource: NO_BASE,
  MetadataResource: NO_BASE,
  SimpleQuantity: 'A profile of Quantity (no comparator). Use Quantity.',
  MoneyQuantity:
    'A profile of Quantity (a currency as the unit). Use Quantity.',
};

/** Paths of nested types, such as `Claim.item.detail`, in the definitions of a release. */
export const nestedPaths = (definitions: SpecDefinition[]): string[] =>
  definitions
    .filter(({ kind }: SpecDefinition) => kind !== 'primitive-type')
    .flatMap(({ elements }: SpecDefinition) =>
      elements
        .filter(
          (element: SpecElement) =>
            !element.sliceName &&
            element.path.includes('.') &&
            element.types.some(
              (type: string) =>
                type === 'BackboneElement' || type === 'Element',
            ),
        )
        .map((element: SpecElement) => element.path),
    );

/** Pairs their names with ours; `resolve` gives the name of the type at a path in one package. */
export const pairNames = (
  theirs: string[],
  ours: string[],
  paths: string[],
  resolve: (path: string) => { theirs?: string; ours?: string },
): NameMap => {
  const mine = new Set(ours);
  const renamed: Record<string, string> = {};

  Object.entries(KNOWN).forEach(([their, our]: [string, string]) => {
    if (theirs.includes(their) && mine.has(our)) renamed[their] = our;
  });
  paths.forEach((path: string) => {
    const found = resolve(path);

    if (found.theirs && found.ours && found.theirs !== found.ours) {
      renamed[found.theirs] = found.ours;
    }
  });

  const matched = new Set(Object.values(renamed));
  const same = theirs.filter(
    (name: string) => !(name in renamed) && mine.has(name),
  );

  same.forEach((name: string) => matched.add(name));

  return {
    renamed: Object.fromEntries(
      Object.entries(renamed).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    same: same.length,
    onlyThere: Object.fromEntries(
      theirs
        .filter((name: string) => !(name in renamed) && !mine.has(name))
        .sort()
        .map((name: string) => [name, NOTES[name] ?? '']),
    ),
    onlyHere: ours.filter((name: string) => !matched.has(name)).sort(),
  };
};

const mapRelease = (
  ts: typeof TypeScript,
  app: string,
  release: StrictnessRelease,
): NameMap => {
  const theirFile = join(
    app,
    'node_modules',
    '@types',
    'fhir',
    `${THEIR_MODULE[release]}.d.ts`,
  );
  const ourDirectory = join(
    app,
    'node_modules',
    'health-types',
    'generated',
    release,
  );
  const ours = readdirSync(ourDirectory)
    .filter(
      (name: string) =>
        name.endsWith('.d.ts') &&
        !['index.d.ts', 'compat.d.ts', 'datatypes.d.ts'].includes(name),
    )
    .map((name: string) => name.slice(0, -'.d.ts'.length));
  const theirs = [
    ...readFileSync(theirFile, 'utf-8').matchAll(
      /^export (?:interface|type) (\w+)/gm,
    ),
  ].map((match: RegExpMatchArray) => match[1]);
  const program = ts.createProgram(
    [
      theirFile,
      ...ours.map((name: string) => join(ourDirectory, `${name}.d.ts`)),
    ],
    { noEmit: true, strict: true, skipLibCheck: true, types: [] },
  );
  // Both methods exist in the installed compiler; the 4.9 typings this file is checked with lack them.
  const checker = program.getTypeChecker() as TypeScript.TypeChecker & {
    getTypeOfSymbol(symbol: TypeScript.Symbol): TypeScript.Type;
    isArrayType(type: TypeScript.Type): boolean;
  };
  const exported = (
    file: string,
    name: string,
  ): TypeScript.Type | undefined => {
    const source = program.getSourceFile(file);
    const module = source && checker.getSymbolAtLocation(source);
    const symbol =
      module &&
      checker
        .getExportsOfModule(module)
        .find((candidate: TypeScript.Symbol) => candidate.name === name);

    return symbol && checker.getDeclaredTypeOfSymbol(symbol);
  };
  /** The object type of a property: without `undefined`, and the element of an array. */
  const step = (
    type: TypeScript.Type,
    property: string,
  ): TypeScript.Type | undefined => {
    const symbol = type.getProperty(property);

    if (!symbol) return undefined;

    const value = checker.getNonNullableType(checker.getTypeOfSymbol(symbol));

    return checker.isArrayType(value)
      ? checker.getTypeArguments(value as TypeScript.TypeReference)[0]
      : value;
  };
  const nameAt = (start: TypeScript.Type | undefined, segments: string[]) => {
    const end = segments.reduce(
      (type: TypeScript.Type | undefined, segment: string) =>
        type && step(type, segment),
      start,
    );

    return end && (end.aliasSymbol ?? end.getSymbol())?.name;
  };

  return pairNames(
    theirs,
    ours,
    nestedPaths(loadSpec(join(root, 'data'), release).structureDefinitions),
    (path: string) => {
      const [type, ...segments] = path.split('.');

      return {
        theirs: nameAt(exported(theirFile, type), segments),
        ours: nameAt(
          exported(join(ourDirectory, `${type}.d.ts`), type),
          segments,
        ),
      };
    },
  );
};

if (require.main === module) {
  const app = installProject(join(root, 'data'), (message: string) =>
    console.log(message),
  );

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ts: typeof TypeScript = require(join(
      app,
      'node_modules',
      'typescript',
    ));
    const their = PACKAGES.find(({ name }) => name === '@types/fhir');
    const releases = Object.fromEntries(
      STRICTNESS_RELEASES.map((release: StrictnessRelease) => [
        release,
        mapRelease(ts, app, release),
      ]),
    ) as Record<StrictnessRelease, NameMap>;
    const out = join(root, 'docs', 'migrating-from-types-fhir.json');

    writeFileSync(
      out,
      `${JSON.stringify(
        {
          from: `@types/fhir ${their?.version}`,
          about:
            'Type names of @types/fhir and the name of the same type in health-types, per FHIR release. "renamed" lists the names that differ; a name that is not listed and not in "onlyThere" is the same in both.',
          releases,
        },
        null,
        2,
      )}\n`,
    );
    STRICTNESS_RELEASES.forEach((release: StrictnessRelease) => {
      const map = releases[release];

      console.log(
        `${release}: ${map.same} same, ${
          Object.keys(map.renamed).length
        } renamed, ${Object.keys(map.onlyThere).length} only in @types/fhir, ${
          map.onlyHere.length
        } only here`,
      );
    });
    console.log(`Written to ${out}`);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
}
