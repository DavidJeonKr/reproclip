<p align="center"><img src="docs/icon.png" width="76" alt=""></p>
<h1 align="center">ReproClip</h1>
<p align="center"><strong>Record a bug. Show your AI assistant what happened.</strong></p>
<p align="center">
  <a href="https://davidjeonkr.github.io/reproclip/">Try the interactive demo</a> ·
  <a href="https://github.com/DavidJeonKr/reproclip/releases/latest">Download</a> ·
  <a href="README.ko.md">한국어</a>
</p>

One click adds two items to the cart. A screenshot shows the wrong total, but it misses the click that got you there.

ReproClip records up to two minutes of your screen, picks frames around visible changes, and prepares a prompt for your AI assistant. If your assistant can view images but not video, the screenshots give it a timeline of the bug.

<p align="center">
  <a href="https://davidjeonkr.github.io/reproclip/"><img src="docs/recorder.png" width="820" alt="ReproClip v0.2.0 with the record button, audio controls, and recent clips"></a>
</p>

> **New in v0.2.0:** Switch between English and Korean, press a key combination to set a shortcut, and pin clips you come back to. Upgrading from v0.1.0? Choose **설정 → 일반 → 앱 언어 → English** to change the interface and new prompts.

## Get the app

| Platform | Installer | Installation |
| --- | --- | --- |
| macOS · Apple Silicon | [ReproClip.dmg](https://github.com/DavidJeonKr/reproclip/releases/latest/download/ReproClip.dmg) | Open the disk image and drag ReproClip to Applications. |
| Windows · x64 | [ReproClip-Setup.exe](https://github.com/DavidJeonKr/reproclip/releases/latest/download/ReproClip-Setup.exe) | Run the installer and choose a destination. |

These early builds don't have an Apple Developer ID signature, Apple notarization, or Windows code signing. Your OS may block them. Don't bypass security controls. Compare the download with [SHA256SUMS.txt](https://github.com/DavidJeonKr/reproclip/releases/latest/download/SHA256SUMS.txt) before opening it.

<details>
<summary>How to check the download</summary>

Run the command in the folder containing the installer. If the hash differs from the entry for your file, don't install it.

**macOS · Terminal**

```sh
shasum -a 256 ReproClip.dmg
```

**Windows · PowerShell**

```powershell
Get-FileHash .\ReproClip-Setup.exe -Algorithm SHA256
```

</details>

## Your first bug report

1. **Set up once.** Open ReproClip from the menu bar or system tray. On first use, approve the FFmpeg download from ImageIO on GitHub. ReproClip checks the size and SHA-256. Press Record again when it's ready.
2. **Reproduce the bug.** Grant screen recording permission when prompted. By default, ReproClip captures the display under your pointer. Press the recording shortcut, perform the steps, then press it again. You can also import a local MP4 up to 120 seconds long.
3. **Review and share.** Check the screenshots and optional transcript. If your AI assistant can read the clip folder, paste the copied prompt. Otherwise, [attach the files it accepts](#choose-what-to-share). You decide when to send them.

| Action | macOS | Windows |
| --- | --- | --- |
| Start or stop recording | `Control + Option + Command + R` | `Ctrl + Alt + Shift + R` |
| Copy the latest clip again | `Control + Option + Command + C` | `Ctrl + Alt + Shift + C` |
| Open the recordings folder | `Control + Option + Command + F` | `Ctrl + Alt + Shift + F` |

In v0.2.0, open **Settings → General**, click a shortcut, then press a combination that includes Control, Command, or the Windows key. Press Escape to cancel.

<details>
<summary>Upgrading from v0.1.0</summary>

Existing profiles keep Korean. To switch the app and new prompts to English, choose **설정 → 일반 → 앱 언어 → English**. This doesn't change your transcription language or rewrite existing prompts.

If you might roll back, quit ReproClip and back up `settings.json` first. It's in `~/Library/Application Support/ReproClip/` on macOS or `%APPDATA%\ReproClip\` on Windows. The file contains local paths and your custom instructions. Keep it private. Version 0.1.0 can't read settings saved by v0.2.0.

</details>

## What the model sees

In a six-second test recording, a shopper added one backpack. ReproClip selected five frames. Two of them captured the mismatch:

| Before · `001.50s.png` | After · `001.75s.png` |
| --- | --- |
| ![Add to cart button, cart empty](docs/cart-before.png) | ![Added 1 backpack, but the cart shows 2 items](docs/cart-after.png) |

The generated `prompt.txt` asks the agent to read the frames in order, describe the steps and unexpected result, and report when it happened without guessing at a cause or changing files. The frames narrow the search to a quarter of a second. They don't establish why the count changed.

Each new recording produces `clip.mp4`, up to 12 timestamped PNGs, `prompt.txt`, and, if speech recognition succeeds, `transcript.txt`. Imported MP4s stay in place. ReproClip writes their analysis files to a new folder.

## Choose what to share

- **For a coding agent with local file access**, paste the default prompt. It lists the clip folder and image filenames. The agent needs permission to open those files and a model that can interpret images.
- **For a chat that can’t open local files**, attach the relevant PNGs and optional `transcript.txt`. Ask: “What steps led to the unexpected result, and when did it first appear?” If the chat accepts video, you can attach the MP4 instead. A local path alone won’t work.
- **For a text-only assistant**, paste the transcript and describe what changed on screen. The assistant won’t see the recording.
- **For a teammate or issue tracker**, copy the MP4 file. You can also copy its path, copy both file and prompt, or disable automatic copying. The destination app chooses which clipboard format it accepts.
- **For a narrated report**, enable the microphone and select Korean or English transcription. The speech language is separate from the interface language. Microphone, system audio, click indicators, and shortcut overlays are off by default.
- **For small text or fast motion**, adjust the capture settings. The defaults are 1080p, 15 fps, and H.264. Options go up to 4K and 60 fps, with HEVC available. Actual resolution and frame rate depend on the display and device.
- **For recurring bugs**, pin up to 10 clips in a 50-entry history and copy a single clip as a prompt, file, or path without changing the default.

## Privacy and storage

Recording, frame selection, and speech recognition run locally. ReproClip doesn't send recordings to an AI service. **Once you submit a prompt, your coding agent may send the files it reads to its provider.** Review notifications, credentials, personal data, and clipboard sync settings before sharing.

The first video operation downloads [FFmpeg](THIRD-PARTY.md) with your approval. The first transcription downloads [Whisper base](https://huggingface.co/Xenova/whisper-base) from Hugging Face. Both downloads require a network connection. On Windows, tool and model caches under `%APPDATA%` can roam with your profile or remain after uninstalling.

Clips go to `ReproClip` in your system's Movies or Videos folder by default. Leaving the recent list **does not delete files**. Remove unwanted clips yourself.

<details>
<summary>Permissions and troubleshooting</summary>

- **No screen capture on macOS?** Check System Settings → Privacy & Security → Screen & System Audio Recording. You may need to grant access again after updating.
- **No click or shortcut overlay?** macOS may require Accessibility and Input Monitoring. When enabled, overlays listen for global input during recording. Ordinary typing isn't shown as keystrokes, but text visible on screen is still recorded.
- **Your assistant can’t see the clip?** Pasting a path doesn’t upload anything. Check folder permissions and whether the assistant runs on the same computer. For a remote agent, transfer only the files you intend to share.
- **A change is missing?** ReproClip samples frames four times per second and keeps a subset. Check the original MP4 for brief events.

</details>

## Build from source

Use Node.js 22.12+ and npm on a supported Mac or Windows machine. The packaged app doesn't require Node.js.

```sh
git clone https://github.com/DavidJeonKr/reproclip.git
cd reproclip
npm ci
node node_modules/electron/install.js
npm run desktop
```

<details>
<summary>Test, package, and release</summary>

```sh
npm test
node --test scripts/release.test.mjs
npm run smoke
npm run package
node scripts/verify-package.mjs
```

The smoke test uses synthetic video and a private app tab, not your monitor. Packaging writes the current platform's installer to `dist/`. Package verification downloads FFmpeg into a temporary directory and checks the packaged media pipeline. The development-only `ffmpeg-static` binary is excluded from installers.

The [release workflow](.github/workflows/release.yml) builds both platforms for a `vX.Y.Z` tag matching `package.json`, verifies the assets before publication, then updates GitHub Pages. A push to `main` or a manual run with a blank `release_tag` deploys only the website.

If a tag didn't trigger a build, run **Release and Pages** from the default branch with the existing tag. Its source must match the default branch except for workflows and `README.md`. Inspect any unpublished draft and logs before retrying. Never move a published tag or replace public assets; cut a new version instead.

</details>

[Report a bug](https://github.com/DavidJeonKr/reproclip/issues/new) · [Third-party notices](THIRD-PARTY.md) · [Release history](https://github.com/DavidJeonKr/reproclip/releases)
