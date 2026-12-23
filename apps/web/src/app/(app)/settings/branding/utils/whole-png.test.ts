import { describe, expect, it } from 'vitest';
import { pngChunk, pngFile, pngOf } from '../branding.fixtures';
import { isWholePng } from './whole-png';

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());
const isWhole = async (file: Blob) => isWholePng(await bytesOf(file));

const HEADER = pngChunk('IHDR', new Uint8Array(13));
const PICTURE = pngChunk('IDAT', new Uint8Array([1, 2, 3, 4]));
const NOTE = pngChunk('tEXt', new Uint8Array([5, 6, 7]));
const END = pngChunk('IEND', new Uint8Array());
/** The chunk with its last data byte changed and its checksum left as it was. */
const damaged = (chunk: Uint8Array) => {
  const copy = new Uint8Array(chunk);
  copy[copy.length - 5] ^= 0xff;
  return copy;
};

describe('isWholePng', () => {
  it('takes a PNG that ends with IEND, whatever follows it', async () => {
    expect(await isWhole(pngOf([HEADER, NOTE, PICTURE, PICTURE, END]))).toBe(true);
    expect(await isWhole(new Blob([pngOf([HEADER, PICTURE, END]), 'appended by a tool']))).toBe(true);
  });

  it('refuses a file cut at any byte', async () => {
    const bytes = await bytesOf(pngFile(32));
    const taken = Array.from({ length: bytes.length }, (_, end) => end).filter(end => isWholePng(bytes.slice(0, end)));
    expect(taken).toEqual([]);
  });

  it('refuses a damaged picture, but not a damaged note, which decoders skip', async () => {
    expect(await isWhole(pngOf([HEADER, damaged(PICTURE), END]))).toBe(false);
    expect(await isWhole(pngOf([HEADER, damaged(NOTE), PICTURE, END]))).toBe(true);
  });
});
