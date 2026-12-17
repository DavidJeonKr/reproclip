import test from 'node:test';
import assert from 'node:assert/strict';
import { captureArgs, parseMacDevices } from './capture.mjs';

const devices = [
  'AVFoundation video devices:',
  '[0] FaceTime HD Camera',
  '[1] External Camera',
  '[2] Capture screen 0',
  '[10] Capture screen 1',
  'AVFoundation audio devices:',
  '[0] MacBook Pro 마이크',
  '[3] Capture screen 2',
].map(line => `[AVFoundation indev @ 0x123] ${line}`).join('\r\n');
const options = { output: '/session dir/clip.mp4', seconds: 120 };

test('macOS 화면과 오디오 목록은 번호가 겹쳐도 구분한다', () => {
  assert.deepEqual(parseMacDevices(devices), {
    screens: [{ index: '2', name: 'Capture screen 0' }, { index: '10', name: 'Capture screen 1' }],
    microphones: [{ index: '0', name: 'MacBook Pro 마이크' }, { index: '3', name: 'Capture screen 2' }],
  });
});

test('macOS 기본값은 첫 화면과 무음이며 지정한 화면과 마이크만 사용한다', () => {
  const silent = captureArgs('darwin', options, devices);
  assert.equal(silent[silent.indexOf('-i') + 1], 'Capture screen 0:none');
  for (const flag of ['-capture_cursor', '-capture_mouse_clicks']) {
    assert.equal(silent[silent.indexOf(flag) + 1], '1');
    assert.ok(silent.indexOf(flag) < silent.indexOf('-i'));
  }
  assert.ok(silent.includes('-an'));
  const audio = captureArgs('darwin', { ...options, screen: '10', mic: '0' }, devices);
  assert.equal(audio[audio.indexOf('-i') + 1], 'Capture screen 1:0');
  assert.ok(audio.includes('0:a:0'));
  assert.ok(audio.includes('aac'));
});

test('화면 이름과 접두사가 겹치는 카메라가 있으면 해당 화면의 자동·수동 선택을 거부한다', () => {
  for (const name of ['Capture screen 0 Camera', 'Capture screen 0']) {
    const conflict = devices.replace('External Camera', name);
    for (const screen of [undefined, '2']) {
      assert.throws(() => captureArgs('darwin', { ...options, screen }, conflict), /화면 이름/);
    }
    const safe = captureArgs('darwin', { ...options, screen: '10' }, conflict);
    assert.ok(safe.includes('Capture screen 1:none'));
  }
});

test('카메라, 오디오 번호, 목록 누락, 입력 구분자 삽입은 거부한다', () => {
  for (const screen of ['0', '1', '3', '2:0', '99']) {
    assert.throws(() => captureArgs('darwin', { ...options, screen }, devices), /화면/);
  }
  assert.throws(() => captureArgs('darwin', options), /화면/);
  assert.throws(() => captureArgs('darwin', { ...options, mic: '0:1' }, devices), /마이크/);
});

test('Windows는 전체 화면과 명시한 dshow 입력만 사용한다', () => {
  const silent = captureArgs('win32', options);
  assert.ok(silent.includes('gdigrab') && silent.includes('desktop') && silent.includes('-an'));
  assert.ok(!silent.includes('dshow'));
  const mic = 'USB 마이크 (High Definition Audio)';
  const audio = captureArgs('win32', { ...options, mic });
  assert.deepEqual(audio.slice(audio.indexOf('dshow'), audio.indexOf('dshow') + 3), ['dshow', '-i', `audio=${mic}`]);
  assert.ok(audio.includes('1:a:0') && audio.includes('aac'));
  assert.throws(() => captureArgs('win32', { ...options, screen: '0' }), /Windows/);
  assert.throws(() => captureArgs('win32', { ...options, mic: 'mic:video=camera' }), /마이크/);
});

test('두 플랫폼의 출력 형식과 덮어쓰기 방지', () => {
  for (const platform of ['darwin', 'win32']) {
    const args = captureArgs(platform, options, devices);
    assert.ok(args.includes('-n'));
    assert.equal(args.at(-1), options.output);
    for (const [key, value] of Object.entries({ '-t': '120', '-framerate': '15', '-r': '15', '-c:v': 'libx264', '-pix_fmt': 'yuv420p' })) {
      assert.equal(args[args.indexOf(key) + 1], value);
    }
    assert.match(args[args.indexOf('-vf') + 1], /min\(1920,iw\).*min\(1080,ih\).*force_original_aspect_ratio=decrease:force_divisible_by=2/);
  }
});

test('잘못된 시간과 미지원 플랫폼은 거부한다', () => {
  for (const seconds of [0, 121, 1.5, '1', undefined]) {
    assert.throws(() => captureArgs('win32', { ...options, seconds }), /시간/);
  }
  assert.throws(() => captureArgs('linux', options), /macOS와 Windows/);
});
