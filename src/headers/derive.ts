import { filterHeader } from "./filter-header.ts";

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
