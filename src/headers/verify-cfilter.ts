import { equalBytes } from "../bytes.ts";
import { deriveFilterHeaders } from "./derive.ts";
import { filterHash, filterHeader } from "./filter-header.ts";

export function verifyFilterHeaderChain(options: {
  prevHeader: Uint8Array;
  filterHashes: Uint8Array[];
  expectedHeaders?: Uint8Array[];
  expectedTipHeader?: Uint8Array;
}): boolean {
  const derived = deriveFilterHeaders(
    options.prevHeader,
    options.filterHashes,
  );

  if (options.expectedHeaders !== undefined) {
    if (derived.length !== options.expectedHeaders.length) return false;
    for (let i = 0; i < derived.length; i++) {
      if (!equalBytes(derived[i]!, options.expectedHeaders[i]!)) return false;
    }
  }

  if (options.expectedTipHeader !== undefined) {
    if (derived.length === 0) return false;
    const tip = derived[derived.length - 1]!;
    if (!equalBytes(tip, options.expectedTipHeader)) return false;
  }

  return true;
}

export function verifyCFilterAgainstHeader(options: {
  filterBytes: Uint8Array;
  previousFilterHeader: Uint8Array;
  expectedFilterHeader: Uint8Array;
}): boolean {
  const fh = filterHash(options.filterBytes);
  const header = filterHeader(fh, options.previousFilterHeader);
  return equalBytes(header, options.expectedFilterHeader);
}
