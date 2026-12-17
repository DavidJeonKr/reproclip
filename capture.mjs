import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const probeTimeoutMs = 10000;
const captureGraceMs = 10000;

function checkPlatform(platform) {
  if (!['darwin', 'win32'].includes(platform)) {
    throw new Error('화면 녹화는 macOS와 Windows에서만 지원합니다.');
  }
}

export function parseMacDevices(stderr) {
  const videos = [];
  const microphones = [];
  let section;
  for (const line of stderr.split(/\r?\n/)) {
    const text = line.replace(/^\[AVFoundation indev @ [^\]]+\]\s*/i, '').trim();
    if (text === 'AVFoundation video devices:') section = 'video';
    if (text === 'AVFoundation audio devices:') section = 'audio';
    const match = /^\[(\d+)\]\s+(.+)$/.exec(text);
    if (!match) continue;
    const [, index, name] = match;
    if (section === 'video') {
      videos.push({ index, name });
    } else if (section === 'audio') {
      microphones.push({ index, name });
    }
  }
  const screens = videos.filter(video => /^Capture screen \d+$/.test(video.name));
  // AVFoundation matches camera names by prefix before resolving screen names.
  for (const screen of screens) {
    if (videos.some(video => video !== screen && video.name.startsWith(screen.name))) {
      screen.ambiguous = true;
    }
  }
  return { screens, microphones };
}

function ffmpegError(stderr) {
  const detail = stderr?.trim().split(/\r?\n/).slice(-4).join('\n');
  return new Error(detail ? `ffmpeg 실행 실패:\n${detail}` : 'ffmpeg 실행 경로와 권한을 확인하세요.');
}

async function probe(ffmpeg) {
  checkPlatform(process.platform);
  const mac = process.platform === 'darwin';
  try {
    const result = await run(ffmpeg, ['-hide_banner', '-f', mac ? 'avfoundation' : 'dshow',
      '-list_devices', 'true', '-i', mac ? '' : 'dummy'],
    { timeout: probeTimeoutMs, killSignal: 'SIGKILL' });
    return result.stderr;
  } catch (error) {
    if (error.killed) throw new Error('장치 목록 조회 시간이 초과되었습니다.');
    // ffmpeg exits with an input error after listing devices.
    if (typeof error.code === 'number' && error.stderr) return error.stderr;
    throw ffmpegError(error.stderr);
  }
}

export async function listDevices(ffmpeg) {
  const stderr = await probe(ffmpeg);
  if (process.platform === 'darwin') {
    const { screens, microphones } = parseMacDevices(stderr);
    if (!screens.length && !microphones.length) throw ffmpegError(stderr);
    const format = devices => devices.map(({ index, name }) => `[${index}] ${name}`).join('\n') || '없음';
    return `화면 번호:\n${format(screens.filter(s => !s.ambiguous))}\n마이크 번호:\n${format(microphones)}`;
  }
  const names = [...stderr.matchAll(/^\[dshow @ [^\]]+\]\s+"(.+)" \(audio\)\s*$/gm)].map(m => m[1]);
  if (!names.length && !stderr.includes('[dshow @')) throw ffmpegError(stderr);
  return `화면: 전체 데스크톱\n마이크 이름:\n${names.join('\n') || '없음'}`;
}

export function captureArgs(platform, { output, mic, seconds, screen }, devices = '') {
  checkPlatform(platform);
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 120) {
    throw new Error('녹화 시간은 1~120초 사이의 정수여야 합니다.');
  }
  const audio = mic !== undefined;
  if (audio && (typeof mic !== 'string' || !mic.trim())) throw new Error('마이크를 지정하세요.');
  const args = ['-hide_banner', '-loglevel', 'error', '-n', '-f'];
  if (platform === 'darwin') {
    const { screens } = parseMacDevices(devices);
    const selected = screen === undefined ? screens[0] : screens.find(s => s.index === screen);
    if (!selected) throw new Error('녹화할 화면을 찾지 못했습니다. 화면 번호와 화면 기록 권한을 확인하세요.');
    if (selected.ambiguous) throw new Error('화면 이름이 다른 영상 장치와 겹쳐 녹화를 중단했습니다.');
    if (audio && !/^\d+$/.test(mic)) throw new Error('마이크 번호를 입력하세요.');
    args.push('avfoundation', '-framerate', '15', '-capture_cursor', '1', '-capture_mouse_clicks', '1',
      '-i', `${selected.name}:${mic ?? 'none'}`);
  } else {
    if (screen !== undefined) throw new Error('Windows에서는 화면 번호를 지정할 수 없습니다.');
    args.push('gdigrab', '-framerate', '15', '-i', 'desktop');
    if (audio && /:video=/i.test(mic)) throw new Error('마이크 장치 이름을 확인하세요.');
    if (audio) args.push('-f', 'dshow', '-i', `audio=${mic}`);
  }
  args.push('-map', '0:v:0');
  if (audio) args.push('-map', platform === 'darwin' ? '0:a:0' : '1:a:0');
  args.push('-t', String(seconds), '-vf',
    "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-r', '15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
  if (audio) args.push('-c:a', 'aac');
  else args.push('-an');
  return [...args, output];
}

export async function record({ ffmpeg, ...options }) {
  const devices = process.platform === 'darwin' ? await probe(ffmpeg) : '';
  const args = captureArgs(process.platform, options, devices);
  const child = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  const input = process.stdin;
  const interactive = input.isTTY;
  const wasFlowing = input.readableFlowing;
  let stderr = '';
  let interrupted = false;
  let timedOut = false;
  let timer;
  const deadline = setTimeout(() => {
    timedOut = true;
    stop();
  }, options.seconds * 1000 + captureGraceMs);
  function stop() {
    if (timer) return;
    clearTimeout(deadline);
    child.stdin.end('q\n');
    timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  }
  function onInput(data) {
    if (/[\r\n]/.test(data.toString())) stop();
  }
  function onInterrupt() {
    interrupted = true;
    stop();
  }
  child.stderr.setEncoding('utf8').on('data', data => { stderr = (stderr + data).slice(-4096); });
  child.stdin.on('error', error => {
    if (error.code !== 'EPIPE') stderr += `\n${error.message}`;
  });
  process.on('SIGINT', onInterrupt);
  if (interactive) {
    console.error('녹화 중입니다. 일찍 끝내려면 Enter를 누르세요.');
    input.on('data', onInput);
    input.resume();
  }
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', () => reject(ffmpegError(stderr)));
      child.once('close', resolve);
    });
    if (interrupted) throw new Error('녹화를 취소했습니다.');
    if (timedOut) throw new Error('녹화 제한 시간을 초과해 중단했습니다.');
    if (code !== 0) throw ffmpegError(stderr);
  } finally {
    clearTimeout(deadline);
    clearTimeout(timer);
    process.off('SIGINT', onInterrupt);
    if (interactive) {
      input.off('data', onInput);
      if (!wasFlowing) input.pause();
    }
  }
}
