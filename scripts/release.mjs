import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const names = ['ReproClip.dmg', 'ReproClip-Setup.exe'];
const releases = 'repos/DavidJeonKr/reproclip/releases';
const notes = `한국어 UI로 최대 120초까지 화면을 녹화합니다. 첫 사용 시 FFmpeg 다운로드에 동의해야 합니다.

- Apple Silicon Mac: ReproClip.dmg (개발자 인증서 서명 및 Apple 공증 없음)
- Windows x64: ReproClip-Setup.exe (코드 서명 없음)

설치 전 SHA256SUMS.txt와 다운로드한 파일의 SHA-256을 비교하세요.`;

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
