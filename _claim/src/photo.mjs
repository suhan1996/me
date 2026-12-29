import { Buffer } from 'node:buffer';

const prefix = 'data:image/jpeg;base64,';

// Check the JPEG envelope and dimensions without decoding the image on the server.
export function validPhoto(value) {
  if (typeof value !== 'string' || value.length > 80000 || !value.startsWith(prefix)) return false;
  const encoded = value.slice(prefix.length);
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 4 || bytes.toString('base64') !== encoded || bytes.readUInt16BE(0) !== 0xffd8) return false;
  let frame = false;
  let scanned = false;
  let pos = 2;
  while (pos < bytes.length) {
    if (bytes[pos++] !== 0xff) return false;
    while (bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    if (marker === 0xd9) return scanned && pos === bytes.length;
    if (pos + 2 > bytes.length) return false;
    const length = bytes.readUInt16BE(pos);
    if (length < 2 || pos + length > bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc2) { // Baseline or progressive frame.
      if (frame || length < 11 || bytes[pos + 2] !== 8 || length !== 8 + 3 * bytes[pos + 7]) return false;
      const height = bytes.readUInt16BE(pos + 3);
      const width = bytes.readUInt16BE(pos + 5);
      if (!height || !width || height > 320 || width > 320) return false;
      frame = true;
    } else if (marker === 0xda) { // Scan data ends at the next unescaped marker.
      if (!frame || length < 8 || length !== 6 + 2 * bytes[pos + 2]) return false;
      pos += length;
      const start = pos;
      while (pos < bytes.length) {
        if (bytes[pos] !== 0xff) pos++;
        else if (bytes[pos + 1] === 0 || (bytes[pos + 1] >= 0xd0 && bytes[pos + 1] <= 0xd7)) pos += 2;
        else break;
      }
      if (pos === start) return false;
      scanned = true;
      continue;
    } else if (!(marker >= 0xe0 && marker <= 0xef) && ![0xdb, 0xc4, 0xdd, 0xfe].includes(marker)) {
      return false;
    }
    pos += length;
  }
  return false;
}
