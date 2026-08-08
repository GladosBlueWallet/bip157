import assert from "node:assert/strict";

import {
  bytesToHex,
  createFilterSync,
  decodeGetCFilters,
  encodeGetCFilters,
  hexToBytes,
} from "bip157";

assert.match(
  import.meta.resolve("bip157"),
  /\/node_modules\/bip157\/dist\/index\.js$/,
);

const wireHex =
  "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000";
const decoded = decodeGetCFilters(hexToBytes(wireHex));
assert.equal(decoded.filterType, 0);
assert.equal(decoded.startHeight, 0);
assert.equal(bytesToHex(decoded.stopHash), "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000");
assert.equal(bytesToHex(encodeGetCFilters(decoded)), wireHex);

const sync = createFilterSync({
  blockHashAt: () => new Uint8Array(32),
});
assert.equal(typeof sync.push, "function");

const runtime =
  typeof Bun === "undefined" ? `Node ${process.version}` : `Bun ${Bun.version}`;
console.log(`${runtime}: installed package import and wire/sync API passed`);
