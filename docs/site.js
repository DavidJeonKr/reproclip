const root = document.documentElement;
const language = document.querySelector('#language');
const theme = document.querySelector('#theme');
const stage = document.querySelector('.stage');
const play = document.querySelector('#play');
const record = document.querySelector('#record');
const add = document.querySelector('#add');
const paste = document.querySelector('#paste');
const promptPreview = document.querySelector('#prompt');
const reset = document.querySelector('#reset');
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

const translations = [...document.querySelectorAll('[data-ko]')];
for (const element of translations) element.dataset.en = element.textContent;
const text = (ko, en) => root.lang === 'ko' ? ko : en;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const durations = [2300, 1650, 2050, 2050];
let scene = 0;
let timer;
let autoplayObserver;

function renderDemo() {
  const done = scene === durations.length;
  const result = scene >= 3;
  stage.dataset.scene = scene;
  stage.classList.toggle('playing', Boolean(timer));
  document.querySelector('.shop').hidden = result;
  document.querySelector('.recorder').hidden = result;
  document.querySelector('.result').hidden = !result;
  record.textContent = scene ? text('중지', 'Stop') : text('녹화', 'Record');
  record.disabled = scene === 1;
  add.disabled = scene !== 1;
  document.querySelector('#count').textContent = scene < 2 ? '0' : '2';
  document.querySelector('#time').textContent = scene < 2 ? ['00:00.00', '00:01.50'][scene] : '00:01.75';
  paste.hidden = done;
  paste.querySelector('kbd').textContent = /^Mac/i.test(platform) ? '⌘ V' : 'Ctrl V';
  promptPreview.hidden = !done;
  document.querySelector('#action').textContent = timer ? text('일시 정지', 'Pause') : done ? text('다시 재생', 'Replay') : scene ? text('계속 재생', 'Resume') : text('재생', 'Play');
  play.querySelector('path').setAttribute('d', timer ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 3v14l12-7z');
  document.querySelector('#caption').textContent = [
    text('녹화를 눌러 장바구니 버그를 재현해 보세요.', 'Press Record to try the cart bug.'),
    text('장바구니 담기를 한 번만 눌러 보세요.', 'Click Add to cart just once.'),
    text('한 번 눌렀는데 두 개가 담겼어요! 중지를 누르세요.', 'One click, two bags! Press Stop to see the frames.'),
    text('0개에서 2개로 바뀐 장면이에요. 붙여넣기를 눌러 보세요.', 'The cart jumped from 0 to 2. Try Paste prompt.'),
    text('요청문 예시입니다. 다시 체험하려면 처음부터를 누르세요.', 'Review the sample prompt. Select Reset to try again.')
  ][scene];
}

function showScene(index, playing = false) {
  autoplayObserver?.disconnect();
  autoplayObserver = null;
  clearTimeout(timer);
  scene = index;
  timer = playing && scene < durations.length ? setTimeout(() => showScene(scene + 1, true), durations[scene]) : null;
  renderDemo();
}
function advance(index, target) {
  showScene(index);
  target.focus({ preventScroll: true });
}
record.onclick = () => scene === 0 ? advance(1, add) : advance(3, paste);
add.onclick = () => advance(2, record);
paste.onclick = () => advance(4, promptPreview);
reset.onclick = () => advance(0, record);
play.onclick = () => showScene(scene === durations.length ? 0 : scene, !timer);
function pauseDemo() {
  if (autoplayObserver || timer) showScene(scene);
}
stage.addEventListener('focusin', pauseDemo);
stage.addEventListener('pointerdown', pauseDemo);
reducedMotion.addEventListener('change', pauseDemo);
if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  autoplayObserver = new IntersectionObserver(entries => {
    if (autoplayObserver && entries.at(-1).intersectionRatio >= 0.65) showScene(0, true);
  }, { threshold: 0.65 });
  autoplayObserver.observe(stage);
}

function setLanguage(lang) {
  root.lang = lang;
  for (const element of translations) element.textContent = element.dataset[lang];
  language.textContent = text('EN', 'KO');
  language.setAttribute('aria-label', text('English', '한국어'));
  language.lang = text('en', 'ko');
  document.title = text('ReproClip — 버그 재현 화면 녹화', 'ReproClip — Screen recording for bug reports');
  for (const button of document.querySelectorAll('#hashes button')) {
    button.textContent = text('SHA-256 복사', 'Copy SHA-256');
    button.setAttribute('aria-label', `${button.textContent}: ${button.dataset.file}`);
  }
  for (const status of document.querySelectorAll('#hashes [role=status]')) status.textContent = '';
  for (const { link } of files) {
    const os = link.querySelector('strong').textContent;
    link.setAttribute('aria-label', `${os} ${link.querySelector('small').textContent} ` + (link.hasAttribute('download') ? text('다운로드', 'download') : text('다운로드 페이지', 'downloads on GitHub Releases')));
  }
  renderDemo();
}
const savedLanguage = preference('language');
setLanguage(['en', 'ko'].includes(savedLanguage) ? savedLanguage : /^ko\b/i.test(navigator.language) ? 'ko' : 'en');
language.onclick = () => {
  setLanguage(text('en', 'ko'));
  preference('language', root.lang);
};

function appendChecksum(name, size, sha256) {
  const hash = document.createElement('code');
  hash.textContent = sha256;
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.file = name;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  button.onclick = async event => {
    if (!event.isTrusted) return;
    try {
      await navigator.clipboard.writeText(sha256);
      status.textContent = text('복사했습니다.', 'Copied.');
    } catch {
      status.textContent = text('아래 해시를 직접 선택해 복사하세요.', 'Select the hash below and copy it manually.');
    }
  };
  document.querySelector('#hashes').append(`${name} (${size.toLocaleString('en-US')} B) · `, button, ' ', status, hash);
}

async function loadRelease() {
  const response = await fetch('./release.json');
  if (!response.ok) return;
  const { version, assets } = await response.json();
  if (typeof version !== 'string' || !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return;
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
    appendChecksum(name, size, sha256);
  }
  const [major, minor] = version.slice(1).split('.').map(Number);
  const bilingual = major > 0 || minor >= 2;
  if (version === 'v0.1.0' || bilingual) {
    const label = document.querySelector('#app-language');
    label.dataset.en = bilingual ? 'English + Korean' : 'Korean-only app UI';
    label.dataset.ko = bilingual ? '영어 + 한국어' : '한국어 전용 앱';
    translations.push(label);
    label.hidden = false;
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
