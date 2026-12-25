import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import type * as TypeScript from 'typescript';
import {
  CLIENT_LIBRARIES,
  ClientLibrary,
  ClientReport,
  clientTable,
  measureClients,
} from './clients';
import { installProject } from './index';
import {
  ComparedPackage,
  PACKAGES,
  Release,
  TYPESCRIPT_VERSION,
} from './packages';

/**
 * Writes docs/interop.json: whether a resource typed by this package can be
 * handed to code typed against another package, and the other way round,
 * without a cast. A library that exposes `fhir4.Patient` gives and takes that
 * type, so this is what using this package beside such a library costs.
 */

const root = join(__dirname, '..', '..');
const OWN = 'health-types';
const MAX_REASONS = 5;

export interface Direction {
  /** Resources that are assignable without a cast. */
  assignable: number;
  /** The innermost reason the compiler gives, by number of resources, most frequent first. */
  reasons: Record<string, number>;
}

export interface InteropResult {
  package: string;
  release: Release;
  /** Resources of this package's release that the other package also exports. */
  resources: number;
  /** Resources of this package's release the other package has no type for. */
  missing: string[];
  /** A value of this package's type where the other package's type is expected. */
  toTheirs: Direction;
  /** A value of the other package's type where this package's type is expected. */
  fromTheirs: Direction;
}

export interface InteropReport {
  measured: string;
  typescript: string;
  method: string[];
  results: InteropResult[];
  /** Calls to FHIR client libraries, compiled with each package's types. */
  clients: ClientReport;
}

/** Names of the members of the resource union, read from the release's declarations. */
export const unionMembers = (source: string): string[] =>
  (
    /^export type ResourceList =\n((?: {2}\| \w+;?\n)+)/m.exec(source)?.[1] ??
    ''
  )
    .split('\n')
    .filter(Boolean)
    .map((line: string) => line.replace(/[ |;]/g, ''));

/** One function per resource and direction; an error on its line is a resource that does not convert. */
export const interopSource = (
  names: string[],
  ours: (name: string) => string,
  theirs: (name: string) => string,
  toTheirs: boolean,
): string =>
  names
    .flatMap((name: string) => [
      `import type { ${name} as Ours_${name} } from '${ours(name)}';`,
      `import type { ${name} as Theirs_${name} } from '${theirs(name)}';`,
      toTheirs
        ? `export const convert_${name} = (value: Ours_${name}): Theirs_${name} => value;`
        : `export const convert_${name} = (value: Theirs_${name}): Ours_${name} => value;`,
    ])
    .join('\n');

/** The last line of a diagnostic chain, with long unions and local paths shortened. */
export const innermost = (text: string): string =>
  (text.trim().split('\n').pop() as string)
    .trim()
    .replace(/import\("[^"]*[/\\]([^"/\\]+)"\)\./g, '$1:')
    .replace(/'("[^']{120,})'/g, 'a union of codes');

const summarise = (reasons: string[]): Record<string, number> =>
  Object.fromEntries(
    [
      ...reasons.reduce(
        (counts: Map<string, number>, reason: string) =>
          counts.set(reason, (counts.get(reason) ?? 0) + 1),
        new Map<string, number>(),
      ),
    ]
      .sort(([, a], [, b]) => b - a)
      .slice(0, MAX_REASONS),
  );

/** Codes for a name the module does not export. */
const NOT_EXPORTED = [2305, 2614, 2724];

interface Checked {
  missing: string[];
  failed: Map<string, string>;
}

const check = (
  ts: typeof TypeScript,
  file: string,
  source: string,
): Checked => {
  writeFileSync(file, source);

  const program = ts.createProgram([file], {
    noEmit: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: 100 as TypeScript.ModuleResolutionKind,
    types: [],
    skipLibCheck: true,
  });
  const sourceFile = program.getSourceFile(file) as TypeScript.SourceFile;
  const lines = source.split('\n');
  const result: Checked = { missing: [], failed: new Map() };

  program
    .getSemanticDiagnostics(sourceFile)
    .forEach((diagnostic: TypeScript.Diagnostic) => {
      const { line } = sourceFile.getLineAndCharacterOfPosition(
        diagnostic.start as number,
      );
      const name = (/(?:Ours|Theirs|convert)_(\w+)/.exec(lines[line]) ?? [])[1];
      const text = ts.flattenDiagnosticMessageText(
        diagnostic.messageText,
        '\n',
      );

      if (diagnostic.code === 2307) throw new Error(text);
      if (NOT_EXPORTED.includes(diagnostic.code)) result.missing.push(name);
      else if (!result.failed.has(name))
        result.failed.set(name, innermost(text));
    });

  return result;
};

export const measureInterop = (
  app: string,
  log: (message: string) => void,
): InteropResult[] => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const ts: typeof TypeScript = require(join(
    app,
    'node_modules',
    'typescript',
  ));
  const own = PACKAGES.find(
    ({ name }: ComparedPackage) => name === OWN,
  ) as ComparedPackage;
  const dir = join(app, 'interop');

  mkdirSync(dir, { recursive: true });

  return PACKAGES.filter(({ name }: ComparedPackage) => name !== OWN).flatMap(
    (other: ComparedPackage) =>
      (Object.keys(own.modules) as Release[])
        .filter((release: Release) => other.modules[release])
        .map((release: Release) => {
          const ours = own.modules[release] as (name: string) => string;
          const theirs = other.modules[release] as (name: string) => string;
          const all = unionMembers(
            readFileSync(
              join(
                app,
                'node_modules',
                OWN,
                'generated',
                release,
                'index.d.ts',
              ),
              'utf-8',
            ),
          );
          const file = join(dir, 'convert.ts');
          const missing = check(
            ts,
            file,
            interopSource(all, ours, theirs, true),
          ).missing;
          const names = all.filter((name: string) => !missing.includes(name));
          const direction = (toTheirs: boolean): Direction => {
            const { failed } = check(
              ts,
              file,
              interopSource(names, ours, theirs, toTheirs),
            );

            return {
              assignable: names.length - failed.size,
              reasons: summarise([...failed.values()]),
            };
          };

          log(`${other.name} ${release}: ${names.length} resources`);

          return {
            package: other.name,
            release,
            resources: names.length,
            missing: [...new Set(missing)].sort(),
            toTheirs: direction(true),
            fromTheirs: direction(false),
          };
        }),
  );
};

/** The table for docs/comparison.md. */
export const interopTable = (results: InteropResult[]): string =>
  [
    '| Package | Release | Resources in both | Ours where theirs is expected | Theirs where ours is expected |',
    '|---|---|---|---|---|',
    ...results.map(
      (result: InteropResult) =>
        `| \`${result.package}\` | ${result.release} | ${result.resources} | ${result.toTheirs.assignable} of ${result.resources} | ${result.fromTheirs.assignable} of ${result.resources} |`,
    ),
  ].join('\n');

if (require.main === module) {
  const log = (message: string) => console.log(message);
  const app = installProject(
    join(root, 'data'),
    log,
    CLIENT_LIBRARIES.map(
      ({ name, version }: ClientLibrary) => `${name}@${version}`,
    ),
  );

  try {
    const report: InteropReport = {
      measured: new Date().toISOString().slice(0, 10),
      typescript: TYPESCRIPT_VERSION,
      method: [
        'For every resource of a release, a function that takes the type of one package and returns it as the type of the other is compiled with strict TypeScript, once in each direction.',
        'A resource counts as assignable when that function compiles without a cast. This is about values that already have a type, such as the result of a library call, not object literals.',
        'The reason is the innermost line of the compiler error for each resource that is not assignable; the five most frequent are kept.',
        'The other packages are the versions pinned in tools/compare/packages.ts; this package is the repository as built at the time of the run.',
        'For the client libraries pinned in tools/compare/clients.ts, each call is one line that returns or takes the Patient or Bundle of a type package, compiled the same way. "withoutCast" is true when that line compiles.',
      ],
      results: measureInterop(app, log),
      clients: measureClients(app, log),
    };

    writeFileSync(
      join(root, 'docs', 'interop.json'),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    console.log(interopTable(report.results));
    console.log(`\n${clientTable(report.clients)}`);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
}
