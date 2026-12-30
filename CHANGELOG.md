# Changelog

Versions follow [semantic versioning](https://semver.org/); until 1.0 a release bumps the patch number, or the minor number when the output rules or the import paths change (see [CONTRIBUTING](CONTRIBUTING.md#versions-and-releases)).

## Unreleased

Changes to the types:

- R4, R4B and R5 have the base types `Resource` and `DomainResource`, as STU3 has: `import type { Resource, DomainResource } from 'health-types/R4'`. `Resource` has the fields every resource has (`resourceType`, `id`, `meta`, `implicitRules`, `language`) and `DomainResource` adds `text`, `contained`, `extension` and `modifierExtension`. Every resource is assignable to `Resource`, and an interface can extend either. Their `resourceType` is any string, so they do not narrow: `ResourceList` is still the union to switch on, and `contained` and Bundle entries are still typed with it. HL7's schema leaves the two out from R4 on; they are written from the structure definitions (D30 in `docs/decisions.md`). No existing type changes; R4 has 662 types, R4B 681 and R5 838.
- `health-types/<VERSION>/compat` resolves `Resource` and `DomainResource` too, so from R4 on the names of `@types/fhir` without a counterpart are `BackboneElement` and, where it has them, `DataType`, `CanonicalResource` and `MetadataResource`.

Security and tooling:

- Private vulnerability reporting is enabled on the repository, so the "Report a vulnerability" button `SECURITY.md` points to exists.
- Publishing waits for the maintainer's approval: the `release` environment has a required reviewer and accepts only `v*` tags. Rulesets stop a `v*` tag from being moved or deleted, and stop force-pushes to and deletion of `master`.
- Secret scanning with push protection, Dependabot alerts and Dependabot security updates are on. The default token of a workflow is read-only and cannot approve pull requests.
- `.github/dependabot.yml` proposes weekly updates to the pinned actions and to the development dependencies (minor and patch versions).
- Development dependencies in the lock file are updated past two advisories (`vite`, `semver`). Neither was in the published package, which has no dependencies.

## 0.2.0 (2026-12-25)

A minor version: the output rules and the layout of the published files change. Every import path of 0.1.7 still resolves.

Changes to the types:

- Each release has an entry point: `import type { Patient, Observation } from 'health-types/R4'`. It re-exports every type of the release and adds `ResourceType`, the name of every resource, and `ExtractResource<K>`, the resource with a given name. The per-type paths (`health-types/R4/Patient`) are unchanged.
- Each release has a second entry point for code written against `@types/fhir`: `health-types/R4/compat` exports every type under that package's name as well (`ClaimItemDetailSubDetail` for `Claim_SubDetail`, `FhirResource` for `ResourceList`, `SimpleQuantity` for `Quantity`), and `import type * as fhir4 from 'health-types/R4/compat'` replaces the `fhir4` namespace. Its base types `Resource`, `DomainResource` and `BackboneElement` have no counterpart from R4 on.
- References name the resources they may point at, from the specification's target profiles: `Observation.subject` is `Reference<'Patient' | 'Group' | 'Device' | 'Location'>` (546 references in STU3, 650 in R4, 638 in R4B, 728 in R5). A plain `Reference` is still accepted everywhere and a typed one is accepted as a plain `Reference`, so existing code compiles unchanged; assigning a reference that names other targets is now an error. The `reference` string is not checked.
- Each release is two declaration files: `generated/<VERSION>/datatypes.d.ts`, the types no resource owns (`HumanName`, `Extension`, `Timing_Repeat`; 54 of R4's 660), and `generated/<VERSION>/index.d.ts`, the rest, which re-exports the first. Each type's own file re-exports its name from the one that declares it. Every import path resolves as before, to the same types. The compiler reads three files where it read 660 for an R4 resource: over a program with no FHIR types, one file that uses `Patient` adds about 55 ms where 0.1.7 added about 115 ms (`@types/fhir` adds 46 ms; `docs/compile-cost.json`). A datatype imported by its own path (`health-types/R4/HumanName`) loads only the datatypes, 4,273 lines of R4's 42,715.
- R4 and R4B `Expression.language` and STU3 `Sequence.type` are `string`, no longer a union of the codes HL7's schema lists: their bindings are extensible (an example binding in STU3), so other codes such as `text/cql-identifier` are valid and were rejected. Code that relied on the narrower union, such as an exhaustive `switch`, now sees `string`.

`npm run compare:interop` measures whether each resource type can be passed to and from `@types/fhir` and `@medplum/fhirtypes` without a cast, and writes `docs/interop.json`. Every R4 resource of this package is assignable to its `@types/fhir` type; almost none the other way, because `contained` is a base `Resource` there.

`docs/comparison.md` has the result and a section on where this package is behind the more downloaded ones.

The same command also compiles calls to three FHIR client libraries (`fhirclient` 3.0.2, `fhir-kit-client` 2.0.3, `@medplum/core` 5.3.1) with each package's R4 types. `fhirclient` needs no cast with any of them; `fhir-kit-client` needs one with all three; `@medplum/core` needs one with every package but its own.

`SECURITY.md` says how to report a vulnerability, and `docs/security-and-continuity.md` is written for a security or procurement review: what the package contains, how releases are built and signed, how to check one, and what one maintainer means for a project that depends on it. Rebuilding the `v0.1.7` tag gives the tarball npm has, with the same checksum.

## 0.1.7 (2026-12-23)

The README is half as long: the comparison with other packages is a short "Which package?" section, and the tables, method and design differences moved to `docs/comparison.md`. The strictness tables show kinds of change, without percentages.

## 0.1.6 (2026-12-22)

The comparison also measures R4 clinical data from outside HL7's examples (US Core 8.0.1, International Patient Summary 2.0.1 and Synthea records, each pinned by checksum), and `npm run compare:cost` measures what each package costs the compiler (`docs/compile-cost.json`).

`docs/migrating-from-types-fhir.md` describes moving from `@types/fhir`, and `npm run compare:names` generates `docs/migrating-from-types-fhir.json`, the name of every `@types/fhir` type in this package.

A Comparison workflow re-runs `npm run compare` on GitHub every week and on changes to the generator or the harness. It publishes the tables it measured, attaches the result, and fails when a count or rate differs from `docs/comparison.json` (`npm run compare -- --check`).

## 0.1.5 (2026-12-22)

`npm run compare` type-checks HL7's official examples of DSTU2, STU3, R4, R4B and R5 against these types, `@types/fhir` and `@medplum/fhirtypes`, then checks how many deliberately invalid resources each rejects, and writes both to `docs/comparison.json` with each package's npm downloads; the README shows the tables. A release a package has no types for is marked as not covered and not measured.

The README links each difference from `@types/fhir` to the report filed with DefinitelyTyped.

The README also describes how these types differ from `@medplum/fhirtypes` 5.3.1.

## 0.1.4 (2026-12-22)

Changes to the types:

- STU3: `ResourceList` no longer lists the abstract `Resource` and `DomainResource` or `Parameters` twice, and `Parameters` now has a required `resourceType: 'Parameters'`. Before, narrowing the STU3 union on `resourceType` did not compile and a `Parameters` literal with its `resourceType` was rejected; HL7's STU3 schema has both faults. STU3 code that built a `Parameters` without `resourceType` now has to add it.
- `Bundle` and `Bundle_Entry` take an optional type parameter for the entries' resource type: `Bundle<Patient>` types `entry[].resource` as `Patient`. Plain `Bundle` still allows every resource, so existing code is unaffected.
- `Composition.confidentiality` is now the union `'U' | 'L' | 'M' | 'N' | 'R' | 'V'` in STU3 and R4: the generator also reads HL7's v3 terminology (`v3-codesystems.json`), which those two archives ship. Data fetched earlier needs `npm run fetch -- --version STU3 R4 --force` to pick the file up.

Documentation: the README has a section describing how these types differ from `@types/fhir` 0.0.44, for people and coding agents choosing a package, and no longer says a resource import loads only the files it uses: it loads its whole release. The release steps in CONTRIBUTING describe publishing from the version tag, and `AGENTS.md` requires a changelog entry with every change.

Tooling: forged zip headers can no longer bypass the size limit on unzipped archives. Tests have a 30-second timeout instead of Vitest's 5 seconds, because a test that runs the TypeScript compiler timed out on a slow CI runner.

## 0.1.3 (2026-12-03)

Hardening of the download and release tooling: size limits on downloads and unzipped archives, actions pinned to commit SHAs, installs without dependency scripts, and a development dependency updated for a security advisory. The generator is unchanged.

## 0.1.2 (2026-11-01)

Publishing to npm and the GitHub release now happen from `.github/workflows/release.yml` when a version tag is pushed. The package contents are the same as 0.1.1.

## 0.1.1 (2026-11-01)

First release on npm (`npm install --save-dev health-types`). The contents are the same as 0.1.0; only the package metadata changed.

## 0.1.0 (2026-11-01)

First release.

- Type declarations for HL7 FHIR STU3 (490 types), R4 (660), R4B (679) and R5 (836), one file per type, imported as `health-types/<VERSION>/<Type>`.
- Required fields from the schema and from the specification's minimum cardinality; union types for required code bindings with at most 400 codes; property sets aligned with the specification's structure definitions; `_name` primitive extensions.
- HL7's official examples type-check against the types: STU3 89.5%, R4 93.1%, R4B 99.2%, R5 99.9%. No rejection is caused by the generator.
- Distributed as a GitHub release tarball; not yet published to npm.
