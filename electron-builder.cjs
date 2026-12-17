const mac = process.platform === 'darwin';
module.exports = {
  appId: 'app.reproclip.desktop', productName: 'ReproClip',
  npmRebuild: false, asar: true,
  afterPack: async ({ appOutDir }) => {
    if (mac) require('node:child_process').execFileSync('/usr/bin/codesign',
      ['--force', '--deep', '--sign', '-', `${appOutDir}/ReproClip.app`]);
  },
  files: [
    'desktop/**', 'recorder/**', '!**/*.test.mjs', 'ui/index.html', 'ui/bundle.js', 'ui/style.css',
    'media.mjs', 'clipboard.mjs', 'packaged/speech.mjs',
    '!node_modules/onnxruntime-node/bin/**/linux/**',
    `!node_modules/onnxruntime-node/bin/**/${mac ? 'win32' : 'darwin'}/**`,
    '!node_modules/uiohook-napi/prebuilds/**',
    `node_modules/uiohook-napi/prebuilds/${process.platform}-${process.arch}/**`,
  ],
  extraResources: [
    { from: 'packaged/notices', to: 'notices' },
    { from: 'node_modules/uiohook-napi', to: 'notices/uiohook-napi',
      filter: ['binding.gyp', 'libuiohook/**', 'src/lib/**', 'LICENSE', 'package.json'] },
  ],
  asarUnpack: ['node_modules/onnxruntime-node/bin/**',
    'node_modules/uiohook-napi/prebuilds/**'],
  icon: 'desktop/icon.png',
  mac: {
    target: 'dmg', category: 'public.app-category.utilities', identity: null,
    extendInfo: {
      NSMicrophoneUsageDescription: 'Record your narration when the microphone is on.\n마이크를 켜면 녹화에 설명을 함께 담습니다.',
      NSAudioCaptureUsageDescription: 'Include playback audio when system audio is on.\n시스템 소리를 켜면 재생 중인 오디오도 녹화합니다.',
      NSScreenCaptureUsageDescription: 'Record the selected display to show how to reproduce a bug.\n버그 재현 과정을 담기 위해 선택한 화면을 녹화합니다.',
    },
  },
  dmg: { artifactName: 'ReproClip.dmg' },
  win: { target: 'nsis' },
  nsis: { artifactName: 'ReproClip-Setup.exe', oneClick: false, perMachine: false, allowElevation: false,
    allowToChangeInstallationDirectory: true, createDesktopShortcut: true, runAfterFinish: true },
};
