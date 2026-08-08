import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { equalBytes, hexToBytes } from "../src/bytes.ts";
import {
  displayHashToInternal,
  filterHash,
  filterHeader,
} from "../src/headers/filter-header.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Optional sibling bip158 checkout — only needed to regenerate fixtures.
const sourcePath = join(root, "../bip158/testdata/bip158/testnet-19.json");
const outPath = join(root, "testdata/headers/from-testnet-19.json");

type Row = [
  height: number,
  blockHash: string,
  block: string,
  prevScripts: string[],
  previousBasicHeader: string,
  basicFilter: string,
  basicHeader: string,
  notes: string,
];

const raw = JSON.parse(readFileSync(sourcePath, "utf8")) as unknown[];
const dataRows = raw.slice(1) as Row[];

const fixtures = dataRows.map((row) => {
  const [
    height,
    ,
    ,
    ,
    previousBasicHeader,
    basicFilter,
    basicHeader,
  ] = row;

  const filterBytes = hexToBytes(basicFilter);
  const prevInternal = displayHashToInternal(hexToBytes(previousBasicHeader));
  const headerInternal = displayHashToInternal(hexToBytes(basicHeader));
  const derived = filterHeader(filterHash(filterBytes), prevInternal);

  if (!equalBytes(derived, headerInternal)) {
    throw new Error(
      `header mismatch at height ${height}: expected ${basicHeader}`,
    );
  }

  return {
    height,
    filterHex: basicFilter,
    previousHeaderDisplay: previousBasicHeader,
    headerDisplay: basicHeader,
  };
});

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(fixtures, null, 2)}\n`);

console.log(`Wrote ${fixtures.length} fixtures to ${outPath}`);
