import {
  FILTER_TYPE_BASIC,
  MAX_CFCHECKPT_HEADERS,
  MAX_CFILTER_BYTES,
  MAX_GETCFHEADERS_RANGE,
} from "./constants.ts";
import { encodeCompactSize } from "./compact-size.ts";
import { requireHash32 } from "./hash256.ts";
import type {
  CFCheckpt,
  CFHeaders,
  CFilter,
  GetCFCheckpt,
  GetCFHeaders,
  GetCFilters,
} from "./types.ts";

function writeUint32LE(out: Uint8Array, offset: number, value: number): void {
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(
    offset,
    value,
    true,
  );
}

export function encodeGetCFilters(msg: GetCFilters): Uint8Array {
  requireHash32(msg.stopHash, "stopHash");
  if (
    !Number.isInteger(msg.startHeight) ||
    msg.startHeight < 0 ||
    msg.startHeight > 0xffffffff
  ) {
    throw new Error("startHeight out of range");
  }
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  const out = new Uint8Array(1 + 4 + 32);
  out[0] = msg.filterType;
  writeUint32LE(out, 1, msg.startHeight);
  out.set(msg.stopHash, 5);
  return out;
}

export function encodeCFilter(msg: CFilter): Uint8Array {
  requireHash32(msg.blockHash, "blockHash");
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  if (msg.filterBytes.length > MAX_CFILTER_BYTES) {
    throw new Error(
      `cfilter filterBytes length ${msg.filterBytes.length} exceeds max ${MAX_CFILTER_BYTES}`,
    );
  }
  const len = encodeCompactSize(msg.filterBytes.length);
  const out = new Uint8Array(1 + 32 + len.length + msg.filterBytes.length);
  out[0] = msg.filterType;
  out.set(msg.blockHash, 1);
  out.set(len, 33);
  out.set(msg.filterBytes, 33 + len.length);
  return out;
}

export function encodeGetCFHeaders(msg: GetCFHeaders): Uint8Array {
  requireHash32(msg.stopHash, "stopHash");
  if (
    !Number.isInteger(msg.startHeight) ||
    msg.startHeight < 0 ||
    msg.startHeight > 0xffffffff
  ) {
    throw new Error("startHeight out of range");
  }
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  const out = new Uint8Array(1 + 4 + 32);
  out[0] = msg.filterType;
  writeUint32LE(out, 1, msg.startHeight);
  out.set(msg.stopHash, 5);
  return out;
}

export function encodeCFHeaders(msg: CFHeaders): Uint8Array {
  requireHash32(msg.stopHash, "stopHash");
  requireHash32(msg.previousFilterHeader, "previousFilterHeader");
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  if (msg.filterHashes.length > MAX_GETCFHEADERS_RANGE) {
    throw new Error(`filterHashes length ${msg.filterHashes.length} exceeds max`);
  }
  for (let i = 0; i < msg.filterHashes.length; i++) {
    requireHash32(msg.filterHashes[i]!, `filterHashes[${i}]`);
  }
  const count = encodeCompactSize(msg.filterHashes.length);
  const out = new Uint8Array(
    1 + 32 + 32 + count.length + msg.filterHashes.length * 32,
  );
  out[0] = msg.filterType;
  out.set(msg.stopHash, 1);
  out.set(msg.previousFilterHeader, 33);
  out.set(count, 65);
  let offset = 65 + count.length;
  for (const hash of msg.filterHashes) {
    out.set(hash, offset);
    offset += 32;
  }
  return out;
}

export function encodeGetCFCheckpt(msg: GetCFCheckpt): Uint8Array {
  requireHash32(msg.stopHash, "stopHash");
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  const out = new Uint8Array(1 + 32);
  out[0] = msg.filterType;
  out.set(msg.stopHash, 1);
  return out;
}

export function encodeCFCheckpt(msg: CFCheckpt): Uint8Array {
  requireHash32(msg.stopHash, "stopHash");
  if (msg.filterType !== FILTER_TYPE_BASIC) {
    throw new Error(`unsupported filter type ${msg.filterType}`);
  }
  if (msg.filterHeaders.length > MAX_CFCHECKPT_HEADERS) {
    throw new Error(
      `filterHeaders length ${msg.filterHeaders.length} exceeds max`,
    );
  }
  for (let i = 0; i < msg.filterHeaders.length; i++) {
    requireHash32(msg.filterHeaders[i]!, `filterHeaders[${i}]`);
  }
  const count = encodeCompactSize(msg.filterHeaders.length);
  const out = new Uint8Array(
    1 + 32 + count.length + msg.filterHeaders.length * 32,
  );
  out[0] = msg.filterType;
  out.set(msg.stopHash, 1);
  out.set(count, 33);
  let offset = 33 + count.length;
  for (const header of msg.filterHeaders) {
    out.set(header, offset);
    offset += 32;
  }
  return out;
}
