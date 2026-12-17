import { execFileSync } from 'node:child_process';

const mac = `
ObjC.import('AppKit');
function run(argv) {
  const [file, text, scope] = argv;
  const board = scope === 'test' ? $.NSPasteboard.pasteboardWithUniqueName : $.NSPasteboard.generalPasteboard;
  try {
    const item = $.NSPasteboardItem.alloc.init;
    const url = $.NSURL.fileURLWithPath(file).absoluteString;
    if (file && !item.setStringForType(url, $.NSPasteboardTypeFileURL)) throw Error('file URL');
    if (text && !item.setStringForType(text, $.NSPasteboardTypeString)) throw Error('text');
    board.clearContents;
    if (!board.writeObjects($.NSArray.arrayWithObject(item))) throw Error('pasteboard');
    if (scope === 'test') {
      if (file && ObjC.unwrap(board.stringForType($.NSPasteboardTypeFileURL)) !== ObjC.unwrap(url)) throw Error('file mismatch');
      if (text && ObjC.unwrap(board.stringForType($.NSPasteboardTypeString)) !== text) throw Error('text mismatch');
    }
  } finally {
    if (scope === 'test') board.releaseGlobally;
  }
}`;

const windows = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$d = [Console]::In.ReadToEnd() | ConvertFrom-Json
$data = New-Object System.Windows.Forms.DataObject
if ($d.file) {
  $list = New-Object System.Collections.Specialized.StringCollection
  [void]$list.Add($d.file)
  $data.SetFileDropList($list)
}
if ($d.text) { $data.SetText($d.text) }
if ($d.scope -eq 'test') {
  if ($d.file -and $data.GetFileDropList()[0] -ne $d.file) { throw 'file mismatch' }
  if ($d.text -and $data.GetText() -ne $d.text) { throw 'text mismatch' }
} else {
  [System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 5, 100)
}`;

export function copy(mode, video, prompt, scope = 'system') {
  if (mode === 'none') return;
  const file = mode === 'file' || mode === 'auto' ? video : '';
  const text = mode === 'path' ? video : mode === 'file' ? '' : prompt;
  const options = { windowsHide: true, timeout: 10000, stdio: 'pipe' };
  if (process.platform === 'darwin') {
    execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', mac, '--', file, text, scope], options);
  } else if (process.platform === 'win32') {
    const input = JSON.stringify({ file, text, scope }).replace(/[^\x00-\x7f]/g,
      c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', windows], { ...options, input });
  } else {
    throw new Error('클립보드는 macOS와 Windows에서만 지원합니다.');
  }
}
