import { createRequire } from 'node:module';

export function combination(event, names, mac) {
  if (!event.ctrlKey && !event.metaKey && !event.altKey) return;
  const key = names[event.keycode];
  if (!key || !/^(?:[A-Z0-9]|F\d+|Arrow(?:Left|Right|Up|Down)|Tab|Enter|Space|Escape|Backspace|Delete)$/.test(key)) return;
  if (event.ctrlKey && event.altKey && !event.metaKey && !mac) return;
  return [event.ctrlKey && 'Ctrl', event.altKey && (mac ? 'Option' : 'Alt'),
    event.shiftKey && 'Shift', event.metaKey && (mac ? 'Cmd' : 'Win'), key].filter(Boolean).join(' + ');
}

export function indicators({ clicks, keys }, bounds, screen, send) {
  if (!clicks && !keys) return () => {};
  const { uIOhook, UiohookKey } = createRequire(import.meta.url)('uiohook-napi');
  const names = Object.fromEntries(Object.entries(UiohookKey).map(([key, code]) => [code, key]));
  const listeners = [];
  function on(type, fn) {
    uIOhook.on(type, fn);
    listeners.push([type, fn]);
  }
  function point(kind, label) {
    const pos = screen.getCursorScreenPoint();
    const x = (pos.x - bounds.x) / bounds.width;
    const y = (pos.y - bounds.y) / bounds.height;
    if (x >= 0 && x < 1 && y >= 0 && y < 1) send({ kind, label, x, y });
  }
  if (keys) on('keydown', e => {
    const label = combination(e, names, process.platform === 'darwin');
    if (label) point('keys', label);
  });
  if (clicks) {
    let down = false, last = 0;
    on('mousedown', e => { down = true; point('click', e.button === 2 ? 'Right click' : 'Click'); });
    on('mouseup', () => { down = false; });
    on('mousemove', () => {
      if (down && Date.now() - last > 25) { last = Date.now(); point('drag', ''); }
    });
    on('wheel', e => point('scroll', e.rotation > 0 ? '↓' : '↑'));
  }
  function off() {
    for (const [type, fn] of listeners) uIOhook.off(type, fn);
    uIOhook.stop();
  }
  try { uIOhook.start(); } catch (error) { off(); throw error; }
  return off;
}
