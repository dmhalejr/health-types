# Agent instructions

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the commands, tests, style and release steps.

## The changelog must always be defined

- Every change to behaviour, tooling, security, dependencies or the release process adds a line to [CHANGELOG.md](CHANGELOG.md) in the same commit.
- Until the version is chosen, put the line under `## Unreleased` at the top (create the heading if it is missing).
- When releasing, rename `## Unreleased` to `## X.Y.Z (YYYY-MM-DD)`. Never tag a version that has no entry.
