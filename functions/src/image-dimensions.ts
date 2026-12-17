/** Read the PNG header without allocating or inflating its image data. */
export function pngDims(bytes: Buffer): { w: number; h: number } | null {
  if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47
    || bytes.readUInt32BE(4) !== 0x0d0a1a0a || bytes.toString('ascii', 12, 16) !== 'IHDR') {
    return null;
  }
  return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
}
