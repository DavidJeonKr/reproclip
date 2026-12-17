import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const names = ['ReproClip.dmg', 'ReproClip-Setup.exe'];
const releases = 'repos/DavidJeonKr/reproclip/releases';
const notes = `Record up to 120 seconds and paste a prompt with timestamped evidence into OpenCode. Choose English or Korean in General settings. On first use, approve the FFmpeg download, then press Record again.

- Apple Silicon Mac: ReproClip.dmg (no Developer ID signature or Apple notarization)
- Windows x64: ReproClip-Setup.exe (unsigned)

Check your download against SHA256SUMS.txt before installing. Your operating system may block these early builds.

Upgrading from v0.1.0? Existing profiles keep Korean. To switch to English, open 설정 → 일반 → 앱 언어. Back up settings.json before upgrading if you plan to roll back: v0.1.0 cannot read settings saved by v0.2.0.`;

export function checkTag(tag, version) {
  assert.match(tag, /^v\d+\.\d+\.\d+$/);
  assert.equal(tag, `v${version}`);
}

export function manifest(release) {
  assert.match(release.tag_name, /^v\d+\.\d+\.\d+$/);
  const assets = {};
  for (const name of names) {
    const asset = release.assets.find(item => item.name === name);
    assert.ok(asset && Number.isSafeInteger(asset.size) && asset.size > 0, `Invalid asset: ${name}`);
    assert.match(asset.digest, /^sha256:[0-9a-f]{64}$/);
    assets[name] = { size: asset.size, sha256: asset.digest.slice(7) };
  }
  return { version: release.tag_name, assets };
}

export function verifyDraft(release, expected) {
  assert.equal(release.draft, true);
  assert.deepEqual(manifest(release), expected);
}

function gh(...args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: 'pipe' }).trim();
}

async function publish(tag) {
  const matchingIds = () => gh('api', '--paginate', releases, '--jq',
    `.[] | select(.tag_name == "${tag}") | .id`);
  assert.equal(matchingIds(), '', `Release already exists: ${tag}`);
  const assets = {};
  for (const name of names) {
    const path = `dist/${name}`;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    assets[name] = { size: statSync(path).size, sha256: hash.digest('hex') };
  }
  const sums = 'dist/SHA256SUMS.txt';
  writeFileSync(sums, names.map(name => `${assets[name].sha256}  ${name}\n`).join(''));
  gh('release', 'create', tag, '--verify-tag', '--draft', '--title', `ReproClip ${tag}`,
    '--notes', notes, ...names.map(name => `dist/${name}`), sums);
  const id = matchingIds();
  assert.match(id, /^\d+$/);
  const endpoint = `${releases}/${id}`;
  verifyDraft(JSON.parse(gh('api', endpoint)), { version: tag, assets });
  gh('api', '--method', 'PATCH', endpoint, '-F', 'draft=false');
}

function pages() {
  let latest;
  try {
    latest = gh('api', `${releases}/latest`);
  } catch (error) {
    if (!error.stderr?.includes('HTTP 404')) throw error;
    console.log('No published release; using the page fallback.');
    return;
  }
  writeFileSync('docs/release.json', JSON.stringify(manifest(JSON.parse(latest)), null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = process.argv[2];
  if (command === 'pages') {
    pages();
  } else {
    assert.ok(command === 'check' || command === 'publish');
    const tag = process.env.GITHUB_REF_NAME;
    checkTag(tag, JSON.parse(readFileSync('package.json', 'utf8')).version);
    if (command === 'publish') await publish(tag);
  }
}
