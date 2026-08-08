# bip157

Isomorphic [BIP-157](https://github.com/bitcoin/bips/blob/master/bip-0157.mediawiki) client-side compact-filter protocol for TypeScript. Wire codec for the six P2P messages, filter-header derive/verify helpers, and a sans-I/O sync state machine. Runs in Node, Bun, browsers, and React Native (Metro resolves the `react-native` export).

This package implements **client-side filter sync** — not GCS construction, not sockets. Compose with [`bip158`](../bip158) for filter bytes/hash/header math and with `bip324` (or your own transport) for encrypted P2P framing.

## Use from a checkout

This implementation is currently unpublished and marked private. Clone or check out this repository, build `bip158` first, then install:

```bash
cd /path/to/bip158 && bun install && bun run build
cd /path/to/bip157 && bun install && bun run build
```

Use the checkout from another local project:

```bash
bun add /path/to/bip158 /path/to/bip157
# or
npm install /path/to/bip158 /path/to/bip157
```

## Example

```ts
import {
  bytesToHex,
  createFilterSync,
  decodeGetCFilters,
  encodeGetCFilters,
  hexToBytes,
} from "bip157";

// Wire round-trip (hand-built Core-layout hex; stop hash is internal byte order).
const wireHex =
  "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000";
const getcfilters = decodeGetCFilters(hexToBytes(wireHex));
console.log(getcfilters.startHeight); // 0
console.log(bytesToHex(encodeGetCFilters(getcfilters)) === wireHex); // true

// Sans-I/O sync: caller supplies block hashes; library emits outbound P2P intents.
const blockHash = hexToBytes(
  "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
);
const sync = createFilterSync({ blockHashAt: () => blockHash });
sync.push({ type: "setTip", tip: { height: 0, hash: blockHash } });
const { send } = sync.push({ type: "start" });
console.log(send[0]?.command); // "getcfheaders"
```

Filter verification and header chaining delegate to `bip158` (`filterHash`, `filterHeader`). Your app wires `SyncOutput.send` into whatever transport speaks BIP-157 commands.

### Compose with BIP-324

Peers must advertise `NODE_COMPACT_FILTERS` (`1 << 6`, exported as `NODE_COMPACT_FILTERS`). BIP-157 commands use BIP-324 short IDs 22–27 (`BIP157_SHORT_IDS`).

```ts
import { encodeOutbound } from "bip157";
import { encodeMessage } from "bip324";

for (const intent of send) {
  const { shortId, payload } = encodeOutbound(intent);
  const contents = encodeMessage({
    command: "opaque",
    type: { kind: "short", id: shortId },
    payload,
  });
  // write encrypted packet…
}
```

Inbound BIP-157 messages arrive as `opaque` from `decodeMessage`; decode the payload with `decodeCFilter` / `decodeCFHeaders` / `decodeCFCheckpt`.

### Block hash and filter header endianness

P2P wire payloads use **internal** byte order (raw `SHA256d` output) for `hash256` fields such as `stopHash` and `blockHash`.

RPC/explorer block hashes and BIP-158 test vectors use **display order** (byte-reversed). When comparing against vector hex or chaining headers from `bip158` helpers, convert with `displayHashToInternal()` from `bip158`.

`createFilterSync` requires `tip.hash === blockHashAt(tip.height)` (both internal order). Request ranges follow Core disconnect rules: `stopHeight - startHeight < 1000` (filters) or `< 2000` (headers).

## Test vectors

- **Wire** — Hand-built hex under `testdata/wire/` (layouts aligned with Bitcoin Core serializers).
- **Headers** — `testdata/headers/from-testnet-19.json` derives filter-header rows from the official BIP-158 `testnet-19.json` fixtures (10 blocks).
- **Sync** — Scripted peer replies in `tests/sync/` (happy path, mismatch rejection).

`bun test` asserts wire round-trips, header derive/verify, and sync machine behavior offline.

## Environments

| Runtime | Entry |
|---|---|
| Bun / Node (ESM) | `dist/index.js` (`bip158` left external) |
| React Native / Metro | `dist/react-native.js` (`bip158` + hashes inlined; no Node built-ins) |
| Browser bundlers | Either entry |

Core sources under `src/` use only `Uint8Array` and `bip158` — no `Buffer`, `node:*`, or Bun APIs.

## Development

```bash
bun run build   # ESM + declarations + bundled React Native entry in dist/
bun run check   # typecheck + unit tests + package smoke tests
```

## Non-goals

- **GCS construction/matching** — owned by `bip158`
- **TCP / BIP-324 transport** — owned by `bip324` and app adapters
- **Wallet, UTXO, or key management**
- **Serving filters** (`NODE_COMPACT_FILTERS` server role)
- **Full consensus header sync** — callers supply a validated block-header tip/chain view
