import { app, BrowserWindow, desktopCapturer, ipcMain, screen, session, systemPreferences } from 'electron';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { indicators } from './indicators.mjs';

export async function capture(settings, path, onStart, onBytes, signal, prepare) {
  const display = settings.display === 'cursor' ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) :
    screen.getAllDisplays().find(d => String(d.id) === settings.display);
  if (!display) throw new Error('선택한 화면이 연결되어 있지 않습니다. 녹화할 화면을 다시 선택하세요.');
  if (process.platform === 'darwin' && (settings.keys || settings.clicks) && !systemPreferences.isTrustedAccessibilityClient(true)) {
    throw new Error('입력 표시를 사용하려면 시스템 설정에서 손쉬운 사용과 입력 모니터링을 허용하거나 표시를 꺼 주세요.');
  }
  const isolated = session.fromPartition('reproclip-capture');
  const root = join(app.getAppPath(), 'recorder');
  const win = new BrowserWindow({ show: false, webPreferences: {
    preload: join(root, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false,
    session: isolated, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required',
  } });
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', e => e.preventDefault());
  const own = e => !win.isDestroyed() && e.sender === wc && e.senderFrame === wc.mainFrame;
  const permission = (sender, name) => sender === wc && (name === 'display-capture' || (name === 'media' && settings.mic));
  isolated.setPermissionCheckHandler(permission);
  isolated.setPermissionRequestHandler((sender, name, respond, details) => {
    respond(permission(sender, name) && (name === 'display-capture' || !details.mediaTypes?.includes('video')));
  });
  isolated.setDisplayMediaRequestHandler(async (request, callback) => {
    if (win.isDestroyed() || request.frame !== wc.mainFrame || signal.aborted) return callback(null);
    try {
      const screens = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
      const video = screens.find(s => s.display_id === String(display.id));
      if (!video || signal.aborted || win.isDestroyed()) return callback(null);
      callback({ video, ...(request.audioRequested && settings.systemAudio && { audio: 'loopback' }) });
    } catch { callback(null); }
  });
  let handle, timeout, release, total = 0, started = false;
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const deadline = ms => {
    clearTimeout(timeout);
    timeout = setTimeout(() => finish('녹화 응답 시간이 초과되었습니다. 화면 기록 또는 마이크 권한을 확인하세요.'), ms);
  };
  const stop = () => {
    deadline(10000);
    if (!win.isDestroyed()) wc.send('stop');
  };
  function begin(e) {
    if (!own(e) || started || signal.aborted) return;
    started = true;
    try {
      release = indicators(settings, display.bounds, screen, data => {
        if (!win.isDestroyed()) wc.send('indicator', data);
      });
      deadline(settings.seconds * 1000 + 10000);
      onStart();
    } catch (error) { finish(error.message); }
  }
  function end(e, error) { if (own(e)) finish(error); }
  try {
    handle = await open(path, 'wx', 0o600);
    ipcMain.handle('chunk', async (e, bytes) => {
      if (!own(e) || !(bytes instanceof Uint8Array) || bytes.length > 64 * 1024 * 1024) throw new Error('잘못된 영상 조각입니다.');
      await handle.writeFile(bytes);
      total += bytes.length;
      onBytes(total);
    });
    ipcMain.on('started', begin);
    ipcMain.on('finished', end);
    wc.once('render-process-gone', () => finish('녹화 프로세스가 종료되었습니다.'));
    await win.loadFile(join(root, 'capture.html'));
    if (prepare) await prepare(wc);
    if (signal.aborted) throw new Error('녹화 시작을 취소했습니다.');
    deadline(45000);
    signal.addEventListener('abort', stop, { once: true });
    const { mic, systemAudio, clicks, keys, fps, height, seconds } = settings;
    wc.send('begin', { mic, systemAudio, clicks, keys, fps, height, seconds });
    const error = await done;
    if (error) throw new Error(`녹화 실패: ${error} · 화면 기록 및 오디오 권한을 확인하세요.`);
    if (!total) throw new Error('저장된 영상이 없습니다. 다시 녹화하세요.');
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', stop);
    ipcMain.removeHandler('chunk');
    ipcMain.off('started', begin);
    ipcMain.off('finished', end);
    isolated.setDisplayMediaRequestHandler(null);
    isolated.setPermissionCheckHandler(null);
    isolated.setPermissionRequestHandler(null);
    if (!win.isDestroyed()) win.destroy();
    release?.();
    await handle?.close();
  }
}
