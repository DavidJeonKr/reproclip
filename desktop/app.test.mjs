import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defaults, updateSettings, load, save, shortcutAllowed } from './settings.mjs';
import { combination } from './indicators.mjs';
import { analysisPrompt } from '../media.mjs';

test('녹화하는 동안에는 녹화 중지 단축키만 허용한다', () => {
  for (const name of ['toggle', 'recopy', 'folder']) {
    assert.ok(shortcutAllowed('idle', name));
    assert.equal(shortcutAllowed('starting', name), false);
    assert.equal(shortcutAllowed('recording', name), name === 'toggle');
    assert.equal(shortcutAllowed('processing', name), false);
  }
});

test('로컬 설정과 이력을 유지하고 잘못된 파일을 덮어쓰지 않는다', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'repro-settings-'));
  t.after(() => rm(dir, { recursive: true }));
  const initial = defaults(dir, true);
  const file = join(dir, 'settings.json');
  const value = await load(file, initial);
  for (const option of ['keys', 'clicks', 'mic', 'systemAudio', 'launch']) assert.equal(value.settings[option], false);
  const settings = updateSettings(initial, { height: 720, copy: 'auto', shortcut: 'Control+Alt+X' });
  const history = [{ dir, id: 'first', created: Date.now(), video: join(dir, 'clip.mp4') }];
  await save(file, settings, history);
  assert.deepEqual(await load(file, initial), { settings, history });
  await writeFile(file, 'bad');
  await assert.rejects(load(file, initial), /원본/);
  assert.equal(await readFile(file, 'utf8'), 'bad');
});

test('단축키 충돌 및 범위 밖 설정을 거절한다', () => {
  const current = defaults(tmpdir(), false);
  for (const patch of [{ shortcut: current.copyShortcut }, { shortcut: 'A' }, { folder: '..' }, { fps: 12 },
    { mic: 'true' }, { seconds: 121 }, { seconds: 0 }, { codec: 'raw' }, { copy: 'bad' }, { injected: true }]) {
    assert.throws(() => updateSettings(current, patch));
  }
});

test('조합키는 일반 문자, Shift 문자, Windows AltGr 문자를 보내지 않는다', () => {
  const keys = { 1: 'A', 2: 'Shift' };
  for (const mods of [{}, { shiftKey: true }, { ctrlKey: true, altKey: true }]) {
    assert.equal(combination({ keycode: 1, ...mods }, keys, false), undefined);
  }
  assert.equal(combination({ keycode: 1, metaKey: true }, keys, true), 'Cmd + A');
  assert.equal(combination({ keycode: 2, metaKey: true }, keys, true), undefined);
});

test('추가 요청문의 줄바꿈은 터미널에서 명령으로 제출되지 않는다', () => {
  const text = analysisPrompt('home', ['01.png'], false, '한 줄\r\n다음\u001b[2J');
  assert.doesNotMatch(text, /[\p{Cc}]/u);
  assert.match(text, /01.png/);
});
