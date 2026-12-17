import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray } from 'electron';
import { mkdir, mkdtemp, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { defaults, hasShortcutModifier, historyItem, load, recentHistory, save, shortcutNames, shortcutAllowed, togglePin, updateSettings } from './settings.mjs';
import { errorText, resolveLocale } from './locale.mjs';
import { capture } from './session.mjs';
import { analysisPrompt, encode, extract, transcribe, useFFmpeg } from '../media.mjs';
import { ensureFFmpeg } from './ffmpeg.mjs';
import { copy } from '../clipboard.mjs';

const mac = process.platform === 'darwin';
const file = join(app.getPath('userData'), 'settings.json');
const root = app.getAppPath();
let win, tray, idleIcon, activeIcon, settings, history, controller;
let quitting = false, busy = false, phase = 'idle', elapsed = 0, bytes = 0, message = '';
let shortcutCapture = false;
const actions = ['toggle', 'recopy', 'folder'];
const copyModes = new Map([['copyPrompt', 'prompt'], ['copyFile', 'file'], ['copyPath', 'path']]);
const locale = () => resolveLocale(settings?.uiLanguage, app.getLocale());
const t = (ko, en) => locale() === 'ko' ? ko : en;

function snapshot() {
  return { platform: process.platform, locale: locale(), phase, elapsed, bytes, message, settings,
    displays: screen.getAllDisplays().map((d, i) => ({ id: String(d.id), label: d.label || `${t('화면', 'Display')} ${i + 1}` })),
    history: history.map(({ dir, video, ...row }) => row) };
}

function publish(tick = false) {
  if (!win || win.isDestroyed() || quitting) return;
  win.webContents.send('state', snapshot());
  const live = phase === 'recording';
  const idle = phase === 'idle';
  const clock = [Math.floor(elapsed / 60), elapsed % 60].map(n => String(n).padStart(2, '0')).join(':');
  const status = live ? `${clock}  ${(bytes / 1048576).toFixed(1)} MB` : '';
  if (mac) tray.setTitle(status);
  tray.setToolTip(`ReproClip ${status || message}`.slice(0, 110));
  if (tick) return;
  tray.setImage(live ? activeIcon : idleIcon);
  const item = (name, label, index, enabled) => ({ label, enabled, accelerator: settings[shortcutNames[index]],
    registerAccelerator: false, click: () => dispatch(name) });
  tray.setContextMenu(Menu.buildFromTemplate([
    item('toggle', live ? t('녹화 중지', 'Stop recording') : idle ? t('녹화 시작', 'Start recording') : t('처리 중…', 'Processing…'), 0, live || idle),
    item('recopy', t('최근 클립 다시 복사', 'Copy latest clip again'), 1, idle && history.length > 0),
    item('folder', t('저장 폴더 열기', 'Open recordings folder'), 2, true), { type: 'separator' },
    ...Object.entries({ mic: t('마이크', 'Microphone'), systemAudio: t('시스템 소리', 'System audio'),
      clicks: t('마우스 클릭 표시', 'Show mouse clicks'), keys: t('조합키 표시', 'Show key combinations') }).map(([key, label]) =>
      ({ type: 'checkbox', checked: settings[key], label, enabled: idle, click: () => dispatch('settings', { [key]: !settings[key] }) })),
    { type: 'separator' }, { label: t('녹화 기록 및 설정…', 'Recordings and settings…'), click: show },
    { label: t('종료', 'Quit'), enabled: idle, click: () => dispatch('quit') },
  ]));
}

function show() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function inform(text, error = false) {
  message = text;
  publish();
  if (phase === 'starting' || phase === 'recording') return;
  if (error) show();
  if (settings.notify && !win.isVisible() && Notification.isSupported()) {
    const notice = new Notification({ title: 'ReproClip', body: text });
    notice.on('click', show);
    notice.show();
  }
}

function register(config) {
  globalShortcut.unregisterAll();
  for (const [i, key] of shortcutNames.entries()) {
    if (!globalShortcut.register(config[key], () => {
      const editing = shortcutCapture && win.isFocused();
      if (shortcutAllowed(phase, actions[i], editing)) dispatch(actions[i]);
      else if (editing && phase === 'idle') inform(t('이미 등록된 단축키입니다. 다른 조합을 입력하세요.',
        'This shortcut is already registered. Try another combination.'));
    })) {
      globalShortcut.unregisterAll();
      throw new Error(t(`단축키 ${config[key]} 등록 실패. 일반 설정에서 다른 조합을 지정하세요.`,
        `Could not register ${config[key]}. Choose another shortcut in settings.`));
    }
  }
}

async function configure(patch) {
  const next = updateSettings(settings, patch);
  const changed = shortcutNames.filter(key => next[key] !== settings[key]);
  if (changed.some(key => !hasShortcutModifier(next[key]))) {
    throw new Error(t('단축키에 Control, Command, Meta 또는 Super 키를 포함하세요.',
      'Include Control, Command, Meta or Super in the shortcut.'));
  }
  const hotkeys = changed.length > 0;
  const launch = next.launch !== settings.launch;
  const setLaunch = openAtLogin => app.setLoginItemSettings({ openAtLogin, args: mac ? [] : ['--background'] });
  try {
    if (hotkeys) register(next);
    if (launch) setLaunch(next.launch);
    await save(file, next, history);
  } catch (error) {
    if (launch) setLaunch(settings.launch);
    if (hotkeys) register(settings);
    throw error;
  }
  settings = next;
  message = '';
  publish();
}

async function copyResult(row, mode) {
  if (!row) throw new Error('다시 복사할 녹화가 없습니다.');
  if (mode === 'none') return t('저장 완료 · 자동 복사 꺼짐', 'Saved · Auto-copy off');
  if (mode !== 'prompt' && !(await stat(row.video)).isFile()) throw new Error('영상 파일을 찾지 못했습니다.');
  const text = ['auto', 'prompt'].includes(mode) ? await readFile(join(row.dir, 'prompt.txt'), 'utf8') : '';
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text + row.video) || text.length > 12000) throw new Error('안전하게 복사할 수 없는 경로 또는 요청문입니다.');
  try { copy(mode, row.video, text); } catch { throw new Error('복사하지 못했습니다. 최근 녹화에서 다시 복사해 주세요.'); }
  return { prompt: t('요청문을 복사했습니다. OpenCode에 붙여넣으세요.', 'Prompt copied. Paste it into OpenCode.'),
    auto: t('영상 파일과 요청문을 복사했습니다.', 'Video and prompt copied.'),
    file: t('영상 파일을 복사했습니다.', 'Video file copied.'), path: t('영상 경로를 복사했습니다.', 'Video path copied.') }[mode];
}

async function run(input) {
  let timer, raw;
  elapsed = bytes = 0;
  phase = input ? 'processing' : 'starting';
  message = input ? t('장면을 추출하는 중입니다.', 'Extracting frames…') : t('화면 기록 권한을 확인해 주세요.', 'Check screen recording permissions.');
  publish();
  try {
    let firstUse = false;
    useFFmpeg(await ensureFFmpeg(join(app.getPath('userData'), 'tools'), async ({ url, size }) => {
      show();
      const answer = await dialog.showMessageBox(win, {
        type: 'question', message: t('영상 처리에 필요한 FFmpeg를 다운로드할까요?', 'Download FFmpeg to process videos?'),
        detail: t(`ImageIO의 GitHub 저장소에서 ${Math.ceil(size / 1e6)} MB를 다운로드해 SHA-256을 검증한 후 이 기기에 저장합니다. 영상은 전송하지 않습니다.`,
          `ReproClip will download ${Math.ceil(size / 1e6)} MB from ImageIO on GitHub, verify the SHA-256 hash and save it on this device. No video is uploaded.`) + `\n\n${url}`,
        buttons: [t('다운로드', 'Download'), t('취소', 'Cancel')], defaultId: 0, cancelId: 1,
      });
      if (answer.response !== 0) return false;
      firstUse = true;
      message = t('FFmpeg 다운로드 및 파일 검증 중…', 'Downloading and verifying FFmpeg…');
      publish();
      return true;
    }));
    if (firstUse && !input) {
      message = t('FFmpeg 준비 완료. 녹화를 시작하려면 버튼이나 단축키를 다시 누르세요.', 'FFmpeg is ready. Press the button or shortcut again to start recording.');
      return;
    }
    await mkdir(settings.folder, { recursive: true, mode: 0o700 });
    const dir = await mkdtemp(join(settings.folder, new Date().toISOString().replaceAll(':', '-') + '-'));
    const video = input || join(dir, 'clip.mp4');
    const created = Date.now();
    if (!input) {
      raw = join(dir, 'capture.webm');
      controller = new AbortController();
      win.hide();
      await capture(settings, raw, () => {
        phase = 'recording';
        message = t('녹화 중 · 같은 단축키로 중지하세요.', 'Recording · Press the same shortcut to stop.');
        const start = Date.now();
        publish();
        timer = setInterval(() => { elapsed = Math.floor((Date.now() - start) / 1000); publish(true); }, 500);
      }, count => { bytes = count; }, controller.signal);
      clearInterval(timer);
      phase = 'processing';
      message = t('MP4 변환 및 주요 장면 추출 중…', 'Converting to MP4 and extracting key frames…');
      publish();
      await encode(raw, video, settings);
      await unlink(raw);
      raw = undefined;
    }
    const frames = await extract(video, dir);
    let transcript = false, warning = '';
    if (settings.transcribe && (settings.mic || settings.systemAudio || input)) {
      message = t('음성 전사 중 · 처음에는 모델을 내려받습니다.', 'Transcribing audio · The model downloads on first use.');
      publish();
      try {
        await transcribe(video, dir, settings.language, join(app.getPath('userData'), 'models'));
        transcript = true;
      } catch { warning = t('음성이 없거나 전사에 실패해 이미지만 사용합니다. ', 'No audio or transcription failed. Using images only. '); }
    }
    const prompt = analysisPrompt(dir, frames, transcript, settings.prompt, locale());
    await writeFile(join(dir, 'prompt.txt'), prompt, { flag: 'wx' });
    const row = { id: randomUUID(), dir, video, created, bytes: (await stat(video)).size, frames: frames.length, transcript };
    history = recentHistory([row, ...history]);
    await save(file, settings, history);
    inform(warning + await copyResult(row, settings.copy));
  } catch (error) {
    clearInterval(timer);
    const saved = raw && await stat(raw).catch(() => null);
    phase = 'idle';
    inform(errorText(error, locale()).slice(0, 350) + (saved?.size ? `\n${t('복구용 녹화 원본', 'Raw recording for recovery')}: ${raw}` : ''), true);
  } finally {
    clearInterval(timer);
    controller = undefined;
    phase = 'idle';
    elapsed = bytes = 0;
    publish();
  }
}

async function action(name, value) {
  if (name === 'toggle' && phase === 'recording') {
    controller.abort();
    return;
  }
  const selected = () => value === undefined ? history[0] : historyItem(history, value);
  if (name === 'folder' || name === 'reveal') {
    const row = name === 'reveal' && selected();
    if (name === 'reveal' && !row) throw new Error('녹화 기록을 찾지 못했습니다.');
    if (name === 'folder') await mkdir(settings.folder, { recursive: true });
    const folder = name === 'folder' ? settings.folder : row.dir;
    if (!(await stat(folder)).isDirectory()) throw new Error('폴더가 없습니다.');
    const error = await shell.openPath(folder);
    if (error) throw new Error(error);
    return;
  }
  if (phase !== 'idle') throw new Error('녹화나 처리가 끝난 후 다시 시도하세요.');
  if (name === 'toggle') void run();
  else if (name === 'settings') {
    if (value && Object.hasOwn(value, 'folder')) throw new Error('폴더 선택 창을 사용하세요.');
    await configure(value);
  } else if (name === 'pin') {
    const next = togglePin(history, value);
    await save(file, settings, next);
    history = next;
    message = '';
    publish();
  } else if (name === 'recopy') inform(await copyResult(selected(), settings.copy === 'none' ? 'prompt' : settings.copy));
  else if (copyModes.has(name)) inform(await copyResult(historyItem(history, value), copyModes.get(name)));
  else if (name === 'quit') setImmediate(() => app.quit());
  else if (name === 'import' || name === 'chooseFolder') {
    const pick = name === 'import';
    const { filePaths, canceled } = await dialog.showOpenDialog(win, pick ? {
      properties: ['openFile'], filters: [{ name: t('최대 120초', 'Up to 120 seconds'), extensions: ['mp4'] }],
    } : { properties: ['openDirectory', 'createDirectory'] });
    if (!canceled) {
      if (pick) void run(filePaths[0]);
      else await configure({ folder: filePaths[0] });
    }
  } else throw new Error('지원하지 않는 동작입니다.');
}

let queue = Promise.resolve();
function dispatch(name, value) {
  const next = queue.then(async () => {
    busy = true;
    try { await action(name, value); }
    catch (error) { throw new Error(errorText(error, locale()), { cause: error }); }
    finally { busy = false; }
    return snapshot();
  });
  queue = next.catch(error => inform(error.message, true));
  return next;
}

async function start() {
  ({ settings, history } = await load(file, defaults(app.getPath('videos'), mac, app.getLocale())));
  win = new BrowserWindow({ width: 820, height: 610, minWidth: 720, minHeight: 540, show: false,
    autoHideMenuBar: true, title: 'ReproClip', webPreferences: { sandbox: true, contextIsolation: true,
      nodeIntegration: false, preload: join(root, 'desktop/preload.cjs') } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  const setShortcutCapture = active => {
    win.webContents.setIgnoreMenuShortcuts(active);
    shortcutCapture = active;
  };
  const resetShortcutCapture = () => setShortcutCapture(false);
  win.on('blur', resetShortcutCapture);
  win.on('hide', resetShortcutCapture);
  win.webContents.on('did-start-loading', resetShortcutCapture);
  win.webContents.session.setPermissionRequestHandler((_, __, respond) => respond(false));
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(event, () => publish());
  for (const channel of ['snapshot', 'action']) ipcMain.handle(channel, (e, name, value) => {
    if (e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame) throw new Error(t('잘못된 요청입니다.', 'Invalid request.'));
    if (channel === 'action' && name === 'shortcutCapture') {
      if (typeof value !== 'boolean') throw new Error(t('잘못된 요청입니다.', 'Invalid request.'));
      setShortcutCapture(value);
      return;
    }
    return channel === 'snapshot' ? snapshot() : dispatch(name, value);
  });
  const icon = name => nativeImage.createFromPath(join(root, 'desktop', name)).resize({ width: 18 });
  idleIcon = icon(mac ? 'trayTemplate.png' : 'icon.png');
  if (mac) idleIcon.setTemplateImage(true);
  activeIcon = icon('active.png');
  tray = new Tray(idleIcon);
  if (!mac) tray.on('click', show);
  try { register(settings); } catch (error) { message = error.message; }
  publish();
  await win.loadFile(join(root, 'ui/index.html'));
  if (message || !(process.argv.includes('--background') || (mac && app.getLoginItemSettings().wasOpenedAtLogin))) show();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('app.reproclip.desktop');
  app.on('activate', show);
  app.on('second-instance', show);
  app.on('before-quit', e => {
    if (phase !== 'idle' || busy) {
      e.preventDefault();
      controller?.abort();
      inform(t('처리가 끝난 후 종료해 주세요.', 'Wait for processing to finish before quitting.'), true);
    } else quitting = true;
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.whenReady().then(start).catch(error => { dialog.showErrorBox('ReproClip', errorText(error, locale())); app.quit(); });
}
