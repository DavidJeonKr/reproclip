# ReproClip

버그를 재현하는 화면을 녹화하고, 주요 장면과 음성 설명을 OpenCode에서 분석할 수 있게 준비하는 데스크톱 앱입니다. 앱 화면은 한국어입니다.

**[다운로드 및 시연](https://davidjeonkr.github.io/reproclip/)** · [GitHub Releases](https://github.com/DavidJeonKr/reproclip/releases) · [문제 신고](https://github.com/DavidJeonKr/reproclip/issues)

## 설치

| 지원 환경 | 파일 | 설치 방법 |
| --- | --- | --- |
| macOS · Apple Silicon | `ReproClip.dmg` | 디스크 이미지를 열고 앱을 응용 프로그램으로 옮깁니다. |
| Windows · x64 | `ReproClip-Setup.exe` | 설치 프로그램을 실행합니다. |

Apple 개발자 인증서 서명·공증과 Windows 코드 서명이 없는 초기 버전입니다. 운영체제가 실행을 제한할 수 있습니다. 설치 전 다운로드 페이지나 릴리스의 `SHA256SUMS.txt`와 파일 해시를 비교하세요. 일치하지 않거나 보안 기능이 실행을 차단하면 설치를 중단하세요.

```sh
# macOS, 다운로드한 파일이 있는 폴더에서
shasum -a 256 ReproClip.dmg
```

```powershell
# Windows PowerShell
Get-FileHash .\ReproClip-Setup.exe -Algorithm SHA256
```

## 녹화부터 분석까지

1. 앱을 열고 녹화할 모니터를 고릅니다. 기본값은 포인터가 있는 화면입니다. 처음 녹화하거나 MP4를 열 때 GitHub의 ImageIO 저장소에서 FFmpeg를 내려받을지 묻습니다. 동의하면 크기와 SHA-256을 확인합니다. 첫 녹화는 준비가 끝나면 다시 시작하세요.
2. 화면 기록 권한을 허용하고 단축키로 시작합니다. 마이크, 시스템 소리, 클릭·조합키 표시는 기본적으로 꺼져 있습니다. macOS에서는 선택한 기능에 따라 마이크, 손쉬운 사용, 입력 모니터링 권한이 필요할 수 있습니다.
3. 버그를 재현하고 같은 단축키로 종료합니다. 최대 120초 뒤 자동 종료됩니다. 기존 MP4도 120초 이하라면 **MP4 분석**에서 불러올 수 있습니다.
4. 처리가 끝나면 같은 컴퓨터의 OpenCode 입력창에 붙여넣습니다. 기본 복사 항목은 영상이 아니라 최대 12장의 PNG와 선택적 음성 전사를 읽도록 요청하는 문장입니다. 경로와 자료를 확인하고 직접 전송하세요. OpenCode에 해당 폴더를 읽을 권한이 필요합니다.

| 단축키 | macOS | Windows |
| --- | --- | --- |
| 시작 / 중지 | `Control + Option + Command + R` | `Ctrl + Alt + Shift + R` |
| 최근 클립 복사 | `Control + Option + Command + C` | `Ctrl + Alt + Shift + C` |
| 저장 폴더 | `Control + Option + Command + F` | `Ctrl + Alt + Shift + F` |

## 데이터와 권한

- 기본 저장 위치는 운영체제 동영상 폴더의 `ReproClip`입니다. 앱은 최근 50개 이력만 표시하며 녹화 자료를 자동 삭제하지 않습니다. 더 이상 필요 없는 자료는 직접 지우세요.
- macOS에서는 업데이트 후 화면 기록 권한을 다시 허용해야 할 수 있습니다. Windows에서는 앱 데이터 폴더(`%APPDATA%` 아래)에 도구와 모델을 캐시합니다. 조직의 프로필 동기화 설정에 따라 다른 기기로 복사되거나 앱을 제거한 뒤에도 남을 수 있습니다.
- 음성 전사를 처음 실행하면 Hugging Face에서 Whisper 모델을 받습니다. 다운로드 시 해당 서비스에 네트워크 요청이 전달됩니다. 녹화, 장면 추출, 음성 인식은 기기에서 처리하며 앱은 녹화 자료를 AI 서비스에 자동 전송하지 않습니다.
- 입력 표시를 켜면 녹화 중에만 전역 입력 이벤트를 받습니다. 일반 문자를 별도로 표시하지 않아도 화면에 보이는 내용은 녹화됩니다. 화면 알림, 개인 정보, 인증 정보, 클립보드 동기화에 주의하세요. AI 도구에 요청을 전송하면 그 도구가 읽은 이미지와 전사가 외부 제공자에게 전달될 수 있습니다.

## 소스에서 실행

지원 플랫폼에서 Node.js 22.12 이상과 npm을 사용합니다. 설치본 실행에는 Node.js가 필요 없습니다.

```sh
npm ci
node node_modules/electron/install.js
npm test
node --test scripts/release.test.mjs
npm run smoke
npm run desktop
```

`npm run package`는 현재 플랫폼의 설치 파일을 `dist/`에 만듭니다. `node scripts/verify-package.mjs`는 임시 폴더로 FFmpeg를 내려받아 합성 영상으로 패키지를 검사합니다. 개발용 CLI와 합성 녹화 테스트가 쓰는 `ffmpeg-static`은 설치본에 포함하지 않습니다. [외부 구성 요소 및 라이선스](THIRD-PARTY.md)를 참고하세요.

`package.json` 버전과 일치하는 `vX.Y.Z` 태그를 푸시하면 GitHub Actions가 두 설치 파일을 빌드·검증하고 릴리스와 다운로드 페이지를 갱신합니다. 기본 브랜치 푸시나 태그를 비워 둔 수동 실행은 홈페이지만 배포합니다.

태그를 푸시했는데 빌드가 시작되지 않았다면 Actions → Release and Pages → Run workflow에서 기본 브랜치를 선택하고 `release_tag`에 기존 태그를 입력합니다. 수동 빌드는 기본 브랜치 이력에 있고 워크플로와 README를 제외한 파일이 최신 커밋과 같은 태그만 허용합니다. 태그를 삭제하거나 다른 커밋으로 옮기지 마세요.

기존 릴리스는 자동으로 덮어쓰지 않습니다. 업로드 중 실패한 경우 GitHub Releases의 초안과 Actions 로그를 대조하고, 해당 태그의 미공개 초안만 정리한 후 재시도하세요. 이미 공개된 경우에는 설치 파일을 교체하지 말고 새 버전을 사용하세요.
