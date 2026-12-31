/* Reads and writes ZIP files, for .flab files and backups. Nothing in one is trusted: names are never used as paths, sizes
   are checked before anything is unpacked, and every part has to match its checksum. */
const fs = require('node:fs');
const zlib = require('node:zlib');
const { tr } = require('./i18n');

/* a message that is meant for the person who opened the file */
class Unreadable extends Error {}
const broken = () => new Unreadable(tr('It is damaged, or it is not a Fermat file.'));

function bytesAt(handle, from, length) {
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const read = fs.readSync(handle, buffer, done, length - done, from + done);
    if (!read) throw broken();
    done += read;
  }
  return buffer;
}

/* the list at the end of a ZIP: name -> where that part is */
function parts(handle, size, most = 2000) {
  const tail = bytesAt(handle, Math.max(0, size - 65557), Math.min(size, 65557));
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > tail.length) throw broken();
  const count = tail.readUInt16LE(end + 10);
  const length = tail.readUInt32LE(end + 12);
  const start = tail.readUInt32LE(end + 16);
  if (count > most || start + length > size) throw broken();
  const list = bytesAt(handle, start, length);
  const found = new Map();
  for (let at = 0, n = 0; n < count; n++) {
    if (at + 46 > list.length || list.readUInt32LE(at) !== 0x02014b50) throw broken();
    const part = {
      flags: list.readUInt16LE(at + 8),
      method: list.readUInt16LE(at + 10),
      crc: list.readUInt32LE(at + 16),
      packed: list.readUInt32LE(at + 20),
      size: list.readUInt32LE(at + 24),
      header: list.readUInt32LE(at + 42),
    };
    const name = list.readUInt16LE(at + 28);
    found.set(list.toString('utf8', at + 46, at + 46 + name), part);
    at += 46 + name + list.readUInt16LE(at + 30) + list.readUInt16LE(at + 32);
  }
  return found;
}

/* the bytes of a part as they are in the file, still packed */
function raw(handle, size, part) {
  if (part.header + 30 > size) throw broken();
  const head = bytesAt(handle, part.header, 30);
  const from = part.header + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (head.readUInt32LE(0) !== 0x04034b50 || from + part.packed > size) throw broken();
  return bytesAt(handle, from, part.packed);
}

function unpack(handle, size, part, most) {
  if (part.flags & 1 || ![0, 8].includes(part.method) || part.size > most || part.packed > most) throw broken();
  let data = raw(handle, size, part);
  if (part.method === 8) {
    try {
      data = zlib.inflateRawSync(data, { maxOutputLength: Math.max(1, part.size) });
    } catch {
      throw broken();
    }
  }
  if (data.length !== part.size || zlib.crc32(data) !== part.crc) throw broken();
  return data;
}

function opened(file, run) {
  const handle = fs.openSync(file, 'r');
  try {
    return run(handle, fs.fstatSync(handle).size);
  } finally {
    fs.closeSync(handle);
  }
}

const stored = (data) => ({ method: 0, crc: zlib.crc32(data), size: data.length, body: data });
const squeezed = (data) => ({ method: 8, crc: zlib.crc32(data), size: data.length, body: zlib.deflateRawSync(data) });

/* list: [{ name, method, crc, size, body }], as made by stored() and squeezed() */
function zip(list) {
  const out = [];
  const index = [];
  let at = 0;
  for (const { name: text, method, crc, size, body } of list) {
    const name = Buffer.from(text);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x800, 6); /* names are UTF-8 */
    head.writeUInt16LE(method, 8);
    head.writeUInt16LE(0x21, 12); /* 1 January 1980. The time of saving is in lab.json */
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(size, 22);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    head.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(at, 42);
    out.push(head, name, body);
    index.push(entry, name);
    at += head.length + name.length + body.length;
  }
  const length = index.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(list.length, 8);
  end.writeUInt16LE(list.length, 10);
  end.writeUInt32LE(length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, ...index, end]);
}

module.exports = { Unreadable, broken, opened, parts, raw, unpack, stored, squeezed, zip };
