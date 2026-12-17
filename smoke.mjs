import { app, BrowserWindow, ipcMain } from 'electron';
import { mkdtemp, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { capture } from './desktop/session.mjs';
import { defaults } from './desktop/settings.mjs';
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
  const settings = { ...defaults(dir, process.platform === 'darwin'), seconds: 3 };
  const raw = join(dir, 'capture.webm'), video = join(dir, 'clip.mp4');
  const ui = new BrowserWindow({ show: false, width: 820, height: 610, webPreferences: { preload: join(app.getAppPath(), 'desktop/preload.cjs') } });
  ipcMain.handle('snapshot', () => ({ settings, platform: process.platform, phase: 'idle', elapsed: 0, bytes: 0, displays: [], history: [] }));
  const actions = [];
  ipcMain.handle('action', (_, action) => { actions.push(action); return { settings, platform: process.platform, phase: 'starting', elapsed: 0, bytes: 0, displays: [], history: [] }; });
  await ui.loadFile(join(app.getAppPath(), 'ui/index.html'));
  await ui.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const check = () => { if (document.querySelector('#toggle')) resolve(true); else setTimeout(check, 25); };
    check(); setTimeout(() => reject(Error('UI failed')), 5000);
  })`);
  for (const [width, height] of [[820,610],[720,540]]) {
    ui.setContentSize(width,height);
    assert.equal(await ui.webContents.executeJavaScript(`document.body.scrollWidth <= innerWidth && document.querySelector('#toggle').getBoundingClientRect().bottom <= innerHeight`), true);
  }
  await ui.webContents.executeJavaScript(`document.querySelector('#toggle').click()`);
  const abort = new AbortController();
  let started = false, bytes = 0;
  await capture(settings, raw, () => { started = true; setTimeout(() => abort.abort(), 1750); },
    size => { bytes = size; }, abort.signal, synthetic);
  assert.deepEqual(actions, ['toggle']);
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
