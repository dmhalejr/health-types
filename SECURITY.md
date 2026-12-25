# Security

## Reporting a vulnerability

Report it privately through GitHub: the repository's **Security** tab, then **Report a vulnerability**. Please do not open a public issue for it.

The latest release on npm is the supported one.

## What can go wrong with this package

The published package is type declarations (`.d.ts`), a README, a licence and `package.json`. It has no JavaScript, no dependencies and no install scripts, so nothing in it runs when it is installed or when your application runs, and it never sees data. What remains is the path from this repository to npm, and the tooling in `tools/`, which downloads and unzips HL7's definitions on a maintainer's or a CI machine.

[docs/security-and-continuity.md](docs/security-and-continuity.md) describes how releases are built and signed, how to check one, and what to do if the project stops being maintained.
