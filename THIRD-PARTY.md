# ReproClip: third-party software

The macOS app contains `Contents/Resources/notices`; Windows uses `resources/notices`.
These folders include Electron and Chromium notices, ONNX Runtime's license and notices,
JavaScript package licenses and the following native input component's sources and terms.
These licenses apply to the respective components, not to ReproClip as a whole.

## Optional click and shortcut overlays

ReproClip loads a replaceable native module from [uiohook-napi](https://github.com/SnosMe/uiohook-napi)
1.5.5 (MIT, Alexander Drozdov). It incorporates [libUIOHook](https://github.com/kwhat/libuiohook)
(Copyright 2006–2023 Alexander Barker, GNU LGPL version 3 or later per its source headers).
The binding vendor adapts the library; ReproClip does not change the vendor's native code.
See `LGPL-3.0.txt`, `GPL-3.0.txt` and `uiohook-napi/` in the notices directory.

To modify and relink the module, copy `notices/uiohook-napi` to a writable directory,
edit the supplied sources, and run `node-gyp rebuild` there with Node 22, Python and the
platform C/C++ build tools. Replace `uiohook-napi.node` under
`app.asar.unpacked/node_modules/uiohook-napi/prebuilds/<platform>-<arch>/` with the resulting
`build/Release/uiohook_napi.node` in a local copy. On macOS, re-sign that copy with your
own signing identity or build the app from source with the replacement prebuild.
Modification and reverse engineering for debugging changes to LGPL components are permitted.
Source archive: https://registry.npmjs.org/uiohook-napi/-/uiohook-napi-1.5.5.tgz

Integrity: `sha512-oSlTdnECw2GBfsJPTbBQBeE4v/EXP0EZmX6BJq5nzH/JgFaBE8JpFwEA/kLhiEP7HxQw28FViWiYgdIZzWuuJQ==`

## Speech and video processing

The audio-only build of [Transformers.js](https://github.com/huggingface/transformers.js)
disables its image backend. It uses ONNX Runtime on the CPU. The optional
[Whisper base model](https://huggingface.co/Xenova/whisper-base) is fetched separately.

The standalone FFmpeg executable is **not** part of the installers. With user approval the
app downloads a pinned [ImageIO binary](https://github.com/imageio/imageio-binaries/tree/f8f64710ea88e7e4a352c0f7d8c0deac9f5fd685/ffmpeg)
and verifies it against `desktop/ffmpeg.mjs`. These builds include GPL components;
see [FFmpeg licensing](https://ffmpeg.org/legal.html). Do not redistribute a populated user cache.
The `ffmpeg-static` development package is not shipped with the application.
