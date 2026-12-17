import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import ffmpeg from 'ffmpeg-static';
import { extract, selectFrames } from './media.mjs';
import { copy } from './clipboard.mjs';

test('시간순으로 첫 장면과 마지막 장면, 변화 직전과 직후를 최대 12장 유지한다', () => {
  const frame = value => Buffer.alloc(96 * 54, value);
  assert.deepEqual(selectFrames(frame(0)), [0]);
  assert.deepEqual(selectFrames(Buffer.concat([0, 1, 0, 100, 101].map(frame))), [0, 2, 3, 4]);
  const dense = selectFrames(Buffer.concat(Array.from({ length: 480 }, (_, i) => frame(i % 2 * 200))));
  assert.equal(dense.length, 12);
  assert.equal(dense.at(-1), 479);
  assert.throws(() => selectFrames(Buffer.alloc(0)), /프레임/);
  assert.throws(() => selectFrames(Buffer.alloc(481 * 96 * 54)), /120초/);
});

test('실제 MP4의 상태 변화와 한글 경로를 한 줄 요청문으로 전달하며 원본을 보존한다', t => {
  const dir = mkdtempSync(join(tmpdir(), 'reproclip-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const video = join(dir, '버그 1.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=12:d=2',
    '-vf', "drawbox=color=white:w=iw:h=ih:t=fill:enable='gte(t,1)'", '-c:v', 'libx264', video]);
  const before = readFileSync(video);
  const out = join(dir, '내 기록');
  const run = () => execFileSync(process.execPath, ['cli.mjs', 'analyze', video, '--out', out, '--copy', 'none'],
    { encoding: 'utf8', stdio: 'pipe' }).trim();
  const prompt = run();
  const saved = join(out, readdirSync(out)[0]);
  assert.equal(readFileSync(join(saved, 'prompt.txt'), 'utf8'), prompt);
  assert.ok(prompt.includes(JSON.stringify(saved)));
  assert.doesNotMatch(prompt, /[\n\r]|transcript/);
  for (const name of ['000.00s.png', '000.75s.png', '001.00s.png', '001.75s.png']) {
    assert.ok(prompt.includes(name));
    assert.equal(readFileSync(join(saved, name)).toString('ascii', 1, 4), 'PNG');
  }
  assert.notEqual(run(), prompt);
  assert.deepEqual(before, readFileSync(video));
  for (const mode of ['auto', 'file', 'prompt', 'path']) copy(mode, video, prompt, 'test');
});

test('화면이 소리보다 1초 늦게 시작해도 장면 변화는 재생 시간 2초에 맞춘다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'reproclip-offset-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const video = join(dir, 'offset.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'anullsrc=d=3',
    '-itsoffset', '1', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=12:d=2',
    '-vf', "drawbox=color=white:w=iw:h=ih:t=fill:enable='gte(t,2)'", '-fps_mode', 'passthrough',
    '-c:v', 'libx264', '-c:a', 'aac', video]);
  const frames = await extract(video, dir);
  assert.deepEqual(frames, ['000.00s.png', '001.75s.png', '002.00s.png', '002.75s.png']);
  const image = i => readFileSync(join(dir, frames[i]));
  assert.deepEqual(image(0), image(1));
  assert.notDeepEqual(image(1), image(2));
  assert.deepEqual(image(2), image(3));
});

test('녹화할 때 잘못된 옵션이면 실제 녹화나 복사를 시작하지 않는다', () => {
  for (const args of [['record', '--copy', 'unknown'], ['record', '--transcribe'], ['analyze'], ['record', 'other.mp4']]) {
    assert.throws(() => execFileSync(process.execPath, ['cli.mjs', ...args], { stdio: 'pipe' }),
      error => error.status === 1 && !error.stderr.toString().includes('녹화 준비'));
  }
});
