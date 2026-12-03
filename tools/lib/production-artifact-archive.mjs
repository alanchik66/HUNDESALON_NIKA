import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_FILE_BYTES = 128 * 1024 * 1024;
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const MAX_ENTRIES = 20_000;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const invalid = message => new Error(`Invalid production artifact ZIP: ${message}`);

function safeName(bytes) {
  let name;
  try { name = decoder.decode(bytes); } catch { throw invalid('entry name is not UTF-8'); }
  const directory = name.endsWith('/');
  const parts = (directory ? name.slice(0, -1) : name).split('/');
  if (!name || /[\\:\u0000-\u001f\u007f]/u.test(name) || name.startsWith('/') ||
      parts.some(part => !part || part === '.' || part === '..' || /[. ]$/u.test(part) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part))) {
    throw invalid('unsafe entry path');
  }
  return { name, parts, directory };
}

function readEntries(bytes) {
  let end = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65_557); offset--) {
    if (bytes.readUInt32LE(offset) === 0x06054b50 && offset + 22 + bytes.readUInt16LE(offset + 20) === bytes.length) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw invalid('missing end record');
  const count = bytes.readUInt16LE(end + 10);
  const centralSize = bytes.readUInt32LE(end + 12);
  const centralOffset = bytes.readUInt32LE(end + 16);
  if (bytes.readUInt16LE(end + 4) || bytes.readUInt16LE(end + 6) || bytes.readUInt16LE(end + 8) !== count ||
      !count || count > MAX_ENTRIES || centralOffset === 0xffffffff || centralSize === 0xffffffff ||
      centralOffset + centralSize !== end) {
    throw invalid('unsupported multi-disk, ZIP64 or central directory');
  }
  const entries = [];
  const names = new Map();
  let offset = centralOffset;
  let total = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50) throw invalid('invalid entry record');
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const checksum = bytes.readUInt32LE(offset + 16);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const size = bytes.readUInt32LE(offset + 24);
    const nameSize = bytes.readUInt16LE(offset + 28);
    const extraSize = bytes.readUInt16LE(offset + 30);
    const commentSize = bytes.readUInt16LE(offset + 32);
    const mode = bytes.readUInt32LE(offset + 38) >>> 16;
    const localOffset = bytes.readUInt32LE(offset + 42);
    const next = offset + 46 + nameSize + extraSize + commentSize;
    if (next > end || bytes.readUInt16LE(offset + 34) || (flags & ~0x808) || ![0, 8].includes(method) ||
        size > MAX_FILE_BYTES || compressedSize > MAX_FILE_BYTES || localOffset === 0xffffffff ||
        localOffset + 30 > centralOffset) throw invalid('unsupported or excessive entry');
    const rawName = bytes.subarray(offset + 46, offset + 46 + nameSize);
    const entry = safeName(rawName);
    const type = mode & 0o170000;
    if (![0, 0o100000, 0o040000].includes(type) || (type === 0o040000 && !entry.directory) ||
        (entry.directory && size !== 0)) throw invalid('links and special entries are not allowed');
    const key = entry.parts.join('/').toLowerCase();
    if (names.has(key)) throw invalid('duplicate entry path');
    names.set(key, entry.directory);
    total += size;
    if (total > MAX_TOTAL_BYTES) throw invalid('uncompressed size exceeds the limit');
    if (bytes.readUInt32LE(localOffset) !== 0x04034b50 || bytes.readUInt16LE(localOffset + 6) !== flags ||
        bytes.readUInt16LE(localOffset + 8) !== method) throw invalid('local header differs from the central directory');
    const localNameSize = bytes.readUInt16LE(localOffset + 26);
    const localExtraSize = bytes.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameSize + localExtraSize;
    if (start + compressedSize > centralOffset || localNameSize !== nameSize ||
        !bytes.subarray(localOffset + 30, localOffset + 30 + localNameSize).equals(rawName)) {
      throw invalid('invalid local entry range or name');
    }
    if (!(flags & 8) && (bytes.readUInt32LE(localOffset + 14) !== checksum ||
        bytes.readUInt32LE(localOffset + 18) !== compressedSize || bytes.readUInt32LE(localOffset + 22) !== size)) {
      throw invalid('local sizes or checksum differ');
    }
    entries.push({ ...entry, method, checksum, size, compressedSize, start });
    offset = next;
  }
  if (offset !== end) throw invalid('unexpected central directory bytes');
  for (const entry of entries) {
    for (let depth = 1; depth < entry.parts.length; depth++) {
      if (names.get(entry.parts.slice(0, depth).join('/').toLowerCase()) === false) {
        throw invalid('a file is also used as a parent directory');
      }
    }
  }
  return { entries, total };
}

function ensureDirectory(directory) {
  try { mkdirSync(directory); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const state = lstatSync(directory);
  if (!state.isDirectory() || state.isSymbolicLink()) throw invalid('destination contains a link or non-directory');
}

/** GitHub's immutable ZIP is hashed before a bounded, fresh-directory extraction. */
export function extractProductionArtifact({ archivePath, expectedDigest, directory }) {
  if (!path.isAbsolute(archivePath || '') || !path.isAbsolute(directory || '') ||
      !/^sha256:[a-f0-9]{64}$/u.test(expectedDigest || '')) throw invalid('absolute paths and SHA256 are required');
  const archive = lstatSync(archivePath);
  const destination = lstatSync(directory);
  if (!archive.isFile() || archive.isSymbolicLink() || archive.size > MAX_ARCHIVE_BYTES ||
      !destination.isDirectory() || destination.isSymbolicLink() || readdirSync(directory).length) {
    throw invalid('a regular bounded archive and a fresh destination are required');
  }
  const bytes = readFileSync(archivePath);
  const archiveDigest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  if (archiveDigest !== expectedDigest) throw new Error('Production artifact ZIP digest mismatch.');
  const { entries, total } = readEntries(bytes);
  const root = realpathSync(directory);
  for (const entry of entries) {
    let parent = root;
    const directories = entry.directory ? entry.parts : entry.parts.slice(0, -1);
    for (const part of directories) {
      parent = path.join(parent, part);
      ensureDirectory(parent);
    }
    if (entry.directory) continue;
    const compressed = bytes.subarray(entry.start, entry.start + entry.compressedSize);
    const content = entry.method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: Math.max(1, entry.size) });
    if (content.length !== entry.size || (crc32(content) >>> 0) !== entry.checksum) {
      throw invalid('uncompressed size or checksum differs');
    }
    writeFileSync(path.join(parent, entry.parts.at(-1)), content, { flag: 'wx', mode: 0o644 });
  }
  return { archiveDigest, archiveBytes: bytes.length, entries: entries.length, uncompressedBytes: total };
}
