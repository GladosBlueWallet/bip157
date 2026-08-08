import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const reactNativeEntry = join(packageRoot, "src", "react-native.ts");

const reactNativeSource = await readFile(reactNativeEntry, "utf8");
assert.doesNotMatch(reactNativeSource, /\bnode:/);
assert.doesNotMatch(reactNativeSource, /\bBuffer\b/);

const mod = await import(reactNativeEntry);
assert.equal(typeof mod.encodeGetCFilters, "function");
assert.equal(typeof mod.decodeGetCFilters, "function");
assert.equal(typeof mod.createFilterSync, "function");

const wireHex =
  "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000";
const decoded = mod.decodeGetCFilters(mod.hexToBytes(wireHex));
assert.equal(decoded.filterType, 0);
assert.equal(decoded.startHeight, 0);
assert.equal(
  mod.bytesToHex(mod.encodeGetCFilters(decoded)),
  wireHex,
);

console.log("React Native: source entry API round-trips getcfilters");
