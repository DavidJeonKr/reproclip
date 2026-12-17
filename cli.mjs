import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import { record, listDevices } from './capture.mjs';
import { analysisPrompt, extract, transcribe } from './media.mjs';
import { copy } from './clipboard.mjs';

const usage = `ReproClip · OpenCode용 화면 녹화
  npm start -- record [--seconds 30] [--screen 번호] [--mic 장치]
  npm start -- analyze "영상.mp4" [--transcribe]
  npm start -- devices

맥은 첫 화면, Windows는 전체 데스크톱을 녹화합니다. Enter로 조기 종료합니다.
마이크는 기본 꺼짐. --mic 사용 시 로컬 전사도 실행합니다. 최초 모델 다운로드 필요.
  --language korean|english    전사 언어 (기본 korean)
  --out 폴더                   저장 위치 (기본 홈의 Movies 또는 Videos 아래 ReproClip)
  --copy prompt|auto|file|path|none    기본 prompt, auto는 영상 파일과 요청문을 함께 복사
120초 이하의 클립만 지원합니다. 분석 요청은 직접 붙여넣고 전송하세요.`;

async function main() {
  const { values, positionals: [command, input, extra] } = parseArgs({
    allowPositionals: true,
    options: {
      seconds: { type: 'string' }, screen: { type: 'string' }, mic: { type: 'string' },
      transcribe: { type: 'boolean' }, language: { type: 'string', default: 'korean' },
      out: { type: 'string' }, copy: { type: 'string', default: 'prompt' }, help: { type: 'boolean' },
    },
  });
  if (values.help || !command) return console.log(usage);
  if (!ffmpeg) throw new Error('이 플랫폼용 FFmpeg를 찾지 못했습니다.');
  if (command === 'devices') return console.log(await listDevices(ffmpeg));
  const recording = command === 'record';
  if (extra !== undefined || (recording ? input !== undefined : command !== 'analyze' || !input)) throw new Error(usage);
  if (!recording && [values.seconds, values.mic, values.screen].some(v => v !== undefined)) throw new Error(usage);
  if (recording && values.transcribe && !values.mic) throw new Error('전사하려면 --mic 장치를 지정하세요.');
  if (!['prompt', 'auto', 'file', 'path', 'none'].includes(values.copy) || !['korean', 'english'].includes(values.language)) {
    throw new Error(usage);
  }
  const root = resolve(values.out ?? join(homedir(), process.platform === 'win32' ? 'Videos' : 'Movies', 'ReproClip'));
  if (/[\p{Cc}]/u.test(root + (input ?? ''))) throw new Error('경로에 제어 문자를 사용할 수 없습니다.');
  await mkdir(root, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(join(root, new Date().toISOString().replaceAll(':', '-') + '-'));
  const video = recording ? join(dir, 'clip.mp4') : resolve(input);
  console.error(`저장 폴더: ${dir}`);
  if (recording) {
    console.error(`녹화 준비: ${process.platform === 'win32' ? '전체 데스크톱' : '화면 ' + (values.screen ?? '기본')}, 마이크 ${values.mic ? '켜짐' : '꺼짐'}`);
    await record({ ffmpeg, output: video, seconds: Number(values.seconds ?? 30), mic: values.mic, screen: values.screen });
  }
  const frames = await extract(video, dir);
  let transcript = false;
  if (values.transcribe || values.mic) {
    console.error('음성 전사 중 (첫 실행 시 Whisper 모델 다운로드)…');
    try {
      await transcribe(video, dir, values.language);
      transcript = true;
    } catch (error) {
      console.error(`전사 실패. 이미지만 사용합니다: ${error.message}`);
    }
  }
  const prompt = analysisPrompt(dir, frames, transcript);
  await writeFile(join(dir, 'prompt.txt'), prompt, { flag: 'wx' });
  console.log(prompt);
  try {
    copy(values.copy, video, prompt);
  } catch (error) {
    throw new Error(`복사 실패. 저장된 prompt.txt를 사용하세요. ${error.stderr?.toString().trim() || error.code || ''}`);
  }
  if (values.copy !== 'none') console.error(`복사 완료: ${values.copy}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
