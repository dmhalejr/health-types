# Changelog

Versions follow [semantic versioning](https://semver.org/); until 1.0 every release bumps the patch number (see [CONTRIBUTING](CONTRIBUTING.md#versions-and-releases)).

## Unreleased

Tests have a 30-second timeout instead of Vitest's 5 seconds: a test that runs the TypeScript compiler timed out on a slow CI runner.

The README has a section describing how these types differ from `@types/fhir` 0.0.44, for people and coding agents choosing a package.

`Bundle` and `Bundle_Entry` take an optional type parameter for the entries' resource type: `Bundle<Patient>` types `entry[].resource` as `Patient`. Plain `Bundle` still allows every resource, so existing code is unaffected.

STU3: `ResourceList` no longer lists the abstract `Resource` and `DomainResource` or `Parameters` twice, and `Parameters` now has `resourceType: 'Parameters'`. Before, narrowing the STU3 union on `resourceType` did not compile and a `Parameters` literal with its `resourceType` was rejected; HL7's STU3 schema has both faults. `Composition.confidentiality` is now the union `'U' | 'L' | 'M' | 'N' | 'R' | 'V'` in STU3 and R4: the generator also reads HL7's v3 terminology (`v3-codesystems.json`), which those two archives ship. Data fetched earlier needs `npm run fetch -- --version STU3 R4 --force` to pick the file up. The README no longer says a resource import loads only the files it uses: it loads its whole release.

Forged zip headers can no longer bypass the size limit on unzipped archives. The release steps in CONTRIBUTING now describe publishing from the version tag. `AGENTS.md` now requires a changelog entry with every such change.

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
