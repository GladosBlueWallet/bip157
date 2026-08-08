import {
  FILTER_TYPE_BASIC,
  MAX_CFCHECKPT_HEADERS,
  MAX_CFILTER_BYTES,
  MAX_GETCFHEADERS_RANGE,
} from "./constants.ts";
import { decodeCompactSize } from "./compact-size.ts";
import { readHash256 } from "./hash256.ts";
import type {
  CFCheckpt,
  CFHeaders,
  CFilter,
  GetCFCheckpt,
  GetCFHeaders,
  GetCFilters,
} from "./types.ts";

function readFilterType(bytes: Uint8Array, message: string): number {
  const filterType = bytes[0]!;
  if (filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`${message}: unsupported filter type ${filterType}`);
  }
  return filterType;
}

export function decodeGetCFilters(bytes: Uint8Array): GetCFilters {
  if (bytes.length !== 37) {
    throw new Error(`getcfilters length ${bytes.length}, expected 37`);
  }
  const filterType = readFilterType(bytes, "getcfilters");
  const startHeight = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getUint32(1, true);
  const stopHash = bytes.slice(5, 37);
  return { filterType, startHeight, stopHash };
}

export function decodeCFilter(bytes: Uint8Array): CFilter {
  if (bytes.length < 34) throw new Error("cfilter truncated");
  const filterType = readFilterType(bytes, "cfilter");
  const blockHash = bytes.slice(1, 33);
  const { value: n, length } = decodeCompactSize(bytes.subarray(33));
  if (n > MAX_CFILTER_BYTES) {
    throw new Error(
      `cfilter filterBytes length ${n} exceeds max ${MAX_CFILTER_BYTES}`,
    );
  }
  const start = 33 + length;
  if (start + n !== bytes.length) {
    throw new Error("cfilter length mismatch or trailing bytes");
  }
  return { filterType, blockHash, filterBytes: bytes.slice(start, start + n) };
}

export function decodeGetCFHeaders(bytes: Uint8Array): GetCFHeaders {
  if (bytes.length !== 37) {
    throw new Error(`getcfheaders length ${bytes.length}, expected 37`);
  }
  const filterType = readFilterType(bytes, "getcfheaders");
  const startHeight = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getUint32(1, true);
  const stopHash = bytes.slice(5, 37);
  return { filterType, startHeight, stopHash };
}

export function decodeCFHeaders(bytes: Uint8Array): CFHeaders {
  if (bytes.length < 66) throw new Error("cfheaders truncated");
  const filterType = readFilterType(bytes, "cfheaders");
  const { hash: stopHash, next: afterStop } = readHash256(bytes, 1);
  const { hash: previousFilterHeader, next: afterPrev } = readHash256(
    bytes,
    afterStop,
  );
  const { value: count, length: countLen } = decodeCompactSize(
    bytes.subarray(afterPrev),
  );
  if (count > MAX_GETCFHEADERS_RANGE) {
    throw new Error(`cfheaders count ${count} exceeds max`);
  }
  const hashesStart = afterPrev + countLen;
  const expectedLen = hashesStart + count * 32;
  if (expectedLen !== bytes.length) {
    throw new Error("cfheaders length mismatch or trailing bytes");
  }
  const filterHashes: Uint8Array[] = [];
  let offset = hashesStart;
  for (let i = 0; i < count; i++) {
    const { hash, next } = readHash256(bytes, offset);
    filterHashes.push(hash);
    offset = next;
  }
  return { filterType, stopHash, previousFilterHeader, filterHashes };
}

export function decodeGetCFCheckpt(bytes: Uint8Array): GetCFCheckpt {
  if (bytes.length !== 33) {
    throw new Error(`getcfcheckpt length ${bytes.length}, expected 33`);
  }
  const filterType = readFilterType(bytes, "getcfcheckpt");
  const stopHash = bytes.slice(1, 33);
  return { filterType, stopHash };
}

export function decodeCFCheckpt(bytes: Uint8Array): CFCheckpt {
  if (bytes.length < 34) throw new Error("cfcheckpt truncated");
  const filterType = readFilterType(bytes, "cfcheckpt");
  const { hash: stopHash, next: afterStop } = readHash256(bytes, 1);
  const { value: count, length: countLen } = decodeCompactSize(
    bytes.subarray(afterStop),
  );
  if (count > MAX_CFCHECKPT_HEADERS) {
    throw new Error(`cfcheckpt count ${count} exceeds max`);
  }
  const headersStart = afterStop + countLen;
  const expectedLen = headersStart + count * 32;
  if (expectedLen !== bytes.length) {
    throw new Error("cfcheckpt length mismatch or trailing bytes");
  }
  const filterHeaders: Uint8Array[] = [];
  let offset = headersStart;
  for (let i = 0; i < count; i++) {
    const { hash, next } = readHash256(bytes, offset);
    filterHeaders.push(hash);
    offset = next;
  }
  return { filterType, stopHash, filterHeaders };
}
