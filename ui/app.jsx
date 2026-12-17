import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const paths = {
  frame: 'M3 9V6a3 3 0 0 1 3-3h3m6 0h3a3 3 0 0 1 3 3v3m0 6v3a3 3 0 0 1-3 3h-3m-6 0H6a3 3 0 0 1-3-3v-3',
  folder: 'M2 7V6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7h10',
  import: 'M12 15V3m-5 7 5 5 5-5M3 14v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  copy: 'M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm5-4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2',
  video: 'M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm12 5 6-4v12l-6-4',
  mic: 'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4',
  sound: 'M3 9h4l5-5v16l-5-5H3Zm13 0q3 3 0 6m3-9q6 6 0 12',
  pointer: 'M7 7l5 14 2-6 6-2Zm-4 3H1m9-7V1M4 4 2 2',
  keys: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M9 15h6',
  settings: 'M3 6h5m4 0h9M3 18h10m4 0h4M3 12h12m4 0h2M8 4h4v4H8Zm7 6h4v4h-4Zm-2 6h4v4h-4Z',
  close: 'M6 6l12 12M6 18 18 6',
};

function Icon({ name, size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]}/>{name === 'frame' && <circle cx="12" cy="12" r="4" fill="currentColor"/>}
  </svg>;
}

function capacity(bytes) {
  if (!bytes) return '0 MB';
  if (bytes < 1e6) return `${Math.ceil(bytes / 1000)} KB`;
  return bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(2)} GB`;
}

function clock(seconds) {
  const t = Math.floor(seconds);
  return [Math.floor(t / 60), t % 60].map(n => String(n).padStart(2, '0')).join(':');
}

function Edit({ name, label, value, save, ...props }) {
  const [draft, setDraft] = useState(null);
  const Field = name === 'prompt' ? 'textarea' : 'input';
  return <Field {...props} aria-label={label} value={draft ?? value} spellCheck={false}
    onChange={e => setDraft(e.target.value)}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') setDraft(null);
      if (Field === 'input' && e.key === 'Enter') e.currentTarget.blur();
    }}
    onBlur={async e => {
      if (draft === null) return;
      const input = e.currentTarget;
      if (!input.reportValidity()) return;
      const next = input.type === 'number' ? input.valueAsNumber : draft.trim();
      if (next === value || await save(name, next)) setDraft(current => current === draft ? null : current);
    }}/>;
}

function Settings({ state, act, busy }) {
  const [section, setSection] = useState('녹화');
  const { settings: s, displays, platform } = state;
  const save = (key, value) => act('settings', { [key]: value });
  const toggle = (key, label, icon) => <label className="row">
    {icon && <Icon name={icon}/>}{label}
    <input type="checkbox" role="switch" checked={s[key]} onChange={e => save(key, e.target.checked)}/>
  </label>;
  const select = (key, label, choices, disabled = false) => <label className="row">{label}
    <select disabled={disabled} value={s[key]} onChange={e => save(key, typeof s[key] === 'number' ? Number(e.target.value) : e.target.value)}>
      {choices.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>;
  const edit = (name, label, props) => <Edit name={name} label={label} value={s[name]} save={save} {...props}/>;
  return <aside>
    <h2><Icon name="settings" size={18}/>설정</h2>
    <nav aria-label="설정 항목">{['녹화', '분석', '일반'].map(item => <button key={item} aria-pressed={section === item} onClick={() => setSection(item)}>{item}</button>)}</nav>
    <div className="options" key={section}>
      <fieldset disabled={state.phase !== 'idle'}>
        {section === '녹화' && <>
          {select('display', '화면', [['cursor', '포인터가 있는 화면'], ...displays.map(d => [d.id, d.label])])}
          {select('height', '해상도', [[720,'720p HD'], [1080,'1080p Full HD'], [2160,'2160p 4K']])}
          {select('fps', '프레임률', [15,30,60].map(n => [n, `${n} fps`]))}
          {select('codec', '코덱', [['h264','H.264'], ['hevc','HEVC']])}
          <label className="row">최대 녹화 시간<span>{edit('seconds', '최대 녹화 시간(초)', {type:'number', min:1, max:120, required:true})} 초</span></label>
          <h3>오디오</h3>
          {toggle('mic', '마이크', 'mic')}
          {toggle('systemAudio', '시스템 소리', 'sound')}
          <h3>화면 표시</h3>
          {toggle('clicks', '마우스 클릭', 'pointer')}
          {toggle('keys', '조합키', 'keys')}
          <p>일반 입력은 표시하지 않습니다.{platform === 'darwin' && ' 조합키를 표시하려면 입력 모니터링 권한이 필요합니다.'}</p>
        </>}
        {section === '분석' && <>
          {select('copy', '완료 후 복사', [['prompt','프롬프트'], ['file','MP4 파일'], ['path','파일 경로'], ['auto','파일 + 프롬프트'], ['none','복사 안 함']])}
          <h3>음성</h3>
          {toggle('transcribe', '음성을 텍스트로 변환', 'mic')}
          {select('language', '음성 언어', [['korean','한국어'], ['english','영어']], !s.transcribe)}
          <h3>추가 분석 지시</h3>
          {edit('prompt', '추가 분석 지시', {rows:6, maxLength:2000, placeholder:'예: 오류가 발생하기 직전의 동작을 순서대로 정리해 줘.'})}
          <p>분석 프롬프트에 추가됩니다.</p>
        </>}
        {section === '일반' && <>
          <div className="row">저장 폴더<button disabled={busy} onClick={() => act('chooseFolder')}>변경…</button></div>
          <p className="path">{s.folder}</p>
          <h3>단축키</h3>
          {Object.entries({shortcut:'녹화 시작 및 중지', copyShortcut:'최근 클립 복사', folderShortcut:'저장 폴더 열기'}).map(([key,label]) => <label key={key} className="shortcut">{label}{edit(key,label,{type:'text'})}</label>)}
          <p>예: {platform === 'darwin' ? 'Control+Alt+Command+R' : 'Control+Alt+R'}</p>
          <h3>앱</h3>
          {toggle('launch', '로그인할 때 실행')}
          {toggle('notify', '알림 보내기')}
          <button className="quit" disabled={busy} onClick={() => act('quit')}>ReproClip 종료</button>
        </>}
      </fieldset>
    </div>
  </aside>;
}

const phases = {idle:'녹화 시작', starting:'녹화 준비 중', recording:'녹화 중지', processing:'처리 중'};
const macKeys = {Control:'⌃', Alt:'⌥', Command:'⌘', Shift:'⇧', CommandOrControl:'⌘'};

function Recorder({ state, act, busy }) {
  const { phase, elapsed, bytes, settings, platform } = state;
  const live = phase === 'recording';
  const progress = Math.min(1, elapsed / settings.seconds);
  return <section className={`recorder ${phase}`}>
    <div className="meter"><time aria-label="경과 시간">{clock(elapsed)}</time><span>/ {clock(settings.seconds)}</span></div>
    <div className="dial" style={{'--progress': `${progress}turn`}}>
      <button id="toggle" className="record" aria-label={phases[phase]} disabled={busy || (!live && phase !== 'idle')} onClick={() => act('toggle')}><i/></button>
    </div>
    <strong role="status"><label htmlFor="toggle">{live ? '녹화 중' : phases[phase]}</label></strong>
    <div className="meta">
      {(phase === 'idle' || live) && settings.shortcut && <span title={settings.shortcut}>{settings.shortcut.split('+').map((key, i) => <kbd key={i}>{platform === 'darwin' ? macKeys[key] || key : key.replace('Control','Ctrl')}</kbd>)}</span>}
      {capacity(bytes)}
    </div>
  </section>;
}

const date = new Intl.DateTimeFormat('ko-KR', {month:'long',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});

function History({ state, act, busy }) {
  return <section className="history">
    <h2>최근 녹화</h2>
    {!state.history.length && <div className="empty"><Icon name="video" size={22}/>아직 녹화한 영상이 없습니다.</div>}
    {state.history.map(item => <article key={item.id}>
      <Icon name="video" size={21}/>
      <div>{date.format(item.created)}<p>{capacity(item.bytes)} · 프레임 {item.frames}장{item.transcript && ' · 음성 기록'}</p></div>
      <button disabled={busy || state.phase !== 'idle'} onClick={() => act('recopy', item.id)}><Icon name="copy"/>다시 복사</button>
      <button title="폴더에서 보기" aria-label="폴더에서 보기" disabled={busy} onClick={() => act('reveal', item.id)}><Icon name="folder"/></button>
    </article>)}
  </section>;
}

function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [pendingPhase, setPendingPhase] = useState(null);
  const busy = pendingPhase === state?.phase;
  useEffect(() => {
    const unsubscribe = window.repro.onChange(setState);
    window.repro.get().then(initial => setState(current => current ?? initial)).catch(e => setError(e.message));
    return unsubscribe;
  }, []);
  async function act(name, value) {
    setError('');
    if (name !== 'settings') setPendingPhase(state.phase);
    try {
      setState(await window.repro.action(name, value));
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      if (name !== 'settings') setPendingPhase(current => current === state.phase ? null : current);
    }
  }
  if (!state) return <div role="status">{error || '불러오는 중…'}</div>;
  return <>
    <main>
      <header>
        <h1><Icon name="frame" size={26}/>ReproClip</h1>
        <button disabled={busy || state.phase !== 'idle'} onClick={() => act('import')}><Icon name="import"/>MP4 분석</button>
        <button disabled={busy} title="저장 폴더 열기" aria-label="저장 폴더 열기" onClick={() => act('folder')}><Icon name="folder" size={18}/></button>
      </header>
      <Recorder state={state} act={act} busy={busy}/>
      {error ? <div role="alert" className="notice error"><span>{error}</span><button aria-label="오류 닫기" onClick={() => setError('')}><Icon name="close"/></button></div>
        : state.message && <div role="status" className="notice"><span>{state.message}</span></div>}
      <History state={state} act={act} busy={busy}/>
    </main>
    <Settings state={state} act={act} busy={busy}/>
  </>;
}

createRoot(document.getElementById('root')).render(<App/>);
