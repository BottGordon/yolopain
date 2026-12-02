// JPEGs are already compressed. A stored ZIP keeps export CPU use predictable.
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
export function crc32(bytes) {
  let value = 0xffffffff;
  for (const b of bytes) value = table[(value ^ b) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
export async function makeZip(entries) {
  const parts = [],
    directory = [];
  let offset = 0,
    count = 0;
  for (const { name, content } of entries) {
    if (count >= 65535 || name.startsWith('/') || name.split('/').includes('..'))
      throw Error('Invalid ZIP entry.');
    const filename = encoder.encode(name);
    const blob = content instanceof Blob ? content : new Blob([content]);
    const size = blob.size,
      crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    if (size >= 0xffffffff || offset + size >= 0xffffffff) throw Error('Export is too large.');
    const local = new Uint8Array(30),
      l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x800, true);
    l.setUint16(12, 33, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, size, true);
    l.setUint32(22, size, true);
    l.setUint16(26, filename.length, true);
    const central = new Uint8Array(46),
      c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x800, true);
    c.setUint16(14, 33, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, filename.length, true);
    c.setUint32(42, offset, true);
    parts.push(local, filename, blob);
    directory.push(central, filename);
    offset += 30 + filename.length + size;
    count++;
  }
  const directorySize = directory.reduce((sum, b) => sum + b.length, 0);
  const end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, count, true);
  e.setUint16(10, count, true);
  e.setUint32(12, directorySize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}
