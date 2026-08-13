import { describe, expect, test } from "bun:test";
import { hexToBytes } from "../src/bytes.ts";

describe("hexToBytes", () => {
  test("decodes lowercase and uppercase hex", () => {
    expect(Array.from(hexToBytes("00ff"))).toEqual([0, 255]);
    expect(Array.from(hexToBytes("00FF"))).toEqual([0, 255]);
  });

  test("rejects odd length", () => {
    expect(() => hexToBytes("abc")).toThrow(/even/);
  });

  test("rejects non-hex digits instead of coercing them to zero", () => {
    expect(() => hexToBytes("gg")).toThrow(/invalid hex/);
    expect(() => hexToBytes("fg")).toThrow(/invalid hex/);
    expect(() => hexToBytes("0x00")).toThrow(/invalid hex/);
  });
});
