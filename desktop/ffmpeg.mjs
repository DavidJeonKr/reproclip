import { createHash, randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

const base = 'https://raw.githubusercontent.com/imageio/imageio-binaries/f8f64710ea88e7e4a352c0f7d8c0deac9f5fd685/ffmpeg/';
const builds = new Map([
  ['darwin-arm64', {
    name: 'ffmpeg-macos-aarch64-v7.1', size: 49368728,
    sha256: '6d175a4743ca50256e89a8cdd731100f9cee33bd79aeea46894d209410dc6617',
  }],
  ['win32-x64', {
    name: 'ffmpeg-win-x86_64-v7.1.exe', size: 87638016,
    sha256: '2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3',
  }],
]);

class FFmpegError extends Error {}
class IntegrityError extends FFmpegError {}

async function* verified(source, { size, sha256 }) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of source) {
    bytes += chunk.byteLength;
    if (bytes > size) throw new IntegrityError('FFmpeg 파일이 예상 크기를 초과했습니다.');
    hash.update(chunk);
    yield chunk;
  }
  if (bytes !== size) throw new IntegrityError('FFmpeg 파일 크기가 일치하지 않습니다.');
  if (hash.digest('hex') !== sha256) throw new IntegrityError('FFmpeg 파일의 SHA-256이 일치하지 않습니다.');
}

async function cached(file, build) {
  const stat = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!stat) return false;
  if (!stat.isFile() || stat.nlink !== 1) throw new FFmpegError('잘못된 FFmpeg 캐시 경로입니다.');
  if (stat.size !== build.size) return false;
  const handle = await open(file, 'r');
  try {
    for await (const chunk of verified(handle.createReadStream({ autoClose: false }), build)) void chunk;
    if (process.platform !== 'win32' && !(stat.mode & 0o100)) await handle.chmod(0o700);
    return true;
  } catch (error) {
    if (error instanceof IntegrityError) return false;
    throw error;
  } finally {
    await handle.close();
  }
}

async function download(file, build, url, fetch) {
  const temp = `${file}.${randomUUID()}.tmp`;
  const handle = await open(temp, 'wx', 0o600);
  try {
    const signal = AbortSignal.timeout(600_000);
    const response = await fetch(url, { redirect: 'error', signal });
    if (response.status !== 200 || response.redirected || (response.url && response.url !== url) || !response.body) {
      await response.body?.cancel();
      throw new FFmpegError('FFmpeg 다운로드 응답이 올바르지 않습니다.');
    }
    await pipeline(response.body, source => verified(source, build), handle.createWriteStream(), { signal });
    await chmod(temp, 0o700);
    await rename(temp, file);
  } catch (error) {
    await handle.close();
    await unlink(temp);
    throw error;
  }
}

export function createInstaller(platform, arch, fixture) {
  const pinned = builds.get(`${platform}-${arch}`);
  if (!pinned) throw new FFmpegError('이 운영체제와 CPU에서는 FFmpeg 자동 설치를 지원하지 않습니다.');
  const { name } = pinned;
  const { size, sha256 } = fixture ?? pinned;
  return async function install(directory, consent, fetch) {
    const file = resolve(directory, name);
    const url = base + name;
    const build = { size, sha256 };
    try {
      if (await cached(file, build)) return file;
      if (await consent({ url, size }) !== true) throw new FFmpegError('FFmpeg 다운로드에 동의하지 않아 중지했습니다.');
      await mkdir(resolve(directory), { recursive: true, mode: 0o700 });
      await download(file, build, url, fetch);
      return file;
    } catch (cause) {
      if (cause instanceof FFmpegError) throw cause;
      throw new Error('FFmpeg 파일을 확인하거나 다운로드하지 못했습니다. 네트워크 연결을 확인하고 다시 시도하세요.', { cause });
    }
  };
}

export async function ensureFFmpeg(directory, consent, options = {}) {
  const { platform = process.platform, arch = process.arch, fetch = globalThis.fetch } = options;
  return createInstaller(platform, arch)(directory, consent, fetch);
}
