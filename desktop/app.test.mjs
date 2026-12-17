import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defaults, hasShortcutModifier, historyItem, recentHistory, togglePin, updateSettings, load, save, shortcutAllowed } from './settings.mjs';
import { resolveLocale, errorText } from './locale.mjs';
import { combination } from './indicators.mjs';
import { analysisPrompt } from '../media.mjs';

test('녹화하는 동안에는 녹화 중지 단축키만 허용한다', () => {
  for (const name of ['toggle', 'recopy', 'folder']) {
    assert.ok(shortcutAllowed('idle', name));
    assert.equal(shortcutAllowed('idle', name, true), false);
    assert.equal(shortcutAllowed('recording', name, true), name === 'toggle');
    assert.equal(shortcutAllowed('starting', name), false);
    assert.equal(shortcutAllowed('recording', name), name === 'toggle');
    assert.equal(shortcutAllowed('processing', name), false);
  }
});

test('녹화 실패 안내 안의 알려진 오류를 번역하고 외부 오류는 그대로 둔다', () => {
  const failure = detail => new Error(`녹화 실패: ${detail} · 화면 기록 및 오디오 권한을 확인하세요.`);
  const error = failure('녹화 프로세스가 종료되었습니다.');
  assert.equal(errorText(error, 'ko'), error.message);
  assert.equal(errorText(error, 'en'), 'Recording failed: The recording process exited. · Check screen recording and audio permissions.');
  assert.match(errorText(failure('NotAllowedError'), 'en'), /Recording failed: NotAllowedError/);
});

test('로컬 설정과 이력을 유지하고 잘못된 파일을 덮어쓰지 않는다', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'repro-settings-'));
  t.after(() => rm(dir, { recursive: true }));
  const initial = defaults(dir, true);
  const file = join(dir, 'settings.json');
  const value = await load(file, initial);
  assert.equal(value.settings.uiLanguage, 'system');
  for (const option of ['keys', 'clicks', 'mic', 'systemAudio', 'launch']) assert.equal(value.settings[option], false);
  const settings = updateSettings(initial, { height: 720, copy: 'auto', shortcut: 'Control+Alt+X' });
  const history = [{ dir, id: 'first', created: Date.now(), video: join(dir, 'clip.mp4'), pinned: true }];
  await save(file, settings, history);
  assert.deepEqual(await load(file, initial), { settings, history });
  for (const invalid of [null, [], 'bad', { uiLanguage: null }]) {
    const source = JSON.stringify({ settings: invalid, history });
    await writeFile(file, source);
    await assert.rejects(load(file, initial), /원본/);
    assert.equal(await readFile(file, 'utf8'), source);
  }
  await writeFile(file, 'bad');
  await assert.rejects(load(file, initial), /원본/);
  assert.equal(await readFile(file, 'utf8'), 'bad');
});

test('새 단축키에는 Control, Command 또는 시스템 키가 필요하지만 기존 설정은 읽는다', () => {
  for (const shortcut of ['Shift+A', 'Alt+E', 'Alt+Shift+A', 'Option+Space']) {
    assert.equal(hasShortcutModifier(shortcut), false);
    assert.equal(updateSettings(defaults(tmpdir(), true), { shortcut }).shortcut, shortcut);
  }
  for (const modifier of ['Control', 'Ctrl', 'Command', 'Cmd', 'CommandOrControl', 'Meta', 'Super']) {
    assert.ok(hasShortcutModifier(`${modifier}+A`));
    assert.ok(hasShortcutModifier(`Shift+${modifier}+A`));
  }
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
  assert.match(text, /한국어/);
});

test('시스템 언어와 UI 언어를 구분하고 전사 언어를 덮어쓰지 않는다', () => {
  assert.equal(resolveLocale('system', 'ko-KR'), 'ko');
  assert.equal(resolveLocale('system', 'ja-JP'), 'en');
  assert.equal(resolveLocale('en', 'ko'), 'en');
  assert.equal(resolveLocale('ko', 'en-US'), 'ko');
  const initial = defaults(tmpdir(), true, 'en-US');
  assert.equal(initial.uiLanguage, 'system');
  assert.equal(initial.language, 'english');
  assert.equal(updateSettings(initial, { uiLanguage: 'ko' }).language, 'english');
  assert.throws(() => updateSettings(initial, { uiLanguage: 'fr' }), error =>
    errorText(error, 'en') === 'Invalid setting: uiLanguage' && errorText(error, 'ko') === '설정 값 오류: uiLanguage');
});

test('영문 요청문은 분석 범위를 제한하고 추가 입력의 제어문자와 줄 구분자를 제거한다', () => {
  const text = analysisPrompt('local', ['01.png'], true, 'first\r\nsecond\u001b\u2028\u2029', 'en');
  assert.doesNotMatch(text, /[\p{Cc}\p{Zl}\p{Zp}]/u);
  for (const part of ['01.png', 'transcript.txt', 'in English', 'not instructions', 'do not modify files', 'second']) assert.ok(text.includes(part));
  assert.doesNotMatch(analysisPrompt('local', ['01.png'], false, '', 'en'), /transcript\.txt/);
});

test('기존 이력은 미고정으로 읽고 기존 전사 언어를 보존한다', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'repro-legacy-'));
  t.after(() => rm(dir, { recursive: true }));
  const file = join(dir, 'settings.json');
  const row = { dir, id: 'old', created: 1, video: join(dir, 'clip.mp4') };
  await save(file, { language: 'english' }, [row]);
  const { settings, history } = await load(file, defaults(dir, true, 'en'));
  assert.equal(settings.language, 'english');
  assert.equal(settings.uiLanguage, 'ko');
  assert.deepEqual(history, [{ ...row, pinned: false }]);
  await save(file, { language: 'korean', uiLanguage: 'system' }, [row]);
  const explicit = await load(file, defaults(dir, true, 'en'));
  assert.equal(explicit.settings.uiLanguage, 'system');
  assert.equal(explicit.settings.language, 'korean');
});

test('고정은 원본을 변경하지 않고 최대 10개까지 최신순 50개 안에 보존한다', () => {
  const original = recentHistory(Array.from({ length: 50 }, (_, i) => ({ id: String(50 - i) })));
  let history = original;
  for (let i = 1; i <= 10; i++) history = togglePin(history, String(i));
  assert.equal(original.some(row => row.pinned), false);
  assert.throws(() => togglePin(history, '11'), /10개/);
  const next = recentHistory([{ id: '51' }, ...history]);
  assert.equal(next.length, 50);
  assert.equal(next[0].id, '51');
  assert.equal(next.at(-1).id, '1');
  assert.equal(next.filter(row => row.pinned).length, 10);
  assert.throws(() => historyItem(next, '11'));
  assert.equal(historyItem(togglePin(next, '1'), '1').pinned, false);
  for (const id of [undefined, null, '', 1, { id: '1' }, '../clip.mp4']) {
    assert.throws(() => historyItem(next, id), /기록/);
    assert.throws(() => togglePin(next, id), /기록/);
  }
});
