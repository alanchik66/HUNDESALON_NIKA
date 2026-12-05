import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { extractProductionArtifact } from './lib/production-artifact-archive.mjs';
import { productionZipFixture } from './lib/production-artifact-zip-fixture.mjs';

function fixture(t, entries) {
  const root = mkdtempSync(path.join(tmpdir(), 'nika-artifact-zip-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const directory = path.join(root, 'extracted');
  const archivePath = path.join(root, 'artifact.zip');
  mkdirSync(directory);
  const zip = productionZipFixture(entries);
  writeFileSync(archivePath, zip.bytes);
  return { root, directory, archivePath, expectedDigest: zip.digest };
}

test('GitHub ZIP32 Unix regular files, data descriptors, stored files and empty files extract exactly', t => {
  const f = fixture(t, [
    { name: 'config/', mode: 0o040755, method: 0, flags: 0 },
    { name: 'config/release-manifest.json', content: '{"commit":"reviewed"}' },
    { name: 'de/index.html', content: '<html>Geprüft 🐕</html>', flags: 0x808 },
    { name: 'assets/plain.txt', content: 'stored', method: 0, flags: 0 },
    { name: 'assets/empty.txt' },
  ]);
  const result = extractProductionArtifact(f);
  assert.equal(result.archiveDigest, f.expectedDigest);
  assert.equal(result.entries, 5);
  assert.equal(readFileSync(path.join(f.directory, 'de/index.html'), 'utf8'), '<html>Geprüft 🐕</html>');
  assert.equal(readFileSync(path.join(f.directory, 'assets/plain.txt'), 'utf8'), 'stored');
  assert.equal(readFileSync(path.join(f.directory, 'assets/empty.txt')).length, 0);
});

test('ZIP digest mismatch stops before any file is extracted', t => {
  const f = fixture(t, [{ name: 'config/release-manifest.json', content: 'original' }]);
  assert.throws(() => extractProductionArtifact({ ...f, expectedDigest: `sha256:${'0'.repeat(64)}` }), /ZIP digest mismatch/u);
  assert.deepEqual(readdirSync(f.directory), []);
});

test('unsafe, colliding and link paths fail before extraction', t => {
  const cases = [
    [{ name: '../outside' }], [{ name: '/absolute' }], [{ name: 'C:/absolute' }],
    [{ name: 'dir\\outside' }], [{ name: 'a/../outside' }], [{ name: 'a//file' }],
    [{ name: 'a./file' }], [{ name: 'a /file' }], [{ name: 'NUL.txt' }], [{ name: 'a\u0000b' }],
    [{ name: 'link', mode: 0o120777, content: '../outside' }], [{ name: 'pipe', mode: 0o010644 }],
    [{ name: 'dir', mode: 0o040755 }], [{ name: 'dir/', mode: 0o040755, content: 'hidden' }],
    [{ name: 'file' }, { name: 'FILE' }], [{ name: 'file' }, { name: 'file/child' }],
    [{ name: 'dir/' }, { name: 'dir' }],
  ];
  for (const entries of cases) {
    const f = fixture(t, [{ name: 'first-safe-file', content: 'must not be written' }, ...entries]);
    assert.throws(() => extractProductionArtifact(f), /Invalid production artifact ZIP/u, JSON.stringify(entries));
    assert.deepEqual(readdirSync(f.directory), []);
  }
});

test('unsupported encryption, compression, mismatched names and excessive declared content fail closed', t => {
  for (const entry of [
    { name: 'encrypted', flags: 9 }, { name: 'method', method: 12 },
    { name: 'central', localName: 'different' }, { name: 'huge', size: 128 * 1024 * 1024 + 1 },
  ]) {
    const f = fixture(t, [entry]);
    assert.throws(() => extractProductionArtifact(f), /Invalid production artifact ZIP/u);
    assert.deepEqual(readdirSync(f.directory), []);
  }
});

test('matching archive SHA does not excuse a bad CRC or uncompressed length', t => {
  for (const entry of [
    { name: 'file', content: 'actual content', checksum: 0 },
    { name: 'file', content: 'actual content', size: 20 },
    { name: 'file', content: 'actual content', size: 1 },
    { name: 'file', content: 'actual content', size: 1, method: 0 },
  ]) {
    const f = fixture(t, [entry]);
    assert.throws(() => extractProductionArtifact(f), /checksum differs|size|larger|buffer/u);
    assert.deepEqual(readdirSync(f.directory), []);
  }
});

test('extraction rejects a symbolic link to the archive', t => {
  const f = fixture(t, [{ name: 'file', content: 'safe' }]);
  const archiveLink = path.join(f.root, 'archive-link');
  try {
    symlinkSync(f.archivePath, archiveLink, 'file');
  } catch (error) {
    if (process.platform === 'win32' && error.code === 'EPERM') {
      t.skip('Windows does not grant this process file-symlink creation privileges.');
      return;
    }
    throw error;
  }
  assert.throws(() => extractProductionArtifact({ ...f, archivePath: archiveLink }), /regular bounded archive/u);
});

test('extraction requires a fresh physical destination and rejects oversized archives', t => {
  const f = fixture(t, [{ name: 'file', content: 'safe' }]);
  const directoryLink = path.join(f.root, 'directory-link');
  symlinkSync(f.directory, directoryLink, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => extractProductionArtifact({ ...f, directory: directoryLink }), /fresh destination/u);
  assert.throws(() => extractProductionArtifact({ ...f, archivePath: 'relative.zip' }), /absolute paths/u);
  writeFileSync(path.join(f.directory, 'existing'), 'preserve');
  assert.throws(() => extractProductionArtifact(f), /fresh destination/u);
  assert.equal(readFileSync(path.join(f.directory, 'existing'), 'utf8'), 'preserve');
  rmSync(path.join(f.directory, 'existing'));
  truncateSync(f.archivePath, 512 * 1024 * 1024 + 1);
  assert.throws(() => extractProductionArtifact(f), /regular bounded archive/u);
});
