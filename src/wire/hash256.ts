export function requireHash32(hash: Uint8Array, label: string): void {
  if (hash.length !== 32) {
    throw new Error(`${label} must be 32 bytes, got ${hash.length}`);
  }
}

export function readHash256(bytes: Uint8Array, offset: number): {
  hash: Uint8Array;
  next: number;
} {
  if (offset + 32 > bytes.length) throw new Error("truncated hash256");
  return { hash: bytes.slice(offset, offset + 32), next: offset + 32 };
}

export function writeHash256(hash: Uint8Array): Uint8Array {
  requireHash32(hash, "hash");
  return hash.slice();
}
