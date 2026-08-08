import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { displayHashToInternal } from "../../src/headers/filter-header.ts";
import { hexToBytes } from "../../src/bytes.ts";
import { verifyCFilterAgainstHeader } from "../../src/headers/verify-cfilter.ts";

type Fixture = {
  height: number;
  filterHex: string;
  previousHeaderDisplay: string;
  headerDisplay: string;
};

const fixtures = JSON.parse(
  readFileSync(
    join(import.meta.dir, "../../testdata/headers/from-testnet-19.json"),
    "utf8",
  ),
) as Fixture[];

describe("verifyCFilterAgainstHeader", () => {
  for (const row of fixtures) {
    test(`accepts filter at height ${row.height}`, () => {
      expect(
        verifyCFilterAgainstHeader({
          filterBytes: hexToBytes(row.filterHex),
          previousFilterHeader: displayHashToInternal(
            hexToBytes(row.previousHeaderDisplay),
          ),
          expectedFilterHeader: displayHashToInternal(
            hexToBytes(row.headerDisplay),
          ),
        }),
      ).toBe(true);
    });
  }

  test("rejects tampered filter bytes", () => {
    const row = fixtures[0]!;
    const filterBytes = hexToBytes(row.filterHex);
    const tampered = new Uint8Array(filterBytes);
    tampered[0]! ^= 0xff;

    expect(
      verifyCFilterAgainstHeader({
        filterBytes: tampered,
        previousFilterHeader: displayHashToInternal(
          hexToBytes(row.previousHeaderDisplay),
        ),
        expectedFilterHeader: displayHashToInternal(
          hexToBytes(row.headerDisplay),
        ),
      }),
    ).toBe(false);
  });

  test("rejects wrong previous header even when filter bytes are honest", () => {
    const row = fixtures.find((r) => r.height === 3)!;
    expect(
      verifyCFilterAgainstHeader({
        filterBytes: hexToBytes(row.filterHex),
        previousFilterHeader: new Uint8Array(32),
        expectedFilterHeader: displayHashToInternal(
          hexToBytes(row.headerDisplay),
        ),
      }),
    ).toBe(false);
  });
});
