# How health-types compares with other FHIR type packages

The detail behind the short comparison in the [README](../README.md#which-package): what was measured and how, and the design differences from [`@types/fhir`](https://www.npmjs.com/package/@types/fhir) and [`@medplum/fhirtypes`](https://www.npmjs.com/package/@medplum/fhirtypes). The numbers are in [comparison.json](comparison.json) and [compile-cost.json](compile-cost.json), and `npm run compare` reproduces them.

## Measured

Adoption first, then two measures (official examples accepted, invalid resources rejected), the same two on clinical data, and compile cost, for this package and the two most downloaded FHIR type packages on npm; other packages exist (for example `@ahryman40k/ts-fhir-types`) and were not measured. Measured on 2026-12-22 with TypeScript 5.9.3. Both use object literals typed as their resource type and compiled with strict TypeScript. This is our own measurement of our own package, so the harness and the data are in the repository to be checked, and a public workflow repeats it.

First, how widely each package is used, from npm on 2026-12-22. This is the largest difference between them, and the figures move from week to week.

| Package | Weekly downloads | First published |
|---|---|---|
| `health-types` | 27 | 2026-11-01 |
| `@types/fhir` | 715,115 | 2016-05-17 |
| `@medplum/fhirtypes` | 493,815 | 2021-12-19 |

**Official examples accepted.** The share of HL7's official examples that compile, per FHIR release (number of examples in brackets). "n/a (no types)" means the package does not cover the release, so nothing was measured: `health-types` does not cover DSTU2, and `@medplum/fhirtypes` is R4 only by design.

| Package | DSTU2 (2677) | STU3 (1664) | R4 (2911) | R4B (3022) | R5 (2824) |
|---|---|---|---|---|---|
| `health-types` 0.1.7 | n/a (no types) | 89.5% | 93.1% | 99.2% | 99.9% |
| `@types/fhir` 0.0.44 | 78.6% | 89.5% | 87.0% | 89.0% | 85.0% |
| `@medplum/fhirtypes` 5.3.1 | n/a (no types) | n/a (no types) | 90.7% | n/a (no types) | n/a (no types) |

**Invalid resources rejected.** Valid examples changed in up to nine ways that each break a rule of the specification, and the number of those kinds of which the types reject every instance (number of invalid resources tried in brackets). Without this, the first table would reward loose types: a type that accepts anything accepts every example. The STU3 column rests on 16 resources of conformance types only.

| Package | STU3 (112) | R4 (1421) | R4B (1467) | R5 (1624) |
|---|---|---|---|---|
| `health-types` 0.1.7 | 7 of 8 kinds | 6 of 9 kinds | 6 of 9 kinds | 6 of 9 kinds |
| `@types/fhir` 0.0.44 | 5 of 8 kinds | 5 of 9 kinds | 5 of 9 kinds | 5 of 9 kinds |
| `@medplum/fhirtypes` 5.3.1 | n/a (no types) | 6 of 9 kinds | n/a (no types) | n/a (no types) |

R4, the release all three cover, by kind of change (rejected of tried):

| Change | `health-types` 0.1.7 | `@types/fhir` 0.0.44 | `@medplum/fhirtypes` 5.3.1 |
|---|---|---|---|
| `unknown-property` | 215 of 215 | 215 of 215 | 215 of 215 |
| `wrong-primitive-type` | 215 of 215 | 215 of 215 | 215 of 215 |
| `missing-required` | 179 of 179 | 179 of 179 | 179 of 179 |
| `invalid-code` | 166 of 168 | 166 of 168 | 166 of 168 |
| `array-as-object` | 187 of 187 | 187 of 187 | 187 of 187 |
| `two-choice-values` | 0 of 19 | 0 of 19 | 0 of 19 |
| `missing-required-choice` | 0 of 16 | 0 of 16 | 0 of 16 |
| `unknown-contained-resource` | 211 of 211 | 0 of 211 | 211 of 211 |
| `unknown-property-in-contained` | 211 of 211 | 211 of 211 | 211 of 211 |

**Clinical data.** HL7's examples are mostly conformance resources, so the same two measures were taken on R4 clinical data from elsewhere: the examples of two implementation guides, and resources from 15 synthetic patient records (number of resources in brackets).

| Package | US Core 8.0.1 (228) | International Patient Summary 2.0.1 (44) | Synthea sample data, November 2021 (326) |
|---|---|---|---|
| `health-types` 0.1.7 | 228 of 228 accepted; 7 of 9 kinds rejected | 44 of 44 accepted; 7 of 9 kinds rejected | 326 of 326 accepted; 7 of 9 kinds rejected |
| `@types/fhir` 0.0.44 | 221 of 228 accepted; 6 of 9 kinds rejected | 39 of 44 accepted; 6 of 9 kinds rejected | 306 of 326 accepted; 6 of 9 kinds rejected |
| `@medplum/fhirtypes` 5.3.1 | 226 of 228 accepted; 7 of 9 kinds rejected | 33 of 44 accepted; 7 of 9 kinds rejected | 326 of 326 accepted; 7 of 9 kinds rejected |

**Compile cost.** What it costs the compiler to check the same R4 code against each package: one file that uses `Patient`, and 224 US Core examples as 224 files. The first row is the same files with no FHIR types, which every other row includes. Median of five runs with the fastest and slowest, on one machine (Apple M4), measured 2026-12-25 with this repository as built that day: compare the rows with each other, not with your own machine.

| Package | `one-resource` | `us-core-examples` | Loaded |
|---|---|---|---|
| No FHIR types | 157 ms (154–161), 64 MB | 270 ms (268–274), 106 MB | |
| `health-types` | 212 ms (209–218), 89 MB | 364 ms (363–367), 118 MB | 3 file(s), 42,719 lines |
| `@types/fhir` | 203 ms (202–207), 85 MB | 360 ms (356–363), 115 MB | 1 file(s), 35,029 lines |
| `@medplum/fhirtypes` | 254 ms (253–258), 89 MB | 401 ms (398–412), 119 MB | 220 file(s), 79,791 lines |

How to read them:

- **On R4 the three packages differ in one kind.** `@types/fhir` types `contained` as a base `Resource`, so a contained resource with an unknown `resourceType` is accepted. `@medplum/fhirtypes` and this package reject the same invalid resources. On STU3, `@types/fhir` also accepts the invalid codes (0 of 16).
- **The kinds were chosen by this package's authors.** Five of the nine are rejected by all three packages, two by none, and none tests something another package is stricter about, such as the currency codes `@medplum/fhirtypes` lists. `unknown-property-in-contained` is rejected by `@types/fhir` because it rejects every property of a contained literal beyond the base ones, valid ones included. Suggestions for more kinds are welcome.
- **No package catches the two choice rules.** Two `value[x]` variants at once and a missing required choice are accepted by all three, including this one (see [Limitations](../README.md#limitations)). Two of the 168 invalid codes are also accepted by all three.
- **The same typing explains the examples gap to `@types/fhir`.** Of its 294 R4 examples rejected for an undeclared property, 293 have that property inside a contained resource or a Bundle entry, which a plain `Bundle` also types as a base `Resource`. The same holds for all 32 clinical resources it rejects. It is not missing those properties on the real types, and `Bundle<FhirResource>` narrows entries. Data parsed at run time and cast is not checked this way at all.
- **Where `@medplum/fhirtypes` differs.** Its rejected clinical resources (13) and 61 of its rejected R4 examples use primitive extensions (`_birthDate`), which it leaves out by design. Both packages type references by target; it names the target types (`Reference<Patient>`), this package their names (`Reference<'Patient'>`).
- **Why 7 of 9 kinds on the clinical data and 6 of 9 on the R4 examples.** The two invalid codes that every package accepts do not occur in the smaller sets.
- **The clinical data is small and R4 only.** 598 resources. The implementation guide examples are written by hand to be valid, and the Synthea records are generated from one template per resource type, so the 326 resources are closer to 20 shapes. None of it comes from a production system. The 20 Synthea resources `@types/fhir` rejects are all `ExplanationOfBenefit`, the only type there with a contained resource.
- **Compile cost is close to `@types/fhir`.** Over the row with no FHIR types, this package adds about 55 ms for a single file, against 46 ms for `@types/fhir` and 97 ms for `@medplum/fhirtypes`; for the 224 files it adds about 94 ms, against 90 and 131. Version 0.1.7, with one file per type (660 for R4), added about 115 and 145 ms on the same machine; each release is now two files, the datatypes and the resources ([D29](decisions.md)). A resource loads both; a datatype imported by its own path loads only the datatypes (4,273 of R4's 42,715 lines), which is not in the table. Both scenarios are object literals; code that narrows or passes around `ResourceList`, large Bundles and editor responsiveness are not measured.
- **A rejected example is not always a fault of the types.** 198 R4 examples and 174 STU3 examples omit a field the specification requires, and are rejected by every package.
- **The official examples are mostly conformance resources.** In R4, 63% are `ValueSet`, `StructureDefinition` or `CodeSystem`. HL7's STU3 download has no clinical resources at all (10 resource types), so the STU3 columns say little about `Patient` or `Observation`.
- **What is not measured.** Data parsed at run time, nested elements (every change is at the top level or in an added contained resource), and data from production systems. How the types work with libraries written against `@types/fhir` is measured [below](#passing-resources-between-packages).
- **Checked in public.** The [Comparison workflow](https://github.com/dmhalejr/health-types/actions/workflows/compare.yml) re-runs the measurement on GitHub's machines. It is scheduled weekly and runs on every change to what it measures; its first runs were on 2026-12-22. Each run shows the tables it measured, attaches the full result, and fails if any count or rate differs from the committed data. Compile cost is not part of that check, because times differ between machines.
- **Reproduce it.** The harness is in [tools/compare](../tools/compare); in a clone, `npm run fetch -- --version all` then `npm run compare` (and `npm run compare:cost`). The other packages are pinned in [packages.ts](../tools/compare/packages.ts) and the clinical data by checksum in [corpora.ts](../tools/compare/corpora.ts); the numbers hold for those versions only. The `health-types` row is this repository as built at the time of the run.
- **The data.** [docs/comparison.json](comparison.json) has the counts, each package's rejections by reason and by kind of change, a glossary of both, the mix of examples, and the method. [docs/compile-cost.json](compile-cost.json) has the compile cost.

## Passing resources between packages

A library typed against another package gives and takes that package's types. For every resource of a release, a function that takes one package's type and returns it as the other's was compiled, once in each direction (`npm run compare:interop`, [interop.json](interop.json), measured 2026-12-25 with the versions above and this repository as built that day). This is about values that already have a type, not object literals.

| Package | Release | Resources in both | Ours where theirs is expected | Theirs where ours is expected |
|---|---|---|---|---|
| `@types/fhir` | STU3 | 117 | 117 of 117 | 0 of 117 |
| `@types/fhir` | R4 | 146 | 146 of 146 | 1 of 146 |
| `@types/fhir` | R4B | 141 | 141 of 141 | 1 of 141 |
| `@types/fhir` | R5 | 158 | 154 of 158 | 1 of 158 |
| `@medplum/fhirtypes` | R4 | 146 | 0 of 146 | 0 of 146 |

- **To `@types/fhir`: no cast.** A resource built with this package can be handed to a library written against `@types/fhir`. The four R5 exceptions are the out-of-date lists of resource names there (see below).
- **From `@types/fhir`: a cast.** Their `contained` is a base `Resource`, which is not a member of `ResourceList`; in STU3 their coded fields are also `string`. The one resource that converts is `Binary`, which has no `contained`.
- **`@medplum/fhirtypes`: a cast both ways.** Their `Reference.type` is a union of resource names where the specification has a URI, and they have `string` where a required binding gives a union here (`DataRequirement.type`).

**With client libraries.** The table above compares types with types. A client library is the place this matters in practice, so the same R4 calls were compiled against three of them, typed once with each package's `Patient` and `Bundle` (the same run; the libraries are pinned in [clients.ts](../tools/compare/clients.ts)). "cast" means the line does not compile as written.

| Library | Call | `health-types` | `@types/fhir` | `@medplum/fhirtypes` |
|---|---|---|---|---|
| `fhirclient` 3.0.2 | Read a resource: `client.request<Patient>(url)` | no cast | no cast | no cast |
| `fhirclient` 3.0.2 | Read the patient in context: `client.patient.read()` | no cast | no cast | no cast |
| `fhirclient` 3.0.2 | Search: `client.request<Bundle<Patient>>(url)` | no cast | no cast | no cast |
| `fhirclient` 3.0.2 | Create: `client.create(patient)` | no cast | no cast | no cast |
| `fhir-kit-client` 2.0.3 | Read a resource: `client.read({ resourceType, id })` | cast | cast | cast |
| `fhir-kit-client` 2.0.3 | Create: `client.create({ resourceType, body: patient })` | cast | cast | cast |
| `@medplum/core` 5.3.1 | Read a resource: `medplum.readResource('Patient', id)` | cast | cast | no cast |
| `@medplum/core` 5.3.1 | Create: `medplum.createResource(patient)` | cast | cast | no cast |

- **The two general clients have their own resource types, not a type package's.** `fhirclient` takes the type as a parameter and otherwise uses a loose resource of its own, so any package works. `fhir-kit-client` takes and returns a `Record<string, unknown>` with a `resourceType`, which no interface is assignable to: every package needs `as Patient` on what it returns (`as unknown as Bundle<Patient>` for a search) and a spread (`{ ...patient }`) on what it is given.
- **`@medplum/core` is typed against `@medplum/fhirtypes`.** With any other package, `@types/fhir` included, each call needs a cast. On Medplum, use its types.
- **Three libraries, two resources, eight calls.** It does not cover component libraries, servers, or libraries that expose `fhir4.` types in their own signatures; for those the first table applies, and a resource of this package goes in without a cast.

## Where this package is behind

What the more downloaded packages have that this one does not, from a review on 2026-12-23. Downloads are npm's for 16 to 22 December 2026.

| | Weekly downloads | What it is |
|---|---|---|
| `@types/fhir` | 684,505 | Types, DSTU2 to R5 |
| `@medplum/fhirtypes` | 488,156 | Types, R4, for the Medplum platform |
| `@ahryman40k/ts-fhir-types` | 32,002 | R4 types with `io-ts` validators; last published 2022 |
| `@smile-cdr/fhirts` | 10,637 | Types, DSTU2 to R5, generated by HAPI FHIR |
| `@solarahealth/fhir-r4` | 3,447 | R4 `zod` schemas and the types inferred from them |
| `health-types` | 301 | A week with four releases; the week before had 27 |

- **Other packages depend on them.** npm lists 93 packages that depend on `@types/fhir` and 22 on `@medplum/fhirtypes`; `fhirclient` (83,936 a week) installs `@types/fhir` for everyone who installs it. Nothing depends on this package. Most downloads of a types package come this way, and no change to the types alone moves that.
- **It is hard to find.** On npm's search, `health-types` is not in the first 250 results for "fhir types" or "fhir typescript", and is 87th for "fhir r4 types". The name has no "fhir" in it, by decision (D5, HL7's trademark policy).
- **It is not a drop-in replacement.** 474 of 660 R4 type names differ from `@types/fhir`, there are no ambient `fhir4.` namespaces, and values from a library typed against `@types/fhir` need a cast (above). The `compat` entry point (below) removes the first and replaces the second with one import per file.
- **A base `Resource` type.** `@types/fhir` has `Resource` and `DomainResource` in every release, for code that handles any resource by its common fields. Here that is the union `ResourceList`, which is slower to check and reads differently.
- **A union per choice element.** `@medplum/fhirtypes` exports types such as `ObservationValue`.
- **DSTU2.** `@types/fhir` and `@smile-cdr/fhirts` cover it.
- **Run-time validation.** Two of the packages above ship validators with their types. This package is types only, by decision (D9).
- **Track record.** Version 0.1, seven weeks old, one maintainer. [security-and-continuity.md](security-and-continuity.md) describes what limits the consequences: no code and no dependencies, signed and reproducible releases, and a measured way back to `@types/fhir`.

Closed by the same review, not yet released: one import for several types (`health-types/R4`), `ResourceType` and `ExtractResource<K>`, three fields that were stricter than the specification, `health-types/R4/compat`, which has every type under the name `@types/fhir` gives it, typed references, and compile cost, which was the highest of the three measured and is now within a few milliseconds of `@types/fhir` (D25 to D29 in [decisions.md](decisions.md)).

## Differences from @types/fhir

[`@types/fhir`](https://www.npmjs.com/package/@types/fhir) from DefinitelyTyped is the established FHIR types package, maintained by volunteers and used far more widely than this one. Both are generated from HL7's definitions and agree on most things, including which fields are required. This section describes where they differ, for anyone deciding which fits a project. It reflects `@types/fhir` 0.0.44 as measured on 2026-12-22 and will go out of date as either package changes.

**In short.** `health-types` aims to accept exactly what the FHIR specification accepts, for STU3, R4, R4B and R5. `@types/fhir` also covers DSTU2 and offers base `Resource` and `DomainResource` interfaces in every release. Either is a reasonable choice.

Differences in design:

| | health-types | @types/fhir 0.0.44 |
|---|---|---|
| Releases | STU3, R4, R4B, R5 | DSTU2, STU3, R4, R4B, R5 |
| `contained` and the entries of a plain `Bundle` | The union of every resource, so `resourceType` narrows and an unknown one is an error | A base `Resource` with `resourceType: string`, which is more permissive; `Bundle<FhirResource>` gives narrowing |
| `Bundle<Patient>` | Yes | Yes |
| Base `Resource` and `DomainResource` interfaces | STU3 only; `ResourceList` otherwise | All releases |
| Optional properties | `name?: T` | `name?: T \| undefined`, which also allows an explicit `undefined` under `exactOptionalPropertyTypes` |
| STU3 coded fields with a required binding | Unions of their codes | `string` |
| Layout | Two files per release (datatypes, resources), reached through a path per type (`health-types/R4/Patient`) or the release's entry point (`health-types/R4`); a project loads the release it imports, and only its datatypes if that is all it imports | One file per release; all are loaded where `@types` packages are included automatically |

Places where the two disagreed about the specification when measured. These are the kind of thing generated types get wrong on either side, each has been reported to DefinitelyTyped, and they may since have been fixed:

- R5 `SearchParameter.base` and `target`, `OperationDefinition.resource` and `GraphDefinition.node.type` did not list current resource names such as `Patient` in `@types/fhir`. ([reported](https://github.com/DefinitelyTyped/DefinitelyTyped/discussions/76330))
- R5 `DeviceMetric.color` was a union of colour names in `@types/fhir`; the value set also allows RGB codes, so it is `string` here. ([reported](https://github.com/DefinitelyTyped/DefinitelyTyped/discussions/76331))
- About 60 repeating STU3 references, such as `AdverseEvent.subjectMedicalHistory`, also accepted a single object in `@types/fhir`. ([reported](https://github.com/DefinitelyTyped/DefinitelyTyped/discussions/76332))
- `_name` arrays did not accept the `null` placeholders FHIR JSON uses (`_given: [null, {…}]`) in `@types/fhir`. ([reported](https://github.com/DefinitelyTyped/DefinitelyTyped/discussions/76333))
- `@types/fhir` had `_id` on elements in R4, R4B and R5, where `id` cannot carry extensions. ([reported](https://github.com/DefinitelyTyped/DefinitelyTyped/discussions/76334))

HL7's official examples, type-checked as literals of their resource type, passed at 93.1% (R4), 99.2% (R4B) and 99.9% (R5) here and at 87.0%, 89.0% and 85.0% with `@types/fhir`. Most of that gap is the second row of the table: a literal placed where a base `Resource` is expected may not have the properties of its real type. Data parsed at run time is not checked that way.

What the first row and two of the list items look like in use:

```ts
import type { Bundle } from 'health-types/R4/Bundle';
import type { Patient } from 'health-types/R4/Patient';
import type { SearchParameter } from 'health-types/R5/SearchParameter';

// Entries narrow on `resourceType` without a cast.
export const firstBirthDate = (bundle: Bundle): string | undefined => {
  const resource = bundle.entry?.[0]?.resource;

  return resource?.resourceType === 'Patient' ? resource.birthDate : undefined;
};

export const unknownResource: Bundle = {
  resourceType: 'Bundle',
  type: 'collection',
  // @ts-expect-error 'NotAThing' is not a FHIR resource
  entry: [{ resource: { resourceType: 'NotAThing' } }],
};

// A placeholder beside a value that has no extension is valid FHIR JSON.
export const withPlaceholder: Patient = {
  resourceType: 'Patient',
  name: [{ given: ['Peter', 'James'], _given: [null, { id: 'a' }] }],
};

// R5 resource names.
export const byPatient: Pick<SearchParameter, 'base'> = { base: ['Patient'] };
```

### Moving from @types/fhir

Resources and datatypes have the same names in both packages. Nested types do not: `@types/fhir` spells out the whole path (`ClaimItemDetailSubDetail`), and this package uses the resource and the last step (`Claim_SubDetail`), so no rule of spelling converts one to the other. [docs/migrating-from-types-fhir.md](migrating-from-types-fhir.md) explains the differences, and [docs/migrating-from-types-fhir.json](migrating-from-types-fhir.json) lists every pair for each release: in R4, 186 names are the same, 474 differ, and 5 have no counterpart.

## Differences from @medplum/fhirtypes

[`@medplum/fhirtypes`](https://www.npmjs.com/package/@medplum/fhirtypes) is the second most downloaded FHIR types package and is actively maintained. It is built for the [Medplum](https://www.medplum.com/) platform, and several of the differences below follow from that purpose. This reflects version 5.3.1 as measured on 2026-12-22 with the same method as above, and will go out of date as either package changes.

**In short.** If you build on Medplum, use `@medplum/fhirtypes`: it describes what that server stores. If you exchange FHIR JSON with other systems, or need STU3, R4B or R5, `health-types` follows the published specification more closely.

| | health-types | @medplum/fhirtypes 5.3.1 |
|---|---|---|
| Releases | STU3, R4, R4B, R5 | R4 |
| Minimum TypeScript | 4.9 | 5.0 (the index uses `export type *`) |
| Reference targets | `Reference<'Patient' \| 'Group'>`: the names of the allowed targets; a plain `Reference` is accepted everywhere | `Reference<Patient \| Group>`: the target types; a plain `Reference` is not accepted where targets are named |
| `Bundle<Patient>` | Yes | Yes |
| Helper types | `ResourceList`, `ResourceType`, `ExtractResource<K>` | `Resource`, `ResourceType`, `ExtractResource<K>`, and a union per choice element such as `ObservationValue` |
| Primitive extensions (`_birthDate`, `_family`, …) | Modelled on every primitive | Not modelled; a literal that uses one is an error |
| Resource union | The 146 resources of R4 | Those plus 25 Medplum resources such as `Bot` and `AccessPolicy` |
| `Meta` and `Reference` | As in the specification | Medplum fields added: `meta.project`, `meta.author`, `meta.account`, `Reference.resource` and others |
| `Reference.type` | `string` (a URI with an extensible binding) | A union of resource names |
| `Money.currency` | `string` | A union of ISO 4217 codes |
| Official R4 examples that type-check as literals of their resource type | 93.1% | 90.7% |

A few R4 definitions in `@medplum/fhirtypes` differ from R4 4.0.1, in most cases because they carry elements from later FHIR releases:

- `DetectedIssue.status` allows `mitigated` and not `registered`, `amended`, `corrected`, `cancelled` or `unknown`.
- `EvidenceVariable.characteristic` has a different set of properties (for example no `definitionDataRequirement`) and is optional, where R4 requires it.
- `ResearchStudy`, `DeviceDefinition`, `HealthcareService` and `ObservationDefinition` have additional properties.
- Lists of resource names, such as `SearchParameter.base`, include the Medplum resources and leave out `Resource` and `DomainResource`.

Required fields otherwise agree: the one above is the only difference found. Most of the gap in the examples comes from primitive extensions.
