# Decision log

The decisions that shaped the project, in the order they were made, with the reason and what each replaced. Measurements quoted here are in [schema-notes.md](schema-notes.md). The task numbers (T1 to T16) refer to [../tasks/todo.md](../tasks/todo.md). Dates are when the decision was made.

| # | Decision | Status |
|---|---|---|
| D1 | Squash the repository history into one commit | Open item: keep a bundle of the old history |
| D2 | License the code MIT | Decided |
| D3 | Delete `stringify.ts` | Done |
| D4 | Fix truncation and required fields before the first release | Done |
| D5 | Name the package and repository `health-types` | Decided: renamed from `fhir-types` because of HL7's trademark policy |
| D6 | Support STU3, R4, R4B and R5; exclude DSTU2 | Decided |
| D7 | Keep the prototype's sample output until publishing | Decided |
| D8 | One file per type, no index, shared types imported | Decided; revised by D25 and, for the published files, D29 |
| D9 | The package contains only type declarations | Decided |
| D10 | `generated/` is the package, built on `prepack` | Decided |
| D11 | Test with Vitest | Decided |
| D12 | Derive code unions from value sets | Decided |
| D13 | A property is required when the schema or the specification says so | Decided |
| D14 | The specification wins on which properties exist | Decided |
| D15 | Wrap long unions | Decided |
| D16 | Model primitive extensions (`_name`) | Decided, replaces an earlier decision to drop them |
| D17 | Arrays of primitives stay strict | Decided |
| D18 | Check against HL7's official examples before a release | Decided |
| D19 | Toolchain: Vitest 5, Node 22.12, TypeScript 4.9 | Decided |
| D20 | Continuous integration | Decided |
| D21 | Versioning and releases | Decided |
| D22 | Publishing from GitHub Actions | Decided |
| D23 | `Bundle<T>` and `Bundle_Entry<T>` take the entry's resource type | Decided |
| D24 | Publish a reproducible comparison with other FHIR type packages | Decided |
| D25 | An entry point per release, with `ResourceType` and `ExtractResource<K>` | Decided: released in 0.2.0; revises D8 |
| D26 | A schema enum on a binding that is not required becomes `string` | Decided: released in 0.2.0 |
| D27 | A `compat` entry point with `@types/fhir`'s type names | Decided: released in 0.2.0 |
| D28 | References name their targets: `Reference<'Patient' \| 'Group'>` | Decided: released in 0.2.0 |
| D29 | The package has each release as two files, datatypes and resources, with a re-export per type | Decided: released in 0.2.0; revises D8 |
| D30 | `Resource` and `DomainResource` in every release | Decided; not yet released; revises D25 and D27 |

## D1. Squash the repository history (2026-10-31)

**Decided.** The public repository starts from one fresh commit. `data/` (165 MB of downloaded HL7 files that the prototype had committed) and the 23 commits from 2020-08-20 to 2023-01-20 are not carried over.
**Why.** The old history is mostly the 165 MB of data and the prototype's trial and error. A squash keeps the repository small and avoids rewriting history to remove the data.
**Consequence.** The prototype disappears from the public history, although the aim was to capture all of the work done. Before squashing, the old history is kept as a `git bundle` outside the repository, and the README's History section tells the story.

## D2. License the code MIT (2026-10-31)

**Decided.** MIT, with a `LICENSE` file. `package.json` said ISC without a file.
**Why.** ISC and MIT are near-equivalent; MIT is the more familiar. The FHIR definitions the types are derived from are CC0 (HL7 states this on `hl7.org/fhir/license.html` for STU3, R4, R4B and R5) and are credited in the README.

## D3. Delete `stringify.ts` (2026-10-31)

**Decided and done (T2).** The 418-line file was an unreferenced adaptation of a serializer from the `telejson` package, with unconfirmed provenance. It was removed with the dependencies only it used. Nothing replaced it.

## D4. Fix truncation and required fields before the first release (2026-10-31)

**Decided.** The prototype cut recursive types off as `{}` and lost which fields were required. These were first listed as known limitations; they became release blockers.
**Why.** A types package that accepts anything for `Reference.identifier` is not worth publishing. The prototype's iterative inlining could not fix it, so the generator was rewritten as a one-pass emitter that writes one file per type (D8).

## D5. Name the package and repository `health-types` (2026-10-31, changed 2026-11-01)

**Decided.** The npm package and the GitHub repository are named `health-types` (`dmhalejr/health-types`). The name was free on npm when checked on 2026-11-01.
**History.** The package was first named `fhir-types` (free on npm on 2026-10-31; a second candidate, `straight-fhir`, was also free). While the attribution for the README was being written, HL7's trademark policy came up (`hl7.org/fhir/license.html`, section "FHIR Trademark"): using "FHIR" "to brand your product or service (e.g. as part of the product name) without the express written consent of Health Level Seven International is strictly prohibited", although HL7 "will grant express written permission for libraries, applications, web sites, documentation" and so on when the usage follows its rules. Asking HL7 for written permission, renaming and publishing anyway were weighed, and the owner chose to rename. Fourteen candidates without "FHIR" or "HL7" were all free on npm; `health-types` was chosen over `clinical-types`, `healthcare-types` and `straight-types`.
**Consequences.** "FHIR" and "HL7" appear in the README only to describe the standard, with the ® symbol and HL7's required sentence, and not in the package, repository or command-line name (a test checks this). The GitHub repository still has to be renamed from `dmhalejr/fhir-types` to `dmhalejr/health-types` before publishing, because `package.json` points at the new address (GitHub redirects the old one). npm can refuse a name it judges too close to an existing one, so the name is re-checked at publish time.
**Keywords.** The owner chose to keep "fhir" and "hl7" as package keywords (search tags, not branding) and to add one per supported release (`fhir-stu3`, `fhir-r4`, `fhir-r4b`, `fhir-r5`) and `hl7-fhir`. A test ties the per-release keywords to the releases the package supports. The GitHub repository was renamed to `dmhalejr/health-types` on 2026-11-01 (the old address redirects).

## D6. Support STU3, R4, R4B and R5; exclude DSTU2 (2026-10-31)

**Decided.** The prototype handled STU3 and R4. "Newer versions should be supported", so R4B and R5 were added. DSTU2 stays out: its schema has a different shape.
**Verified in T1.** R4, R4B and R5 share one structure. STU3 ships a combined schema too, but writes inheritance as `allOf` and has no primitive definitions (handled in `inherit.ts`).

## D7. Keep the prototype's sample output until publishing (2026-10-31)

**Decided.** `example/Practitioner.*` and the copies at the repository root stayed until the release step and were then removed (2026-11-01).

## D8. One file per type, no index, shared types imported (2026-10-31)

**Decided.** `health-types/R4/Patient` is one file; shared datatypes such as `Identifier` are their own files that others `import type`.
**Why.** "Barrel files seem to be out of style"; a consumer loads one release, never all four. Measured 2026-12-22: a datatype loads only the files it needs, but any resource loads its whole release (718 files for R4 `Patient`), because `contained` is typed as `ResourceList`. Importing instead of inlining is also what removes the truncation (D4): `import type` allows mutually recursive types (`Reference` and `Identifier`).
**Replaced.** The prototype inlined every referenced type into one nested interface per resource (35 KB for `Practitioner`; 5.1 KB now, with the shared types imported).

## D9. The package contains only type declarations (2026-10-31)

**Decided.** The command line, downloader, generator, tests and docs are tooling and never ship. No `main`, `bin` or dependencies; `commander` and everything else is a dev dependency. `package.json` `files` is `generated/**/*.d.ts`.
**Why.** "The commander infrastructure is basically meant to create the output but not meant for direct consumption by people downloading the package." A test packs the real manifest in a project full of files that must not ship.
**Consequence.** `exports` maps `health-types/<VERSION>/<Name>`, and `typesVersions` serves projects on classic `node10` resolution. There is deliberately no root import.

## D10. `generated/` is the package, built on `prepack` (2026-10-31, hook changed 2026-11-01)

**Decided.** The generated types are the package; `generated/` is git-ignored and built when the package is packed.
**Hook.** It first ran on `prepublishOnly`. A test with a scratch package showed `npm pack` runs `prepack` but not `prepublishOnly`, which would let `npm pack` tar a stale or empty `generated/`. `prepack` runs for both, so the build runs once.
**Also.** The shared type-check helper had `skipLibCheck: true`, under which TypeScript does not look inside `.d.ts` files, so a planted error went unreported. The check now runs with it off.

## D11. Test with Vitest (2026-10-31)

**Decided.** Vitest; suites that need HL7's data skip themselves, so a clone without downloads still runs a passing, smaller suite.

## D12. Derive code unions from value sets (2026-10-31)

**Decided.** A `code` field with a `required` binding becomes a union of its codes when they can be listed from the release's own `valuesets.json` (at most 400); everything else stays `string`. A schema `enum` wins when present.
**Why.** R4's schema inlines a union for 179 of its 265 required-binding code fields, R4B and R5's for none, so the same field would differ between releases. The derived lists reproduce every enum the schemas inline (STU3 223 of 223, R4 245 of 245) and add 71, 93, 328 and 360 fields.
**Extended 2026-12-22.** STU3 and R4 also read `v3-codesystems.json` from the same archive when it is there, which turns `Composition.confidentiality` into a union (STU3 72 added fields, R4 94). R4B's archive does not ship that value set, so the field stays `string` there.
**Cap.** First 200. The longest finite lists have 203 to 346 codes and R4's own schema inlines the 346-code `ImplementationGuide.license`, so a lower cap would make R4 stricter than R4B and R5.
**Replaced.** "Generate `string` for `code` in R4B and R5, faithful to each schema".

## D13. A property is required when the schema or the specification says so (2026-10-31)

**Decided.** Required if HL7's JSON Schema lists it or the specification gives the element a minimum of 1. Choice elements (`value[x]`) stay optional, since "minimum 1" there means "one of these".
**Why.** The schema leaves 199 of R4's 318 required top-level fields optional (STU3 146 of 223) and over-requires nothing. This makes 344 (STU3), 408 (R4), 427 (R4B) and 458 (R5) more properties required.
**Consequence.** Types are stricter than a half-built draft: use `Partial<T>`. Element paths are resolved by walking the schema, because HL7's numbered backbone names (`ClaimResponse_Detail1`) cannot be guessed; an unresolved path fails the build.

## D14. The specification wins on which properties exist (2026-10-31)

**Decided.** A property is kept only if its definition's structure definition lists it (choice elements expanded; a choice typed `*` keeps every alternative); four STU3 keys named after a profile are renamed.
**Why.** Measured at every depth, HL7's schemas disagree with their own specification in five ways: R5 leaks 86 base-type properties into 11 resources; STU3 gives `Resource` an `extension` it should not have; `modifierExtension` appears on datatype children typed `Element` (all releases); STU3 lists 126 choice alternatives too many; STU3 names `doseQuantity` as `doseSimpleQuantity`. No official example uses any removed property.
**Replaced.** An earlier plan to keep the STU3 quirk as the schema has it.

## D15. Wrap long unions (2026-10-31)

**Decided.** A union wider than 80 columns is written one member per line. The longest line had been 4,935 characters (`ImplementationGuide.license`). Layout only, verified with the TypeScript printer; imports of very long type names stay on one line.

## D16. Model primitive extensions (2026-10-31)

**Decided.** Every primitive property has an optional `_name?: Element`, and `(Element | null)[]` for repeating primitives. HL7's schemas omit it for every `canonical`; the generator adds those. Element ids and `Narrative.div` carry no extensions.
**Why.** Type-checking HL7's official examples showed these were the only rejections the generator itself caused: 61 of 2,911 R4 files and 40 of 2,824 R5 files.
**Replaced.** An earlier decision (2026-10-31) to drop `_name` fields and revisit if they mattered.

## D17. Arrays of primitives stay strict (2026-11-01)

**Decided.** `given?: string[]`, not `(string | null)[]`, although FHIR JSON allows `null` where only the extension has content.
**Why.** Only nine R4B official examples need it (none in STU3, R4 or R5), and `| null` would make every ordinary loop over such an array handle `null`. Documented as a limitation; the example check reports it separately and does not fail the gate.

## D18. Check against HL7's official examples before a release (2026-11-01)

**Decided.** `npm run check:examples` type-checks every example HL7 publishes against the types of its release. It is a release gate: a rejection is acceptable only if the example is wrong (missing a required field), a compiler limit is hit, or it is the documented `null` case.
**Result.** No rejection is the generator's doing (STU3 89.5%, R4 93.1%, R4B 99.2%, R5 99.9% pass).

## D19. Toolchain (2026-11-01)

**Decided.** Vitest 5 (the 3.x line had two critical advisories in its tooling), which needs Node 22.12 or newer and `@types/node` 22. TypeScript stays at 4.9 because the ESLint 7 and typescript-eslint 4 stack requires it. `package.json` declares `devEngines` for Node; the published package has no Node requirement. The prototype's Babel build and ten development dependencies were removed (T13).

## D20. Continuous integration (2026-11-01)

**Decided.** Two GitHub Actions workflows, in `.github/workflows/`:
- `ci.yml` runs on pushes to `master` and on every pull request, on Node 22 and 24 (Vitest 5 needs 22.12 or newer; the published package has no Node requirement). A `check` job runs `npm ci`, `npm run lint:check`, `npm run type-check` and `npm test` without any download, so the suites that need HL7's data skip. An `integration` job downloads all four releases (about 200 MB, seconds) and runs the full suite, then `npm pack --dry-run`, which builds the package through `prepack`.
- `examples.yml` is the release gate for HL7's official examples: one job per release, started by hand or by a `v*` tag. It is slow, so it does not run on every push.
**Choices.** CI lints with `lint:check` (`--max-warnings 0`, no `--fix`) because the everyday `lint` rewrites files and hides warnings with `--quiet`: the first clean-room run of the workflow's commands found an unused variable that `lint` had not shown. Workflows have read-only permissions, no secrets and no `pull_request_target`; actions are limited to official ones, pinned to a commit SHA with the major version in a trailing comment (`@<sha> # v7`; the SHAs were added in the 2026-12 hardening pass), which a test enforces. Installs use `npm ci --ignore-scripts`. HL7's data is downloaded each run rather than cached, so a change HL7 makes to a published release shows up as a failing pinned number.
**Added.** `yaml` as a development dependency, so that a test can check the workflows' structure (scripts exist, Node versions suffice, actions pinned, no secrets) without pattern-matching text.

## D21. Versioning and releases (2026-11-01)

**Decided.** Semantic versioning, `MAJOR.MINOR.PATCH`, tags `vX.Y.Z`. Before 1.0 the project stays on `0.1.x` and each release bumps the patch number; the first is `0.1.0`. (From 0.2.0, 2026-12-25: a release that changes the output rules or the import paths bumps the minor number; D25 to D29 were the first.) The first releases are GitHub releases carrying the tarball that `npm pack` builds, so the exact package contents can be inspected before anything is published to npm. `"private": true` stays in `package.json` until the owner decides to publish, which makes an accidental `npm publish` fail.

## D22. Publishing from GitHub Actions (2026-11-01)

**Decided.** Pushing a `vX.Y.Z` tag runs `release.yml`: it checks the tag against `package.json`, runs the full checks on HL7's data, publishes to npm with provenance and creates the GitHub release with the tarball. Authentication is npm trusted publishing (OpenID Connect): the workflow signs in with its own identity, so the repository holds no npm token and no one-time codes are needed.
**Why.** The first release was published by hand and went through npm's staged-publishing approval and a login in the browser. Publishing from a tag makes every release repeatable, checked and traceable to a commit, and the package page shows where it was built.
**Needs.** A one-time setting on npmjs.com (see CONTRIBUTING). Until it is set, a tag push fails at the publish step, after the checks, and nothing is published. The examples gate is a separate workflow on the same tag and does not block publishing; read it before announcing a release.

## D23. `Bundle<T>` and `Bundle_Entry<T>` take the entry's resource type (2026-12-22)

**Decided.** Released in 0.1.4. `Bundle` and `Bundle_Entry` have one type parameter, `T extends ResourceList = ResourceList`, used for `Bundle_Entry.resource`. A search for patients is a `Bundle<Patient>` and its entries need no narrowing; the plain names mean what they meant before, so no existing code changes.
**Why.** A comparison with `@types/fhir` (0.0.44) showed this as the one typing feature it had that these types lacked. Its default is a base `Resource` whose `resourceType` is any string, which accepts unknown resource types and cannot be narrowed; the default here stays the full union.
**Not done.** `contained` and `Parameters.parameter.resource` stay `ResourceList`: a parameter there would have to be added to every resource.

## D24. Publish a reproducible comparison with other FHIR type packages (2026-12-22)

**Decided.** `npm run compare` installs pinned versions of `@types/fhir` and `@medplum/fhirtypes` into a temporary project and writes `docs/comparison.json` with two measures per package and release: the share of official examples the types accept (DSTU2 to R5), and how many deliberately invalid resources they reject (STU3 to R5, the releases whose definitions this repository has). The README shows the tables, and a test fails when they disagree with the data.
**Why.** Anyone choosing a package should be able to check a number instead of trusting a sentence. The other packages are installed at run time so they never become dependencies.
**Why two measures.** Examples accepted alone rewards loose types: a type that accepts anything scores 100%. The invalid resources are made from examples every package accepts, by nine kinds of change that each break a rule a type can express (`tools/compare/mutations.ts`). Two of the nine are rules this package's own Limitations say it does not catch, so the set is not chosen to flatter it.
**Rules.**
- A release a package has no types for is not measured: `supported: false`, counts and rates `null`, "n/a (no types)" in the tables. That includes this package's DSTU2. An earlier draft scored it 0; two independent reads took that as a measurement that was never made.
- There is no figure combined over the releases: it would mostly measure how many releases a package covers.
- Strictness is shown by kind of change before any percentage, because one kind that a package accepts repeats once per sampled resource.
- The data states npm downloads and first-publish dates, and explains its own terms (`howToRead`, `rejectionReasons`, `mutations`, `exampleMix`), so that it is not misread without the README.
- The versions are pinned, so a result is a statement about those versions; the workspace row records its commit.
**Not measured.** Data parsed at run time, nested elements, clinical data beyond HL7's examples, compile time, and interoperability with libraries typed against `@types/fhir`. HL7's STU3 examples download has only conformance resources.
**Checked in public (2026-12-22).** The numbers were the maintainer's own run, which a reader has no reason to trust. The Comparison workflow re-runs the harness on GitHub weekly and on changes to what it measures, shows its tables in the run summary, and fails when a count or rate differs from the committed file. The date, npm's figures and the workspace build's label are not compared.
**More evidence (2026-12-22).** A second independent read named what would change its recommendation: clinical data, compile cost and a migration map. The comparison now also runs on US Core, International Patient Summary and Synthea resources, pinned by checksum (`tools/compare/corpora.ts`). Compile cost is in its own file, `docs/compile-cost.json`, outside the check, because times differ between machines; this package is the slowest of the three and the README says so. `docs/migrating-from-types-fhir.json` pairs every `@types/fhir` name with ours by following element paths in both packages with the compiler, since no rule of spelling maps the names of nested types.
**Shorter README (2026-12-23).** A third independent read found no wrong number but a README that was 59% comparison, where the quotable percentages outranked their caveats. The README now has a short "Which package?" section (who should use which, adoption, one table of differences) and the detail is in `docs/comparison.md`. The strictness tables show kinds of change only: a share of instances turned a one-kind difference into 15 points.

## D25. An entry point per release, with `ResourceType` and `ExtractResource<K>` (2026-12-23)

**Decided; released in 0.2.0 (2026-12-25).** `health-types/R4` (and `STU3`, `R4B`, `R5`) re-exports every type of the release and declares `ResourceType` (`ResourceList['resourceType']`) and `ExtractResource<K>`. The per-type paths are unchanged and stay the way to load only a datatype's files.
**Why.** A review of where the package is behind the two most downloaded ones (2026-12-23) found that both let one import name several types and both give library authors the vocabulary for generic code (`read<K extends ResourceType>(type: K): ExtractResource<K>`); here each type was its own import line and the helpers had to be rebuilt by hand.
**Revises D8.** D8 chose no index because barrel files load more than is used. D8's own later measurement removed most of that cost: any resource already loads its whole release through `contained`. The cost that remains is for code that uses datatypes only, which is why the per-type paths stay.
**How.** `generate()` writes `index.d.ts` for a whole release (not for a `--resource` subset) and fails if HL7 ever defines a type called `index`, `ResourceType` or `ExtractResource`. `package.json` lists the four entry points before the `./*` pattern, in `exports` and in `typesVersions`: classic resolution does not look for an index file behind a mapped path, so each is named. The README's example of it is compiled against the packed package under classic and `node16` resolution; `bundler` and TypeScript 7 were not rechecked for the entry point. `export type { X } from` keeps TypeScript 4.9.
**Not done.** A base `Resource` interface, typed references and aliases under `@types/fhir`'s names; see "Where this package is behind" in [comparison.md](comparison.md).

## D26. A schema enum on a binding that is not required becomes `string` (2026-12-23)

**Decided; released in 0.2.0 (2026-12-25).** Where HL7's schema lists codes for a `code` element whose binding is extensible, preferred or an example, the generated property is `string`. Three fields: `Expression.language` (R4, R4B) and `Sequence.type` (STU3).
**Why.** The types aim to accept what the specification accepts, and it accepts other codes there. Until now "the schema's own enum wins" (D12) made these three stricter than the specification; no official example happened to use another code, so the example check did not show it.
**Found by.** Measuring conversion between packages (`npm run compare:interop`, `docs/interop.json`), which D24 listed as not measured.
**Consequence.** Code that relied on the narrower union, for example an exhaustive `switch` over `Expression.language`, now sees `string`.

## D27. A `compat` entry point with `@types/fhir`'s type names (2026-12-23)

**Decided; released in 0.2.0 (2026-12-25).** `health-types/<VERSION>/compat` is the release's entry point plus one alias per type that `@types/fhir` names differently (`ClaimItemDetailSubDetail` for `Claim_SubDetail`), and `SimpleQuantity` and `MoneyQuantity` as `Quantity`. `import type * as fhir4 from 'health-types/R4/compat'` stands in for the ambient namespace.
**Why.** Most downloads of a types package come from projects and libraries that already use `@types/fhir`. Moving them meant renaming 474 of 660 R4 types by hand from a JSON list; now it is a change of import path, one file at a time.
**How.** `generate()` reads the pairs from `docs/migrating-from-types-fhir.json`, which `npm run compare:names` derives with the compiler, and writes `compat.d.ts` for a whole release. An alias is left out when its target is not generated or its name is taken; a test fails when that happens, which means the names file is stale. The file sits in the release's folder, so the existing `./*` export resolves it and the manifest is unchanged.
**Checked.** Every name `@types/fhir` 0.0.44 exports resolves from `compat` in all four releases, except its abstract base types.
**Not done.** `Resource`, `DomainResource` and `BackboneElement` from R4 on: a union cannot stand in for an interface that code extends. The aliases share names, not definitions, so the differences in the migration guide remain.
**Cost.** The package's build now reads a file under `docs/`. Each release gains one file of about 100 KB.

## D28. References name their targets (2026-12-23)

**Decided; released in 0.2.0 (2026-12-25).** `Reference` takes the names of the resources it may point at, `Reference<T extends string = any>`, and every reference element whose target profiles are resources of the release is typed with them: `Observation.subject` is `Reference<'Patient' | 'Group' | 'Device' | 'Location'>`. Measured: 546 references in STU3, 650 in R4, 638 in R4B and 728 in R5; a reference to any resource stays a plain `Reference`.
**Names, not types.** `Reference<Patient>`, as `@medplum/fhirtypes` writes it, would make `Reference` import the resource union, and through `Extension` every type of a release would then load the whole release. Names are strings and cost no import.
**A symbol carries the parameter.** A type parameter nothing uses is not checked and cannot be inferred. `Reference` therefore declares `[target]?: T` under a `unique symbol` that the file does not export: no code can name or set it and no JSON has it, but `Reference<'Group'>` is no longer assignable to `Reference<'Patient'>`, and a function taking `Reference<K>` infers `K`.
**The default is `any`.** A plain `Reference` is assignable to every typed reference and back. Code written before this change, and code that builds references without knowing the target, compiles as before; only a reference that names the wrong targets is an error. `@medplum/fhirtypes` rejects a plain `Reference` there, which is stricter and breaks existing code.
**Not done.** The `reference` string is not checked against the names (`'Patient/1'` under `Reference<'Group'>` compiles): references may be absolute URLs, `urn:uuid:` or `#contained`. `canonical` targets and R5's `CodeableReference` are not typed. A target profile that is not a resource leaves the reference plain.
**Checked.** Unit tests, a count per release, the official examples and the comparison (unchanged counts), and conversion to `@types/fhir`.

## D29. The package has each release as two files (2026-12-24)

**Decided; released in 0.2.0 (2026-12-25).** In the published package the types of a release are declared in two files. `generated/<VERSION>/datatypes.d.ts` has the types no resource owns and that refer to no resource (`HumanName`, `Extension`, `Timing_Repeat`: 54 of R4's 660); it imports nothing. `generated/<VERSION>/index.d.ts` has the rest, imports the datatypes and re-exports them. Each type keeps its own file, which is one line, `export type { Patient } from './index';` or `export type { HumanName } from './datatypes';`, and `compat.d.ts` re-exports from `index`. Every import path of 0.1.7 resolves as before, to the same types.
**Why.** Compile cost was the one measure on which this package was the worst of the three compared. With a file per type, R4 `Patient` loaded 660 files and added about 115 ms over a program with no FHIR types, against 46 ms for `@types/fhir`, which is one file. Most of that was opening and resolving files, not checking types. Measured 2026-12-25 (UTC) on the same machine: 55 ms in this layout, against 46 ms for `@types/fhir` and 97 ms for `@medplum/fhirtypes`; for 224 files of US Core examples, 94 ms against 90 and 131.
**Revises D8.** D8 chose a file per type so that a consumer loads only what it uses. Its own later measurement showed that holds for datatypes only: any resource loads the whole release through `contained`. That case is kept, which is why there are two files and not one. A first build with everything in `index.d.ts` made a project that imports only `HumanName` load the release (42,660 lines for R4); the owner rejected that the same day. Datatypes never refer to a resource, so they can be a file of their own: `health-types/R4/HumanName` now loads 4,273 lines. Timed once by hand against the one-file build, 21 runs each on the same machine: a file that uses only `HumanName` added about 9 ms over no FHIR types, against 75 ms with one file; `Patient` was the same in both (75 and 78 ms). The entry point `health-types/R4` loads both files whatever is imported from it.
**The generator's own layout is unchanged.** `npm run generate` still writes one `.ts` file per type with imports; the golden files and the `--resource` subset are as before. Two files is how a whole release is written as `.d.ts`: `generate()` does it by default then (`bundle`), and refuses it for a subset. Which types are datatypes is computed (`sharedNames`), not listed: a name outside every resource's family, dropped if it refers to anything outside the set (STU3's `DomainResource` refers to `ResourceList`, so it stays with the resources). `generate()` fails if HL7 ever defines a type called `datatypes`.
**The same types.** A test generates R4 in both layouts and compiles every type of one where the other's is expected, in both directions. Another loads one import of each kind and checks which files the compiler read. The symbol that carries a reference's targets (D28) is declared once, in the datatypes with `Reference`, and still not exported.
**Checked.** That test, the package tests, the comparison (`npm run compare -- --check`, unchanged counts), the conversion to `@types/fhir` and the name map (`npm run compare:names`, unchanged). Compile cost was measured with `npm run compare:cost`. Editor responsiveness was not measured.
**Cost.** A compiler error that names a type now shows `index` or `datatypes` as its file. `datatypes` is one more reserved name and resolves as an import path (`health-types/R4/datatypes`), which is not documented as an entry point. The package is smaller (R4: 2.36 MB, from 2.61 MB), since the imports are gone.

## D30. `Resource` and `DomainResource` in every release (2026-12-28)

**Decided; not yet released.** R4, R4B and R5 have `Resource` (`resourceType`, `id`, `meta`, `implicitRules`, `language`) and `DomainResource` (those and `text`, `contained`, `extension`, `modifierExtension`), as STU3 always had. They are exported from the entry point, from their own paths (`health-types/R4/Resource`) and from `compat`.
**Why.** Code that handles any resource by its common fields, and an interface that extends a base, are both common in code written against `@types/fhir`, and the union `ResourceList` serves neither: it is slower to check and cannot be extended. It was the first gap in "Where this package is behind" ([comparison.md](comparison.md)) and the one most likely to stop a move from `@types/fhir`.
**Revises D25 and D27**, which listed a base `Resource` as not done.
**How.** HL7's schema has no such definitions from R4 on, but `profiles-resources.json` has the structure definition of both abstract types. `withBaseResources` (`bases.ts`) adds a definition for each before anything else is derived: the elements the structure definition lists, each copied from a resource that has them, so the rest of the pipeline (bindings, required fields, alignment, primitive extensions) treats a base exactly as it treats a resource and every resource stays assignable to its base. A release whose schema defines them (STU3) is untouched.
**`resourceType` is `string`.** A base names no resource, `@types/fhir` types it the same way, and it lets `interface Custom extends DomainResource { resourceType: 'Custom' }` compile. The union of resource names (`ResourceType`) was the alternative: it rejects unknown names, but forbids that interface and makes `Resource` depend on the resource union. Strict code uses `ResourceList`, which is unchanged.
**Not changed.** `contained`, `Bundle.entry.resource` and `Parameters.parameter.resource` stay `ResourceList` (D23): typing them with `Resource` is what makes `@types/fhir` accept an unknown `resourceType` there. No resource `extends` a base; each still declares its own properties. `ResourceList`, `ResourceType` and `ExtractResource` do not include the bases.
**Checked.** Every other generated file of the four releases is byte for byte what it was. A test compiles, for R4, R4B and R5, every member of `ResourceList` as a `Resource`, every member but `Binary`, `Bundle` and `Parameters` as a `DomainResource`, and an interface extending `DomainResource`; another compares each common field with the same field of `Binary` and `Patient`. `npm run compare:names`: `Resource` and `DomainResource` now resolve under `@types/fhir`'s names (188, 184 and 207 same names, from 186, 182 and 205).
**Not done.** STU3's `Resource` and `DomainResource` come from HL7's schema and have no `resourceType`; adding one would change released types. `BackboneElement`, `DataType`, and R5's `CanonicalResource` and `MetadataResource` are not generated. Whether a resource is a `DomainResource` in the specification is not expressed: structurally `Binary` is assignable to it too.
**Cost.** Two more types and two reserved-by-HL7 names per release (662, 681 and 838 types). `Resource` is declared with the datatypes, so a datatype-only import loads about 25 more lines.
