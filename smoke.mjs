import { app, BrowserWindow, ipcMain } from 'electron';
import { mkdtemp, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { capture } from './desktop/session.mjs';
import { defaults, togglePin, updateSettings } from './desktop/settings.mjs';
import { resolveLocale } from './desktop/locale.mjs';
import { encode, extract } from './media.mjs';

async function synthetic(wc) {
  await wc.executeJavaScript(`navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement('canvas'); c.width=640; c.height=360;
    const ctx = c.getContext('2d'); const stream=c.captureStream(15);
    let i=0; setInterval(()=>{ctx.fillStyle=i++ < 12 ? '#242424' : '#fdfdfd';ctx.fillRect(0,0,640,360)},60);
    return stream;
  }; true`);
}

async function smoke() {
  const dir = await mkdtemp(join(tmpdir(), 'repro-smoke-'));
  const settings = { ...defaults(dir, process.platform === 'darwin', 'en-US'), seconds: 3 };
  const raw = join(dir, 'capture.webm'), video = join(dir, 'clip.mp4');
  const ui = new BrowserWindow({ show: false, width: 820, height: 610, webPreferences: { preload: join(app.getAppPath(), 'desktop/preload.cjs') } });
  const state = { settings, platform: process.platform, locale: 'en', phase: 'idle', elapsed: 0, bytes: 0, displays: [],
    history: ['new', 'old'].map((id,i) => ({ id, created: Date.now() - i * 60000, frames: 5, bytes: 1024 })) };
  ipcMain.handle('snapshot', () => state);
  const actions = [];
  ipcMain.handle('action', (_, action, value) => {
    actions.push([action, value]);
    if (action === 'shortcutCapture') return ui.webContents.setIgnoreMenuShortcuts(value);
    if (action === 'settings') {
      state.settings = updateSettings(state.settings, value);
      state.locale = resolveLocale(state.settings.uiLanguage, 'en-US');
    }
    if (action === 'pin') state.history = togglePin(state.history, value);
    if (action === 'copyPath') state.message = '영상 경로를 복사했습니다.';
    if (action === 'toggle') state.phase = 'starting';
    return state;
  });
  await ui.loadFile(join(app.getAppPath(), 'ui/index.html'));
  await ui.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const check = () => { if (document.querySelector('#toggle')) resolve(true); else setTimeout(check, 25); };
    check(); setTimeout(() => reject(Error('UI failed')), 5000);
  })`);
  for (const [width, height] of [[820,610],[720,540]]) {
    ui.setContentSize(width,height);
    assert.equal(await ui.webContents.executeJavaScript(`document.body.scrollWidth <= innerWidth && document.querySelector('#toggle').getBoundingClientRect().bottom <= innerHeight`), true);
  }
  await ui.webContents.executeJavaScript(`(async () => {
    const get = selector => document.querySelector(selector);
    const wait = async selector => {
      const end = performance.now() + 3000;
      while (!get(selector)) {
        if (performance.now() > end) throw Error('Missing: ' + selector);
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      return get(selector);
    };
    const limit = await wait('html[lang=en] input[type=number]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(limit, '4');
    limit.dispatchEvent(new Event('input', { bubbles: true }));
    await Promise.resolve();
    limit.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: get('#clicks') }));
    await Promise.resolve();
    get('#clicks').click();
    await wait('#clicks:checked');
    (await wait('#tab-general')).click();
    const lang = await wait('#uiLanguage');
    lang.value = 'ko';
    lang.dispatchEvent(new Event('change', { bubbles: true }));
    (await wait('html[lang=ko] #shortcut:enabled')).click();
    const cancel = await wait('#shortcut[aria-pressed=true]');
    cancel.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
    (await wait('#shortcut[aria-pressed=false]')).click();
    const shortcut = await wait('#shortcut[aria-pressed=true]');
    for (const modifiers of [{shiftKey: true}, {altKey: true}, {shiftKey: true, altKey: true}]) {
      shortcut.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'A', ...modifiers, bubbles: true }));
      await Promise.resolve();
      if (shortcut.getAttribute('aria-pressed') !== 'true') throw Error('Accepted a typing shortcut');
    }
    shortcut.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', key: 'j', ctrlKey: true, altKey: true, bubbles: true }));
    await wait('#shortcut [title="Control+Alt+J"]');
    (await wait('[data-id=old] [data-action=pin]:enabled')).click();
    await wait('article:first-of-type[data-id=old] [data-action=pin][aria-pressed=true]');
    get('[data-id=old] [data-action=copyOptions]').click();
    (await wait(':popover-open [data-action=copyPath]')).click();
    await wait('.notice[role=status]');
    (await wait('#toggle:enabled')).click();
    await wait('#toggle:disabled[aria-label="녹화 준비 중"]');
    await wait('[data-id=old] [data-action=reveal]:enabled');
    await wait('#shortcut:disabled');
  })()`);
  const abort = new AbortController();
  let started = false, bytes = 0;
  await capture(settings, raw, () => { started = true; setTimeout(() => abort.abort(), 1750); },
    size => { bytes = size; }, abort.signal, synthetic);
  assert.deepEqual(actions, [['settings', { seconds: 4 }], ['settings', { clicks: true }],
    ['settings', { uiLanguage: 'ko' }], ['shortcutCapture', true], ['shortcutCapture', false],
    ['shortcutCapture', true], ['shortcutCapture', false], ['settings', { shortcut: 'Control+Alt+J' }],
    ['pin', 'old'], ['copyPath', 'old'], ['toggle', undefined]]);
  assert.equal(state.settings.copy, 'prompt');
  assert.equal(state.settings.language, 'english');
  console.log('PASS language, shortcut capture, pinned history and one-off copy IPC');
  assert.ok(started && bytes > 0 && bytes === (await stat(raw)).size);
  await encode(raw, video, settings);
  const frames = await extract(video, dir);
  assert.ok(frames.length >= 3);
  console.log('PASS UI + IPC + synthetic MediaRecorder + early stop + MP4 + frames', frames);
  const tabVideo = join(dir, 'tab.webm');
  await capture({ ...settings, seconds: 1 }, tabVideo, () => {}, () => {}, new AbortController().signal, wc => {
    wc.session.setDisplayMediaRequestHandler((_, respond) => respond({video: ui.webContents.mainFrame}));
  });
  assert.ok((await stat(tabVideo)).size > 0);
  console.log('PASS private getDisplayMedia tab + automatic stop');
  ui.destroy();
  await rm(dir, { recursive: true });
}

setTimeout(() => app.exit(2), 30000).unref();
app.whenReady().then(smoke).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
