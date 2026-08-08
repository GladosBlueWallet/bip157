# BIP-157 TypeScript Design

Status: Approved  
Date: 2026-07-24

## Goal

Ship an isomorphic TypeScript **BIP-157** library for Neutrino-style light clients: wire codec for the six compact-filter P2P messages, filter-header derive/verify helpers, and a sans-I/O sync state machine — composed with existing `bip158` (filters) and `bip324` (transport), not replacing them.

Patterned after `bip158` / `bip324`: runtime-neutral core, modular layout, TDD with offline fixtures first, borrow layouts and algorithms from Bitcoin Core / btcd / Neutrino.

## Non-goals

- GCS construction/matching (owned by `bip158`)
- TCP / BIP-324 handshake / sockets (owned by `bip324` and app adapters)
- Wallet UTXO / address / key management
- Serving filters (`NODE_COMPACT_FILTERS` server role)
- Live P2P / RPC capture scripts in CI for v1
- Full consensus header sync (callers supply a validated block-header tip/chain view)

## Approach

**Sans-I/O client stack with peer dependencies.**

1. Encode/decode BIP-157 messages as typed payloads.
2. Derive and verify filter-header chains using `bip158`’s `filterHash` / `filterHeader`.
3. Drive sync via a pure state machine: ingest peer messages and block-header knowledge; emit outbound messages and application events (e.g. “fetch block at height H”).

No Node/`Buffer` in the public API. Metro gets a bundled `react-native` export like siblings.

## Architecture

```text
src/
  wire/       six-message encode/decode + CompactSize/hash helpers as needed
  headers/    derive/verify filter-header chains from cfheaders/cfcheckpt
  sync/       sans-I/O Neutrino client state machine
  index.ts
  react-native.ts
testdata/
  wire/       offline hex fixtures for message round-trips
  headers/    cases derived from BIP-158 testnet-19.json (vendored or linked)
tests/
```

| Module | Responsibility |
|--------|----------------|
| `wire/` | `getcfilters`, `cfilter`, `getcfheaders`, `cfheaders`, `getcfcheckpt`, `cfcheckpt` |
| `headers/` | Rebuild headers from `prev_header ‖ filter_hashes[]`; verify against checkpoints |
| `sync/` | Checkpoint → header ranges → filter download intents; peer disagreement hooks |

## Public API (v0 sketch)

```ts
// Wire — typed payloads ↔ bytes (command + payload or payload-only; align with bip324 Message shape where practical)
encodeGetCFilters(msg): Uint8Array
decodeGetCFilters(bytes): GetCFilters
// …same pattern for CFilter, GetCFHeaders, CFHeaders, GetCFCheckpt, CFCheckpt

// Headers
deriveFilterHeaders(prevHeader: Uint8Array, filterHashes: Uint8Array[]): Uint8Array[]
verifyFilterHeaderChain(options: {
  prevHeader: Uint8Array
  filterHashes: Uint8Array[]
  expectedTipHeader?: Uint8Array
}): boolean
// Checkpoint interval: 1000 (BIP-157)

// Sync (sans-I/O)
createFilterSync(options: FilterSyncOptions): FilterSync
// FilterSync:
//   push(event: SyncInput): SyncOutput
//   SyncInput = peer message | tip update | start range | …
//   SyncOutput = { send: OutboundMessage[]; events: SyncEvent[] }
```

Exact TypeScript names may refine during planning; behavior above is normative for v0.

## Sync behavior (client operation)

Aligned with BIP-157 “Client Operation”:

1. Assume caller has block headers in sync.
2. Optionally request `getcfcheckpt` (headers at heights that are positive multiples of 1,000).
3. Request `getcfheaders` ranges; derive headers from `prev_header` + hashes; verify against checkpoints.
4. Request `getcfilters` for ranges of interest; verify each filter against the stored filter header via `bip158`.
5. Emit match/fetch intents to the application (matching itself uses `bip158`; block download is outside this package).

v0 focuses on **basic** filter type (`0x00`) only.

## Dependencies

| Package | Role |
|---------|------|
| `bip158` | Filter hash/header; deserialize/match filters when verifying `cfilter` |
| `bip324` | Not required inside core; examples/integration may compose later |
| `@noble/hashes` | Only if needed beyond what `bip158` already exposes |

`bip158` is a runtime dependency (Git/local path until published). Core must not import `bip324` Node adapters.

## Testing strategy (offline only)

BIP-157 has **no** official static JSON vector file analogous to BIP-158 `testnet-19.json`.

v1 tests are fully offline:

1. **Wire fixtures** — Hand-built hex (and/or byte-identical to Bitcoin Core `test_framework/messages.py` serializers) under `testdata/wire/`. Cover round-trip and invalid cases (unsupported filter type, empty ranges, oversized ranges per BIP limits where applicable).
2. **Header-chain vectors** — Derived from vendored BIP-158 `testnet-19.json` (filter bytes + previous/basic headers). Assert derive/verify matches known headers.
3. **Sync machine unit tests** — Scripted peer replies (Neutrino/`blockmanager_test`-style synthetic chains): checkpoint acceptance, range fill, header mismatch rejection, basic happy path to filter requests.
4. **Package smoke** — Bun/Node import + Metro-style bundled `react-native` entry (mirror `bip158`).

No live mainnet/signet capture in CI for v1. Captured fixtures may be added later as optional golden files if hand-maintained offline.

## Packaging

- `name`: `bip157` (private / Git-installable like `bip158`)
- TypeScript ESM; Bun for unit tests
- `prepare` builds `dist/` for Git installs
- `exports["."].react-native` → fully bundled entry
- Scripts: `test`, `typecheck`, `check`, `build`, `test:package`

## Success criteria

- All six BIP-157 messages encode/decode with offline fixtures
- Filter-header derive/verify passes cases derived from BIP-158 official vectors
- Sync state machine covers checkpoint → headers → filter-request happy path and at least one disagreement/reject path
- No `node:*` / `Buffer` in `src/`; RN + Bun package smokes green
- README documents composition with `bip158` / `bip324`, offline vector provenance, and non-goals

## Implementation order

1. Scaffold package + offline testdata stubs + failing wire tests  
2. Wire codec (green)  
3. Header derive/verify against BIP-158-derived cases  
4. Sync state machine + scripted tests  
5. Packaging / RN entry / README  
