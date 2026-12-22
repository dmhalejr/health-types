import { Mutation, MUTATION_NAMES, MUTATIONS } from './mutations';
import { ComparedPackage, Release, RELEASES } from './packages';

/** Releases this repository has HL7's definitions for; mutations are derived from them. */
export const STRICTNESS_RELEASES = ['STU3', 'R4', 'R4B', 'R5'] as const;

export type StrictnessRelease = (typeof STRICTNESS_RELEASES)[number];

/** How one package did on one release's official examples. */
export interface ReleaseResult {
  /** False when the package has no types for the release; it then passes none. */
  supported: boolean;
  examples: number;
  passed: number;
  failed: number;
  /** Percentage with one decimal; 0 for an unsupported release. */
  passRate: number;
  /** Rejected examples per reason. One example can count under several, so these can add up to more than `failed`. */
  rejections: Record<string, number>;
}

/** How many deliberately invalid resources a package's types reject. */
export interface StrictnessResult {
  supported: boolean;
  mutants: number;
  rejected: number;
  /** Percentage with one decimal; 0 for an unsupported release. */
  rejectionRate: number;
  byMutation: Partial<Record<Mutation, { mutants: number; rejected: number }>>;
}

export interface PackageReport {
  name: string;
  version: string;
  /** `workspace`: built from this repository at the time of the run; `npm`: the published package. */
  source: 'workspace' | 'npm';
  releases: Record<Release, ReleaseResult>;
  strictness: Record<StrictnessRelease, StrictnessResult>;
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
  packages: PackageReport[];
}

export const METHOD = [
  "Examples accepted: every JSON file in HL7's official examples download for a release that parses and has a resourceType is one example.",
  'Each example is written as an object literal typed as its resource type, imported from the package, and compiled with strict TypeScript.',
  'An example passes when the compiler reports no error for it. A resource type the package does not export is an error.',
  'Invalid resources rejected: from the examples every package with types for the release accepts, the first two of each resource type are taken. Each is changed in up to seven ways that break a rule of the specification (see "mutations"), and each changed copy is compiled the same way. A copy is rejected when the compiler reports an error.',
  'A release the package has no types for is not compiled: it accepts 0 of the examples and rejects 0 of the invalid resources, and is marked "supported": false.',
];

export const HOW_TO_READ = [
  'Do not average or add the rates across releases: "supported": false says the package does not cover the release, not that its types are poor.',
  'Examples accepted alone rewards loose types: a type that accepts anything scores 100%. Read it together with invalid resources rejected.',
  'A rejected example is not always a defect of the types. "missing-required" examples omit a field the specification requires, and the same examples are rejected by every package.',
  '"excess-property" does not mean the package lacks the property. See "rejectionReasons".',
  'Both measures use object literals. TypeScript does not apply the excess-property check to data that is parsed at run time and cast, so differences of that kind show there as missing narrowing, not as errors.',
  'The official examples are mostly conformance resources (ValueSet, StructureDefinition, CodeSystem), not clinical records; see "exampleMix".',
  'The numbers hold for the listed versions only. The "workspace" package is this repository as built at the time of the run, which can be ahead of the published version of the same number.',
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

/** The result of a release the package has no types for. */
export const unsupported = (examples: number): ReleaseResult => ({
  supported: false,
  examples,
  passed: 0,
  failed: examples,
  passRate: 0,
  rejections: {},
});

export const supported = (
  examples: number,
  failed: number,
  rejections: Record<string, number>,
): ReleaseResult => ({
  supported: true,
  examples,
  passed: examples - failed,
  failed,
  passRate: percent(examples - failed, examples),
  rejections,
});

export const unsupportedStrictness = (mutants: number): StrictnessResult => ({
  supported: false,
  mutants,
  rejected: 0,
  rejectionRate: 0,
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

  return {
    supported: true,
    mutants: outcomes.length,
    rejected,
    rejectionRate: percent(rejected, outcomes.length),
    byMutation,
  };
};

export const packageReport = (
  { name, version }: ComparedPackage,
  resolvedVersion: string,
  releases: Record<Release, ReleaseResult>,
  strict: Record<StrictnessRelease, StrictnessResult>,
): PackageReport => ({
  name,
  version: resolvedVersion,
  source: version === 'workspace' ? 'workspace' : 'npm',
  releases,
  strictness: strict,
});

/** An unsupported release keeps its 0 and says why, so it is not read as a failed check. */
const cell = (has: boolean, rate: number): string =>
  has ? `${rate.toFixed(1)}%` : '0.0% (no types)';

const row = (report: PackageReport, cells: string[]): string =>
  `| \`${report.name}\` ${report.version} | ${cells.join(' | ')} |`;

const header = (columns: string[]): string[] => [
  `| Package | ${columns.join(' | ')} |`,
  `|---|${columns.map(() => '---').join('|')}|`,
];

/**
 * The README table of examples accepted: one row per package, one column per
 * release. There is no combined figure: it would mostly measure how many
 * releases a package covers.
 */
export const markdownTable = ({ packages, examples }: Comparison): string =>
  [
    ...header(
      RELEASES.map((release: Release) => `${release} (${examples[release]})`),
    ),
    ...packages.map((report: PackageReport) =>
      row(
        report,
        RELEASES.map((release: Release) =>
          cell(
            report.releases[release].supported,
            report.releases[release].passRate,
          ),
        ),
      ),
    ),
  ].join('\n');

/** The README table of invalid resources rejected. */
export const strictnessTable = ({ packages }: Comparison): string =>
  [
    ...header(
      STRICTNESS_RELEASES.map(
        (release: StrictnessRelease) =>
          `${release} (${packages[0].strictness[release].mutants})`,
      ),
    ),
    ...packages.map((report: PackageReport) =>
      row(
        report,
        STRICTNESS_RELEASES.map((release: StrictnessRelease) =>
          cell(
            report.strictness[release].supported,
            report.strictness[release].rejectionRate,
          ),
        ),
      ),
    ),
  ].join('\n');

export { MUTATIONS };
