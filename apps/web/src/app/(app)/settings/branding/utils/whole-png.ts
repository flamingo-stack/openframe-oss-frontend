const SIGNATURE_BYTES = 8;
/** A chunk around its data: length (4), type (4), then the data, then its checksum (4). */
const CHUNK_HEAD_BYTES = 8;
const CHECKSUM_BYTES = 4;
/** Set in the first letter of a chunk's type (lower case): an extra a decoder can do without, such as a text note. */
const EXTRA_CHUNK_BIT = 0x20;
const IEND = 0x49454e44;

/**
 * The file is a PNG from its signature to the closing `IEND`: every chunk fits in it, and the ones the picture is drawn
 * from match their checksums. The browser's decode does not tell: Firefox draws what is left of a file cut in half.
 * Decoders forgive a damaged extra chunk and anything after `IEND`, so this does too.
 */
export function isWholePng(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let start = SIGNATURE_BYTES;
  while (start + CHUNK_HEAD_BYTES + CHECKSUM_BYTES <= bytes.length) {
    const typeAt = start + 4;
    const checksumAt = start + CHUNK_HEAD_BYTES + view.getUint32(start);
    if (checksumAt + CHECKSUM_BYTES > bytes.length) return false;
    const isExtra = (bytes[typeAt] & EXTRA_CHUNK_BIT) !== 0;
    if (!isExtra && crc32(bytes.subarray(typeAt, checksumAt)) !== view.getUint32(checksumAt)) return false;
    if (view.getUint32(typeAt) === IEND) return true;
    start = checksumAt + CHECKSUM_BYTES;
  }
  return false;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

/** PNG's checksum, over a chunk's type and data. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
