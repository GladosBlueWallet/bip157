# BIP-157 TypeScript Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an isomorphic TypeScript `bip157` package: wire codec for the six compact-filter P2P messages, filter-header derive/verify, and a sans-I/O sync state machine, composed with `bip158`.

**Architecture:** Pure `Uint8Array` core (no `Buffer` / `node:*`). `wire/` owns encode/decode; `headers/` rebuilds and verifies filter-header chains via `bip158.filterHash` / `filterHeader`; `sync/` is a pure push/pull state machine that emits outbound BIP-157 commands and app events. Packaging mirrors `bip158` (ESM, `prepare` build, Metro `react-native` bundle).

**Tech Stack:** TypeScript ESM, Bun tests, tsup build, dependency on local/Git `bip158` (`file:../bip158` during development), `@noble/hashes` only if needed beyond bip158 re-exports.

## Global Constraints

- Runtime-neutral: no `node:*` or `Buffer` in `src/`
- Public hashes and filter headers use **internal** (little-endian wire) byte order, matching `bip158.filterHeader`
- Display-order hex from RPC / BIP-158 vectors converts with `displayHashToInternal` from `bip158`
- v0 filter type: basic only (`0x00`); unsupported types throw on encode and reject on decode for sync
- BIP-157 limits: `getcfilters` range difference `< 1000`; `getcfheaders` range difference `< 2000`; checkpoint interval `1000`
- Offline fixtures only for v1 — no live P2P in CI
- Package: private / UNLICENSED, Git-installable, `"prepare": "npm run build"`, do **not** commit `dist/`
- Tests via `bun test`; gate with `npm run check` (typecheck + test + package smoke)

## File Structure

```text
src/
  bytes.ts                 hex / concat / equal helpers (local; tiny)
  wire/
    constants.ts           FILTER_TYPE_BASIC, MAX ranges, CF_CHECKPT_INTERVAL
    compact-size.ts        re-export or thin wrap of bip158 CompactSize
    hash256.ts             read/write 32-byte hashes on the wire
    types.ts               GetCFilters, CFilter, GetCFHeaders, CFHeaders, GetCFCheckpt, CFCheckpt
    encode.ts              encode* for all six messages
    decode.ts              decode* for all six messages
    index.ts
  headers/
    derive.ts              deriveFilterHeaders / verifyFilterHeaderChain
    verify-cfilter.ts      verifyCFilterAgainstHeader (uses bip158)
    index.ts
  sync/
    types.ts               SyncInput / SyncOutput / events
    machine.ts             createFilterSync
    index.ts
  index.ts
  react-native.ts
testdata/
  wire/
    getcfilters.json       { name, hex, decoded fields as hex/numbers }
    cfilter.json
    getcfheaders.json
    cfheaders.json
    getcfcheckpt.json
    cfcheckpt.json
  headers/
    from-testnet-19.json   derived rows: height, filterHex, prevHeaderDisplay, headerDisplay
tests/
  wire/
    getcfilters.test.ts
    cfilter.test.ts
    getcfheaders.test.ts
    cfheaders.test.ts
    getcfcheckpt.test.ts
    cfcheckpt.test.ts
    malformed.test.ts
  headers/
    derive.test.ts
    verify-cfilter.test.ts
  sync/
    happy-path.test.ts
    mismatch.test.ts
  package/
    package-smoke.mjs
    react-native-smoke.mjs
package.json
tsconfig.json
tsup.react-native.config.ts
.gitignore
README.md
```

Wire hash convention (normative): Bitcoin Core `ser_uint256` / `deser_uint256` write/read **internal** byte order. Fixtures store payload hex matching Core; decoded hashes in tests are `Uint8Array` internal order. When a fixture lists a human-readable block hash (display hex), convert before comparing.

---

### Task 1: Package scaffold + first failing wire test

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `tsup.react-native.config.ts`
- Create: `src/bytes.ts`, `src/wire/constants.ts`, `src/wire/types.ts`, `src/wire/encode.ts`, `src/wire/decode.ts`, `src/wire/index.ts`, `src/index.ts`, `src/react-native.ts`
- Create: `testdata/wire/getcfilters.json`
- Create: `tests/wire/getcfilters.test.ts`
- Test: `tests/wire/getcfilters.test.ts`

**Interfaces:**
- Consumes: none
- Produces: package scripts; stub exports so imports resolve; failing test for `encodeGetCFilters` / `decodeGetCFilters`

- [ ] **Step 1: Write package.json and tsconfig mirroring bip158**

```json
{
  "name": "bip157",
  "version": "0.0.1",
  "description": "Isomorphic BIP-157 client-side compact filters protocol for TypeScript",
  "private": true,
  "license": "UNLICENSED",
  "type": "module",
  "sideEffects": false,
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "react-native": "./dist/react-native.js",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  },
  "files": ["dist", "README.md"],
  "engines": { "node": ">=20.19" },
  "scripts": {
    "build": "tsup src/index.ts --format esm --dts --clean --sourcemap --target es2022 && tsup --config tsup.react-native.config.ts",
    "test": "bun test",
    "typecheck": "tsc --noEmit",
    "test:package": "npm run build && node tests/package/package-smoke.mjs",
    "check": "bun run typecheck && bun test && bun run test:package",
    "prepare": "npm run build",
    "prepublishOnly": "npm run check"
  },
  "dependencies": {
    "bip158": "file:../bip158"
  },
  "devDependencies": {
    "@types/bun": "^1.3.14",
    "tsup": "^8.5.1",
    "typescript": "^5.9.3"
  }
}
```

Copy `tsconfig.json` and `tsup.react-native.config.ts` from `/home/bigboss/Code/bip158` (same options). `.gitignore`:

```
node_modules/
dist/
.worktrees/
.superpowers/
```

- [ ] **Step 2: Add minimal stubs and getcfilters fixture**

`testdata/wire/getcfilters.json` (payload-only hex, matching Core `msg_getcfilters.serialize()`):

```json
[
  {
    "name": "basic start0 stop-genesis-internal",
    "hex": "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea3300000000",
    "filterType": 0,
    "startHeight": 0,
    "stopHashInternalHex": "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea3300000000"
  }
]
```

Note: `stopHashInternalHex` is the **wire/internal** ordering of testnet genesis `000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943` (byte-reversed display).

`src/bytes.ts`:

```ts
export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) throw new Error("hex length must be even");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
```

`src/wire/constants.ts`:

```ts
export const FILTER_TYPE_BASIC = 0x00;
export const MAX_GETCFILTERS_RANGE = 1000;
export const MAX_GETCFHEADERS_RANGE = 2000;
export const CF_CHECKPT_INTERVAL = 1000;
```

`src/wire/types.ts`:

```ts
export type GetCFilters = {
  filterType: number;
  startHeight: number;
  stopHash: Uint8Array; // 32 bytes, internal order
};

export type CFilter = {
  filterType: number;
  blockHash: Uint8Array;
  filterBytes: Uint8Array;
};

export type GetCFHeaders = {
  filterType: number;
  startHeight: number;
  stopHash: Uint8Array;
};

export type CFHeaders = {
  filterType: number;
  stopHash: Uint8Array;
  previousFilterHeader: Uint8Array;
  filterHashes: Uint8Array[];
};

export type GetCFCheckpt = {
  filterType: number;
  stopHash: Uint8Array;
};

export type CFCheckpt = {
  filterType: number;
  stopHash: Uint8Array;
  filterHeaders: Uint8Array[];
};
```

Stub encode/decode throwing `not implemented` for now. Export from `src/index.ts` and `src/react-native.ts` (`export * from "./index.ts"`).

- [ ] **Step 3: Write the failing getcfilters test**

```ts
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, hexToBytes } from "../../src/bytes.ts";
import { decodeGetCFilters, encodeGetCFilters } from "../../src/wire/decode.ts";
// fix imports: encode from encode.ts, decode from decode.ts — see Step 4

type Case = {
  name: string;
  hex: string;
  filterType: number;
  startHeight: number;
  stopHashInternalHex: string;
};

const cases = JSON.parse(
  readFileSync(join(import.meta.dir, "../../testdata/wire/getcfilters.json"), "utf8"),
) as Case[];

describe("getcfilters", () => {
  for (const c of cases) {
    test(`round-trip: ${c.name}`, () => {
      const decoded = decodeGetCFilters(hexToBytes(c.hex));
      expect(decoded.filterType).toBe(c.filterType);
      expect(decoded.startHeight).toBe(c.startHeight);
      expect(bytesToHex(decoded.stopHash)).toBe(c.stopHashInternalHex);
      expect(bytesToHex(encodeGetCFilters(decoded))).toBe(c.hex);
    });
  }
});
```

Correct imports:

```ts
import { encodeGetCFilters } from "../../src/wire/encode.ts";
import { decodeGetCFilters } from "../../src/wire/decode.ts";
```

- [ ] **Step 4: Install deps and confirm test fails**

```bash
cd /home/bigboss/Code/bip157 && npm install && bun test tests/wire/getcfilters.test.ts
```

Expected: FAIL with `not implemented` (or missing export).

- [ ] **Step 5: Commit scaffold**

```bash
git add package.json tsconfig.json .gitignore tsup.react-native.config.ts src testdata/wire/getcfilters.json tests/wire/getcfilters.test.ts package-lock.json
git commit -m "$(cat <<'EOF'
chore: scaffold bip157 package with failing getcfilters test

EOF
)"
```

---

### Task 2: Wire helpers + getcfilters / cfilter codec

**Files:**
- Create: `src/wire/compact-size.ts`, `src/wire/hash256.ts`
- Modify: `src/wire/encode.ts`, `src/wire/decode.ts`, `src/wire/index.ts`
- Create: `testdata/wire/cfilter.json`, `tests/wire/cfilter.test.ts`, `tests/wire/malformed.test.ts`
- Test: `tests/wire/getcfilters.test.ts`, `tests/wire/cfilter.test.ts`, `tests/wire/malformed.test.ts`

**Interfaces:**
- Consumes: `GetCFilters`, `CFilter` types; CompactSize from `bip158`
- Produces:
  - `encodeGetCFilters(msg: GetCFilters): Uint8Array`
  - `decodeGetCFilters(bytes: Uint8Array): GetCFilters`
  - `encodeCFilter(msg: CFilter): Uint8Array`
  - `decodeCFilter(bytes: Uint8Array): CFilter`
  - `readHash256(bytes, offset) / writeHash256(hash)` helpers

- [ ] **Step 1: Implement hash + CompactSize helpers**

```ts
// src/wire/hash256.ts
export function requireHash32(hash: Uint8Array, label: string): void {
  if (hash.length !== 32) {
    throw new Error(`${label} must be 32 bytes, got ${hash.length}`);
  }
}

export function readHash256(bytes: Uint8Array, offset: number): {
  hash: Uint8Array;
  next: number;
} {
  if (offset + 32 > bytes.length) throw new Error("truncated hash256");
  return { hash: bytes.slice(offset, offset + 32), next: offset + 32 };
}
```

```ts
// src/wire/compact-size.ts
export {
  decodeCompactSize,
  encodeCompactSize,
} from "bip158";
```

- [ ] **Step 2: Implement getcfilters encode/decode**

```ts
// encodeGetCFilters
export function encodeGetCFilters(msg: GetCFilters): Uint8Array {
  requireHash32(msg.stopHash, "stopHash");
  if (!Number.isInteger(msg.startHeight) || msg.startHeight < 0 || msg.startHeight > 0xffffffff) {
    throw new Error("startHeight out of range");
  }
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  const out = new Uint8Array(1 + 4 + 32);
  out[0] = msg.filterType;
  new DataView(out.buffer).setUint32(1, msg.startHeight, true);
  out.set(msg.stopHash, 5);
  return out;
}

// decodeGetCFilters — require exact length 37, reject trailing bytes
export function decodeGetCFilters(bytes: Uint8Array): GetCFilters {
  if (bytes.length !== 37) throw new Error(`getcfilters length ${bytes.length}, expected 37`);
  const filterType = bytes[0]!;
  const startHeight = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1, true);
  const stopHash = bytes.slice(5, 37);
  return { filterType, startHeight, stopHash };
}
```

- [ ] **Step 3: Add cfilter fixture and tests**

`testdata/wire/cfilter.json` — empty filter (`NumFilterBytes=0`):

```json
[
  {
    "name": "basic empty filter genesis",
    "hex": "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330000000000",
    "filterType": 0,
    "blockHashInternalHex": "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea3300000000",
    "filterHex": ""
  },
  {
    "name": "basic non-empty filter",
    "hex": "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330000000004019dfca8",
    "filterType": 0,
    "blockHashInternalHex": "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea3300000000",
    "filterHex": "019dfca8"
  }
]
```

Verify hex by encoding with a tiny Node/Bun script against the same field layout as Core (`filter_type || hash || CompactSize||filter`).

Implement:

```ts
export function encodeCFilter(msg: CFilter): Uint8Array {
  requireHash32(msg.blockHash, "blockHash");
  const len = encodeCompactSize(msg.filterBytes.length);
  const out = new Uint8Array(1 + 32 + len.length + msg.filterBytes.length);
  out[0] = msg.filterType;
  out.set(msg.blockHash, 1);
  out.set(len, 33);
  out.set(msg.filterBytes, 33 + len.length);
  return out;
}

export function decodeCFilter(bytes: Uint8Array): CFilter {
  if (bytes.length < 34) throw new Error("cfilter truncated");
  const filterType = bytes[0]!;
  const blockHash = bytes.slice(1, 33);
  const { value: n, size } = decodeCompactSize(bytes.subarray(33));
  const start = 33 + size;
  if (start + n !== bytes.length) {
    throw new Error("cfilter length mismatch or trailing bytes");
  }
  return { filterType, blockHash, filterBytes: bytes.slice(start, start + n) };
}
```

Malformed tests: truncated hash, trailing byte after getcfilters, non-canonical CompactSize if bip158 already rejects it (re-export behavior).

- [ ] **Step 4: Run tests**

```bash
bun test tests/wire/getcfilters.test.ts tests/wire/cfilter.test.ts tests/wire/malformed.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git commit -m "$(cat <<'EOF'
feat: encode and decode getcfilters and cfilter

EOF
)"
```

---

### Task 3: Remaining four wire messages

**Files:**
- Modify: `src/wire/encode.ts`, `src/wire/decode.ts`, `src/wire/index.ts`
- Create: `testdata/wire/getcfheaders.json`, `cfheaders.json`, `getcfcheckpt.json`, `cfcheckpt.json`
- Create: matching `tests/wire/*.test.ts`
- Test: all `tests/wire/*.test.ts`

**Interfaces:**
- Produces:
  - `encodeGetCFHeaders` / `decodeGetCFHeaders` (same layout as getcfilters, length 37)
  - `encodeCFHeaders` / `decodeCFHeaders`
  - `encodeGetCFCheckpt` / `decodeGetCFCheckpt` (length 33)
  - `encodeCFCheckpt` / `decodeCFCheckpt`

Layouts (Core-identical):

| Message | Layout |
|---------|--------|
| getcfheaders | `u8 type \| u32le start \| hash32 stop` |
| cfheaders | `u8 type \| hash32 stop \| hash32 prevHeader \| CompactSize count \| count×hash32` |
| getcfcheckpt | `u8 type \| hash32 stop` |
| cfcheckpt | `u8 type \| hash32 stop \| CompactSize count \| count×hash32` |

- [ ] **Step 1: Write failing fixtures + tests for all four**

Example `getcfcheckpt.json`:

```json
[
  {
    "name": "basic stop genesis",
    "hex": "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea3300000000",
    "filterType": 0,
    "stopHashInternalHex": "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea3300000000"
  }
]
```

Example `cfheaders.json` with one filter hash (use a known 32-byte hash, e.g. zeros + one non-zero):

```json
[
  {
    "name": "one hash",
    "hex": "000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001010000000000000000000000000000000000000000000000000000000000000002",
    "filterType": 0,
    "stopHashInternalHex": "0000000000000000000000000000000000000000000000000000000000000000",
    "previousFilterHeaderInternalHex": "0000000000000000000000000000000000000000000000000000000000000000",
    "filterHashesInternalHex": [
      "0100000000000000000000000000000000000000000000000000000000000000"
    ]
  }
]
```

Regenerate `hex` by implementing encode first in a scratch script if hand-assembly is error-prone: write the test with expected object fields, compute `hex` from a trusted encode once encode exists, then lock the hex in the fixture (TDD: start with object↔encode self-check, then pin Core hex). Preferred path: build hex with Python using Bitcoin Core’s helpers:

```python
# one-off: copy ser_uint256/ser_compact_size from messages.py or construct manually
filter_type = b"\x00"
stop = bytes.fromhex("00"*32)
prev = bytes.fromhex("00"*32)
h = bytes.fromhex("01" + "00"*31)
payload = filter_type + stop + prev + bytes([1]) + h
print(payload.hex())
```

- [ ] **Step 2: Implement encode/decode for all four**

Rules:
- Reject trailing bytes
- `cfheaders` / `cfcheckpt`: `count` must equal number of hashes; each hash exactly 32 bytes
- Cap decoded vector lengths at BIP maxima for safety: `filterHashes.length <= MAX_GETCFHEADERS_RANGE` (2000); `filterHeaders.length` capped generously (e.g. `floor(height/1000)+1` is caller concern — decode cap at `1_000_000/32` style DoS bound, use `65_536` as hard max)

- [ ] **Step 3: Run all wire tests**

```bash
bun test tests/wire
```

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git commit -m "$(cat <<'EOF'
feat: complete BIP-157 wire codec for all six messages

EOF
)"
```

---

### Task 4: Filter-header derive / verify + cfilter check

**Files:**
- Create: `src/headers/derive.ts`, `src/headers/verify-cfilter.ts`, `src/headers/index.ts`
- Create: `testdata/headers/from-testnet-19.json` (script-generated)
- Create: `tests/headers/derive.test.ts`, `tests/headers/verify-cfilter.test.ts`
- Modify: `src/index.ts` exports
- Test: `tests/headers/*.test.ts`

**Interfaces:**
- Consumes: `filterHash`, `filterHeader`, `displayHashToInternal` from `bip158`
- Produces:
  - `deriveFilterHeaders(prevHeader: Uint8Array, filterHashes: Uint8Array[]): Uint8Array[]`
  - `verifyFilterHeaderChain(options: { prevHeader: Uint8Array; filterHashes: Uint8Array[]; expectedHeaders?: Uint8Array[]; expectedTipHeader?: Uint8Array }): boolean`
  - `verifyCFilterAgainstHeader(options: { filterBytes: Uint8Array; previousFilterHeader: Uint8Array; expectedFilterHeader: Uint8Array }): boolean`

Semantics:

```ts
// header[i] = filterHeader(filterHashes[i], header[i-1])
// header[-1] = prevHeader  (for i=0)
export function deriveFilterHeaders(
  prevHeader: Uint8Array,
  filterHashes: Uint8Array[],
): Uint8Array[] {
  let prev = prevHeader;
  const out: Uint8Array[] = [];
  for (const fh of filterHashes) {
    const h = filterHeader(fh, prev);
    out.push(h);
    prev = h;
  }
  return out;
}
```

`verifyFilterHeaderChain` returns true iff derived headers match `expectedHeaders` (if provided) and/or tip matches `expectedTipHeader`.

`verifyCFilterAgainstHeader`:

```ts
const fh = filterHash(filterBytes);
const header = filterHeader(fh, previousFilterHeader);
return equalBytes(header, expectedFilterHeader);
```

- [ ] **Step 1: Generate header fixtures from BIP-158 testnet-19**

Copy or symlink vectors:

```bash
mkdir -p testdata/headers
# Prefer vendoring a trimmed JSON rather than full blocks if size matters:
```

Script (`scripts/gen-header-fixtures.ts` — may keep as dev script or one-off):

For each data row in `/home/bigboss/Code/bip158/testdata/bip158/testnet-19.json` (skip header row):

- `height`, `basicFilter` hex, `previousBasicHeader` display hex, `basicHeader` display hex
- Convert headers with `displayHashToInternal`
- Assert `filterHeader(filterHash(filter), prevInternal) === headerInternal`

Write `testdata/headers/from-testnet-19.json`:

```json
[
  {
    "height": 0,
    "filterHex": "019dfca8",
    "previousHeaderDisplay": "0000000000000000000000000000000000000000000000000000000000000000",
    "headerDisplay": "21584579b7eb08997773e5aeff3a7f932700042d0ed2a6129012b7d7ae81b750"
  }
]
```

(include all 10 data rows)

- [ ] **Step 2: Failing tests then implement**

`derive.test.ts`: for each fixture row, `filterHashes = [filterHash(filter)]`, derive one header, compare to expected internal header.

Also chain test: take consecutive rows where `row[i].previousHeaderDisplay === row[i-1].headerDisplay` and derive a multi-hash chain across 2–3 rows.

`verify-cfilter.test.ts`: positive verify + negative (flip one filter byte → false).

- [ ] **Step 3: Run**

```bash
bun test tests/headers
```

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git commit -m "$(cat <<'EOF'
feat: derive and verify BIP-157 filter header chains

EOF
)"
```

---

### Task 5: Sans-I/O sync state machine

**Files:**
- Create: `src/sync/types.ts`, `src/sync/machine.ts`, `src/sync/index.ts`
- Create: `tests/sync/happy-path.test.ts`, `tests/sync/mismatch.test.ts`
- Modify: `src/index.ts`
- Test: `tests/sync/*.test.ts`

**Interfaces:**
- Consumes: wire types; `deriveFilterHeaders`; `verifyCFilterAgainstHeader`; constants
- Produces: `createFilterSync(options?: FilterSyncOptions): FilterSync`

```ts
export type FilterSyncOptions = {
  filterType?: number; // default FILTER_TYPE_BASIC
  headerBatchSize?: number; // default 2000 (BIP max exclusive range width uses stop-start < 2000)
  filterBatchSize?: number; // default 1000
};

export type BlockHeaderTip = {
  height: number;
  hash: Uint8Array; // internal
};

export type SyncInput =
  | { type: "setTip"; tip: BlockHeaderTip }
  | { type: "start" }
  | { type: "cfcheckpt"; msg: CFCheckpt }
  | { type: "cfheaders"; msg: CFHeaders; startHeight: number }
  | { type: "cfilter"; msg: CFilter; height: number }
  | { type: "requestFilters"; fromHeight: number; toHeight: number };

export type OutboundMessage =
  | { command: "getcfcheckpt"; msg: GetCFCheckpt }
  | { command: "getcfheaders"; msg: GetCFHeaders }
  | { command: "getcfilters"; msg: GetCFilters };

export type SyncEvent =
  | { type: "checkpointAccepted"; headers: Uint8Array[] }
  | { type: "headersAccepted"; fromHeight: number; headers: Uint8Array[] }
  | { type: "filterAccepted"; height: number; blockHash: Uint8Array; filterBytes: Uint8Array }
  | { type: "mismatch"; reason: string; height?: number }
  | { type: "idle" };

export type SyncOutput = {
  send: OutboundMessage[];
  events: SyncEvent[];
};

export type FilterSync = {
  push(input: SyncInput): SyncOutput;
  /** filter header at height, or undefined if unknown */
  getFilterHeader(height: number): Uint8Array | undefined;
};
```

**v0 behavior (scripted, single peer):**

1. `setTip` stores tip. No sends yet.
2. `start` → send `getcfcheckpt` for tip hash (if tip.height >= 1000); else skip to getcfheaders from 0.
3. On `cfcheckpt` → store checkpoint headers at heights `1000,2000,…`; event `checkpointAccepted`; send first `getcfheaders` with `startHeight=0`, `stopHash` = block hash at `min(1999, tip.height)` — **tests supply stop hashes via a tiny in-memory chain map passed in options.**

Refine options for testability:

```ts
export type FilterSyncOptions = {
  filterType?: number;
  /** Required: height → block hash (internal) for the active chain */
  blockHashAt(height: number): Uint8Array;
  headerBatchSize?: number;
  filterBatchSize?: number;
};
```

Happy-path algorithm:

- After checkpoints (or if none needed), walk `nextHeaderHeight` from 0 to tip in batches where `stopHeight - startHeight < 2000`.
- For each `cfheaders` at known `startHeight`:
  - Require `msg.filterType === BASIC`
  - Require `msg.stopHash` equals `blockHashAt(stopHeight)`
  - `headers = deriveFilterHeaders(msg.previousFilterHeader, msg.filterHashes)`
  - Length must equal `stopHeight - startHeight + 1`
  - If a checkpoint exists at any height in range, derived header must match
  - Store headers; emit `headersAccepted`; queue next getcfheaders or idle
- `requestFilters({from,to})` or auto after headers for same range: send getcfilters batches (`stop - start < 1000`)
- On `cfilter`: compute expected header at `height`; `verifyCFilterAgainstHeader`; emit `filterAccepted` or `mismatch`

Mismatch test: feed cfheaders whose derived tip disagrees with checkpoint → `mismatch`, no further filter requests.

- [ ] **Step 1: Write happy-path test with synthetic 3-block chain**

Build three filter byte strings `f0,f1,f2`, compute chained headers from zero prev, invent block hashes `b0,b1,b2`.

Script:

```ts
const sync = createFilterSync({
  blockHashAt: (h) => hashes[h]!,
});
expect(sync.push({ type: "setTip", tip: { height: 2, hash: hashes[2]! }).send).toEqual([]);
const out1 = sync.push({ type: "start" });
// tip < 1000 → first send is getcfheaders start=0 stop=hashes[2]
expect(out1.send[0]?.command).toBe("getcfheaders");

const filterHashes = [filterHash(f0), filterHash(f1), filterHash(f2)];
const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
const out2 = sync.push({
  type: "cfheaders",
  startHeight: 0,
  msg: {
    filterType: 0,
    stopHash: hashes[2]!,
    previousFilterHeader: new Uint8Array(32),
    filterHashes,
  },
});
expect(out2.events.some((e) => e.type === "headersAccepted")).toBe(true);

const out3 = sync.push({ type: "requestFilters", fromHeight: 0, toHeight: 2 });
expect(out3.send[0]?.command).toBe("getcfilters");

const out4 = sync.push({
  type: "cfilter",
  height: 0,
  msg: { filterType: 0, blockHash: hashes[0]!, filterBytes: f0 },
});
expect(out4.events).toContainEqual({
  type: "filterAccepted",
  height: 0,
  blockHash: hashes[0]!,
  filterBytes: f0,
});
```

Use `expect` helpers appropriate for Uint8Array equality (`bytesToHex` compare).

- [ ] **Step 2: Write mismatch test**

Store a fake checkpoint header at height 1000 that disagrees with derivation over a range that includes 1000 — or simpler: after accepting headers for 0..2, push a `cfilter` with wrong filter bytes → `mismatch`.

- [ ] **Step 3: Implement `createFilterSync` minimally to pass both tests**

Keep state in closure: `tip`, `headersByHeight: Map<number, Uint8Array>`, `checkpoints: Map<number, Uint8Array>`, `phase`.

- [ ] **Step 4: Run**

```bash
bun test tests/sync
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git commit -m "$(cat <<'EOF'
feat: add sans-I/O BIP-157 filter sync state machine

EOF
)"
```

---

### Task 6: Packaging, RN entry, README, full check

**Files:**
- Create: `tests/package/package-smoke.mjs`, `tests/package/react-native-smoke.mjs`
- Create: `README.md`
- Modify: `package.json` if smoke scripts need tweaks; ensure `src/index.ts` exports the full public API
- Test: `npm run check`

**Interfaces:**
- Public exports from `src/index.ts`:
  - constants
  - all encode/decode + types
  - derive/verify helpers
  - `createFilterSync` + sync types
  - optionally re-export `bytesToHex` / `hexToBytes` for callers

- [ ] **Step 1: Package smoke (mirror bip158)**

`tests/package/package-smoke.mjs`:

```js
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const tgz = execSync("npm pack --pack-destination /tmp", { cwd: root, encoding: "utf8" }).trim().split("\n").pop();
const dir = mkdtempSync(join(tmpdir(), "bip157-smoke-"));
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module", dependencies: { bip157: `file:${join("/tmp", tgz)}`, bip158: `file:${join(root, "../bip158")}` } }));
execSync("npm install", { cwd: dir, stdio: "inherit" });
const mod = await import(join(dir, "node_modules/bip157/dist/index.js"));
if (typeof mod.encodeGetCFilters !== "function") throw new Error("missing encodeGetCFilters");
rmSync(dir, { recursive: true, force: true });
console.log("package smoke ok");
```

Adjust pack path handling to match what `npm pack` actually prints (inspect bip158’s smoke file and copy pattern).

`react-native-smoke.mjs`: import `dist/react-native.js`, assert no `node:` in the bundle file text and that `encodeGetCFilters` works.

- [ ] **Step 2: README**

Document:
- What this package is / is not
- Composition with `bip158` + `bip324`
- Install via Git / `file:`
- Minimal wire + sync example
- Offline fixture provenance (hand-built Core-layout hex; headers from BIP-158 testnet-19)
- Internal hash byte order note

- [ ] **Step 3: Full gate**

```bash
cd /home/bigboss/Code/bip157 && npm run check
```

Expected: typecheck clean, all tests pass, package + RN smokes pass.

- [ ] **Step 4: Commit**

```bash
git commit -m "$(cat <<'EOF'
chore: add packaging smokes and README for bip157

EOF
)"
```

---

## Self-Review

**Spec coverage:**
| Spec requirement | Task |
|------------------|------|
| Six-message wire codec | 2–3 |
| Header derive/verify | 4 |
| Sans-I/O sync machine | 5 |
| Offline fixtures (wire + testnet-19-derived headers + scripted sync) | 1–5 |
| No Buffer/node in src; RN export | 1, 6 |
| bip158 dependency; no bip324 in core | 1, 6 |
| README composition + non-goals | 6 |
| basic filter type only | 2–5 constants/guards |

**Placeholder scan:** Fixtures include concrete hex; sync API fully typed; no TBD steps.

**Type consistency:** `GetCFilters` / `CFHeaders` / `previousFilterHeader` / `filterHashes` names are stable across wire → headers → sync. Sync `OutboundMessage.command` strings match BIP command names.
