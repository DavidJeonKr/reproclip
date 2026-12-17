import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInstaller, ensureFFmpeg } from './ffmpeg.mjs';

const base = 'https://raw.githubusercontent.com/imageio/imageio-binaries/f8f64710ea88e7e4a352c0f7d8c0deac9f5fd685/ffmpeg/';
const mac = 'ffmpeg-macos-aarch64-v7.1';
const install = createInstaller('darwin', 'arm64', {
  size: 3, sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
});

async function temporaryDirectory(t) {
  const dir = await mkdtemp(join(tmpdir(), 'repro-ffmpeg-'));
  t.after(() => rm(dir, { recursive: true }));
  return dir;
}

test('지원하지 않는 환경에서는 동의 요청과 다운로드를 하지 않는다', async t => {
  const dir = await temporaryDirectory(t);
  const unexpected = t.mock.fn();
  await assert.rejects(ensureFFmpeg(dir, unexpected, { platform: 'darwin', arch: 'x64', fetch: unexpected }), /지원하지/);
  assert.equal(unexpected.mock.callCount(), 0);
});

test('고정 주소와 바이트 크기를 알리고 명시적인 동의 없이는 다운로드하지 않는다', async t => {
  const dir = await temporaryDirectory(t);
  const fetch = t.mock.fn();
  for (const [platform, arch, name, size, answer] of [
    ['darwin', 'arm64', mac, 49368728, false],
    ['win32', 'x64', 'ffmpeg-win-x86_64-v7.1.exe', 87638016, 'true'],
  ]) {
    const consent = t.mock.fn(async () => answer);
    await assert.rejects(ensureFFmpeg(dir, consent, { platform, arch, fetch }), /동의하지/);
    assert.deepEqual(consent.mock.calls[0].arguments, [{ url: base + name, size }]);
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await readdir(dir), []);
});

test('검증한 파일만 설치하고 캐시의 해시를 매번 다시 확인한다', async t => {
  const dir = await temporaryDirectory(t);
  const file = join(dir, mac);
  const consent = t.mock.fn(async () => true);
  const fetch = t.mock.fn(async (url, options) => {
    assert.equal(url, base + mac);
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response('abc');
  });
  assert.equal(await install(dir, consent, fetch), file);
  assert.equal(await readFile(file, 'utf8'), 'abc');
  if (process.platform !== 'win32') assert.ok((await stat(file)).mode & 0o100);
  assert.equal(await install(dir, consent, fetch), file);
  assert.equal(consent.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 1);
  await writeFile(file, 'bad');
  assert.equal(await install(dir, consent, fetch), file);
  assert.equal(consent.mock.callCount(), 2);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(await readFile(file, 'utf8'), 'abc');
  assert.deepEqual(await readdir(dir), [mac]);
});

test('검증 실패·리디렉트·통신 오류 시 기존 파일을 보존하고 임시 파일만 지운다', async t => {
  const dir = await temporaryDirectory(t);
  const file = join(dir, mac);
  await writeFile(file, 'original');
  for (const [fetch, message] of [
    [() => new Response('abd'), /SHA-256/],
    [() => new Response('ab'), /크기가 일치하지/],
    [() => new Response('abcd'), /크기를 초과/],
    [() => new Response(null, { status: 302 }), /응답/],
    [() => { throw new Error('offline'); }, /다운로드하지 못했습니다/],
  ]) {
    await assert.rejects(install(dir, () => true, fetch), message);
    assert.deepEqual(await readdir(dir), [mac]);
    assert.equal(await readFile(file, 'utf8'), 'original');
  }
});
