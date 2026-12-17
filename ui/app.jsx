import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  pin: 'M14 3l7 7-3 1-4 4-1 5-9-9 5-1 4-4ZM9 15l-6 6',
  down: 'M6 9l6 6 6-6',
  display: 'M3 4h18v13H3zM8 21h8m-4-4v4',
  history: 'M3 11a9 9 0 1 1 2 7M3 6v5h5M12 7v5l4 2',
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

const macKeys = { Control:'⌃', Ctrl:'⌃', Alt:'⌥', Option:'⌥', Command:'⌘', Cmd:'⌘', Shift:'⇧', CommandOrControl:'⌘', Meta:'⌘' };
const pcKeys = { Control:'Ctrl', CommandOrControl:'Ctrl', Super:'Win', Meta:'Win' };

function Keys({ value, mac }) {
  return <span className="keys" title={value}>{value.split('+').map((key,i) => <kbd key={i}>{(mac ? macKeys : pcKeys)[key] || key}</kbd>)}</span>;
}

function actionError(error) {
  return error.message.replace(/^Error invoking remote method 'action': (?:Error: )?/, '');
}

function Shortcut({ id, label, value, mac, t, save, setError }) {
  const [listening, listen] = useState(false);
  const [invalid, warn] = useState(false);
  const session = useRef(null);
  const stop = useCallback(async () => {
    if (!session.current) return false;
    session.current = null;
    listen(false);
    try {
      await window.repro.action('shortcutCapture', false);
      return true;
    } catch (error) {
      setError(actionError(error));
      return false;
    }
  }, [setError]);
  useLayoutEffect(() => {
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('blur', stop);
      void stop();
    };
  }, [stop]);
  async function toggleCapture() {
    if (session.current) return stop();
    const token = Symbol();
    session.current = token;
    warn(false);
    setError('');
    try {
      await window.repro.action('shortcutCapture', true);
      if (session.current === token) listen(true);
    } catch (error) {
      if (session.current !== token) return;
      session.current = null;
      setError(actionError(error));
    }
  }
  async function capture(e) {
    if (!session.current || e.key === 'Tab') return;
    e.preventDefault();
    if (e.key === 'Escape') return stop();
    if (!listening || e.repeat || ['Control','Shift','Alt','Meta'].includes(e.key)) return;
    const modifiers = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && (mac ? 'Command' : 'Super')].filter(Boolean);
    const key = e.code.replace(/^(Key|Digit)/, '');
    if ((!e.ctrlKey && !e.metaKey) || !/^([A-Z0-9]|F([1-9]|1\d|2[0-4])|Space)$/.test(key)) return warn(true);
    if (await stop()) save(id, [...modifiers, key].join('+'));
  }
  return <div>
    <div className="row"><label htmlFor={id}>{label}</label>
      <button id={id} aria-pressed={listening} className="shortcut" onClick={toggleCapture} onBlur={stop} onKeyDown={capture}>
        {listening ? t('Press keys…','키를 누르세요…') : <Keys value={value} mac={mac}/>}
      </button>
    </div>
    {listening && <p role="status" className={invalid ? 'error' : ''}>
      {invalid && t('Invalid shortcut. ', '사용할 수 없는 조합입니다. ')}
      {t(`Hold Ctrl or ${mac ? 'Command' : 'Win'} with a letter, digit, F1–F24 or Space. Esc cancels.`, `Ctrl 또는 ${mac ? 'Command' : 'Win'} 키를 누른 채 영문, 숫자, F1~F24 또는 스페이스를 누르세요. Esc로 취소합니다.`)}
    </p>}
  </div>;
}

function Settings({ state, act, locked, t, setError }) {
  const [section, setSection] = useState('recording');
  const { settings: s, displays, platform } = state;
  const mac = platform === 'darwin';
  const save = (key, value) => act('settings', { [key]: value });
  const toggle = (key, label, icon) => <label className="row">
    {icon && <Icon name={icon}/>}{label}
    <input id={key} type="checkbox" role="switch" checked={s[key]} onChange={e => save(key, e.target.checked)}/>
  </label>;
  const select = (key, label, choices, disabled = false) => <label className="row">{label}
    <select id={key} disabled={disabled} value={s[key] ?? 'system'} onChange={e => save(key, typeof s[key] === 'number' ? Number(e.target.value) : e.target.value)}>
      {choices.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>;
  const edit = (name, label, props) => <Edit name={name} label={label} value={s[name]} save={save} {...props}/>;
  const tabs = { recording:t('Recording','녹화'), analysis:t('Analysis','분석'), general:t('General','일반') };
  return <aside>
    <h2><Icon name="settings" size={18}/>{t('Settings','설정')}</h2>
    <nav aria-label={t('Settings sections','설정 항목')}>{Object.entries(tabs).map(([id,label]) => <button key={id} id={`tab-${id}`} aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>)}</nav>
    <div className="options" key={section}>
      <fieldset disabled={locked}>
        {section === 'recording' && <>
          {select('display', t('Display','화면'), [['cursor', t('Follow cursor','포인터가 있는 화면')], ...displays.map(d => [d.id, d.label])])}
          {select('height', t('Resolution','해상도'), [[720,'720p HD'], [1080,'1080p Full HD'], [2160,'2160p 4K']])}
          {select('fps', t('Frame rate','프레임률'), [15,30,60].map(n => [n, `${n} fps`]))}
          {select('codec', t('Codec','코덱'), [['h264','H.264'], ['hevc','HEVC']])}
          <label className="row">{t('Time limit','최대 녹화 시간')}<span>{edit('seconds', t('Time limit in seconds','최대 녹화 시간(초)'), {type:'number', min:1, max:120, required:true})} {t('sec','초')}</span></label>
          <h3>{t('Audio','오디오')}</h3>
          {toggle('mic', t('Microphone','마이크'), 'mic')}
          {toggle('systemAudio', t('System audio','시스템 소리'), 'sound')}
          <h3>{t('On-screen indicators','화면 표시')}</h3>
          {toggle('clicks', t('Mouse clicks','마우스 클릭'), 'pointer')}
          {toggle('keys', t('Key combinations','조합키'), 'keys')}
          <p>{t('Regular typing stays hidden.','일반 입력은 표시하지 않습니다.')}{mac && t(' Key combinations require Input Monitoring access.',' 조합키를 표시하려면 입력 모니터링 권한이 필요합니다.')}</p>
        </>}
        {section === 'analysis' && <>
          {select('copy', t('Auto-copy','완료 후 복사'), [['prompt',t('Prompt','프롬프트')], ['file',t('MP4 file','MP4 파일')], ['path',t('File path','파일 경로')], ['auto',t('File + prompt','파일 + 프롬프트')], ['none',t('Off','복사 안 함')]])}
          <h3>{t('Speech','음성')}</h3>
          {toggle('transcribe', t('Transcribe audio','음성을 텍스트로 변환'), 'mic')}
          {select('language', t('Spoken language','음성 언어'), [['korean',t('Korean','한국어')], ['english',t('English','영어')]], !s.transcribe)}
          <h3>{t('Additional instructions','추가 분석 지시')}</h3>
          {edit('prompt', t('Additional instructions','추가 분석 지시'), {rows:6, maxLength:2000, placeholder:t('Example: List the steps just before the error appeared.','예: 오류가 발생하기 직전의 동작을 순서대로 정리해 줘.')})}
          <p>{t('Added to your analysis prompt.','분석 프롬프트에 추가됩니다.')}</p>
        </>}
        {section === 'general' && <>
          {select('uiLanguage', t('App language','앱 언어'), [['system',t('System default','시스템 설정')],['en','English'],['ko','한국어']])}
          <div className="row">{t('Save folder','저장 폴더')}<button onClick={() => act('chooseFolder')}>{t('Change…','변경…')}</button></div>
          <p className="path">{s.folder}</p>
          <h3>{t('Shortcuts','단축키')}</h3>
          {Object.entries({shortcut:t('Start / stop','녹화 시작 및 중지'), copyShortcut:t('Copy latest','최근 클립 복사'), folderShortcut:t('Open folder','저장 폴더 열기')}).map(([id,label]) => <Shortcut key={id} {...{id,label,mac,t,save,setError}} value={s[id]}/>)}
          <p>{t('Click a shortcut, then press a new combination.','단축키를 클릭한 후 새 조합키를 누르세요.')}</p>
          <h3>{t('App','앱')}</h3>
          {toggle('launch', t('Launch at login','로그인할 때 실행'))}
          {toggle('notify', t('Notifications','알림 보내기'))}
          <button className="quit" onClick={() => act('quit')}>{t('Quit ReproClip','ReproClip 종료')}</button>
        </>}
      </fieldset>
    </div>
  </aside>;
}

function Recorder({ state, act, busy, saving, locked, t }) {
  const { phase, elapsed, bytes, settings:s, platform } = state;
  const live = phase === 'recording';
  const phases = {idle:t('Ready','준비 완료'), starting:t('Starting…','녹화 준비 중'), recording:t('Recording','녹화 중'), processing:t('Processing…','처리 중')};
  const action = live ? t('Stop recording','녹화 중지') : phase === 'idle' ? t('Start recording','녹화 시작') : phases[phase];
  const audio = (key, label, icon) => <button id={`quick-${key}`} aria-pressed={s[key]} disabled={locked} onClick={() => act('settings', { [key]: !s[key] })}>
    <Icon name={icon}/>{label}<span>{s[key] ? t('On','켜짐') : t('Off','꺼짐')}</span>
  </button>;
  return <section className={`recorder ${phase}`}>
    <div className="summary"><strong role="status">{phases[phase]}</strong><Icon name="display"/>{s.height}p <b/> {s.fps} fps <b/> {s.codec === 'h264' ? 'H.264' : 'HEVC'}</div>
    <div className="console">
      <div className="dial" style={{'--progress': `${Math.min(1,elapsed/s.seconds)}turn`}}>
        <button id="toggle" aria-label={action} disabled={busy || ((locked || saving) && !live)} onClick={() => act('toggle')}><i/></button>
      </div>
      <div className="readout">
        <div className="meter"><time aria-label={t('Elapsed time','경과 시간')}>{clock(elapsed)}</time><span>/ {clock(s.seconds)}</span></div>
        <label htmlFor="toggle">{action}</label>
        <div className="meta">{(live || phase === 'idle') && <Keys value={s.shortcut} mac={platform === 'darwin'}/>}{phase !== 'idle' && capacity(bytes)}</div>
      </div>
    </div>
    <div className="audio">{audio('mic',t('Microphone','마이크'),'mic')}{audio('systemAudio',t('System audio','시스템 소리'),'sound')}</div>
  </section>;
}

function History({ state, act, busy, locked, t }) {
  const date = new Intl.DateTimeFormat(t('en-US','ko-KR'), {month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
  const choices = {copyPrompt:t('Copy prompt','프롬프트 복사'), copyFile:t('Copy MP4 file','MP4 파일 복사'), copyPath:t('Copy file path','파일 경로 복사')};
  const defaultCopy = {file:choices.copyFile,path:choices.copyPath,auto:t('Copy file and prompt','파일과 프롬프트 복사')}[state.settings.copy] || choices.copyPrompt;
  const clips = state.history.toSorted((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
  return <section className="history">
    <h2><Icon name="history" size={17}/>{t('Recent clips','최근 클립')}<small>{clips.length}</small></h2>
    {!clips.length && <div className="empty"><Icon name="video" size={24}/>{t('Record your screen or import an MP4 to see clips here.','화면을 녹화하거나 MP4를 불러오면 여기에 표시됩니다.')}</div>}
    {clips.map(item => {
      const pin = item.pinned ? t('Unpin','고정 해제') : t('Pin clip','클립 고정');
      const menu = `copy-${item.id}`;
      const reveal = t('Open clip folder','클립 폴더 열기');
      return <article key={item.id} data-id={item.id} aria-label={date.format(item.created)}>
        <button className="pin" data-action="pin" title={pin} aria-label={pin} aria-pressed={!!item.pinned} disabled={locked} onClick={() => act('pin',item.id)}><Icon name="pin"/></button>
        <div className="details">{date.format(item.created)}<p>{capacity(item.bytes)} · {t(`${item.frames} ${item.frames === 1 ? 'frame' : 'frames'}`,`프레임 ${item.frames}장`)}{item.transcript && t(' · Transcript',' · 음성 기록')}</p></div>
        <div className="split">
          <button data-action="recopy" title={defaultCopy} aria-label={defaultCopy} disabled={locked} onClick={() => act('recopy', item.id)}><Icon name="copy"/>{t('Copy','복사')}</button>
          <button data-action="copyOptions" aria-label={t('Copy options','복사 옵션')} popoverTarget={menu} style={{anchorName:`--${menu}`}} disabled={locked}><Icon name="down" size={14}/></button>
          <div id={menu} popover="auto" style={{positionAnchor:`--${menu}`}}>
            {Object.entries(choices).map(([key,label]) => <button key={key} data-action={key} disabled={locked} onClick={e => { e.currentTarget.parentElement.hidePopover(); act(key,item.id); }}>{label}</button>)}
          </div>
        </div>
        <button data-action="reveal" title={reveal} aria-label={reveal} disabled={busy} onClick={() => act('reveal', item.id)}><Icon name="folder"/></button>
      </article>;
    })}
  </section>;
}

function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const saving = pendingSaves > 0;
  const restoreFocus = useRef(null);
  useLayoutEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body) restoreFocus.current?.focus();
    restoreFocus.current = null;
  }, [busy]);
  const t = (en, ko) => state?.locale === 'ko' ? ko : en;
  useEffect(() => { document.documentElement.lang = state?.locale || 'en'; }, [state?.locale]);
  useEffect(() => {
    const unsubscribe = window.repro.onChange(setState);
    window.repro.get().then(initial => setState(current => current ?? initial)).catch(e => setError(e.message));
    return unsubscribe;
  }, []);
  async function act(name, value) {
    setError('');
    if (name === 'settings') setPendingSaves(count => count + 1);
    else {
      restoreFocus.current = document.activeElement;
      setBusy(true);
    }
    try {
      setState(await window.repro.action(name, value));
      return true;
    } catch (e) {
      setError(actionError(e));
      return false;
    } finally {
      if (name === 'settings') setPendingSaves(count => count - 1);
      else setBusy(false);
    }
  }
  if (!state) return <div role="status">{error || t('Loading…','불러오는 중…')}</div>;
  const locked = busy || state.phase !== 'idle';
  const props = {state, act, busy, locked, t};
  const folder = t('Open save folder','저장 폴더 열기');
  return <>
    <main>
      <header>
        <h1><Icon name="frame" size={26}/>ReproClip</h1>
        <button disabled={locked || saving} onClick={() => act('import')}><Icon name="import"/>{t('Analyze MP4','MP4 분석')}</button>
        <button disabled={busy} title={folder} aria-label={folder} onClick={() => act('folder')}><Icon name="folder" size={18}/></button>
      </header>
      <Recorder {...props} saving={saving}/>
      {error ? <div role="alert" className="notice error"><span>{error}</span><button aria-label={t('Dismiss error','오류 닫기')} onClick={() => setError('')}><Icon name="close"/></button></div>
        : state.message && <div role="status" className="notice"><span>{state.message}</span></div>}
      <History {...props}/>
    </main>
    <Settings {...props} setError={setError}/>
  </>;
}

createRoot(document.getElementById('root')).render(<App/>);
