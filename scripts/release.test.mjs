import assert from 'node:assert/strict';
import test from 'node:test';
import { checkTag, manifest, verifyDraft } from './release.mjs';

const mac = 'ReproClip.dmg';
const win = 'ReproClip-Setup.exe';
const release = {
  draft: true, tag_name: 'v0.1.0',
  assets: [
    { name: win, size: 20, digest: `sha256:${'b'.repeat(64)}` },
    { name: mac, size: 10, digest: `sha256:${'a'.repeat(64)}` },
    { name: 'SHA256SUMS.txt' },
  ],
};

test('only an exact numeric package tag is accepted', () => {
  checkTag('v0.1.0', '0.1.0');
  assert.throws(() => checkTag('v0.1.1', '0.1.0'));
  assert.throws(() => checkTag('v0.1.0-beta', '0.1.0-beta'));
});

test('Pages uses both GitHub asset digests and rejects missing or malformed assets', () => {
  assert.deepEqual(manifest(release), {
    version: 'v0.1.0', assets: {
      [mac]: { size: 10, sha256: 'a'.repeat(64) },
      [win]: { size: 20, sha256: 'b'.repeat(64) },
    },
  });
  assert.throws(() => manifest({ ...release, assets: release.assets.slice(1) }));
  const invalid = structuredClone(release);
  invalid.assets[1].digest = 'sha256:bad';
  assert.throws(() => manifest(invalid));
});

test('publish requires a draft matching both local sizes and hashes', () => {
  const expected = manifest(release);
  verifyDraft(release, expected);
  assert.throws(() => verifyDraft({ ...release, draft: false }, expected));
  for (const name of [mac, win]) {
    const changed = structuredClone(expected);
    changed.assets[name].size++;
    assert.throws(() => verifyDraft(release, changed));
    changed.assets[name].size--;
    changed.assets[name].sha256 = 'c'.repeat(64);
    assert.throws(() => verifyDraft(release, changed));
  }
});
