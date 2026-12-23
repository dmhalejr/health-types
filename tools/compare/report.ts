import { Mutation, MUTATION_NAMES, MUTATIONS } from './mutations';
import { ComparedPackage, Release, RELEASES } from './packages';

/** Releases this repository has HL7's definitions for; mutations are derived from them. */
export const STRICTNESS_RELEASES = ['STU3', 'R4', 'R4B', 'R5'] as const;

export type StrictnessRelease = (typeof STRICTNESS_RELEASES)[number];

/**
 * How one package did on one release's official examples. The counts are
 * `null` when the package has no types for the release: nothing was compiled.
 */
export interface ReleaseResult {
  supported: boolean;
  examples: number;
  passed: number | null;
  failed: number | null;
  /** Percentage with one decimal. */
  passRate: number | null;
  /** Rejected examples per reason. One example can count under several, so these can add up to more than `failed`. */
  rejections: Record<string, number>;
  /**
   * Of the `excess-property` examples, those where the property sits inside a
   * contained resource or a Bundle entry's resource.
   */
  excessPropertyInContainedOrEntry: number | null;
}

/** How many deliberately invalid resources a package's types reject. */
export interface StrictnessResult {
  supported: boolean;
  mutants: number;
  rejected: number | null;
  /** Percentage with one decimal. */
  rejectionRate: number | null;
  /** Kinds of change of which the package rejects every instance, out of the kinds tried. */
  kindsFullyRejected: number | null;
  kinds: number;
  byMutation: Partial<Record<Mutation, { mutants: number; rejected: number }>>;
}

/** Public npm figures, so the reader does not have to look up how widely each package is used. */
export interface Adoption {
  weeklyDownloads: number | null;
  firstPublished: string | null;
}

export interface PackageReport {
  name: string;
  version: string;
  /** `workspace`: built from this repository at the time of the run; `npm`: the published package. */
  source: 'workspace' | 'npm';
  /** For the workspace package: the commit it was built from, and whether the tree had uncommitted changes. */
  commit?: string;
  adoption: Adoption;
  releases: Record<Release, ReleaseResult>;
  strictness: Record<StrictnessRelease, StrictnessResult>;
}

/** Both measures on clinical data from outside HL7's own examples. */
export interface CorpusReport {
  name: string;
  title: string;
  /** What is taken from the archive. */
  selection: string;
  url: string;
  /** The archive the result was measured on. */
  sha256: string;
  release: Release;
  resources: number;
  mix: Record<string, number>;
  /** Valid resources the invalid ones were made from. */
  strictnessSample: number;
  packages: {
    name: string;
    accepted: ReleaseResult;
    strictness: StrictnessResult;
  }[];
}

export interface Comparison {
  measured: string;
  typescript: string;
  reproduce: string;
  method: string[];
  howToRead: string[];
  rejectionReasons: Record<string, string>;
  mutations: Record<Mutation, string>;
  examples: Record<Release, number>;
  /** The most common resource types among each release's examples. */
  exampleMix: Record<Release, Record<string, number>>;
  /** Valid examples the invalid resources were made from, per release. */
  strictnessSample: Record<StrictnessRelease, number>;
  /** Clinical data: implementation guide examples and synthetic patient records, all R4. */
  corpora: CorpusReport[];
  packages: PackageReport[];
}

export const METHOD = [
  "Examples accepted: every JSON file in HL7's official examples download for a release that parses and has a resourceType is one example.",
  'Each example is written as an object literal typed as its resource type, imported from the package, and compiled with TypeScript (strict, skipLibCheck, bundler module resolution, no ambient @types). Bundle examples are typed as the plain Bundle of each package, without a type argument.',
  'An example passes when the compiler reports no error for it. A resource type the package does not export is an error.',
  'Invalid resources rejected: from the examples every package with types for the release accepts, the first two of each resource type in file-name order are taken. Each is changed in up to nine ways that break a rule of the specification (see "mutations"); a change that needs an element the example does not have is skipped. Each changed copy is compiled the same way and is rejected when the compiler reports an error.',
  'Because the sample is taken from examples every package accepts, R4 examples with primitive extensions (which @medplum/fhirtypes rejects) are not in it.',
  'Invalid resources are made for STU3, R4, R4B and R5 only: the changes are derived from the HL7 definitions, which this repository does not have for DSTU2.',
  'Clinical data ("corpora"): the same two measures on R4 resources from outside HL7\'s specification, because the official examples are mostly conformance resources. Each archive is pinned by its SHA-256, and "selection" says what is taken from it. Resources are typed as their own resource type; the Synthea resources are taken out of their Bundles first.',
  'A release the package has no types for is not compiled. It is marked "supported": false and its counts and rates are null.',
];

export const HOW_TO_READ = [
  '"supported": false says the package does not cover the release, not that its types are poor. Do not treat null as 0, and do not average or add rates across releases.',
  'Examples accepted alone rewards loose types: a type that accepts anything scores 100%. Read it together with invalid resources rejected.',
  'The rejection rate counts instances, so one kind of change that a package accepts lowers it once per sampled resource. "kindsFullyRejected" and "byMutation" show how many kinds are behind a rate; a gap of 15 points can be a single kind.',
  'Three kinds (unknown-property, wrong-primitive-type, unknown-property-in-contained) are rejected by any type that is not "any", and the changes are all at the top level of the resource or in an added contained resource. The rates say nothing about nested elements.',
  'A rejected example is not always a defect of the types. "missing-required" examples omit a field the specification requires; in STU3 and R4 every package rejects the same number of them.',
  '"excess-property" does not mean the package lacks the property. See "rejectionReasons" and "excessPropertyInContainedOrEntry".',
  'Both measures use object literals. TypeScript does not apply the excess-property check to data that is parsed at run time and cast, so differences of that kind show there as missing narrowing, not as errors.',
  'The official examples are mostly conformance resources (ValueSet, StructureDefinition, CodeSystem), not clinical records; see "exampleMix". The STU3 download has no clinical resources. "corpora" has the same measures on clinical R4 data.',
  'The clinical data is small and R4 only. The implementation guide examples are written by hand to be valid; the Synthea records are generated. None of it is data from a production system.',
  'This is the measurement of the health-types authors. The numbers hold for the listed versions only. The "workspace" package is this repository at "commit", which can be ahead of the published version of the same number.',
  '"adoption" is how widely each package is used, from the public npm registry on the day of the run. It is not a measure of type quality, and it is the largest difference between the packages.',
];

export const REJECTION_REASONS: Record<string, string> = {
  'missing-required':
    'The example omits a property the type requires. For the official examples this is nearly always the example omitting a field the specification requires, not a fault of the types.',
  'excess-property':
    'The literal has a property that the type at that position does not declare. Usually the position is typed more loosely than the data: a contained resource or Bundle entry typed as a base Resource has none of the properties of its real resource type, so every one of them is "excess". The package normally does declare the property on the real type.',
  'primitive-extension':
    'The example uses a primitive extension (a "_name" property beside "name") that the type does not declare.',
  'null-placeholder':
    'The example has null inside an array, as FHIR JSON allows where only the value or only the extension is present, and the array type does not allow null.',
  'not-assignable':
    'A value is not in the type of its property, for example a code that the union of allowed codes does not list.',
  'too-complex':
    'TypeScript gave up on a very large literal (error TS2590). A compiler limit, not a judgement on the data.',
  'type-not-exported': 'The package has no type of that name for the release.',
  other: 'Any other compiler error.',
};

export const percent = (part: number, total: number): number =>
  total === 0 ? 0 : Math.round((part / total) * 1000) / 10;

/** The result of a release the package has no types for: nothing is measured. */
export const unsupported = (examples: number): ReleaseResult => ({
  supported: false,
  examples,
  passed: null,
  failed: null,
  passRate: null,
  rejections: {},
  excessPropertyInContainedOrEntry: null,
});

export const supported = (
  examples: number,
  failed: number,
  rejections: Record<string, number>,
  excessPropertyInContainedOrEntry = 0,
): ReleaseResult => ({
  supported: true,
  examples,
  passed: examples - failed,
  failed,
  passRate: percent(examples - failed, examples),
  rejections,
  excessPropertyInContainedOrEntry,
});

/** `kinds`: the kinds of change tried on the release. */
export const unsupportedStrictness = (
  mutants: number,
  kinds: number,
): StrictnessResult => ({
  supported: false,
  mutants,
  rejected: null,
  rejectionRate: null,
  kindsFullyRejected: null,
  kinds,
  byMutation: {},
});

/** `outcomes`: for every invalid resource, its mutation and whether the compiler rejected it. */
export const strictness = (
  outcomes: { mutation: Mutation; rejected: boolean }[],
): StrictnessResult => {
  const byMutation: StrictnessResult['byMutation'] = {};

  MUTATION_NAMES.forEach((mutation: Mutation) => {
    const mine = outcomes.filter((outcome) => outcome.mutation === mutation);

    if (mine.length > 0) {
      byMutation[mutation] = {
        mutants: mine.length,
        rejected: mine.filter((outcome) => outcome.rejected).length,
      };
    }
  });

  const rejected = outcomes.filter((outcome) => outcome.rejected).length;
  const kinds = Object.values(byMutation);

  return {
    supported: true,
    mutants: outcomes.length,
    rejected,
    rejectionRate: percent(rejected, outcomes.length),
    kindsFullyRejected: kinds.filter((kind) => kind.rejected === kind.mutants)
      .length,
    kinds: kinds.length,
    byMutation,
  };
};

export const packageReport = (
  { name, version }: ComparedPackage,
  resolvedVersion: string,
  releases: Record<Release, ReleaseResult>,
  strict: Record<StrictnessRelease, StrictnessResult>,
  adoption: Adoption = { weeklyDownloads: null, firstPublished: null },
  commit?: string,
): PackageReport => ({
  name,
  version: resolvedVersion,
  source: version === 'workspace' ? 'workspace' : 'npm',
  ...(version === 'workspace' && commit ? { commit } : {}),
  adoption,
  releases,
  strictness: strict,
});

const NO_TYPES = 'n/a (no types)';

const row = (label: string, cells: string[]): string =>
  `| ${label} | ${cells.join(' | ')} |`;

const header = (first: string, columns: string[]): string[] => [
  `| ${first} | ${columns.join(' | ')} |`,
  `|---|${columns.map(() => '---').join('|')}|`,
];

const label = (report: PackageReport): string =>
  `\`${report.name}\` ${report.version}`;

/**
 * The README table of examples accepted: one row per package, one column per
 * release. There is no combined figure: it would mostly measure how many
 * releases a package covers.
 */
export const markdownTable = ({ packages, examples }: Comparison): string =>
  [
    ...header(
      'Package',
      RELEASES.map((release: Release) => `${release} (${examples[release]})`),
    ),
    ...packages.map((report: PackageReport) =>
      row(
        label(report),
        RELEASES.map((release: Release) => {
          const { passRate } = report.releases[release];

          return passRate === null ? NO_TYPES : `${passRate.toFixed(1)}%`;
        }),
      ),
    ),
  ].join('\n');

/**
 * The table of invalid resources rejected, as kinds of change of which every
 * instance is rejected. No percentage: one kind that a package accepts repeats
 * once per sampled resource, so a share of instances overstates the difference.
 */
export const strictnessTable = ({ packages }: Comparison): string =>
  [
    ...header(
      'Package',
      STRICTNESS_RELEASES.map(
        (release: StrictnessRelease) =>
          `${release} (${packages[0].strictness[release].mutants})`,
      ),
    ),
    ...packages.map((report: PackageReport) =>
      row(
        label(report),
        STRICTNESS_RELEASES.map((release: StrictnessRelease) => {
          const result = report.strictness[release];

          return result.rejected === null
            ? NO_TYPES
            : `${result.kindsFullyRejected} of ${result.kinds} kinds`;
        }),
      ),
    ),
  ].join('\n');

/** The README table of one release by kind of change: rejected of tried, per package. */
export const kindTable = (
  { packages }: Comparison,
  release: StrictnessRelease,
): string =>
  [
    ...header('Change', packages.map(label)),
    ...MUTATION_NAMES.filter((mutation: Mutation) =>
      packages.some(
        (report) => report.strictness[release].byMutation[mutation],
      ),
    ).map((mutation: Mutation) =>
      row(
        `\`${mutation}\``,
        packages.map((report: PackageReport) => {
          const result = report.strictness[release];
          const kind = result.byMutation[mutation];

          if (!result.supported) return NO_TYPES;

          return kind ? `${kind.rejected} of ${kind.mutants}` : 'not tried';
        }),
      ),
    ),
  ].join('\n');

/**
 * The README table of clinical data, per corpus: resources accepted, then
 * invalid resources rejected. Counts, because the corpora are small.
 */
export const corpusTable = ({ corpora, packages }: Comparison): string =>
  [
    ...header(
      'Package',
      corpora.map(
        (corpus: CorpusReport) => `${corpus.title} (${corpus.resources})`,
      ),
    ),
    ...packages.map((report: PackageReport, index: number) =>
      row(
        label(report),
        corpora.map((corpus: CorpusReport) => {
          const { accepted, strictness: strict } = corpus.packages[index];

          return accepted.passed === null || strict.rejected === null
            ? NO_TYPES
            : `${accepted.passed} of ${corpus.resources} accepted; ${strict.kindsFullyRejected} of ${strict.kinds} kinds rejected`;
        }),
      ),
    ),
  ].join('\n');

/** The README table of npm figures. */
export const adoptionTable = ({ packages }: Comparison): string =>
  [
    ...header('Package', ['Weekly downloads', 'First published']),
    ...packages.map((report: PackageReport) =>
      row(`\`${report.name}\``, [
        report.adoption.weeklyDownloads === null
          ? 'unknown'
          : report.adoption.weeklyDownloads.toLocaleString('en-US'),
        report.adoption.firstPublished ?? 'unknown',
      ]),
    ),
  ].join('\n');

/**
 * The part of a comparison that a re-run must reproduce: everything except
 * the day it ran, npm's figures of that day, and the label of the workspace
 * build.
 */
export const measurements = (comparison: Comparison): unknown => ({
  ...comparison,
  measured: undefined,
  packages: comparison.packages.map((report: PackageReport) => ({
    ...report,
    adoption: undefined,
    commit: undefined,
    version: report.source === 'workspace' ? undefined : report.version,
  })),
});

/** Paths at which two JSON values differ, such as `packages.1.releases.R4.passed`. */
export const differences = (
  expected: unknown,
  actual: unknown,
  path = '',
): string[] => {
  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null;

  if (!isObject(expected) || !isObject(actual)) {
    return expected === actual
      ? []
      : [
          `${path}: recorded ${JSON.stringify(expected)}, now ${JSON.stringify(
            actual,
          )}`,
        ];
  }

  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .sort()
    .flatMap((key: string) =>
      differences(expected[key], actual[key], path ? `${path}.${key}` : key),
    );
};

/** The comparison's tables, as docs/comparison.md shows them. */
export const summary = (comparison: Comparison): string =>
  [
    `Measured on ${comparison.measured} with TypeScript ${comparison.typescript}.`,
    `### Adoption\n\n${adoptionTable(comparison)}`,
    `### Official examples accepted\n\n${markdownTable(comparison)}`,
    `### Invalid resources rejected\n\n${strictnessTable(comparison)}`,
    `### R4 by kind of change\n\n${kindTable(comparison, 'R4')}`,
    `### Clinical data (R4)\n\n${corpusTable(comparison)}`,
  ].join('\n\n');

export { MUTATIONS };
