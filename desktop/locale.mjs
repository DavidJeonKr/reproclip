export function resolveLocale(uiLanguage, systemLocale) {
  if (uiLanguage === 'en' || uiLanguage === 'ko') return uiLanguage;
  return /^ko(?:[-_]|$)/i.test(systemLocale) ? 'ko' : 'en';
}

const errors = new Map([
  ['설정 형식 오류', 'Invalid settings format.'],
  ['최대 녹화 시간은 1~120초입니다.', 'Choose a recording limit between 1 and 120 seconds.'],
  ['다른 저장 위치를 선택하세요.', 'Choose another save location.'],
  ['화면 또는 요청문 설정을 확인하세요.', 'Check your display or prompt settings.'],
  ['보조 키와 문자, 숫자 또는 기능 키를 함께 지정하세요.', 'Combine a modifier with a letter, number, space or function key.'],
  ['다른 기능과 단축키가 겹칩니다.', 'That shortcut is already assigned to another action.'],
  ['녹화 기록을 찾지 못했습니다.', 'Recording not found.'],
  ['최대 10개까지 고정할 수 있습니다.', 'You can pin up to 10 clips.'],
  ['다시 복사할 녹화가 없습니다.', 'No recording to copy.'],
  ['영상 파일을 찾지 못했습니다.', 'Video file not found.'],
  ['안전하게 복사할 수 없는 경로 또는 요청문입니다.', 'The path or prompt is unsafe to copy.'],
  ['복사하지 못했습니다. 최근 녹화에서 다시 복사해 주세요.', 'Copy failed. Try again from recent recordings.'],
  ['폴더가 없습니다.', 'Folder not found.'],
  ['녹화나 처리가 끝난 후 다시 시도하세요.', 'Try again when recording or processing finishes.'],
  ['폴더 선택 창을 사용하세요.', 'Use the folder picker.'],
  ['지원하지 않는 동작입니다.', 'Unsupported action.'],
  ['FFmpeg 준비가 필요합니다.', 'Set up FFmpeg first.'],
  ['FFmpeg 파일이 예상 크기를 초과했습니다.', 'FFmpeg exceeds the expected file size.'],
  ['FFmpeg 파일 크기가 일치하지 않습니다.', 'FFmpeg file size mismatch.'],
  ['FFmpeg 파일의 SHA-256이 일치하지 않습니다.', 'FFmpeg SHA-256 mismatch.'],
  ['잘못된 FFmpeg 캐시 경로입니다.', 'Invalid FFmpeg cache path.'],
  ['FFmpeg 다운로드 응답이 올바르지 않습니다.', 'Invalid FFmpeg download response.'],
  ['이 운영체제와 CPU에서는 FFmpeg 자동 설치를 지원하지 않습니다.', 'Automatic FFmpeg installation is unavailable for this OS and CPU.'],
  ['FFmpeg 다운로드에 동의하지 않아 중지했습니다.', 'Stopped because the FFmpeg download was declined.'],
  ['FFmpeg 파일을 확인하거나 다운로드하지 못했습니다. 네트워크 연결을 확인하고 다시 시도하세요.', 'Could not verify or download FFmpeg. Check your connection and try again.'],
  ['선택한 화면이 연결되어 있지 않습니다. 녹화할 화면을 다시 선택하세요.', 'The selected display is disconnected. Choose another display.'],
  ['입력 표시를 사용하려면 시스템 설정에서 손쉬운 사용과 입력 모니터링을 허용하거나 표시를 꺼 주세요.', 'Allow Accessibility and Input Monitoring in System Settings or turn off input indicators.'],
  ['녹화 응답 시간이 초과되었습니다. 화면 기록 또는 마이크 권한을 확인하세요.', 'Recording timed out. Check screen recording and microphone permissions.'],
  ['잘못된 영상 조각입니다.', 'Invalid recording chunk.'],
  ['녹화 프로세스가 종료되었습니다.', 'The recording process exited.'],
  ['녹화 시작을 취소했습니다.', 'Recording canceled.'],
  ['저장된 영상이 없습니다. 다시 녹화하세요.', 'No video was saved. Try recording again.'],
  ['영상에서 프레임을 읽지 못했습니다.', 'Could not read frames from the video.'],
  ['120초 이하의 클립을 사용하세요.', 'Choose a clip no longer than 120 seconds.'],
  ['로컬 MP4 파일을 지정하세요.', 'Choose a local MP4 file.'],
]);

export function errorText(error, locale) {
  const text = error.message;
  if (error.code === 'ENOENT') return locale === 'ko' ? '파일 또는 폴더가 없습니다.' : 'File or folder not found.';
  if (error.code === 'EACCES' || error.code === 'EPERM') return locale === 'ko' ? '접근 권한을 확인하세요.' : 'Check your access permissions.';
  if (error.code === 'ENOSPC') return locale === 'ko' ? '디스크 공간이 부족합니다.' : 'Not enough disk space.';
  if (locale === 'ko') return text;
  return errors.get(text) ?? text
    .replace(/^설정 값 오류: /, 'Invalid setting: ')
    .replace(/^설정 파일을 읽지 못했습니다. 원본을 유지합니다: /, 'Could not read settings. Original file preserved: ')
    .replace(/^녹화 실패: (.*) · 화면 기록 및 오디오 권한을 확인하세요\.$/s, (_, detail) =>
      `Recording failed: ${errors.get(detail) ?? detail} · Check screen recording and audio permissions.`);
}
