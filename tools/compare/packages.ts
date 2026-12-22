/**
 * The packages and FHIR releases the comparison covers. The versions are
 * pinned: a result is a statement about exactly these versions.
 */
export const RELEASES = ['DSTU2', 'STU3', 'R4', 'R4B', 'R5'] as const;

export type Release = (typeof RELEASES)[number];

export interface ComparedPackage {
  name: string;
  /** npm version to install; `workspace` builds this repository's types. */
  version: string;
  /**
   * Module specifier that exports a resource type of each supported release.
   * A release that is missing here is not supported by the package.
   */
  modules: Partial<Record<Release, (resourceType: string) => string>>;
}

const perType =
  (release: Release) =>
  (resourceType: string): string =>
    `health-types/${release}/${resourceType}`;

const fixed = (specifier: string) => (): string => specifier;

export const PACKAGES: ComparedPackage[] = [
  {
    name: 'health-types',
    version: 'workspace',
    modules: {
      STU3: perType('STU3'),
      R4: perType('R4'),
      R4B: perType('R4B'),
      R5: perType('R5'),
    },
  },
  {
    name: '@types/fhir',
    version: '0.0.44',
    modules: {
      DSTU2: fixed('fhir/r2'),
      STU3: fixed('fhir/r3'),
      R4: fixed('fhir/r4'),
      R4B: fixed('fhir/r4b'),
      R5: fixed('fhir/r5'),
    },
  },
  {
    name: '@medplum/fhirtypes',
    version: '5.3.1',
    modules: { R4: fixed('@medplum/fhirtypes') },
  },
];

/** The compiler every package is checked with; `@medplum/fhirtypes` needs 5.0 or newer. */
export const TYPESCRIPT_VERSION = '5.9.3';
