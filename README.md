# health-types

TypeScript types for the HL7® FHIR® standard, generated from HL7's own definitions. Four releases: **STU3**, **R4**, **R4B** and **R5**.

- **Types only.** No runtime code, no dependencies; install it as a dev dependency.
- **One file per type**, imported by name, and one release at a time: importing from `R4` never loads STU3, R4B or R5. A datatype such as `HumanName` loads only the few files it needs; any resource loads its whole release, because `contained` can hold every other resource.
- **Documented.** Every property carries the description from the specification as JSDoc.
- **Faithful to the specification, not just to its JSON Schema.** Required fields, coded values and the set of properties come from the structure definitions and value sets that HL7 publishes next to the schema (see [What the types say](#what-the-types-say)).
- **Measured.** How these types and other FHIR type packages do on HL7's official examples, and on invalid resources, is in [docs/comparison.json](https://github.com/dmhalejr/health-types/blob/master/docs/comparison.json), with a [summary below](#measured-against-other-packages); `npm run compare` reproduces it.

```ts
import type { Observation } from 'health-types/R4/Observation';

const heartRate: Observation = {
  resourceType: 'Observation',
  status: 'final', // required by the specification
  code: { text: 'Heart rate' }, // required by the specification
  subject: { reference: 'Patient/example' },
  valueQuantity: { value: 72, unit: 'beats/minute' },
};
```

## Install

```bash
npm install --save-dev health-types
```

TypeScript 4.9 or newer. The published files are checked with TypeScript 4.9 and 5.9 (resolution modes `node10`, `node16`, `nodenext` and `bundler`) and with TypeScript 7.0 (`node16`, `nodenext`, `bundler`; version 7 no longer has `node10`).

## Use

The import path is `health-types/<VERSION>/<TypeName>`:

| Folder | FHIR release | Types |
|---|---|---|
| `health-types/STU3/…` | 3.0.2 | 490 |
| `health-types/R4/…` | 4.0.1 | 660 |
| `health-types/R4B/…` | 4.3.0 | 679 |
| `health-types/R5/…` | 5.0.0 | 836 |

**Always use `import type`.** The package contains declarations only; a plain `import { Patient } …` has nothing to load at run time and fails in bundlers that do not erase it. TypeScript's `verbatimModuleSyntax` and `isolatedModules` options catch it for you.

```ts
import type { Patient } from 'health-types/R4/Patient';
import type { Patient as PatientR5 } from 'health-types/R5/Patient';

const patient: Patient = {
  resourceType: 'Patient',
  name: [{ family: 'Chalmers', given: ['Peter', 'James'] }],
  gender: 'male',
  birthDate: '1974-12-25',
};

// The same name exists in every release; import the one you work with.
export const upgraded: PatientR5 = { resourceType: 'Patient', gender: 'male' };
```

**Naming.** Resources and datatypes keep their FHIR names (`Patient`, `HumanName`, `CodeableConcept`). A backbone element is named after its parent, as in HL7's schema: `Patient_Contact`, `Bundle_Entry`. Where two backbone elements of one resource would collide, HL7 adds a number (`ClaimResponse_Detail1`). `ResourceList` is the union of every resource; it types `contained`, `Bundle.entry.resource` and `Parameters.parameter.resource`. `Bundle<T>` and `Bundle_Entry<T>` narrow the entries to the resources you name (`Bundle<Patient>`, `Bundle<Patient | Observation>`); plain `Bundle` allows any resource. In STU3, HL7's schema also lists the abstract `Resource` and `DomainResource` there and leaves `resourceType` off `Parameters`; the types correct both, so the union narrows in every release.

```ts
import type { Bundle } from 'health-types/R4/Bundle';
import type { Patient } from 'health-types/R4/Patient';
import type { ResourceList } from 'health-types/R4/ResourceList';

const patient: Patient = { resourceType: 'Patient' };

export const bundle: Bundle = {
  resourceType: 'Bundle',
  type: 'collection',
  entry: [{ resource: patient }],
};

// A bundle of one kind of resource: name it, and the entries need no narrowing.
export const birthDates = (found: Bundle<Patient>): (string | undefined)[] =>
  (found.entry ?? []).map((entry) => entry.resource?.birthDate);

// `resourceType` tells the members of the union apart, so TypeScript narrows them.
export const describe = (resource: ResourceList): string => {
  switch (resource.resourceType) {
    case 'Patient':
      return resource.name?.[0]?.family ?? 'unnamed patient';
    case 'Observation':
      return resource.code.text ?? 'observation';
    default:
      return resource.resourceType;
  }
};
```

## What the types say

**Required fields.** A property is required (no `?`) when HL7's JSON Schema lists it as required *or* the specification gives it a minimum cardinality of 1. The schema alone is much looser than the specification: for R4 it leaves 199 of 318 required top-level fields optional. A required array means the field must be present, not that it must be non-empty.

```ts
import type { Observation } from 'health-types/R4/Observation';

// @ts-expect-error `status` and `code` are required by the specification
export const incomplete: Observation = { resourceType: 'Observation' };

// Drafts and work in progress: Partial makes every top-level property optional.
// It is shallow, so objects nested inside still have to be complete.
export const draft: Partial<Observation> = { status: 'preliminary' };
```

**Choice elements.** `value[x]` becomes one optional property per allowed type: `valueQuantity`, `valueString`, `valueBoolean` and so on. They are never marked required, because "minimum 1" on a choice means "one of these", which a property list cannot say. Setting two at once compiles; the specification forbids it.

**Coded values.** A field of type `code` becomes a union of the allowed codes when its binding is `required` and the value set can be listed from the release's own terminology (at most 400 codes). Every other `code` field stays `string`: extensible, preferred and example bindings by design, and lists that live outside the download, such as languages (BCP-47), MIME types, currencies (ISO 4217) or UCUM units. This is the same in all four releases, which the schemas alone are not: R4 inlines some of these unions, while R4B and R5 inline none for required bindings.

```ts
import type { Patient } from 'health-types/R4/Patient';

export const ok: Patient = { resourceType: 'Patient', gender: 'female' };

// @ts-expect-error 'robot' is not in the administrative-gender value set
export const wrong: Patient = { resourceType: 'Patient', gender: 'robot' };
```

**Primitive extensions.** Any primitive can carry an `id` or extensions beside its value, which FHIR JSON writes as a `_name` property. Every primitive therefore has an optional `_name?: Element`, and a repeating primitive has `_name?: (Element | null)[]`, since FHIR JSON puts `null` where an entry has a value but no extension. Element `id`s and `Narrative.div` carry no extensions and have none.

```ts
import type { Patient } from 'health-types/R4/Patient';

export const withBirthTime: Patient = {
  resourceType: 'Patient',
  birthDate: '1974-12-25',
  _birthDate: {
    extension: [
      {
        url: 'http://hl7.org/fhir/StructureDefinition/patient-birthTime',
        valueDateTime: '1974-12-25T14:35:45-05:00',
      },
    ],
  },
};
```

**Properties follow the specification.** HL7's JSON Schemas disagree with their own specification in a few places: R5 gives eleven resources properties the specification does not list, `modifierExtension` appears on datatype children that are plain `Element`s, STU3 adds `extension` to `Binary`, `Bundle` and `Parameters`, and STU3 names four properties after a profile (`doseSimpleQuantity` instead of `doseQuantity`). The types follow the specification; [the findings](docs/schema-notes.md) list every case.

**Everything else.** Dates and times are strings; `decimal`, `integer` and the other numeric primitives are `number`; `xhtml` is `string`. A `Reference` is not typed by its target resource.

## Limitations

These types describe the shape of FHIR JSON. They are not a validator.

- **No validation beyond the shape.** Patterns (date and URI formats), maximum cardinalities, FHIRPath invariants, reference targets, profiles and implementation guides are out of scope.
- **A required primitive that arrives only as `_name`.** FHIR JSON may send `_status` (for example a data-absent reason) without `status`. The types require `status`. One of 2,824 official R5 examples does this.
- **`null` inside arrays of primitives.** FHIR JSON writes `null` in a primitive array where only the matching `_name` entry has content (`"event": [null]` beside `"_event": [{…}]`). `_name` arrays accept it; the primitive arrays stay `string[]` so ordinary code needs no null checks. Nine of 3,022 official R4B examples need it.
- **Huge inline literals.** TypeScript can give up with "union type too complex" (TS2590) on a very large object literal typed against `ResourceList`. Four official examples across the releases are that big.
- **Only `code` fields get value-set unions.** `Coding` and `CodeableConcept` bindings are not modelled.
- **DSTU2 is not included.** Its schema has a different shape.

## How well do they fit HL7's official examples?

Every example resource that HL7 publishes was type-checked, as an object literal, against the types of its release (`npm run check:examples`, described in [CONTRIBUTING](CONTRIBUTING.md)):

| Release | Examples | Pass | Rejected because the example omits a required field | Rejected for any other reason |
|---|---|---|---|---|
| STU3 | 1,664 | 89.5% | 174 | 0 |
| R4 | 2,911 | 93.1% | 198 | 2 (compiler limit) |
| R4B | 3,022 | 99.2% | 13 | 9 (`null` in a primitive array), 1 (compiler limit) |
| R5 | 2,824 | 99.9% | 1 | 1 (compiler limit) |

No example is rejected because of a wrong code, a missing property or any other defect of the types. Measured 2026-11-01; [docs/schema-notes.md](docs/schema-notes.md) has the method and the rest of the numbers.

## Measured against other packages

Two measures, for this package and the two most downloaded FHIR type packages on npm. Measured on 2026-12-22 with TypeScript 5.9.3. Both use object literals typed as their resource type and compiled with strict TypeScript. This is our own measurement of our own package, so the harness and the data are in the repository to be checked, and a public workflow repeats it every week.

First, how widely each package is used, from npm on the day of the run. This is the largest difference between them.

| Package | Weekly downloads | First published |
|---|---|---|
| `health-types` | 27 | 2026-11-01 |
| `@types/fhir` | 715,115 | 2016-05-17 |
| `@medplum/fhirtypes` | 493,815 | 2021-12-19 |

**Official examples accepted.** The share of HL7's official examples that compile, per FHIR release (number of examples in brackets). "n/a (no types)" means the package does not cover the release, so nothing was measured: `health-types` does not cover DSTU2, and `@medplum/fhirtypes` is R4 only by design.

| Package | DSTU2 (2677) | STU3 (1664) | R4 (2911) | R4B (3022) | R5 (2824) |
|---|---|---|---|---|---|
| `health-types` 0.1.5 | n/a (no types) | 89.5% | 93.1% | 99.2% | 99.9% |
| `@types/fhir` 0.0.44 | 78.6% | 89.5% | 87.0% | 89.0% | 85.0% |
| `@medplum/fhirtypes` 5.3.1 | n/a (no types) | n/a (no types) | 90.7% | n/a (no types) | n/a (no types) |

**Invalid resources rejected.** Valid examples changed in up to nine ways that each break a rule of the specification, and how many of those the types reject (number of invalid resources in brackets). Without this, the first table would reward loose types: a type that accepts anything accepts every example. A kind counts when every instance of it is rejected.

| Package | STU3 (112) | R4 (1421) | R4B (1467) | R5 (1624) |
|---|---|---|---|---|
| `health-types` 0.1.5 | 7 of 8 kinds, 98.2% | 6 of 9 kinds, 97.4% | 6 of 9 kinds, 97.5% | 6 of 9 kinds, 98.1% |
| `@types/fhir` 0.0.44 | 5 of 8 kinds, 69.6% | 5 of 9 kinds, 82.5% | 5 of 9 kinds, 82.8% | 5 of 9 kinds, 83.2% |
| `@medplum/fhirtypes` 5.3.1 | n/a (no types) | 6 of 9 kinds, 97.4% | n/a (no types) | n/a (no types) |

The percentages count instances, so one kind of change lowers them once per sampled resource. R4, the release all three cover, by kind of change (rejected of tried):

| Change | `health-types` 0.1.5 | `@types/fhir` 0.0.44 | `@medplum/fhirtypes` 5.3.1 |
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

**Clinical data.** HL7's examples are mostly conformance resources, so the same two measures were taken on R4 clinical data from elsewhere: the examples of two implementation guides, and resources from 15 synthetic patient records (number of resources in brackets). Counts, because the sets are small.

| Package | US Core 8.0.1 (228) | International Patient Summary 2.0.1 (44) | Synthea sample data, November 2021 (326) |
|---|---|---|---|
| `health-types` 0.1.5 | 228 of 228 accepted; 7 of 9 kinds, 310 of 320 rejected | 44 of 44 accepted; 7 of 9 kinds, 111 of 117 rejected | 326 of 326 accepted; 7 of 9 kinds, 241 of 257 rejected |
| `@types/fhir` 0.0.44 | 221 of 228 accepted; 6 of 9 kinds, 261 of 320 rejected | 39 of 44 accepted; 6 of 9 kinds, 92 of 117 rejected | 306 of 326 accepted; 6 of 9 kinds, 203 of 257 rejected |
| `@medplum/fhirtypes` 5.3.1 | 226 of 228 accepted; 7 of 9 kinds, 310 of 320 rejected | 33 of 44 accepted; 7 of 9 kinds, 111 of 117 rejected | 326 of 326 accepted; 7 of 9 kinds, 241 of 257 rejected |

**Compile cost.** What it costs the compiler to check the same R4 code against each package: one file that uses `Patient`, and 224 US Core examples as 224 files. The first row is the same files with no FHIR types, which every other row includes. Median of five runs with the fastest and slowest, on one machine (Apple M4): compare the rows with each other, not with your own machine.

| Package | `one-resource` | `us-core-examples` | Loaded |
|---|---|---|---|
| No FHIR types | 156 ms (153–161), 64 MB | 268 ms (263–284), 106 MB | |
| `health-types` | 271 ms (267–279), 95 MB | 413 ms (411–416), 124 MB | 660 file(s), 46,361 lines |
| `@types/fhir` | 202 ms (200–203), 85 MB | 355 ms (352–357), 115 MB | 1 file(s), 35,029 lines |
| `@medplum/fhirtypes` | 251 ms (250–253), 89 MB | 393 ms (392–398), 119 MB | 220 file(s), 79,791 lines |

How to read them:

- **On R4 the three packages differ in one kind.** `@types/fhir` types `contained` as a base `Resource`, so a contained resource with an unknown `resourceType` is accepted. `@medplum/fhirtypes` and this package reject the same invalid resources. On STU3, `@types/fhir` also accepts the invalid codes (0 of 16).
- **No package catches the two choice rules.** Two `value[x]` variants at once and a missing required choice are accepted by all three, including this one (see [Limitations](#limitations)). Two of the 168 invalid codes are also accepted by all three.
- **The same typing explains the examples gap to `@types/fhir`.** Of its 294 R4 examples rejected for an undeclared property, 293 have that property inside a contained resource or a Bundle entry, which a plain `Bundle` also types as a base `Resource`. The same holds for all 32 clinical resources it rejects. It is not missing those properties on the real types, and `Bundle<FhirResource>` narrows entries. Data parsed at run time and cast is not checked this way at all.
- **Where `@medplum/fhirtypes` differs.** Its rejected clinical resources (13) and 61 of its rejected R4 examples use primitive extensions (`_birthDate`), which it leaves out by design. It has typed references (`Reference<Patient>`), which this package does not.
- **The clinical data is small and R4 only.** 598 resources. The implementation guide examples are written by hand to be valid, and the Synthea records are generated from one template per resource type, so the 326 resources are closer to 20 shapes. None of it comes from a production system. The 20 Synthea resources `@types/fhir` rejects are all `ExplanationOfBenefit`, the only type there with a contained resource.
- **This package costs the compiler the most.** Over the row with no FHIR types, it adds about 115 ms for a single file, against 46 ms for `@types/fhir` and 95 ms for `@medplum/fhirtypes`; for the 224 files it adds about 145 ms, against 87 and 125. It loads the whole release for any resource. Both scenarios are object literals; code that narrows or passes around `ResourceList`, large Bundles and editor responsiveness are not measured. With `types` left at its default, TypeScript 5.9 also loads every release of `@types/fhir` into every project that has it installed; that is not in the table.
- **A rejected example is not always a fault of the types.** 198 R4 examples and 174 STU3 examples omit a field the specification requires, and are rejected by every package.
- **The official examples are mostly conformance resources.** In R4, 63% are `ValueSet`, `StructureDefinition` or `CodeSystem`. HL7's STU3 download has no clinical resources at all (10 resource types), so the STU3 columns say little about `Patient` or `Observation`.
- **What is not measured.** Data parsed at run time, nested elements (every change is at the top level or in an added contained resource), data from production systems, and how the types work with libraries written against `@types/fhir`.
- **Checked in public.** The [Comparison workflow](https://github.com/dmhalejr/health-types/actions/workflows/compare.yml) re-runs the measurement on GitHub's machines every week. Each run shows the tables it measured, attaches the full result, and fails if any count or rate differs from the committed data. Compile cost is not part of that check, because times differ between machines.
- **Reproduce it.** The harness is in [tools/compare](https://github.com/dmhalejr/health-types/blob/master/tools/compare); in a clone, `npm run fetch -- --version all` then `npm run compare` (and `npm run compare:cost`). The other packages are pinned in [packages.ts](https://github.com/dmhalejr/health-types/blob/master/tools/compare/packages.ts) and the clinical data by checksum in [corpora.ts](https://github.com/dmhalejr/health-types/blob/master/tools/compare/corpora.ts); the numbers hold for those versions only. The `health-types` row is this repository as built at the time of the run.
- **The data.** [docs/comparison.json](https://github.com/dmhalejr/health-types/blob/master/docs/comparison.json) has the counts, each package's rejections by reason and by kind of change, a glossary of both, the mix of examples, and the method. [docs/compile-cost.json](https://github.com/dmhalejr/health-types/blob/master/docs/compile-cost.json) has the compile cost.

## How this compares with @types/fhir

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
| Layout | One file per type; a project loads the release it imports | One file per release; all are loaded where `@types` packages are included automatically |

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

Resources and datatypes have the same names in both packages. Nested types do not: `@types/fhir` spells out the whole path (`ClaimItemDetailSubDetail`), and this package uses the resource and the last step (`Claim_SubDetail`), so no rule of spelling converts one to the other. [docs/migrating-from-types-fhir.md](https://github.com/dmhalejr/health-types/blob/master/docs/migrating-from-types-fhir.md) explains the differences, and [docs/migrating-from-types-fhir.json](https://github.com/dmhalejr/health-types/blob/master/docs/migrating-from-types-fhir.json) lists every pair for each release: in R4, 186 names are the same, 474 differ, and 5 have no counterpart.

## How this compares with @medplum/fhirtypes

[`@medplum/fhirtypes`](https://www.npmjs.com/package/@medplum/fhirtypes) is the second most downloaded FHIR types package and is actively maintained. It is built for the [Medplum](https://www.medplum.com/) platform, and several of the differences below follow from that purpose. This reflects version 5.3.1 as measured on 2026-12-22 with the same method as above, and will go out of date as either package changes.

**In short.** If you build on Medplum, use `@medplum/fhirtypes`: it describes what that server stores, and its typed references are a real convenience. If you exchange FHIR JSON with other systems, or need STU3, R4B or R5, `health-types` follows the published specification more closely.

| | health-types | @medplum/fhirtypes 5.3.1 |
|---|---|---|
| Releases | STU3, R4, R4B, R5 | R4 |
| Minimum TypeScript | 4.9 | 5.0 (the index uses `export type *`) |
| Reference targets | `Reference`, not typed by target | `Reference<Patient \| Group>`: the allowed targets are part of the type |
| `Bundle<Patient>` | Yes | Yes |
| Helper types | `ResourceList` | `Resource`, `ResourceType`, `ExtractResource<K>`, and a union per choice element such as `ObservationValue` |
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

## Where it comes from

The types are generated from the definitions HL7 publishes for each release at `https://hl7.org/fhir/<release>/definitions.json.zip`: the JSON Schema, the structure definitions of every resource and datatype, and the value sets. The generator is in this repository (`tools/`) and is not part of the package. [CONTRIBUTING](CONTRIBUTING.md) explains how to run it and [docs/architecture.md](docs/architecture.md) how it works.

## Attribution and third-party notices

The FHIR specification and its definitions are released by HL7 under [CC0 1.0 Universal](https://hl7.org/fhir/license.html), and these types are derived from them. This project is independent and is not endorsed by HL7.

HL7®, FHIR® and the FHIR [FLAME DESIGN]® are the registered trademarks of Health Level Seven International, and their use does not constitute endorsement by HL7.

Some code lists in the HL7 terminology are excerpts from other standards, and HL7 marks them with their owners' notices. A few union types contain code values taken from them. No SNOMED CT or LOINC content is used.

| Fields | Source of the code values |
|---|---|
| `Timing.repeat.durationUnit` and `periodUnit` (all releases) | UCUM, © 1989-2013 Regenstrief Institute, Inc. and The UCUM Organization. See [the terms of use](http://unitsofmeasure.org/trac//wiki/TermsOfUse). |
| `AuditEvent.action` (all releases), `AuditEvent.outcome` and `AuditEvent.network.type` (STU3, R4, R4B), `ImagingStudy.availability` and `ImagingStudy.series.availability` (STU3) | DICOM Standard, Part 16: Content Mapping Resource, © 2011 National Electrical Manufacturers Association |

Only the short code identifiers are used, not definitions or other text.

## History

The project began in 2020 as a prototype that repeatedly inlined the `$ref`s of HL7's JSON Schema into one large nested interface per resource. That could not express recursive types (they were cut off as `{}`), duplicated shared datatypes in every file, lost which fields were required, and covered one resource at a time. In 2026 it was rebuilt around a one-pass generator that writes one file per type and imports shared types, and that reads the specification's own data (structure definitions and value sets) as well as the schema. The reasons behind each design decision are in [docs/decisions.md](docs/decisions.md).

## License

[MIT](LICENSE) for this project's own code. The FHIR definitions the types are derived from are CC0 (see above).
