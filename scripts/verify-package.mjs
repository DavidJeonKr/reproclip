import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { listPackage } from '@electron/asar';

const mac = process.platform === 'darwin';
const app = resolve(mac ? 'dist/mac-arm64/ReproClip.app/Contents' : 'dist/win-unpacked');
const binary = mac ? `${app}/MacOS/ReproClip` : `${app}/ReproClip.exe`;
const resources = `${app}/${mac ? 'Resources' : 'resources'}`;
const archive = `${resources}/app.asar`;
const installer = mac ? 'dist/ReproClip.dmg' : 'dist/ReproClip-Setup.exe';
assert.ok(statSync(installer).size > 0);
if (mac) {
  execFileSync('codesign', ['--verify', '--deep', '--strict', `${app}/..`]);
  execFileSync('hdiutil', ['verify', installer]);
}
for (const name of ['THIRD-PARTY.txt', 'LGPL-3.0.txt', 'GPL-3.0.txt', 'ONNX-ThirdPartyNotices.txt',
  'uiohook-napi/binding.gyp', 'uiohook-napi/libuiohook/include/uiohook.h', 'uiohook-napi/src/lib/addon.c']) {
  assert.ok(existsSync(`${resources}/notices/${name}`), name);
}
for (const file of listPackage(archive)) {
  assert.doesNotMatch(file, /[/\\](?:ffmpeg-static|sharp|@img|\.cache|recordings)(?:[/\\]|$)|\.(?:mp4|webm|onnx)$/i);
}
const dir = mkdtempSync(resolve(tmpdir(), 'reproclip-check-'));
try {
  execFileSync(binary, ['--input-type=module', '-', archive, dir], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 180000,
    stdio: ['pipe', 'inherit', 'inherit'], input: `
      import assert from 'node:assert/strict';
      import { createRequire } from 'node:module';
      import { pathToFileURL } from 'node:url';
      import { execFileSync } from 'node:child_process';
      const [, , archive, dir] = process.argv;
      const root = pathToFileURL(archive).href;
      const load = createRequire(root + '/desktop/indicators.mjs');
      assert.equal(typeof load('uiohook-napi').uIOhook.start, 'function');
      assert.equal(typeof (await import(root + '/packaged/speech.mjs')).pipeline, 'function');
      const { ensureFFmpeg } = await import(root + '/desktop/ffmpeg.mjs');
      const media = await import(root + '/media.mjs');
      const ffmpeg = await ensureFFmpeg(dir, () => true);
      assert.equal(await ensureFFmpeg(dir, () => false), ffmpeg);
      const configuration = execFileSync(ffmpeg, ['-version'], { encoding: 'utf8' });
      assert.doesNotMatch(configuration, /--enable-nonfree/);
      assert.match(configuration, /--enable-libx264/);
      assert.match(configuration, /--enable-libx265/);
      media.useFFmpeg(ffmpeg);
      const input = dir + '/test.webm', result = dir + '/clip.mp4';
      execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=15:duration=2', '-c:v', 'libvpx', input]);
      await media.encode(input, dir + '/hevc.mp4', { codec: 'hevc', height: 720, fps: 15, seconds: 2 });
      await media.encode(input, result, { codec: 'h264', height: 720, fps: 15, seconds: 2 });
      assert.ok((await media.extract(result, dir)).length >= 2);
      console.log('PASS packaged native modules, verified FFmpeg download/cache, MP4 and PNG');
    `,
  });
} finally {
  rmSync(dir, { recursive: true });
}
