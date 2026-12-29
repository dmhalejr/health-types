# Security and continuity

For a security, compliance or procurement review of `health-types`, and for anyone deciding whether to depend on a package with one maintainer. Every statement here can be checked from the package or the repository; the commands are below.

## What is in the package

| | |
|---|---|
| Contents | Type declarations (`generated/**/*.d.ts`), `README.md`, `LICENSE`, `package.json` |
| JavaScript | None |
| Dependencies | None: nothing else is installed with it |
| Install scripts | None |
| Network, file or environment access | None: there is no code to run |
| Licence | MIT; the FHIR definitions the types are derived from are CC0 |

TypeScript erases types when it compiles, so nothing from this package is in a built application: it is not in the bundle, it does not run on a server, and it never handles patient data. Install it as a development dependency. A review of what runs in production has nothing of this package to review.

What a wrong type can do is let a mistake through the compiler, or reject correct code. That is a correctness risk, the same as with any type package, and it is why the types are [measured against HL7's examples and against invalid resources](comparison.md).

## How a release is built

- **From a tag, on GitHub Actions.** [release.yml](../.github/workflows/release.yml) runs when a `v*` tag is pushed: it checks the tag against `package.json`, downloads HL7's definitions, runs lint, type-check and the tests, generates the types and publishes.
- **No npm token exists.** Publishing uses npm [trusted publishing](https://docs.npmjs.com/trusted-publishers): npm accepts a release only from that workflow in this repository. There is no long-lived credential to steal.
- **Signed provenance.** Each release carries an npm provenance attestation ([SLSA](https://slsa.dev/provenance/v1)) that names the commit and the workflow run that built it.
- **Pinned tooling.** The workflows pin every action to a commit, and install development dependencies from the lock file without running their scripts. Dependabot proposes updates to both.
- **Bounded downloads.** The tooling limits the size of what it downloads and unzips from hl7.org.

## Checking a release yourself

That the installed package is the one npm signed, and where it was built:

```bash
npm audit signatures
```

```bash
npm view health-types dist.attestations
```

That it contains nothing but declarations:

```bash
npm pack health-types --dry-run
```

That the published files are what this repository's generator writes from HL7's definitions. The build is reproducible: rebuilding a tag gives the same tarball, byte for byte, so its checksum equals the one npm reports.

```bash
git clone https://github.com/dmhalejr/health-types.git && cd health-types && git checkout v0.1.7
```

```bash
npm ci --ignore-scripts && npm run fetch -- --version all && npm pack
```

```bash
npm view health-types@0.1.7 dist.shasum
```

Checked for 0.1.7 on 2026-12-24: both gave `26c0e714ef1d47f4209f32f3a84c49bca4041aa8`. It depends on hl7.org still serving the same definitions, which are those of published, frozen releases.

## One maintainer

The project has one maintainer and few users (see [the adoption figures](comparison.md#where-this-package-is-behind)). `@types/fhir` is maintained by volunteers through DefinitelyTyped and `@medplum/fhirtypes` by a funded company; both have a longer record. That difference is real and nothing below removes it. What limits its consequences:

- **The inputs do not move.** The types describe four published FHIR releases: STU3 3.0.2 and R4 4.0.1 (2019), R4B 4.3.0 (2022) and R5 5.0.0 (2023). HL7 does not change a published release, so types for one do not go out of date the way a client for a live service does. A version that is correct today stays correct for that release.
- **A release you have keeps working.** With no code and no dependencies, an installed version cannot break at run time, cannot receive a security advisory through a dependency, and needs no update for a new Node release. Pin the version; the risk left is a newer TypeScript rejecting old declaration syntax, and the published files are checked with TypeScript 4.9, 5.9 and 7.0.
- **Anyone can rebuild it.** The generator is in this repository under MIT, its inputs are public and CC0, and the build is reproducible (above). A fork needs `npm ci`, `npm run fetch` and `npm pack`; [CONTRIBUTING](../CONTRIBUTING.md) and [architecture.md](architecture.md) describe the rest, and [decisions.md](decisions.md) records why each rule of the output is what it is.
- **You can take the files.** The package is a folder of `.d.ts` files with no imports outside itself. Copying `generated/R4` into a repository, with the licence, removes the dependency altogether.
- **The way out is measured.** A resource typed by this package is accepted wherever the `@types/fhir` type is expected, for every R4 resource, and `health-types/R4/compat` has that package's type names, so moving to or from `@types/fhir` is a change of imports. See [Passing resources between packages](comparison.md#passing-resources-between-packages).

## What this does not cover

- No audit by a third party has been done.
- Publishing waits for an approval in the `release` environment, which accepts only `v*` tags, and a release tag cannot be moved or deleted. With one maintainer the approver is the person who pushed the tag: it stops a stolen push credential from publishing by itself, and it is not a second person's review. These are settings on GitHub, not files in the repository.
- The types are not a validator. Data that arrives at run time has to be validated by something else.
