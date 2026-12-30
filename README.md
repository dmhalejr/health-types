# health-types

TypeScript types for the HL7® FHIR® standard, generated from HL7's own definitions. Four releases: **STU3**, **R4**, **R4B** and **R5**.

- **Types only.** No runtime code, no dependencies; install it as a dev dependency.
- **One import path per type**, or several types together from the release (`health-types/R4`), and one release at a time: importing from `R4` never loads STU3, R4B or R5. Each release is two declaration files that every path leads to: a small one of datatypes, and the resources. A datatype such as `HumanName` loads only the first.
- **Documented.** Every property carries the description from the specification as JSDoc.
- **Faithful to the specification, not just to its JSON Schema.** Required fields, coded values and the set of properties come from the structure definitions and value sets that HL7 publishes next to the schema (see [What the types say](#what-the-types-say)).
- **Measured.** These types and two other FHIR type packages were checked against HL7's official examples, clinical data and invalid resources: see [Which package?](#which-package) and [docs/comparison.md](https://github.com/dmhalejr/health-types/blob/master/docs/comparison.md).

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
| `health-types/R4/…` | 4.0.1 | 662 |
| `health-types/R4B/…` | 4.3.0 | 681 |
| `health-types/R5/…` | 5.0.0 | 838 |

Or import several types at once from the release itself, `health-types/<VERSION>`. That entry point also has two helpers: `ResourceType`, the name of every resource, and `ExtractResource<K>`, the resource with a given name. For a resource, both ways of importing cost the compiler the same: every resource path of a release resolves to the same file. A datatype's own path (`health-types/R4/HumanName`) loads only the datatypes, about a tenth of the release.

```ts
import type {
  Bundle,
  ExtractResource,
  Patient,
  ResourceType,
} from 'health-types/R4';

export const ofType = <K extends ResourceType>(
  bundle: Bundle,
  resourceType: K,
): ExtractResource<K>[] =>
  (bundle.entry ?? []).flatMap(({ resource }) =>
    resource?.resourceType === resourceType
      ? [resource as ExtractResource<K>]
      : [],
  );

export const patients = (bundle: Bundle): Patient[] => ofType(bundle, 'Patient');

// @ts-expect-error 'NotAThing' is not the name of an R4 resource
export const wrong: ResourceType = 'NotAThing';
```

**Coming from `@types/fhir`?** `health-types/<VERSION>/compat` has everything the entry point has and, beside it, each type under the name `@types/fhir` gives it, so existing code keeps its names. Imported as a namespace it stands in for `fhir4`. `BackboneElement` has no counterpart from R4 on; [the migration guide](https://github.com/dmhalejr/health-types/blob/master/docs/migrating-from-types-fhir.md) has the rest.

```ts
import type * as fhir4 from 'health-types/R4/compat';

// `ClaimItemDetailSubDetail` is this package's `Claim_SubDetail`.
export const subDetail: fhir4.ClaimItemDetailSubDetail = {
  sequence: 1,
  productOrService: { text: 'Frame' },
};

export const any: fhir4.FhirResource = { resourceType: 'Patient' };
```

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

**Base types.** `Resource` has the fields every resource has (`id`, `meta`, `implicitRules`, `language`) and `DomainResource` adds `text`, `contained`, `extension` and `modifierExtension`. Every resource is assignable to `Resource`, and every one but `Binary`, `Bundle` and `Parameters` is a `DomainResource` in the specification. Use them for code that reads the common fields of any resource, or as the base of an interface of your own; their `resourceType` is any string, so they do not narrow. To tell resources apart, use `ResourceList`. From R4 on HL7's schema leaves the two out, and they are written from the structure definitions; in STU3 they come from the schema and have no `resourceType`.

```ts
import type { DomainResource, Patient, Resource } from 'health-types/R4';

export const label = (resource: Resource): string =>
  `${resource.resourceType}/${resource.id ?? ''}`;

export const hasNarrative = (resource: DomainResource): boolean =>
  resource.text !== undefined;

export const patient: Patient = { resourceType: 'Patient', id: 'example' };

export const text: string = label(patient);
```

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

**Coded values.** A field of type `code` becomes a union of the allowed codes when its binding is `required` and the value set can be listed from the release's own terminology (at most 400 codes). Every other `code` field stays `string`: extensible, preferred and example bindings by design, and lists that live outside the download, such as languages (BCP-47), MIME types, currencies (ISO 4217) or UCUM units. This is the same in all four releases, which the schemas alone are not: R4 inlines some of these unions, while R4B and R5 inline none for required bindings. HL7's schemas also list codes for three fields whose binding is not required (`Expression.language` in R4 and R4B, `Sequence.type` in STU3); other codes are valid there, such as `text/cql-identifier`, so they are `string`.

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

**References.** A reference names the resources the specification lets it point at: `Observation.subject` is a `Reference<'Patient' | 'Group' | 'Device' | 'Location'>`. A reference to any resource is a plain `Reference`. A plain `Reference` is accepted wherever targets are named, and the other way round, so code that does not name targets is unaffected; a reference that names the wrong ones is an error. The `reference` string itself is not checked. The targets are carried by a property under a symbol that code cannot name or set and that is never in the JSON.

```ts
import type { Observation, Reference } from 'health-types/R4';

const patient: Reference<'Patient'> = { reference: 'Patient/example' };
const organization: Reference<'Organization'> = {
  reference: 'Organization/1',
};

export const ok: Pick<Observation, 'subject'> = { subject: patient };

// @ts-expect-error the subject is a Patient, Group, Device or Location
export const wrong: Pick<Observation, 'subject'> = { subject: organization };

// A plain Reference names no target and goes anywhere.
const plain: Reference = { reference: 'Organization/1' };

export const unchecked: Pick<Observation, 'subject'> = { subject: plain };
```

**Everything else.** Dates and times are strings; `decimal`, `integer` and the other numeric primitives are `number`; `xhtml` is `string`.

## Limitations

These types describe the shape of FHIR JSON. They are not a validator.

- **No validation beyond the shape.** Patterns (date and URI formats), maximum cardinalities, FHIRPath invariants, what a `reference` string points at, profiles and implementation guides are out of scope.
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

## Which package?

This package and the two most downloaded FHIR type packages on npm. Which one fits depends on what you already have:

- **You build on Medplum:** use [`@medplum/fhirtypes`](https://www.npmjs.com/package/@medplum/fhirtypes). It describes what that server stores.
- **You already use [`@types/fhir`](https://www.npmjs.com/package/@types/fhir), or libraries written against it:** stay, or move one file at a time: `health-types/R4/compat` keeps their type names. A resource typed by this package can be passed where the `@types/fhir` type is expected (every R4 resource, without a cast), but not the other way round: their `contained` is a base `Resource`, so what such a library returns needs a cast.
- **A new project that builds resources with contained resources or primitive extensions, or that needs R4B or R5:** this package fits best. On R5, `@types/fhir` 0.0.44 accepted 85.0% of HL7's official examples and this package 99.9%; 67 of the difference are lists of resource names that are out of date there, which we reported.

**With a client library.** [`fhirclient`](https://www.npmjs.com/package/fhirclient) takes the resource type as a parameter (`client.request<Patient>(url)`), so these types work there without a cast. [`fhir-kit-client`](https://www.npmjs.com/package/fhir-kit-client) and `@medplum/core` need a cast with this package, and the same cast with `@types/fhir`; [the comparison](https://github.com/dmhalejr/health-types/blob/master/docs/comparison.md#passing-resources-between-packages) has each call that was compiled.

**For a security or procurement review.** The package is declarations only: no JavaScript, no dependencies, no install scripts, nothing in a built application. Releases are published by GitHub Actions with npm provenance and can be rebuilt byte for byte from their tag. It has one maintainer; [docs/security-and-continuity.md](https://github.com/dmhalejr/health-types/blob/master/docs/security-and-continuity.md) has the commands to check all of this and what depending on it means if maintenance stops.

`@types/fhir` and `@medplum/fhirtypes` are used far more widely than this package, which was first published in November 2026 (npm, measured 2026-12-22; the figures move from week to week):

| Package | Weekly downloads | First published |
|---|---|---|
| `health-types` | 27 | 2026-11-01 |
| `@types/fhir` | 715,115 | 2016-05-17 |
| `@medplum/fhirtypes` | 493,815 | 2021-12-19 |

How the three differ on R4, the release all of them cover:

| | health-types | @types/fhir 0.0.44 | @medplum/fhirtypes 5.3.1 |
|---|---|---|---|
| Releases | STU3, R4, R4B, R5 | DSTU2, STU3, R4, R4B, R5 | R4 |
| A contained resource | Checked as its own resource type | A base `Resource`: its own properties are errors in a literal, and any `resourceType` is accepted | Checked as its own resource type |
| Entries of a plain `Bundle` | Narrow on `resourceType` | A base `Resource`; `Bundle<FhirResource>` narrows | Narrow on `resourceType` |
| Primitive extensions (`_birthDate`) | Yes | Yes | No |
| Typed references | Yes, by name: `Reference<'Patient'>` | No | Yes, by type: `Reference<Patient>` |
| `ResourceType` and `ExtractResource<K>` | Yes, from `health-types/R4` | No | Yes |
| Fields outside the specification | None | None | Medplum's own (`meta.project`, …) |
| Compile cost over no FHIR types, one file | 55 ms | 46 ms | 97 ms |

On strictness the three are close: on R4 they reject the same deliberately invalid resources, except that `@types/fhir` accepts a contained resource with an unknown `resourceType`, and none of them catches two `value[x]` at once. Each also has things the table leaves out, such as the `fhir4.` namespaces of `@types/fhir`.

These come from our own measurement of all three on HL7's official examples, on clinical data and on deliberately invalid resources. It can be reproduced with `npm run compare`, and a [public workflow](https://github.com/dmhalejr/health-types/actions/workflows/compare.yml) repeats it. [docs/comparison.md](https://github.com/dmhalejr/health-types/blob/master/docs/comparison.md) has the tables, the method and what was not measured; [docs/comparison.json](https://github.com/dmhalejr/health-types/blob/master/docs/comparison.json) has the numbers; [docs/migrating-from-types-fhir.md](https://github.com/dmhalejr/health-types/blob/master/docs/migrating-from-types-fhir.md) describes moving from `@types/fhir`.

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
