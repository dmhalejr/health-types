import { spawnSync } from 'child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type * as TypeScript from 'typescript';
import { classify } from '../check-examples';
import { generate } from '../generator';
import { FHIR_VERSIONS } from '../retriever/constants';
import { EXAMPLES_DIR, extractExamples } from '../retriever/examples';
import { download, fetchWithTimeout } from '../retriever/fetcher';
import {
  ComparedPackage,
  PACKAGES,
  Release,
  RELEASES,
  TYPESCRIPT_VERSION,
} from './packages';
import { loadSpec, SpecDefinition } from '../generator/spec-index';
import { CORPORA, Corpus, CORPUS_RELEASE, loadCorpus } from './corpora';
import {
  ChoiceRule,
  choicesOf,
  ElementRule,
  Mutant,
  Mutation,
  mutate,
  rulesOf,
  sampleByType,
} from './mutations';
import {
  Adoption,
  Comparison,
  CorpusReport,
  differences,
  HOW_TO_READ,
  measurements,
  METHOD,
  MUTATIONS,
  packageReport,
  REJECTION_REASONS,
  ReleaseResult,
  STRICTNESS_RELEASES,
  StrictnessRelease,
  StrictnessResult,
  strictness,
  summary,
  supported,
  unsupported,
  unsupportedStrictness,
} from './report';

/**
 * Type-checks HL7's official examples against this package and against other
 * FHIR type packages, then checks how many deliberately invalid resources
 * each rejects, and writes both to docs/comparison.json. The
 * other packages and the compiler are installed into a temporary project, so
 * they never become dependencies of this repository.
 */

const root = join(__dirname, '..', '..');
const BATCH = 300;

interface Example {
  resourceType: string;
  json: string;
}

const run = (command: string, args: string[], cwd: string): void => {
  const result = spawnSync(command, args, { cwd, encoding: 'utf-8' });

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr}`);
  }
};

/** DSTU2 is not a release this package generates, so the retriever does not know it. */
const ensureExamples = async (
  release: Release,
  dataDir: string,
  log: (message: string) => void,
): Promise<string> => {
  const directory = join(dataDir, release, EXAMPLES_DIR);

  if (
    existsSync(directory) &&
    readdirSync(directory).some((name: string) => name.endsWith('.json'))
  ) {
    return directory;
  }

  const url = `https://hl7.org/fhir/${release}/examples-json.zip`;

  log(`${release} examples: downloading ${url}`);
  const files = extractExamples(await download(url, fetchWithTimeout));

  mkdirSync(directory, { recursive: true });
  Object.entries(files).forEach(([name, bytes]: [string, Uint8Array]) =>
    writeFileSync(join(directory, name), bytes),
  );

  return directory;
};

export const readExamples = (directory: string): Example[] =>
  readdirSync(directory)
    .filter((file: string) => file.endsWith('.json'))
    .sort()
    .flatMap((file: string) => {
      try {
        const json = JSON.parse(
          readFileSync(join(directory, file), 'utf-8').replace(/^\uFEFF/, ''),
        );
        const type = json && json.resourceType;

        return typeof type === 'string' && /^[A-Za-z]+$/.test(type)
          ? [{ resourceType: type, json: JSON.stringify(json) }]
          : [];
      } catch {
        return [];
      }
    });

/** A project with the compared packages, this repository's types and the compiler installed, and any `extra` packages (`name@version`). */
export const installProject = (
  dataDir: string,
  log: (message: string) => void,
  extra: string[] = [],
): string => {
  const app = mkdtempSync(join(tmpdir(), 'health-types-compare-'));
  const own = join(app, 'node_modules', 'health-types');

  writeFileSync(join(app, 'package.json'), '{"name":"app","private":true}\n');
  log('installing the compared packages');
  run(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      `typescript@${TYPESCRIPT_VERSION}`,
      ...PACKAGES.filter(
        ({ version }: ComparedPackage) => version !== 'workspace',
      ).map(({ name, version }: ComparedPackage) => `${name}@${version}`),
      ...extra,
    ],
    app,
  );

  log('building health-types from this workspace');
  mkdirSync(own, { recursive: true });
  copyFileSync(join(root, 'package.json'), join(own, 'package.json'));
  FHIR_VERSIONS.forEach((version) =>
    generate({
      version,
      dataDir,
      out: join(own, 'generated'),
      extension: '.d.ts',
    }),
  );

  return app;
};

interface Rejection {
  reasons: string[];
  /** An excess property sits inside a contained resource or a Bundle entry's resource. */
  excessInContainedOrEntry: boolean;
}

/** Names of the properties that enclose `position`, outermost first. */
const propertyPath = (
  ts: typeof TypeScript,
  source: TypeScript.SourceFile,
  position: number,
): string[] => {
  const names: string[] = [];
  let node: TypeScript.Node = source;

  for (;;) {
    let next: TypeScript.Node | undefined;

    ts.forEachChild(node, (child: TypeScript.Node) => {
      if (!next && child.pos <= position && position < child.end) next = child;
    });

    if (!next) return names;

    node = next;
    if (ts.isPropertyAssignment(node)) {
      names.push(node.name.getText(source).replace(/^"|"$/g, ''));
    }
  }
};

/** The property the diagnostic is about is the last name; what encloses it decides. */
const inContainedOrEntry = (path: string[]): boolean => {
  const enclosing = path.slice(0, -1);

  return (
    enclosing.includes('contained') ||
    enclosing.some(
      (name: string, index: number) =>
        name === 'entry' && enclosing[index + 1] === 'resource',
    )
  );
};

/** Why the compiler rejected each source, or `null` where it reported nothing. */
const checkSources = (
  ts: typeof TypeScript,
  app: string,
  specifier: (resourceType: string) => string,
  sources: Example[],
): (Rejection | null)[] => {
  const work = join(app, 'examples');
  const files = sources.map((_: Example, index: number) =>
    join(work, `e${index}.ts`),
  );
  const outcome: (Rejection | null)[] = [];

  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  sources.forEach((source: Example, index: number) =>
    writeFileSync(
      files[index],
      `import type { ${source.resourceType} } from '${specifier(
        source.resourceType,
      )}';\nexport const value: ${source.resourceType} = ${source.json};\n`,
    ),
  );

  for (let start = 0; start < files.length; start += BATCH) {
    const batch = files.slice(start, start + BATCH);
    const program = ts.createProgram(batch, {
      noEmit: true,
      strict: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      // `Bundler`: the installed compiler has it, the 4.9 typings this file is checked with do not.
      moduleResolution: 100 as TypeScript.ModuleResolutionKind,
      types: [],
      skipLibCheck: true,
    });
    const general = [
      ...program.getOptionsDiagnostics(),
      ...program.getGlobalDiagnostics(),
    ];

    // An error that belongs to no file would otherwise be counted against every example.
    if (general.length > 0) {
      throw new Error(
        `The compiler reported a problem outside the examples: ${ts.flattenDiagnosticMessageText(
          general[0].messageText,
          ' | ',
        )}`,
      );
    }

    batch.forEach((file: string) => {
      const source = program.getSourceFile(file);

      if (!source) throw new Error(`The compiler did not load ${file}`);

      const diagnostics = [
        ...program.getSyntacticDiagnostics(source),
        ...program.getSemanticDiagnostics(source),
      ];

      const reasonOf = (diagnostic: TypeScript.Diagnostic): string =>
        [2305, 2307, 2614, 2724].includes(diagnostic.code)
          ? 'type-not-exported'
          : classify(
              diagnostic.code,
              ts.flattenDiagnosticMessageText(diagnostic.messageText, ' | '),
            ).category;

      outcome.push(
        diagnostics.length === 0
          ? null
          : {
              reasons: [...new Set(diagnostics.map(reasonOf))],
              excessInContainedOrEntry: diagnostics.some(
                (diagnostic) =>
                  reasonOf(diagnostic) === 'excess-property' &&
                  diagnostic.start !== undefined &&
                  inContainedOrEntry(
                    propertyPath(ts, source, diagnostic.start),
                  ),
              ),
            },
      );
    });
  }

  rmSync(work, { recursive: true, force: true });

  return outcome;
};

const releaseResult = (outcome: (Rejection | null)[]): ReleaseResult => {
  const rejections: Record<string, number> = {};
  const failed = outcome.filter(
    (rejection): rejection is Rejection => rejection !== null,
  );

  failed.forEach(({ reasons }: Rejection) =>
    reasons.forEach((reason: string) => {
      rejections[reason] = (rejections[reason] ?? 0) + 1;
    }),
  );

  return supported(
    outcome.length,
    failed.length,
    rejections,
    failed.filter((rejection: Rejection) => rejection.excessInContainedOrEntry)
      .length,
  );
};

/** Public npm figures for a package; `null` where the registry does not answer. */
const adoptionOf = async (name: string): Promise<Adoption> => {
  const json = async (url: string): Promise<Record<string, unknown> | null> => {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30_000),
      });

      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  };
  const downloads = await json(
    `https://api.npmjs.org/downloads/point/last-week/${name}`,
  );
  const created = spawnSync('npm', ['view', name, 'time.created'], {
    encoding: 'utf-8',
  });

  return {
    weeklyDownloads:
      downloads && typeof downloads.downloads === 'number'
        ? downloads.downloads
        : null,
    firstPublished:
      created.status === 0 && /^\d{4}-\d{2}-\d{2}/.test(created.stdout.trim())
        ? created.stdout.trim().slice(0, 10)
        : null,
  };
};

/** The commit the workspace types are built from, marked when the tree has other changes. */
const workspaceCommit = (): string | undefined => {
  const git = (args: string[]) =>
    spawnSync('git', args, { cwd: root, encoding: 'utf-8' });
  const head = git(['rev-parse', '--short', 'HEAD']);

  if (head.status !== 0) return undefined;

  return `${head.stdout.trim()}${
    git(['status', '--porcelain', '--', 'tools/generator']).stdout.trim()
      ? ' with uncommitted changes'
      : ''
  }`;
};

const mixOf = (examples: Example[]): Record<string, number> => {
  const counts = new Map<string, number>();

  examples.forEach(({ resourceType }: Example) =>
    counts.set(resourceType, (counts.get(resourceType) ?? 0) + 1),
  );

  const sorted = [...counts].sort(
    (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
  );
  const top = sorted.slice(0, 8);

  return {
    ...Object.fromEntries(top),
    other: sorted.slice(8).reduce((sum, [, count]) => sum + count, 0),
  };
};

/** Invalid copies of the first examples of each resource type that every package accepts. */
const invalidResources = (
  release: StrictnessRelease,
  dataDir: string,
  accepted: Example[],
): { sample: number; mutants: (Example & { mutation: Mutation })[] } => {
  const rules = new Map<
    string,
    { elements: ElementRule[]; choices: ChoiceRule[] }
  >(
    loadSpec(dataDir, release)
      .structureDefinitions.filter(
        ({ kind, abstract }: SpecDefinition) =>
          kind === 'resource' && !abstract,
      )
      .map((definition: SpecDefinition) => [
        definition.name,
        { elements: rulesOf(definition), choices: choicesOf(definition) },
      ]),
  );
  const sample = sampleByType(
    accepted.filter(({ resourceType }: Example) => rules.has(resourceType)),
    2,
  );

  return {
    sample: sample.length,
    mutants: sample.flatMap((example: Example) =>
      mutate(
        JSON.parse(example.json),
        (rules.get(example.resourceType) as { elements: ElementRule[] })
          .elements,
        (rules.get(example.resourceType) as { choices: ChoiceRule[] }).choices,
      ).map(({ mutation, resource }: Mutant) => ({
        mutation,
        resourceType: example.resourceType,
        json: JSON.stringify(resource),
      })),
    ),
  };
};

export const compare = async (
  dataDir: string,
  log: (message: string) => void,
): Promise<Comparison> => {
  const missing = FHIR_VERSIONS.filter(
    (version) => !existsSync(join(dataDir, version, 'profiles-types.json')),
  );

  if (missing.length > 0) {
    throw new Error(
      `No HL7 data for ${missing.join(
        ', ',
      )}: run "npm run fetch -- --version all" first`,
    );
  }

  const examples = {} as Record<Release, Example[]>;

  for (const release of RELEASES) {
    examples[release] = readExamples(
      await ensureExamples(release, dataDir, log),
    );
  }

  const corpusResources: Example[][] = [];

  for (const corpus of CORPORA) {
    corpusResources.push(await loadCorpus(corpus, dataDir, log));
  }

  const app = installProject(dataDir, log);

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ts: typeof TypeScript = require(join(
      app,
      'node_modules',
      'typescript',
    ));
    const ownVersion: string = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf-8'),
    ).version;
    /** Both measures for one set of resources of one release, per package. */
    const measure = (
      what: string,
      release: Release,
      resources: Example[],
    ): {
      accepted: ReleaseResult[];
      strict?: StrictnessResult[];
      sample?: number;
    } => {
      const outcomes = PACKAGES.map((pkg: ComparedPackage) => {
        const specifier = pkg.modules[release];

        log(`${what}: ${resources.length} resources, ${pkg.name}`);

        return specifier
          ? checkSources(ts, app, specifier, resources)
          : undefined;
      });
      const accepted = outcomes.map((outcome) =>
        outcome ? releaseResult(outcome) : unsupported(resources.length),
      );

      if (!(STRICTNESS_RELEASES as readonly string[]).includes(release)) {
        return { accepted };
      }

      const { sample, mutants } = invalidResources(
        release as StrictnessRelease,
        dataDir,
        resources.filter((_: Example, index: number) =>
          outcomes.every((outcome) => !outcome || outcome[index] === null),
        ),
      );

      return {
        accepted,
        sample,
        strict: PACKAGES.map((pkg: ComparedPackage) => {
          const specifier = pkg.modules[release];

          log(`${what}: ${mutants.length} invalid resources, ${pkg.name}`);

          return specifier
            ? strictness(
                checkSources(ts, app, specifier, mutants).map(
                  (rejection, mutant: number) => ({
                    mutation: mutants[mutant].mutation,
                    rejected: rejection !== null,
                  }),
                ),
              )
            : unsupportedStrictness(
                mutants.length,
                new Set(mutants.map(({ mutation }) => mutation)).size,
              );
        }),
      };
    };
    const accepted = PACKAGES.map(() => ({} as Record<Release, ReleaseResult>));
    const strict = PACKAGES.map(
      () => ({} as Record<StrictnessRelease, StrictnessResult>),
    );
    const strictnessSample = {} as Record<StrictnessRelease, number>;

    RELEASES.forEach((release: Release) => {
      const measured = measure(
        `${release} examples`,
        release,
        examples[release],
      );

      PACKAGES.forEach((_: ComparedPackage, index: number) => {
        accepted[index][release] = measured.accepted[index];
        if (measured.strict) {
          strict[index][release as StrictnessRelease] = measured.strict[index];
        }
      });
      if (measured.sample !== undefined) {
        strictnessSample[release as StrictnessRelease] = measured.sample;
      }
    });

    const corpora: CorpusReport[] = CORPORA.map(
      (corpus: Corpus, index: number) => {
        const measured = measure(
          corpus.title,
          CORPUS_RELEASE,
          corpusResources[index],
        );

        return {
          name: corpus.name,
          title: corpus.title,
          selection: corpus.selection,
          url: corpus.url,
          sha256: corpus.sha256,
          release: CORPUS_RELEASE,
          resources: corpusResources[index].length,
          mix: mixOf(corpusResources[index]),
          strictnessSample: measured.sample ?? 0,
          packages: PACKAGES.map((pkg: ComparedPackage, at: number) => ({
            name: pkg.name,
            accepted: measured.accepted[at],
            strictness: (measured.strict as StrictnessResult[])[at],
          })),
        };
      },
    );

    const adoption: Adoption[] = [];

    for (const { name } of PACKAGES) adoption.push(await adoptionOf(name));

    return {
      measured: new Date().toISOString().slice(0, 10),
      typescript: ts.version,
      reproduce: 'npm run fetch -- --version all && npm run compare',
      method: METHOD,
      howToRead: HOW_TO_READ,
      rejectionReasons: REJECTION_REASONS,
      mutations: MUTATIONS,
      examples: Object.fromEntries(
        RELEASES.map((release: Release) => [release, examples[release].length]),
      ) as Record<Release, number>,
      exampleMix: Object.fromEntries(
        RELEASES.map((release: Release) => [release, mixOf(examples[release])]),
      ) as Record<Release, Record<string, number>>,
      strictnessSample,
      corpora,
      packages: PACKAGES.map((pkg: ComparedPackage, index: number) =>
        packageReport(
          pkg,
          pkg.version === 'workspace' ? ownVersion : pkg.version,
          accepted[index],
          strict[index],
          adoption[index],
          workspaceCommit(),
        ),
      ),
    };
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
};

/** The value that follows `--name` on the command line. */
const option = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`);

  return index === -1 ? undefined : process.argv[index + 1];
};

if (require.main === module) {
  const recorded = join(root, 'docs', 'comparison.json');
  // `--check` leaves the recorded file alone and fails when a fresh run disagrees with it.
  const check = process.argv.includes('--check');
  const out = option('out') ?? (check ? undefined : recorded);
  const summaryFile = option('summary');

  compare(join(root, 'data'), (message: string) => console.log(message))
    .then((comparison: Comparison) => {
      const changed = check
        ? differences(
            JSON.parse(
              JSON.stringify(
                measurements(JSON.parse(readFileSync(recorded, 'utf-8'))),
              ),
            ),
            JSON.parse(JSON.stringify(measurements(comparison))),
          )
        : [];
      const verdict = !check
        ? ''
        : changed.length === 0
        ? '\n\n**Matches docs/comparison.json.** Every count and rate was reproduced.'
        : `\n\n**Differs from docs/comparison.json** in ${
            changed.length
          } place(s):\n\n${changed
            .slice(0, 50)
            .map((line: string) => `- \`${line}\``)
            .join('\n')}`;
      const text = `${summary(comparison)}${verdict}`;

      if (out) writeFileSync(out, `${JSON.stringify(comparison, null, 2)}\n`);
      if (summaryFile) appendFileSync(summaryFile, `${text}\n`);
      console.log(`\n${text}${out ? `\n\nWritten to ${out}` : ''}`);

      if (changed.length > 0) process.exit(1);
    })
    .catch((error: Error) => {
      console.error(error.message);
      process.exit(1);
    });
}
