import assert from 'node:assert/strict';
import test from 'node:test';
import { validPhoto } from '../src/photo.mjs';

const prefix = 'data:image/jpeg;base64,';
// One-pixel baseline JPEG used by the page tests.
const pixel = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB' +
  'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAAB' +
  'AAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/a' +
  'AAgBAQAAPwA//9k=', 'base64');
const uri = bytes => prefix + bytes.toString('base64');
const frame = pixel.indexOf(Buffer.from([0xff, 0xc0]));
const scan = pixel.indexOf(Buffer.from([0xff, 0xda]));

test('photo accepts a baseline JPEG and a progressive frame with multiple scans', () => {
  assert.equal(validPhoto(uri(pixel)), true);
  const image = Buffer.from(pixel);
  image[frame + 1] = 0xc2;
  image[scan + 8] = 0;
  const ac = Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 1, 63, 0, 0xff, 0, 0x3f]);
  assert.equal(validPhoto(uri(Buffer.concat([image.subarray(0, -2), ac, image.subarray(-2)]))), true);
});

test('photo requires a canonical JPEG data URI and caps the full string at 80000 characters', () => {
  const valid = uri(pixel);
  for (const value of [undefined, null, {}, [valid], '', prefix, valid + '\n', valid.slice(0, -1),
    valid.replace('jpeg', 'png'), valid.replace('base64', 'BASE64'), prefix + 'PHN2Zy8+']) {
    assert.equal(validPhoto(value), false);
  }
  const pad = size => {
    const comment = Buffer.alloc(size);
    comment.writeUInt16BE(0xfffe);
    comment.writeUInt16BE(size - 2, 2);
    return uri(Buffer.concat([pixel.subarray(0, 2), comment, pixel.subarray(2)]));
  };
  const max = Math.floor((80000 - prefix.length) / 4) * 3 - pixel.length;
  assert.equal(validPhoto(pad(max)), true);
  assert.equal(validPhoto(pad(max + 1)), false);
});

test('photo checks width and height independently and rejects malformed frame or scan headers', () => {
  for (const offset of [frame + 5, frame + 7]) {
    const image = Buffer.from(pixel);
    for (const size of [0, 1, 320, 321, 65535]) {
      image.writeUInt16BE(size, offset);
      assert.equal(validPhoto(uri(image)), size === 1 || size === 320);
    }
  }
  for (const [offset, byte] of [[0, 0], [frame + 1, 0xc3], [frame + 2, 255], [frame + 3, 0],
    [scan + 1, 0xc0], [scan + 3, 5], [pixel.length - 1, 0]]) {
    const image = Buffer.from(pixel);
    image[offset] = byte;
    assert.equal(validPhoto(uri(image)), false);
  }
  for (let i = 0; i < pixel.length; i++) assert.equal(validPhoto(uri(pixel.subarray(0, i))), false);
  assert.equal(validPhoto(uri(Buffer.concat([pixel, pixel]))), false);
});
