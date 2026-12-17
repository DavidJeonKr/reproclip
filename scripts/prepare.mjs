import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const notices = 'packaged/notices';
await mkdir(notices, { recursive: true });
await build({
  entryPoints: ['node_modules/@huggingface/transformers/dist/transformers.node.mjs'],
  outfile: 'packaged/speech.mjs', bundle: true, platform: 'node', format: 'esm',
  external: ['onnxruntime-common'], legalComments: 'inline',
  banner: { js: '/*! Transformers.js modified by ReproClip: image processing disabled for audio-only inference. */' },
  plugins: [{ name: 'audio-only', setup(builder) {
    builder.onResolve({ filter: /^sharp$/ }, () => ({ path: 'sharp', namespace: 'audio-only' }));
    builder.onLoad({ filter: /.*/, namespace: 'audio-only' }, () => ({
      contents: `export default function sharp() { throw new Error('Image processing is unavailable in the speech module.'); }`,
    }));
  } }],
});

const { packages } = JSON.parse(await readFile('package-lock.json', 'utf8'));
const bundled = new Set(['react', 'react-dom', 'scheduler', '@huggingface/transformers', '@huggingface/jinja', '@huggingface/tokenizers']);
const licenses = [await readFile('THIRD-PARTY.md', 'utf8')];
for (const [dir, entry] of Object.entries(packages)) {
  const name = dir.replace(/^node_modules\//, '');
  if (!dir || (entry.dev && !bundled.has(name))) continue;
  licenses.push(`${name} ${entry.version} · ${entry.license}`);
  if (name.startsWith('onnxruntime-')) {
    assert.equal(entry.version, '1.30.0');
    licenses.push('See ONNX-LICENSE.txt and ONNX-ThirdPartyNotices.txt.');
  } else {
    const file = (await readdir(dir)).find(item => /^license(\.txt)?$/i.test(item));
    assert.ok(file, `Missing license: ${name}`);
    licenses.push(await readFile(`${dir}/${file}`, 'utf8'));
  }
}
await writeFile(`${notices}/THIRD-PARTY.txt`, licenses.join('\n\n'));
await copyFile('node_modules/electron/dist/LICENSE', `${notices}/Electron-LICENSE.txt`);
await copyFile('node_modules/electron/dist/LICENSES.chromium.html', `${notices}/LICENSES.chromium.html`);
await copyFile('node_modules/ffmpeg-static/LICENSE', `${notices}/GPL-3.0.txt`);
await copyFile('scripts/LGPL-3.0.txt', `${notices}/LGPL-3.0.txt`);

const onnx = 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.30.0';
for (const [name, url, digest] of [
  ['ONNX-LICENSE.txt', `${onnx}/LICENSE`, '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'],
  ['ONNX-ThirdPartyNotices.txt', `${onnx}/ThirdPartyNotices.txt`, '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3'],
]) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, name);
  const content = new Uint8Array(await response.arrayBuffer());
  assert.equal(createHash('sha256').update(content).digest('hex'), digest, name);
  await writeFile(`${notices}/${name}`, content);
}
