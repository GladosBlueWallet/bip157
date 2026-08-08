# Drop bip158 dependency + PR CI

Status: Approved (approach A)  
Date: 2026-08-08

## Goal

Make `bip157` installable and testable without a sibling `bip158` checkout, and run those tests on every pull request via GitHub Actions.

## Decision

**Inline** the small BIP-158 surface this package already uses:

- CompactSize encode/decode
- `filterHash` / `filterHeader` (`SHA256d`)
- `displayHashToInternal` (fixture/endian helper)
- `sha256d` via `@noble/hashes` (same stack as `bip158`)

Do **not** pull GCS construction/matching into this repo. Apps that need filters still compose with a separate `bip158` (or equivalent) at the application layer.

## Non-goals

- Publishing either package to npm
- Changing sync/wire protocol behavior
- Vendoring full `bip158`

## CI

On `pull_request` (and optionally `push` to `master`): checkout, install Bun, `bun install`, `bun run check`.

## Success

- `package.json` has no `bip158` dependency
- `bun run check` passes without `../bip158`
- PR workflow file exists and is included in the PR
