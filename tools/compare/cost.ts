import { spawnSync } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { cpus } from 'os';
import { join } from 'path';
import { CORPORA, CorpusResource, loadCorpus } from './corpora';
import { installProject } from './index';
import { ComparedPackage, PACKAGES, TYPESCRIPT_VERSION } from './packages';

/**
 * Writes docs/compile-cost.json: what it costs the compiler to check the same
 * R4 code against each package. Times depend on the machine, so they are not
 * part of docs/comparison.json or of its check; read them against each other.
 */

const root = join(__dirname, '..', '..');
const RUNS = 5;

export interface Cost {
  /** Median of the runs, in milliseconds: creating the program and type-checking it. */
  milliseconds: number;
  /** Fastest and slowest run, in milliseconds. */
  range: [number, number];
  /** Median heap in use after checking, in megabytes. */
  megabytes: number;
  /** Declaration files the compiler loaded from the package, and their lines. */
  files: number;
  lines: number;
}

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

export interface CostReport {
  measured: string;
  typescript: string;
  machine: string;
  method: string[];
  release: string;
  scenarios: Record<string, string>;
  /** The same files with no FHIR types: what the compiler costs before any package is loaded. */
  baseline: Record<string, Cost>;
  packages: { name: string; scenarios: Record<string, Cost> }[];
}

const cell = ({ milliseconds, range, megabytes }: Cost): string =>
  `${milliseconds} ms (${range[0]}–${range[1]}), ${megabytes} MB`;

/** The README table: time (median, fastest–slowest) and memory per scenario, and what the compiler loaded. */
export const costTable = ({
  baseline,
  packages,
  scenarios,
}: CostReport): string => {
  const names = Object.keys(scenarios);

  return [
    `| Package | ${names
      .map((name: string) => `\`${name}\``)
      .join(' | ')} | Loaded |`,
    `|---|${names.map(() => '---').join('|')}|---|`,
    `| No FHIR types | ${names
      .map((name: string) => cell(baseline[name]))
      .join(' | ')} | |`,
    ...packages.map(
      ({ name, scenarios: costs }) =>
        `| \`${name}\` | ${names
          .map((scenario: string) => cell(costs[scenario]))
          .join(' | ')} | ${costs[names[0]].files} file(s), ${costs[
          names[0]
        ].lines.toLocaleString('en-US')} lines |`,
    ),
  ].join('\n');
};

/** Runs in a fresh process each time, so no run benefits from another's caches. */
const WORKER = `
const ts = require(process.argv[1]);
const files = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf-8'));
const started = process.hrtime.bigint();
const program = ts.createProgram(files, {
  noEmit: true, strict: true, target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext, moduleResolution: 100, types: [], skipLibCheck: true,
});
const diagnostics = files.flatMap((file) =>
  program.getSemanticDiagnostics(program.getSourceFile(file)));
const milliseconds = Number(process.hrtime.bigint() - started) / 1e6;
if (global.gc) global.gc();
// A type that does not resolve would be checked as "any": fast, and wrong.
const unresolved = diagnostics.filter((d) => [2305, 2307, 2614, 2724].includes(d.code));
if (unresolved.length > 0) {
  console.error(ts.flattenDiagnosticMessageText(unresolved[0].messageText, ' '));
  process.exit(1);
}
const loaded = program.getSourceFiles().filter((file) =>
  file.fileName.includes('/node_modules/') && !file.fileName.includes('/typescript/'));
console.log(JSON.stringify({
  milliseconds,
  megabytes: process.memoryUsage().heapUsed / 1048576,
  files: loaded.length,
  lines: loaded.reduce((sum, file) => sum + file.text.split('\\n').length, 0),
}));
`;

interface Run {
  milliseconds: number;
  megabytes: number;
  files: number;
  lines: number;
}

const runOnce = (app: string, list: string): Run => {
  const result = spawnSync(
    process.execPath,
    [
      '--expose-gc',
      '--max-old-space-size=8192',
      '-e',
      WORKER,
      join(app, 'node_modules', 'typescript'),
      list,
    ],
    { encoding: 'utf-8' },
  );

  if (result.status !== 0) throw new Error(result.stderr);

  return JSON.parse(result.stdout);
};

export const summarise = (runs: Run[]): Cost => {
  const times = runs.map((run: Run) => run.milliseconds);

  return {
    milliseconds: Math.round(median(times)),
    range: [Math.round(Math.min(...times)), Math.round(Math.max(...times))],
    megabytes: Math.round(median(runs.map((run: Run) => run.megabytes))),
    files: runs[0].files,
    lines: runs[0].lines,
  };
};

/** Writes one file per resource; without a module the resource is left untyped. */
const writeSources = (
  directory: string,
  specifier: ((resourceType: string) => string) | undefined,
  resources: CorpusResource[],
): string => {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });

  const files = resources.map(
    ({ resourceType, json }: CorpusResource, index: number) => {
      const file = join(directory, `r${index}.ts`);

      writeFileSync(
        file,
        specifier
          ? `import type { ${resourceType} } from '${specifier(
              resourceType,
            )}';\nexport const value: ${resourceType} = ${json};\n`
          : `export const value = ${json};\n`,
      );

      return file;
    },
  );
  const list = join(directory, 'files.json');

  writeFileSync(list, JSON.stringify(files));

  return list;
};

if (require.main === module) {
  (async () => {
    const dataDir = join(root, 'data');
    const log = (message: string) => console.log(message);
    const corpus = CORPORA.find(({ name }) => name === 'us-core');

    if (!corpus) throw new Error('The US Core corpus is not configured');

    // Only resources every package accepts, so no package is timed on reporting errors.
    const resources = (await loadCorpus(corpus, dataDir, log)).filter(
      ({ json }: CorpusResource) =>
        !json.includes('"contained"') && !/"_[a-zA-Z]+":/.test(json),
    );
    const app = installProject(dataDir, log);

    try {
      const scenarios: [string, string, CorpusResource[]][] = [
        [
          'one-resource',
          'One file that imports Patient and declares one.',
          [{ resourceType: 'Patient', json: '{"resourceType":"Patient"}' }],
        ],
        [
          'us-core-examples',
          `${resources.length} files, one for each example resource of ${corpus.title} that has no contained resource and no primitive extension, which every package accepts.`,
          resources,
        ],
      ];
      const covered = PACKAGES.filter((pkg: ComparedPackage) => pkg.modules.R4);
      const subjects = [undefined, ...covered].flatMap(
        (pkg: ComparedPackage | undefined, at: number) =>
          scenarios.map(([scenario, , sources]) => ({
            pkg,
            scenario,
            runs: [] as Run[],
            list: writeSources(
              join(app, 'cost', `${at}-${scenario}`),
              pkg && pkg.modules.R4,
              sources,
            ),
          })),
      );

      // Every subject once per round, so a busy moment on the machine touches all of them.
      for (let round = 0; round < RUNS; round += 1) {
        log(`round ${round + 1} of ${RUNS}`);
        subjects.forEach((subject) =>
          subject.runs.push(runOnce(app, subject.list)),
        );
      }

      const costs = (pkg: ComparedPackage | undefined): Record<string, Cost> =>
        Object.fromEntries(
          subjects
            .filter((subject) => subject.pkg === pkg)
            .map((subject) => [subject.scenario, summarise(subject.runs)]),
        );
      const packages = covered.map((pkg: ComparedPackage) => {
        const scenariosOf = costs(pkg);

        if (Object.values(scenariosOf).some(({ files }: Cost) => files === 0)) {
          throw new Error(`The compiler loaded nothing from ${pkg.name}`);
        }

        return { name: pkg.name, scenarios: scenariosOf };
      });
      const baseline = costs(undefined);
      const out = join(root, 'docs', 'compile-cost.json');

      writeFileSync(
        out,
        `${JSON.stringify(
          {
            measured: new Date().toISOString().slice(0, 10),
            typescript: TYPESCRIPT_VERSION,
            machine: `${cpus()[0].model}, Node ${process.version}`,
            method: [
              `Each scenario is compiled ${RUNS} times, each in a new process, taking the packages in turn within each round. The figures are the median, with the fastest and slowest run.`,
              'Milliseconds cover creating the program and type-checking every file, with the options of docs/comparison.json (strict, skipLibCheck, bundler resolution, no ambient @types).',
              '"baseline" is the same files with no FHIR types: the cost of the compiler and its standard library, which every figure includes. Subtract it to see what a package adds.',
              'Times and memory depend on the machine. Compare the packages with each other, not with another run; where the ranges of two packages overlap, their order is not established.',
              'Both scenarios are object literals, which the compiler matches to one member of a union at once. Code that narrows or passes around a union of every resource, large Bundles, editor responsiveness and skipLibCheck: false are not measured.',
              `With "types" left at its default, TypeScript ${TYPESCRIPT_VERSION} loads every release of @types/fhir into every project that has it installed, whether or not it is imported. That is not measured here.`,
            ],
            release: 'R4',
            scenarios: Object.fromEntries(
              scenarios.map(([name, description]) => [name, description]),
            ),
            baseline,
            packages,
          },
          null,
          2,
        )}\n`,
      );
      console.log(JSON.stringify(packages, null, 1));
      console.log(`Written to ${out}`);
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  })().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
