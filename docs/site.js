const root = document.documentElement;
const language = document.querySelector('#language');
const theme = document.querySelector('#theme');
const stage = document.querySelector('.stage');
const play = document.querySelector('#play');
const steps = [...document.querySelectorAll('.step')];
const files = [
  { link: document.querySelector('#mac'), name: 'ReproClip.dmg' },
  { link: document.querySelector('#win'), name: 'ReproClip-Setup.exe' }
];
const platform = navigator.userAgentData?.platform || navigator.platform;
if (/^Win/i.test(platform)) files[1].link.classList.add('primary');
if (/^Mac/i.test(platform) && navigator.maxTouchPoints < 2) files[0].link.classList.add('primary');

function preference(key, value) {
  try {
    if (value) localStorage.setItem(`reproclip.${key}`, value);
    else return localStorage.getItem(`reproclip.${key}`);
  } catch {
    return null;
  }
}
const savedTheme = preference('theme');
if (['dark', 'light'].includes(savedTheme)) theme.value = savedTheme;
root.dataset.theme = theme.value;
theme.onchange = () => {
  root.dataset.theme = theme.value;
  preference('theme', theme.value);
};

const translations = [...document.querySelectorAll('[data-en]')];
for (const element of translations) element.dataset.ko = element.textContent;
const text = (ko, en) => root.lang === 'ko' ? ko : en;
let scene = 0;
let timer;
const durations = [0, 850, 400, 1300, 400, 1700, 850, 1000];
const chapters = [0, 5, 8];
const autoplayThreshold = 0.6;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let autoplayObserver;
if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  autoplayObserver = new IntersectionObserver(entries => {
    const latest = entries[entries.length - 1];
    if (autoplayObserver && !reducedMotion.matches && latest.intersectionRatio >= autoplayThreshold) {
      showScene(1, true);
    }
  }, { threshold: autoplayThreshold });
  autoplayObserver.observe(stage);
}

function renderDemo() {
  stage.dataset.scene = scene;
  steps.forEach((step, index) => step.setAttribute('aria-current', String(index === (scene < 3 ? 0 : scene < 7 ? 1 : 2))));
  document.querySelector('#action').textContent = timer ? text('일시 정지', 'Pause') : scene === 8 ? text('다시 재생', 'Replay') : scene ? text('계속 재생', 'Resume') : text('시연 재생', 'Play demo');
  play.querySelector('path').setAttribute('d', timer ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 3v14l12-7z');
  document.querySelector('#caption').textContent = scene < 3 ? text('ReproClip에서 녹화 버튼을 누릅니다.', 'Press Record in ReproClip.') : scene < 7 ? text('설정을 저장할 때 오류가 나는 상황을 재현하고 녹화를 중지합니다.', 'Reproduce a settings save error, then stop recording.') : text('복사된 분석 요청문을 OpenCode에 붙여넣습니다.', 'Paste the copied analysis prompt into OpenCode.');
}
function showScene(index, playing) {
  autoplayObserver?.disconnect();
  autoplayObserver = null;
  clearTimeout(timer);
  scene = index;
  timer = playing && scene < 8 ? setTimeout(() => showScene(scene + 1, true), durations[scene]) : null;
  renderDemo();
}
play.onclick = stage.onclick = () => showScene(scene === 8 || !scene ? 1 : scene, !timer);
steps.forEach((step, index) => step.onclick = () => showScene(chapters[index], false));

function setLanguage(lang) {
  root.lang = lang;
  for (const element of translations) element.textContent = element.dataset[lang];
  language.textContent = text('English', '한국어');
  language.lang = text('en', 'ko');
  document.title = text('ReproClip — 버그 재현 화면 녹화', 'ReproClip — Screen recording for bug reports');
  for (const { link } of files) {
    const os = link.querySelector('strong').textContent;
    link.setAttribute('aria-label', `${os} ${link.querySelector('small').textContent} ` + (link.hasAttribute('download') ? text('다운로드', 'download') : text('다운로드 페이지', 'downloads on GitHub Releases')));
  }
  renderDemo();
}
setLanguage(preference('language') === 'en' ? 'en' : 'ko');
language.onclick = () => {
  setLanguage(text('en', 'ko'));
  preference('language', root.lang);
};

async function loadRelease() {
  const response = await fetch('./release.json');
  if (!response.ok) return;
  const { version, assets } = await response.json();
  if (typeof version !== 'string' || !/^v\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) return;
  const valid = files.every(({ name }) => {
    const asset = assets?.[name];
    return typeof asset?.sha256 === 'string' && /^[a-f\d]{64}$/i.test(asset.sha256) && Number.isSafeInteger(asset.size) && asset.size > 0;
  });
  if (!valid) return;
  for (const { name, link } of files) {
    const { size, sha256 } = assets[name];
    link.href = `https://github.com/DavidJeonKr/reproclip/releases/download/${version}/${name}`;
    link.download = name;
    link.querySelector('small').append(` · ${(size / 1e6).toFixed(1)}\u00a0MB`);
    const hash = document.createElement('code');
    hash.textContent = sha256;
    document.querySelector('#hashes').append(`${name} (${size.toLocaleString('en-US')} B)`, hash);
  }
  document.querySelector('#version').textContent = version;
  document.querySelector('#fallback').hidden = true;
  document.querySelector('#checks').hidden = false;
  const verify = document.querySelector('a[href="#checks"]');
  verify.hidden = false;
  verify.onclick = () => { document.querySelector('#checks').open = true; };
  setLanguage(root.lang);
}
loadRelease().catch(() => { document.querySelector('#fallback').hidden = false; });
