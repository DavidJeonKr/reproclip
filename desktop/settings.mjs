import { readFile, rename, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { resolveLocale } from './locale.mjs';

export const shortcutNames = ['shortcut', 'copyShortcut', 'folderShortcut'];

export function shortcutAllowed(phase, action, editing = false) {
  return (phase === 'idle' && !editing) || (phase === 'recording' && action === 'toggle');
}

export function hasShortcutModifier(shortcut) {
  return /(?:^|\+)(?:Control|Ctrl|Command|Cmd|CommandOrControl|Meta|Super)\+/i.test(shortcut);
}

export function defaults(movies, mac, systemLocale = 'ko') {
  const prefix = mac ? 'Control+Alt+Command+' : 'Control+Alt+Shift+';
  return {
    folder: join(movies, 'ReproClip'), display: 'cursor', mic: false, systemAudio: false,
    clicks: false, keys: false, fps: 15, height: 1080, codec: 'h264', seconds: 120,
    copy: 'prompt', transcribe: true, uiLanguage: 'system',
    language: resolveLocale('system', systemLocale) === 'ko' ? 'korean' : 'english',
    prompt: '', launch: false, notify: true,
    shortcut: prefix + 'R', copyShortcut: prefix + 'C', folderShortcut: prefix + 'F',
  };
}

const choices = { fps: [15, 30, 60], height: [720, 1080, 2160], codec: ['h264', 'hevc'],
  copy: ['prompt', 'file', 'path', 'auto', 'none'], language: ['korean', 'english'], uiLanguage: ['system', 'en', 'ko'] };

export function updateSettings(current, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('설정 형식 오류');
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(current, key) || typeof value !== typeof current[key] || (choices[key] && !choices[key].includes(value))) {
      throw new Error(`설정 값 오류: ${key}`);
    }
    next[key] = value;
  }
  if (!Number.isInteger(next.seconds) || next.seconds < 1 || next.seconds > 120) throw new Error('최대 녹화 시간은 1~120초입니다.');
  if (!isAbsolute(next.folder) || /\p{Cc}/u.test(next.folder)) throw new Error('다른 저장 위치를 선택하세요.');
  if (!/^(cursor|-?\d+)$/.test(next.display) || next.prompt.length > 2000) throw new Error('화면 또는 요청문 설정을 확인하세요.');
  for (const key of shortcutNames) {
    if (!/^(?:(?:Control|Ctrl|Command|Cmd|Alt|Option|Shift|Super|Meta|CommandOrControl)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space)$/i.test(next[key])) {
      throw new Error('보조 키와 문자, 숫자 또는 기능 키를 함께 지정하세요.');
    }
  }
  if (new Set(shortcutNames.map(k => next[k])).size < 3) throw new Error('다른 기능과 단축키가 겹칩니다.');
  return next;
}

const pinLimit = 10;

export function historyItem(history, id) {
  const row = typeof id === 'string' && id && history.find(item => item.id === id);
  if (!row) throw new Error('녹화 기록을 찾지 못했습니다.');
  return row;
}

export function togglePin(history, id) {
  const row = historyItem(history, id);
  if (!row.pinned && history.filter(item => item.pinned).length >= pinLimit) {
    throw new Error('최대 10개까지 고정할 수 있습니다.');
  }
  return history.map(item => item === row ? { ...row, pinned: !row.pinned } : item);
}

export function recentHistory(rows) {
  let pins = 0;
  const normalized = rows.map(row => ({ ...row, pinned: row.pinned === true && ++pins <= pinLimit }));
  let remaining = 50 - Math.min(pins, pinLimit);
  return normalized.filter(row => row.pinned || remaining-- > 0);
}

export async function load(file, initial) {
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'));
    const rows = saved.history.filter(row =>
      typeof row.id === 'string' && row.id && typeof row.video === 'string' && typeof row.dir === 'string' &&
      isAbsolute(row.video) && isAbsolute(row.dir) && Number.isFinite(row.created));
    return { settings: updateSettings({ ...initial, uiLanguage: 'ko' }, saved.settings), history: recentHistory(rows) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('설정 파일을 읽지 못했습니다. 원본을 유지합니다: ' + file);
    return { settings: initial, history: [] };
  }
}

export async function save(file, settings, history) {
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify({ settings, history }), { mode: 0o600 });
  await rename(temp, file);
}
