'use strict';
/*
 * PDF 工作台 — Electron main process
 *  - serves the renderer from a private app:// origin (so fetch, workers and cMaps behave like a website)
 *  - native open / save / write-back-to-original through IPC
 *  - "open with" (.pdf file association) and single-instance handling
 *  - automatic updates from GitHub Releases (electron-updater)
 */
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Menu, nativeTheme, clipboard, screen } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');

const isDev = !app.isPackaged;
let win = null;   // the window last used (Claude's calls and files opened from outside go to it)
// 多視窗: every window and its own state — its page ready, loading, stopped (gone), its backups' run, the document handed
// to it (adopt: a tab moved out of another window), whether it was the first (primary: the one that offers to restore)
const wins = new Set(), wstate = new Map();
const stOf = w => (w && !w.isDestroyed() && wstate.get(w.webContents.id)) || null;
const usable = w => { const st = stOf(w); return !!(st && st.ready && !st.gone && !st.loading); };
// the window last used, or (that one loading or stopped) another that can answer
const targetWin = () => (usable(win) ? win : [...wins].reverse().find(usable) || (win && !win.isDestroyed() ? win : [...wins].reverse().find(w => !w.isDestroyed()) || null));
const winOf = e => (e && e.sender && BrowserWindow.fromWebContents(e.sender)) || targetWin();
let pendingOpen = [];          // PDF paths waiting for the renderer

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

/* ---------------- single instance + open-with ---------------- */
// (a Word, PowerPoint or Excel file too: 開啟 Office 檔 turns it into a PDF with that program, word.js)
const { OFFICE_EXT } = require('./word');
const pdfArgs = argv => argv.slice(1).filter(a => (/\.pdf$/i.test(a) || OFFICE_EXT.test(a)) && !a.startsWith('-'));
// a separate profile (used by the end-to-end tests so they never touch the installed app's data)
if (process.env.PDFE_USER_DATA) app.setPath('userData', process.env.PDFE_USER_DATA);
// whether the program ran on this computer before (Chromium writes Preferences into the profile on every start; it is
// looked at before this start writes it): a new install does not get the 「已更新到」 window
const usedBefore = require('fs').existsSync(path.join(app.getPath('userData'), 'Preferences'));
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    pdfArgs(argv).forEach(queueOpen);
    const w = targetWin(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
}
function queueOpen(p) {
  const abs = path.resolve(p);
  const w = targetWin();
  if (usable(w)) w.webContents.send('open-path', abs);
  else pendingOpen.push(abs);
}
pdfArgs(process.argv).forEach(queueOpen);

/* ---------------- window ---------------- */
function createWindow({ bounds = null, adopt = null } = {}) {
  // Only isolated test profiles may opt into hidden windows. Keep frame
  // callbacks active so page rendering and pointer tests work in the background.
  const backgroundTest = !!process.env.PDFE_USER_DATA && process.env.PDFE_TEST_BACKGROUND === '1';
  const w = new BrowserWindow({
    show: !backgroundTest,
    width: bounds ? bounds.width : 1400, height: bounds ? bounds.height : 900, ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
    minWidth: 600, minHeight: 480,   // (half a 1280-wide screen: two windows side by side)
    title: 'PDF 工作台',
    backgroundColor: '#cfcbc2',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      offscreen: backgroundTest,
      backgroundThrottling: !backgroundTest,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  const id = w.webContents.id;
  wins.add(w); wstate.set(id, { ready: false, loading: false, gone: false, run: null, adopt, primary: wins.size === 1, dirty: false, settle: null });
  if (!win || win.isDestroyed()) win = w;
  w.on('focus', () => { win = w; });
  Menu.setApplicationMenu(null);
  w.loadURL('app://bundle/app/index.html');

  // links open in the real browser, never inside the app
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });

  // the renderer blocks unload while there are unsaved edits. Closing: the window stays and asks itself, with the list of
  // files and saving them (win:close-ask; it says win:close-seen at once, win:close-go when it may close). One that
  // does not answer, or is busy, and a reload: asked here
  w.on('close', () => { st().closing = true; });
  w.webContents.on('will-prevent-unload', e => {
    const s0 = st(), closing = s0.closing; s0.closing = false;
    if (s0.closeOk) { e.preventDefault(); return; }
    if (closing && s0.ready && !s0.gone && !s0.loading) { askInWindow(w, s0); return; }
    const choice = dialog.showMessageBoxSync(w, {
      type: 'warning', buttons: ['不儲存並關閉', '取消'], defaultId: 1, cancelId: 1,
      title: 'PDF 工作台', message: '文件有尚未儲存的修改', detail: '關閉後這些修改將會遺失。',
    });
    if (choice === 0) e.preventDefault();
  });

  if (process.env.PDFEDITOR_DEVTOOLS) w.webContents.openDevTools({ mode: 'detach' });
  // Windows sends mouse side buttons (and some keyboards' back/forward keys) as app commands too;
  // the page decides whether a binding uses them
  w.on('app-command', (_e, cmd) => { if (!w.isDestroyed()) w.webContents.send('app-command', cmd); });
  w.on('closed', () => {   // (closed normally: its backups go; stopped: they stay for the next start)
    const st = wstate.get(id); wins.delete(w); wstate.delete(id);
    if (st && st.settle) st.settle(false);   // (closed before it took the tab handed to it: the tab stays where it was)
    if (st && st.run && !st.gone) rcDropRun(st.run);
    dropClaudeCalls('PDF 工作台的視窗關閉了，這個呼叫沒有完成', id);
    if (win === w) win = [...wins].reverse().find(x => !x.isDestroyed()) || null;
  });
  // a Claude call waiting for the page: answered at once if the page reloads or stops (it would never answer)
  const st = () => wstate.get(id) || {};
  w.webContents.on('did-start-loading', () => { st().loading = true; dropClaudeCalls('PDF 工作台的畫面重新載入了，這個呼叫沒有完成', id); });
  w.webContents.on('did-stop-loading', () => { st().loading = false; });
  w.webContents.on('did-fail-load', () => { const s0 = st(); if (s0.settle) s0.settle(false); });
  w.webContents.on('render-process-gone', () => { const s0 = st(); s0.gone = true; if (s0.run) rcKeep.add(s0.run); if (s0.settle) s0.settle(false); dropClaudeCalls('PDF 工作台的畫面停止回應了，這個呼叫沒有完成', id); });
  return w;
}
// a window to be closed with changes not saved: it asks (closeAsked in the page)
function askInWindow(w, s0) {
  if (w.isMinimized()) w.restore();
  w.focus(); clearTimeout(s0.closeT);
  s0.closeT = setTimeout(() => askHere(w, s0), 2500);
  w.webContents.send('win:close-ask');
}
async function askHere(w, s0) {   // (the page did not answer, or is in the middle of something)
  clearTimeout(s0.closeT); if (w.isDestroyed() || s0.asking) return;
  s0.asking = true;
  try {
    const r = await dialog.showMessageBox(w, {
      type: 'warning', buttons: ['不儲存並關閉', '取消'], defaultId: 1, cancelId: 1,
      title: 'PDF 工作台', message: '文件有尚未儲存的修改', detail: '程式正在處理中，或暫時沒有回應。現在關閉，沒有儲存的修改會遺失。',
    });
    if (r && r.response === 0 && !w.isDestroyed()) w.destroy();
  } finally { s0.asking = false; }
}
ipcMain.on('win:close-seen', (e, ok) => { const s0 = wstate.get(e.sender.id), w = winOf(e); if (!s0) return; clearTimeout(s0.closeT); if (ok === false && w) askHere(w, s0); });
ipcMain.on('win:close-go', e => { const s0 = wstate.get(e.sender.id), w = BrowserWindow.fromWebContents(e.sender); if (s0 && w && !w.isDestroyed()) { s0.closeOk = true; w.close(); } });
// 多視窗: a new window — empty, or with a tab moved out of another (adopt: its document, given to it once its page asks);
// at: where the tab was let go (the window there, as large as the one it came from); tile: the two side by side, each
// half the screen the first is on
// → {ok, tiled}: with a document handed over, ok only once the new window has it (win:adopted) — the tab it came from is
// closed only then; closed, stopped or failing to load first: ok false, the tab stays
ipcMain.handle('win:open', async (e, opts) => {
  const o = opts && typeof opts === 'object' ? opts : {}, from = winOf(e), fb = from ? from.getBounds() : { x: 80, y: 80, width: 1400, height: 900 };
  const num = v => typeof v === 'number' && isFinite(v);
  let bounds = null;
  if (o.at && num(o.at.x) && num(o.at.y)) {
    const d = screen.getDisplayNearestPoint({ x: Math.round(o.at.x), y: Math.round(o.at.y) }).workArea, ww = Math.min(fb.width, d.width), hh = Math.min(fb.height, d.height);
    bounds = { x: Math.round(Math.max(d.x, Math.min(o.at.x - 160, d.x + d.width - ww))), y: Math.round(Math.max(d.y, Math.min(o.at.y - 20, d.y + d.height - hh))), width: ww, height: hh };
  }
  let tiled = false;
  if (o.tile && from) {
    const d = screen.getDisplayMatching(fb).workArea, half = Math.floor(d.width / 2);
    if (half >= 600) {   // (a screen too narrow for two: not side by side)
      if (from.isFullScreen()) await new Promise(res => { from.once('leave-full-screen', res); from.setFullScreen(false); setTimeout(res, 1500); });
      if (from.isMaximized()) from.unmaximize();
      from.setBounds({ x: d.x, y: d.y, width: half, height: d.height });
      bounds = { x: d.x + half, y: d.y, width: d.width - half, height: d.height }; tiled = true;
    }
  }
  if (!bounds) {   // (a little down and right of the window it came from)
    const d = screen.getDisplayMatching(fb).workArea, ww = Math.min(fb.width, d.width), hh = Math.min(fb.height, d.height);
    bounds = { x: Math.min(fb.x + 32, d.x + d.width - ww), y: Math.min(fb.y + 32, d.y + d.height - hh), width: ww, height: hh };
  }
  const w = createWindow({ bounds, adopt: o.adopt || null });
  if (tiled) w.setBounds(bounds);   // (some window managers place a new window themselves)
  if (!o.adopt) return { ok: true, tiled };
  const st = wstate.get(w.webContents.id);
  const ok = await new Promise(res => { st.settle = v => { st.settle = null; st.adopt = null; res(!!v); }; });
  return { ok, tiled };
});
ipcMain.on('win:adopted', (e, ok) => { const st = wstate.get(e.sender.id); if (st && st.settle) st.settle(!!ok); });
ipcMain.on('win:dirty', (e, v) => { const st = wstate.get(e.sender.id); if (st) st.dirty = !!v; });
ipcMain.handle('win:others-dirty', e => [...wstate.entries()].filter(([wid, s]) => wid !== e.sender.id && s.dirty).length);
ipcMain.handle('win:take', e => { const st = wstate.get(e.sender.id); return (st && st.adopt) || null; });   // (kept until it says it has it: a reload asks again)
ipcMain.handle('win:info', e => { const st = wstate.get(e.sender.id); return { primary: !!(st && st.primary), windows: wins.size }; });

/* ---------------- IPC: files ---------------- */
const send = (ch, payload) => { for (const w of wins) if (!w.isDestroyed()) w.webContents.send(ch, payload); };   // (every window)
const toBuf = data => Buffer.from(data.buffer ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : data);

ipcMain.handle('renderer-ready', e => {
  const st = wstate.get(e.sender.id); if (st) { st.ready = true; st.loading = false; st.gone = false; }
  const list = pendingOpen; pendingOpen = [];
  return list;
});
ipcMain.handle('file:open-dialog', async e => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: '開啟 PDF、Word、PowerPoint 或 Excel 檔（可一次選擇多個檔案）', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'PDF 與 Office 文件', extensions: ['pdf', ...WORD_KINDS, ...PPT_KINDS, ...XL_KINDS] }, { name: 'PDF 文件', extensions: ['pdf'] },
      { name: 'Word 文件', extensions: WORD_KINDS }, { name: 'PowerPoint 簡報', extensions: PPT_KINDS }, { name: 'Excel 活頁簿', extensions: XL_KINDS },
      { name: '所有檔案', extensions: ['*'] }],
  });
  return r.canceled ? [] : r.filePaths;
});
/* folders the renderer may export into: ones the user picked, or where an opened PDF lives */
const allowedDirs = new Set();
const allowDir = d => { if (d) allowedDirs.add(path.resolve(d)); };
// folders the user explicitly picked are remembered across launches
const pickedFile = () => path.join(app.getPath('userData'), 'export-dirs.json');
let picked = [];
async function loadPicked() {
  try { picked = JSON.parse(await fs.readFile(pickedFile(), 'utf8')).filter(x => typeof x === 'string'); } catch (_) { picked = []; }
  picked.forEach(allowDir);
}
async function rememberPicked(d) {
  picked = [path.resolve(d), ...picked.filter(x => x !== path.resolve(d))].slice(0, 20);
  allowDir(d);
  await fs.writeFile(pickedFile(), JSON.stringify(picked)).catch(() => {});
}
const isAllowed = d => {
  const r = path.resolve(d);
  for (const a of allowedDirs) if (r === a || r.startsWith(a + path.sep)) return true;
  return false;
};
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
function safeName(n) {
  let s = String(n || '').replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '').trim();
  if (!s || s === '.' || s === '..') s = 'page';
  if (RESERVED.test(s)) s = '_' + s;
  return s.slice(0, 200);
}

// 記住畫好的畫面: pictures of pages slow to draw, kept in the program's folder (userData/page-cache) and shown at once
// when the same file is opened again (same path, size and time it was changed) until the page is drawn anew; at most
// 300 MB, the least recently used go first. Only for the screen: printing and saving use the file itself.
const PC_MAX = 300 << 20, PC_AGE = 30 * 86400e3;   // (at most 300 MB; unused for 30 days: gone)
const pcDir = () => path.join(app.getPath('userData'), 'page-cache');
async function pcKey(p, size, page){
  if (typeof p !== 'string' || !p || !Number.isInteger(page) || page < 0) return null;
  const st = await fs.stat(p); if (!st.isFile() || st.size !== size) return null;   // (not the bytes the window has)
  return require('crypto').createHash('sha1').update(`${path.resolve(p)}|${st.size}|${st.mtimeMs}|${page}`).digest('hex');
}
ipcMain.handle('pagecache:get', async (_e, p, size, page) => {
  try {
    const k = await pcKey(p, size, page); if (!k) return null;
    const f = path.join(pcDir(), k + '.jpg');
    if (Date.now() - (await fs.stat(f)).mtimeMs > PC_AGE) { await fs.unlink(f).catch(() => {}); return null; }
    const b = await fs.readFile(f), now = new Date();
    fs.utimes(f, now, now).catch(() => {});   // (used: kept longer)
    return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  } catch (_) { return null; }
});
ipcMain.handle('pagecache:put', async (_e, p, size, page, data) => {
  try {
    const k = await pcKey(p, size, page); if (!k) return false;
    await fs.mkdir(pcDir(), { recursive: true });
    const f = path.join(pcDir(), k + '.jpg'), tmp = f + '.' + process.pid + '.tmp';
    await fs.writeFile(tmp, toBuf(data)); await fs.rename(tmp, f);   // (whole or not at all: a read never sees half a picture)
    const files = [];
    for (const n of await fs.readdir(pcDir())) { if (!n.endsWith('.jpg')) continue; try { const st = await fs.stat(path.join(pcDir(), n)); files.push({ n, size: st.size, t: st.mtimeMs }); } catch (_) {} }
    let total = files.reduce((t, x) => t + x.size, 0);
    for (const x of files.sort((a, b) => a.t - b.t)) { if (total <= PC_MAX && Date.now() - x.t <= PC_AGE) continue; await fs.unlink(path.join(pcDir(), x.n)).catch(() => {}); total -= x.size; }
    return true;
  } catch (_) { return false; }
});
ipcMain.handle('pagecache:clear', async () => {   // → how many pictures were removed
  let n = 0;
  try { for (const x of await fs.readdir(pcDir())) { await fs.unlink(path.join(pcDir(), x)).then(() => { if (x.endsWith('.jpg')) n++; }, () => {}); } } catch (_) {}
  return n;
});
/* 自動備份未存檔的修改: the window backs up documents with changes not saved yet into userData/recovery (<id>.pdf and
   <id>.json: name, the file's path, when) — never next to the file, never over it. A normal quit deletes this run's
   backups (the window said which run it is: recovery:begin); a crash of the window keeps them; the next start offers them
   (recovery:list). The bytes come in as a stream (a one-time app://bundle/__backup/<token> the window posts to). */
const rcDir = () => path.join(app.getPath('userData'), 'recovery');
const rcTokens = new Map();   // token → {id, gen, meta}
const rcGen = new Map();      // id → how many times its backup was dropped (a write asked for before a drop is not kept)
const rcKeep = new Set();   // runs whose window stopped: their backups stay for the next start
const liveRuns = () => [...wstate.values()].filter(s => s.run && !s.gone).map(s => s.run);
const rcId = id => typeof id === 'string' && /^[0-9a-z-]{1,64}$/i.test(id);
ipcMain.handle('recovery:begin', (e, run) => { const st = wstate.get(e.sender.id); if (st && rcId(run)) st.run = run; });   // (a window loaded again after a stop: a new run)
const deadRuns = new Set();   // runs whose window closed: a backup still being written for them is not kept
function rcDropRun(run) { deadRuns.add(run); try { for (const n of require('fs').readdirSync(rcDir())) if (n.startsWith(run + '-')) require('fs').rmSync(path.join(rcDir(), n), { force: true }); } catch (_) {} }   // (a window loaded again after a crash: a new run)
ipcMain.handle('recovery:url', (_e, id, meta) => {
  if (!rcId(id) || !meta || typeof meta !== 'object') return null;
  const t = require('crypto').randomBytes(16).toString('hex');
  const stamp = meta.stamp && typeof meta.stamp === 'object' && Number.isFinite(+meta.stamp.mtimeMs) && Number.isFinite(+meta.stamp.size) ? { mtimeMs: +meta.stamp.mtimeMs, size: +meta.stamp.size } : null;
  rcTokens.set(t, { id, gen: rcGen.get(id) || 0, meta: { name: String(meta.name || '').slice(0, 300), path: typeof meta.path === 'string' ? meta.path : null, cur: typeof meta.cur === 'string' ? meta.cur : null, stamp, time: Date.now() } });
  setTimeout(() => rcTokens.delete(t), 600000);
  return `app://bundle/__backup/${t}`;
});
ipcMain.handle('recovery:drop', async (_e, id) => {
  if (!rcId(id)) return;
  rcGen.set(id, (rcGen.get(id) || 0) + 1);
  for (const [t, j] of rcTokens) if (j.id === id) rcTokens.delete(t);
  for (const x of ['.pdf', '.json']) await fs.unlink(path.join(rcDir(), id + x)).catch(() => {});
});
ipcMain.handle('recovery:list', async () => {   // [{id, name, path, time, size, file}] of earlier runs
  const out = [];
  try {
    const runs = liveRuns(), names = await fs.readdir(rcDir()), has = new Set(names), mine = n => runs.some(r => n.startsWith(r + '-'));   // (a window open now: its own)
    // what an earlier run left half-written, or a backup without its notes (or notes without it): swept away
    for (const n of names) if (!mine(n) && (n.endsWith('.tmp') || (n.endsWith('.pdf') && !has.has(n.slice(0, -4) + '.json')) || (n.endsWith('.json') && !has.has(n.slice(0, -5) + '.pdf')))) await fs.unlink(path.join(rcDir(), n)).catch(() => {});
    for (const n of names) {
      if (!n.endsWith('.json') || !has.has(n.slice(0, -5) + '.pdf')) continue;
      const id = n.slice(0, -5); if (mine(id)) continue;
      try { const meta = JSON.parse(await fs.readFile(path.join(rcDir(), n), 'utf8')), file = path.join(rcDir(), id + '.pdf'), st = await fs.stat(file); out.push({ id, name: meta.name, path: meta.path, cur: meta.cur || null, stamp: meta.stamp || null, time: meta.time, size: st.size, file }); } catch (_) {}
    }
  } catch (_) {}
  return out.sort((a, b) => b.time - a.time);
});
async function rcSave(tok, req){
  const job = rcTokens.get(tok); rcTokens.delete(tok);
  if (!job) return new Response('gone', { status: 410 });
  await fs.mkdir(rcDir(), { recursive: true });
  const f = path.join(rcDir(), job.id + '.pdf'), tmp = `${f}.${tok}.tmp`, meta = path.join(rcDir(), job.id + '.json');
  const live = () => (rcGen.get(job.id) || 0) === job.gen && ![...deadRuns].some(r => job.id.startsWith(r + '-'));   // (dropped meanwhile: saved, closed, its window closed)
  const data = Buffer.from(await req.arrayBuffer());
  if (!live()) return new Response('dropped', { status: 409 });
  await fs.writeFile(tmp, data);
  if (!live()) { await fs.unlink(tmp).catch(() => {}); return new Response('dropped', { status: 409 }); }
  await fs.rename(tmp, f); await fs.writeFile(meta, JSON.stringify(job.meta));
  if (!live()) { for (const x of [f, meta]) await fs.unlink(x).catch(() => {}); return new Response('dropped', { status: 409 }); }
  return new Response('ok');
}
// a normal quit: this run's backups go (a crash of the window keeps them)
app.on('will-quit', () => { liveRuns().forEach(r => { if (!rcKeep.has(r)) rcDropRun(r); }); });
// a file read straight into the window: a one-time address (app://bundle/__file/<token>/…) the window fetches as a
// stream — a large file copied through ipc messages is slow (600 MB: 10 s). Good for one read within a minute.
const fileTokens = new Map();
ipcMain.handle('file:url', (_e, p, opts) => {
  if (typeof p !== 'string' || !p) return null;
  if (!(opts && opts.quiet)) allowDir(path.dirname(p));
  const t = require('crypto').randomBytes(16).toString('hex');
  fileTokens.set(t, p); setTimeout(() => fileTokens.delete(t), 60000);
  return `app://bundle/__file/${t}/${encodeURIComponent(path.basename(p))}`;
});
ipcMain.handle('file:exists', async (_e, p) => typeof p === 'string' && !!p && fs.stat(p).then(st => st.isFile(), () => false));
// the file shown in its folder (Explorer): one that is there, in a folder the person opened files from
ipcMain.handle('file:show', async (_e, p) => {
  if (typeof p !== 'string' || !p || !isAllowed(path.dirname(p))) return false;
  const full = path.resolve(p); if (!(await fs.stat(full).then(st => st.isFile(), () => false))) return false;
  shell.showItemInFolder(full); return true;
});
ipcMain.handle('file:read', async (_e, p, opts) => {
  if (!(opts && opts.quiet)) allowDir(path.dirname(p));   // (quiet: a file Claude asked for; its folder is not added)
  const data = await fs.readFile(p);
  return { name: path.basename(p), path: p, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
});
// why a file could not be written, in words a person can act on
function whyNotSaved(e, p) {
  const name = path.basename(String(p || '')), c = String(e && e.code || '');
  if (/^(ENOSPC|EDQUOT)$/.test(c)) return `磁碟空間不足，放不下「${name}」`;
  if (/^(EBUSY|EPERM|EACCES|EROFS|EISDIR)$/.test(c)) return `「${name}」正被其他程式開著，或這個位置不能寫入`;
  if (/^(ENOENT|ENOTDIR|ENODEV|ENXIO|EIO|UNKNOWN|ETIMEDOUT|ENOTCONN|ECONNRESET|ENETDOWN|ENETUNREACH|EHOSTDOWN|EHOSTUNREACH)$/.test(c)) return `連不到要存「${name}」的資料夾（可能是隨身碟拔掉了，或網路磁碟斷線了）`;
  if (/^(ENAMETOOLONG|EINVAL)$/.test(c)) return `「${name}」的檔名或位置太長，或有不能用的字`;
  return '寫入檔案時發生問題：' + (e && e.message || e);
}
// written to a temp file beside it, then put in place: a full disk or a crash never leaves half a file, or an empty one
// where there was a file before
async function writeSafely(p, data) {
  const tmp = p + '.pdfeditor-tmp';
  try {
    await fs.writeFile(tmp, toBuf(data));
    try { await fs.rename(tmp, p); } catch (err) { await fs.copyFile(tmp, p); }
  } finally { await fs.unlink(tmp).catch(() => {}); }   // (renamed: nothing there; failed anywhere, a full disk too: the temp file goes)
}
const saidWhy = (e, p) => new Error(whyNotSaved(e, p) + (e && e.code ? `（${e.code}）` : ''));   // (the code kept: 轉存 Word looks for it)
ipcMain.handle('file:write', async (_e, p, data) => { try { await writeSafely(p, data); } catch (e) { throw saidWhy(e, p); } return true; });
// 直接儲存 (the person's choice; 另存新檔 stays the default): the opened PDF written over. The file as it was is copied
// into userData/originals first (kept 30 days); a file changed since it was opened (expect: its time and size then) is
// not written unless force. Written to a temp file beside it and then put in place, so a crash never leaves half a PDF.
ipcMain.handle('file:stat', async (_e, p) => typeof p === 'string' && p ? fs.stat(p).then(st => st.isFile() ? {mtimeMs:st.mtimeMs, size:st.size} : null, () => null) : null);
const origDir = () => path.join(app.getPath('userData'), 'originals');
async function pruneOriginals(){   // older than 30 days (by the time in the name: a copy may keep the file's own time), at most 200, 2 GB
  const names = (await fs.readdir(origDir()).catch(() => [])).filter(n => /^\d{13}-/.test(n)).sort().reverse();   // (newest first)
  const old = Date.now() - 30 * 864e5;
  let total = 0;
  for (const [k, n] of names.entries()) {
    const f = path.join(origDir(), n), size = (await fs.stat(f).catch(() => ({size:0}))).size;
    total += size;
    if (k > 0 && (+n.slice(0, 13) < old || k >= 200 || total > 2e9)) await fs.unlink(f).catch(() => {});   // (the newest one stays)
  }
}
ipcMain.handle('file:save-over', async (_e, p, data, opts) => {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (typeof p !== 'string' || !/\.pdf$/i.test(p)) return {error:'只能直接儲存 PDF 檔'};
  const name = path.basename(p);
  try { p = await fs.realpath(p); } catch (_) { return {error:`找不到原本的檔案「${name}」（可能已被移動或刪除），請改用另存新檔`}; }   // (a shortcut link: the file it points to)
  let st; try { st = await fs.stat(p); } catch (_) { return {error:`找不到原本的檔案「${name}」（可能已被移動或刪除），請改用另存新檔`}; }
  if (!st.isFile()) return {error:`「${name}」不是檔案，請改用另存新檔`};
  if (!(st.mode & 0o200)) return {error:`「${name}」是唯讀檔案，不能直接儲存，請改用另存新檔`};
  const ex = o.expect && typeof o.expect === 'object' ? o.expect : null;   // (not known: asked, as if changed)
  if (!o.force && (!ex || Math.abs(st.mtimeMs - ex.mtimeMs) > 1 || st.size !== ex.size)) return {changed:true, unknown:!ex};
  let backup;
  try { await fs.mkdir(origDir(), {recursive:true}); backup = path.join(origDir(), `${Date.now()}-${name}`); await fs.copyFile(p, backup); }
  catch (e) { return {error:'無法先備份原本的檔案，沒有儲存：' + (e.message || e)}; }
  pruneOriginals().catch(() => {});
  try { await writeSafely(p, data); }
  catch (e) { return {error:'沒有存成功：' + whyNotSaved(e, p) + '。原本的檔案已備份（〔設定〕→〔存檔〕→〔開啟原檔備份資料夾〕）'}; }
  const now = await fs.stat(p).catch(() => null);
  return {ok:true, mtimeMs:now ? now.mtimeMs : 0, size:now ? now.size : 0, backup};
});
ipcMain.handle('originals:open', async () => { await fs.mkdir(origDir(), {recursive:true}).catch(() => {}); return shell.openPath(origDir()); });
ipcMain.handle('file:save-as', async (_e, suggested, data, opts) => {
  const ext = (path.extname(suggested).slice(1) || 'bin').toLowerCase();
  const avoid = ((opts && opts.avoid) || []).map(p => path.resolve(p).toLowerCase());
  let r;
  for (;;) {
    r = await dialog.showSaveDialog(winOf(_e), {
      title: '另存新檔', defaultPath: suggested,
      filters: [{ name: ext.toUpperCase() + ' 檔案', extensions: [ext] }, { name: '所有檔案', extensions: ['*'] }],
    });
    if (r.canceled || !r.filePath) return null;
    if (avoid.includes(path.resolve(r.filePath).toLowerCase())) {   // never write over the file that was opened for editing
      await dialog.showMessageBox(winOf(_e), { type: 'warning', title: '不能覆蓋原檔', message: '不能存回原本的檔案', detail: '修改後的內容一律另存新檔，請換一個檔名或位置。', buttons: ['重新選擇'] });
      suggested = r.filePath.replace(/(\.[^.\\/]+)?$/, '_已編輯$1');
      continue;
    }
    try { await writeSafely(r.filePath, data); allowDir(path.dirname(r.filePath)); return r.filePath; }
    catch (e) {   // (a full disk, a drive gone, the file open elsewhere: said, and another place chosen at once)
      const why = whyNotSaved(e, r.filePath);
      const a = await dialog.showMessageBox(winOf(_e), { type: 'warning', title: '沒有存成功', message: '沒有存成功', detail: `${why}。\n開著的文件和原本的檔案都沒有改變，可以換一個位置再存一次。`, buttons: ['換個位置再存', '取消'], defaultId: 0, cancelId: 1 });
      if (!a || a.response !== 0) return {error:'沒有存成功：' + why};
      suggested = path.basename(r.filePath);
    }
  }
});
// PDFs encrypted with only a permissions password (no password to open them): the window gets them decrypted, so they
// can be edited and their pages copied (pdfcrypt.js; loaded when first needed)
ipcMain.handle('pdf:decrypt', async (_e, bytes, password) => require('./pdfcrypt').decryptPdf(bytes, typeof password === 'string' ? password : ''));
ipcMain.handle('pdf:encrypt', async (_e, bytes, opts) => {   // 加密另存: AES-256 (pdfcrypt.js)
  try { return {bytes:await require('./pdfcrypt').encryptPdf(bytes, opts && typeof opts === 'object' ? opts : {})}; } catch (e) { return {error:String(e && e.message || e)}; }
});
// 轉存 Word with Microsoft Word: see word.js (it runs Word through PowerShell; kept apart so it can be tested without Word)
const W = require('./word');
const WORD_KINDS = ['docx', 'doc', 'docm', 'dotx', 'dotm', 'dot', 'rtf', 'odt'];
const PPT_KINDS = ['pptx', 'ppt', 'pptm', 'ppsx', 'pps', 'ppsm', 'potx', 'potm', 'pot', 'odp'];
const XL_KINDS = ['xlsx', 'xls', 'xlsm', 'xlsb', 'xltx', 'xltm', 'xlt', 'ods'];
const { execFile } = require('child_process');
const runFile = (file, args, opts = {}) => new Promise(res => { const child = execFile(file, args, { windowsHide: true, encoding: 'utf8', maxBuffer: 4 << 20, ...opts },
  (err, stdout, stderr) => res({ err, stdout: String(stdout || ''), stderr: String(stderr || '') })); if (opts.onChild) opts.onChild(child); });
const wordJobs = new Map();   // id → {child, cancelled}
ipcMain.handle('word:detect', async () => { const v = await W.wordVersion(runFile); return v >= 15 ? { ok: true, version: v } : { ok: false }; });
ipcMain.handle('word:convert', async (_e, id, pdf, out) => {
  const job = { cancelled: false, child: null }; wordJobs.set(id, job);   // (first: a 取消 that comes early is not lost)
  try {
    const v = await W.wordVersion(runFile);
    if (v < 15) return { ok: false, why: 'word', msg: '這台電腦沒有可以轉換 PDF 的 Word（需要 Word 2013 以後的版本）' };
    if (typeof out !== 'string' || !savedHere.has(path.resolve(out))) return { ok: false, why: 'word', msg: '不能存到這個位置' };
    return await W.oneAtATime(() => W.convertWithWord({ pdf: toBuf(pdf), out, version: v, run: runFile, job }));
  } finally { wordJobs.delete(id); }
});
// 開啟 Office 檔: Word, PowerPoint or Excel (2010 or later) turns the file at p into a PDF; its bytes come back (word.js
// officeToPdf). 取消 is word:cancel with the same id
ipcMain.handle('word:open', async (_e, id, p) => {
  const kind = typeof p === 'string' ? W.officeKind(p) : null;
  if (!kind) return { ok: false, why: 'word', msg: '這不是 Word、PowerPoint 或 Excel 檔' };
  const label = W.OFFICE[kind].label;
  const job = { cancelled: false, child: null }; wordJobs.set(id, job);
  try {
    const v = await W.officeVersion(runFile, kind);
    if (v < 14) return { ok: false, why: 'noword', msg: `開啟 ${label} 檔需要這台電腦裝有 Microsoft ${label}（2010 以後的版本）` };
    allowDir(path.dirname(p));   // (as an opened PDF's folder: exports may go there)
    return await W.oneAtATime(() => W.officeToPdf({ file: p, kind, version: v, run: runFile, job }));
  } finally { wordJobs.delete(id); }
});
// a Word file downloaded from the internet (asked about before Word opens it: Word's Protected View is not used here)
ipcMain.handle('word:zone', (_e, p) => typeof p === 'string' ? W.zoneOf(p) : 0);
ipcMain.handle('word:cancel', (_e, id) => { const j = wordJobs.get(id); if (j) { j.cancelled = true; if (j.child) j.child.kill(); } });
// Claude 增益集: the local bridge for Claude Desktop's extension (claude.js). A call goes to the page (claude:call) and its
// answer comes back (claude:result); the page carries it out on the open document, through mutate()
const CL = require('./claude');
const claudeFile = () => path.join(app.getPath('userData'), 'claude.json');
let claudeSet = null, claudeErr = '', claudeLast = 0, claudeSeq = 0;
const claudeWait = new Map();
const bridge = CL.createBridge({
  getKey: () => claudeSet && claudeSet.enabled ? claudeSet.key : '',
  onCall: () => { claudeLast = Date.now(); },
  handle: (tool, args) => new Promise(resolve => {
    const w = targetWin(), st = stOf(w);
    if (!w || !st) return resolve({ error: 'PDF 工作台的視窗沒有開著' });
    if (st.gone) return resolve({ error: 'PDF 工作台的畫面停止回應了。請關閉並重新開啟 PDF 工作台，再試一次。' });
    if (st.loading || !st.ready) return resolve({ error: 'PDF 工作台的畫面正在載入，請稍後再試一次。' });
    const id = ++claudeSeq, t = setTimeout(() => { claudeWait.delete(id); resolve({ error: 'PDF 工作台太久沒有完成（它可能正在等使用者處理某個視窗）' }); }, 170000);
    const done = r => { clearTimeout(t); resolve(r); }; done.wid = w.webContents.id;   // (the window it went to: its reload or close answers it)
    claudeWait.set(id, done);
    w.webContents.send('claude:call', id, tool, args);
  }),
});
function dropClaudeCalls(why, wid){ for (const [id, f] of claudeWait) if (wid == null || f.wid === wid) { claudeWait.delete(id); f({ error: why }); } }
ipcMain.on('claude:result', (_e, id, r) => { const f = claudeWait.get(id); if (f) { claudeWait.delete(id); f(r && typeof r === 'object' ? r : { error: '沒有結果' }); } });
const claudeState = () => ({ enabled: !!(claudeSet && claudeSet.enabled), port: bridge.port, key: claudeSet ? claudeSet.key : '', error: claudeErr, last: claudeLast });
async function claudeApply(){
  claudeErr = '';
  if (claudeSet.enabled) {
    const p = await bridge.start(claudeSet.port);
    if (!p) claudeErr = `連接埠 ${claudeSet.port}～${claudeSet.port + 9} 都被占用`;
    else if (p !== claudeSet.port) { claudeSet.port = p; CL.saveSettings(claudeFile(), claudeSet); }   // (the extension saved now uses this one: keep it)
  }
  else await bridge.stop();
  return claudeState();
}
ipcMain.handle('claude:state', () => claudeState());
ipcMain.handle('claude:set-enabled', async (_e, on) => { claudeSet.enabled = !!on; CL.saveSettings(claudeFile(), claudeSet); return claudeApply(); });
ipcMain.handle('claude:new-key', () => { claudeSet.key = CL.newKey(); CL.saveSettings(claudeFile(), claudeSet); return claudeState(); });
const savedHere = new Set();   // files of another kind chosen with file:choose-save in this run (the only ones open-path opens)
// a place for a new file of another kind (a .docx): the save dialog only, the caller writes there; never the opened PDF
ipcMain.handle('file:choose-save', async (_e, suggested, opts) => {
  const ext = (path.extname(String(suggested)).slice(1) || 'bin').toLowerCase();
  const avoid = ((opts && opts.avoid) || []).map(p => path.resolve(p).toLowerCase());
  for (;;) {
    const r = await dialog.showSaveDialog(winOf(_e), { title: '另存新檔', defaultPath: suggested,
      filters: [{ name: ext.toUpperCase() + ' 檔案', extensions: [ext] }, { name: '所有檔案', extensions: ['*'] }] });
    if (r.canceled || !r.filePath) return null;
    if (!avoid.includes(path.resolve(r.filePath).toLowerCase())) { allowDir(path.dirname(r.filePath)); savedHere.add(path.resolve(r.filePath)); return r.filePath; }
    await dialog.showMessageBox(winOf(_e), { type: 'warning', title: '不能覆蓋原檔', message: '不能存到原本的檔案', detail: '請換一個檔名或位置。' });
  }
});
// open a .docx this program saved (chosen with file:choose-save in this run) with the computer's default program
ipcMain.handle('app:open-path', async (_e, p) => (typeof p === 'string' && /\.docx$/i.test(p) && savedHere.has(path.resolve(p)) ? shell.openPath(p) : 'not allowed'));
ipcMain.handle('export:default-dir', (_e, pdfPath, last) => {
  if (last && picked.includes(path.resolve(last))) return path.resolve(last);
  if (pdfPath && isAllowed(path.dirname(pdfPath))) return path.dirname(pdfPath);
  const pics = app.getPath('pictures'); allowDir(pics); return pics;
});
ipcMain.handle('export:choose-dir', async (_e, current, title) => {
  const r = await dialog.showOpenDialog(winOf(_e), {
    title: typeof title === 'string' && title ? title.slice(0, 80) : '選擇圖片輸出位置', defaultPath: current || app.getPath('pictures'),
    properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
  });
  if (r.canceled || !r.filePaths.length) return null;
  await rememberPicked(r.filePaths[0]);
  return r.filePaths[0];
});
// resolve final names inside root/sub according to the conflict policy, without writing
ipcMain.handle('export:plan', async (_e, root, sub, names, policy) => {
  if (!isAllowed(root)) throw new Error('不允許寫入這個資料夾');
  const dir = sub ? path.join(root, safeName(sub)) : root;
  const taken = new Set();
  const out = [];
  for (const raw of names) {
    const ext = path.extname(raw), base = safeName(raw.slice(0, raw.length - ext.length)) ;
    let name = base + ext, k = 1, exists = false;
    const existsOnDisk = async nm => fs.access(path.join(dir, nm)).then(() => true, () => false);
    if (policy === 'rename') {
      while (taken.has(name.toLowerCase()) || await existsOnDisk(name)) name = `${base} (${++k})${ext}`;
    } else {
      exists = await existsOnDisk(name);
    }
    taken.add(name.toLowerCase());
    out.push({ name, exists, skip: policy === 'skip' && exists });
  }
  return { dir, files: out };
});
ipcMain.handle('export:write', async (_e, root, sub, name, data) => {
  if (!isAllowed(root)) throw new Error('不允許寫入這個資料夾');
  const dir = sub ? path.join(root, safeName(sub)) : root;
  await fs.mkdir(dir, { recursive: true });
  const full = path.join(dir, safeName(path.basename(name, path.extname(name))) + path.extname(name));
  if (path.dirname(full) !== dir) throw new Error('檔名無效');
  try { await fs.writeFile(full, toBuf(data)); } catch (e) { throw saidWhy(e, full); }
  return full;
});
ipcMain.handle('export:open-folder', (_e, dir) => { if (isAllowed(dir)) shell.openPath(dir); });
ipcMain.handle('app:info', () => {
  let user = '';
  try { user = require('os').userInfo().username || ''; } catch (_) {}
  return { version: app.getVersion(), dev: isDev, platform: process.platform, user, usedBefore };
});
// 顯示模式: 'system' follows Windows; the title bar, dialogs and prefers-color-scheme all follow themeSource
// 滴管: a snapshot of this window, sampled by the renderer
ipcMain.handle('app:capture', async e => {
  const img = await e.sender.capturePage();
  return img.isEmpty() ? null : img.toDataURL();
});
ipcMain.handle('app:set-theme', (_e, t) => {
  nativeTheme.themeSource = ['system', 'light', 'dark'].includes(t) ? t : 'system';
  for (const w of wins) if (!w.isDestroyed()) w.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#141416' : '#cfcbc2');
  return nativeTheme.shouldUseDarkColors;
});
ipcMain.handle('app:open-external', (_e, url) => { if (/^(https?:\/\/|mailto:)/i.test(String(url))) shell.openExternal(url); });

/* ---------------- 從網址開啟 ---------------- */
// a PDF downloaded into memory through Chromium's network (redirects, the system's proxy and certificates); the page sees
// the progress and can stop it. Only http / https, at most 500 MB, stopped after 60 s without data; it must start %PDF.
const URL_MAX = 500 * 1024 * 1024, downloads = new Map();
// the file name: the server's (filename*=UTF-8'' first, then filename), else the address's last part; always .pdf. A name
// that cleans up to nothing (only dots or spaces) counts as no name.
// filename="…": Chromium hands a header over as its UTF-8 bytes, one character each, and bytes that were not UTF-8 (a Latin-1
// or Big5 name) have become U+FFFD on the way, the bytes themselves lost: such a name is no name (the address's own is used)
function headerName(raw) {
  let t = [...raw].some(c => c.charCodeAt(0) > 0xff) ? raw : Buffer.from(raw, 'latin1').toString('utf8');   // (else already decoded)
  if (t.includes('\ufffd')) return '';
  // what browsers also accept: RFC 2047 words (=?UTF-8?B?…?=, =?UTF-8?Q?…?=) and percent-encoded UTF-8 (%E4%B8%AD…)
  t = t.replace(/=\?([\w-]+)\?([BbQq])\?([^?]*)\?=/g, (w, cs, enc, s) => {
    try {
      const b = /b/i.test(enc) ? Buffer.from(s, 'base64') : Buffer.from(s.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
      const d = new TextDecoder(cs.toLowerCase(), { fatal: true }).decode(b); return d.includes('\ufffd') ? w : d;
    } catch (_) { return w; }
  });
  if (/%[0-9A-Fa-f]{2}/.test(t)) { try { const d = decodeURIComponent(t); if (!d.includes('\ufffd')) t = d; } catch (_) {} }
  return t;
}
const cleanName = n => String(n || '').replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '').trim();
function urlFileName(cd, href) {
  const star = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(cd || ''), plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(cd || '');
  const names = [];
  try { if (star) names.push(decodeURIComponent(star[2].trim().replace(/^"|"$/g, ''))); } catch (_) {}
  if (plain) names.push(headerName((plain[2] != null ? plain[2] : plain[1]).trim()));
  try { names.push(decodeURIComponent(new URL(href).pathname.split('/').filter(Boolean).pop() || '')); } catch (_) {}
  const usable = x => cleanName(path.basename(x)).replace(/\.pdf$/i, '').replace(/^[. ]+/, '') !== '';   // (".pdf" alone is no name either)
  const n = safeName(path.basename(names.find(usable) || 'download'));
  return /\.pdf$/i.test(n) ? n : n + '.pdf';
}
// a picture's kind from its first bytes (PNG, JPEG, GIF, WebP, BMP, SVG), or '' — what the address says does not count
function imageKind(b) {
  if (b.length > 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.length > 30 && b.toString('latin1', 0, 2) === 'BM' && [12, 16, 40, 52, 56, 64, 108, 124].includes(b.readUInt32LE(14))) return 'bmp';   // (its header's size: a real BMP, not text starting "BM")
  { const head = b.subarray(0, 4096).toString('utf8'); if (/<svg[\s>]/i.test(head) && !/<html[\s>]/i.test(head) && /^\s*(<\?xml|<!--|<!doctype svg|<svg)/i.test(b.subarray(0, 512).toString('utf8').replace(/^\ufeff/, ''))) return 'svg'; }   // (an HTML page with a drawing in it is not an SVG)
  return '';
}
const IMG_MAX = 50 * 1024 * 1024;
ipcMain.handle('url:fetch', async (e, id, url, kind = 'pdf') => {
  const MAX = kind === 'image' ? IMG_MAX : URL_MAX;
  let u; try { u = new URL(String(url)); } catch (_) { return { ok: false, why: 'bad' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, why: 'bad' };
  if (u.username || u.password) return { ok: false, why: 'creds' };   // (fetch refuses them, and its message repeats the password)
  const ctl = new AbortController(); downloads.set(id, ctl);
  let idle = null; const wake = () => { clearTimeout(idle); idle = setTimeout(() => ctl.abort('idle'), 60000); };
  try {
    wake();
    const res = await net.fetch(u.href, { signal: ctl.signal, redirect: 'follow' });
    const drop = r => { ctl.abort('drop'); return r; };   // an early answer: the request is stopped and its connection closed now, not at some garbage collection
    if (res.url && !/^https?:/i.test(res.url)) return drop({ ok: false, why: 'bad' });   // (where the redirects ended)
    if (!res.ok) return drop({ ok: false, why: 'status', status: res.status });
    const total = +res.headers.get('content-length') || 0, plainBody = !res.headers.get('content-encoding');
    if (total > MAX) return drop({ ok: false, why: 'big', max: MAX });
    // a size given for the body as it comes (not compressed): one buffer filled as it arrives, no second copy at the end
    const reader = res.body.getReader(), parts = []; let got = 0, last = 0, one = plainBody && total ? Buffer.allocUnsafe(total) : null;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      wake();
      if (one && got + value.length <= total) one.set(value, got); else { if (one) { parts.push(one.subarray(0, got)); one = null; } parts.push(Buffer.from(value)); }
      got += value.length;
      if (got > MAX) { ctl.abort('big'); return { ok: false, why: 'big', max: MAX }; }
      if (Date.now() - last > 150) { last = Date.now(); if (!e.sender.isDestroyed()) e.sender.send('url:progress', id, got, total); }
    }
    const data = one ? one.subarray(0, got) : Buffer.concat(parts);
    if (kind === 'image') {   // (插入圖片：從網址) the bytes must be a picture; its name: the address's last part, with the right ending
      const k = imageKind(data); if (!k) return { ok: false, why: 'notimage' };
      // (the server's file name when it gives one, otherwise the address's; only a picture ending is taken off: "v1.2" stays)
      const n0 = urlFileName(res.headers.get('content-disposition'), res.url || u.href).replace(/\.pdf$/i, '');   // (urlFileName names a file it finds no name for "download")
      const n = safeName(path.basename(n0 === 'download' ? 'picture' : n0 || 'picture'))
        .replace(/\.(png|jpe?g|gif|webp|bmp|svg|tiff?|ico|avif|heic)$/i, '') || 'picture';
      return { ok: true, data, name: n + '.' + k, type: k === 'svg' ? 'image/svg+xml' : k === 'jpg' ? 'image/jpeg' : 'image/' + k };
    }
    if (!data.subarray(0, 1024).includes('%PDF')) return { ok: false, why: imageKind(data) ? 'isimage' : 'notpdf' };   // (a picture: the window offers to insert it)
    return { ok: true, data, name: urlFileName(res.headers.get('content-disposition'), res.url || u.href), url: res.url || u.href };
  } catch (err) {
    const r = ctl.signal.aborted ? String(ctl.signal.reason || 'cancel') : '', m = /\b(ERR_[A-Z0-9_]+)/.exec(String((err && err.message) || err));
    return { ok: false, why: r === 'idle' ? 'idle' : r === 'big' ? 'big' : r ? 'cancel' : 'net', code: m ? m[1] : '' };   // (the code only: the message may hold the address)
  } finally { clearTimeout(idle); downloads.delete(id); }
});
ipcMain.handle('url:cancel', (_e, id) => { const c = downloads.get(id); if (c) c.abort('cancel'); });
// 剪下／複製／貼上 from the program's own menus: done by the window itself, as the keys do (a page's execCommand('paste') is refused)
ipcMain.handle('edit:cmd', (e, c) => { if (e.senderFrame !== e.sender.mainFrame) return; if (['cut', 'copy', 'paste'].includes(c) && !e.sender.isDestroyed()) e.sender[c](); });   // (the program's own page only)
ipcMain.handle('app:clipboard-text', async () => { const t = String((await clipboard.readText()) || '').trim(); return t.length <= 4096 && /^https?:\/\/\S+$/i.test(t) ? t : ''; });   // (only a web address reaches the page)

/* ---------------- 列印 ---------------- */
// the printers (the page lists 「系統預設印表機」 first: Electron does not say which one is the default) and printing this
// window, whose print view (#printRoot) the page has filled with the sides of paper. The end-to-end tests put their own
// printer list and printing in place (global.__pdfePrinters / __pdfePrintHook).
ipcMain.handle('print:printers', async e => {
  const list = global.__pdfePrinters ? await global.__pdfePrinters() : await e.sender.getPrintersAsync();
  return (list || []).map(p => ({ name: p.name, label: p.displayName || p.name }));
});
ipcMain.handle('print:run', (e, o) => new Promise(resolve => {
  const opts = {
    silent: !o.dialog, printBackground: true, deviceName: o.deviceName || undefined, copies: o.copies, collate: o.collate,
    duplexMode: o.duplexMode, color: o.color, landscape: o.landscape, pageSize: o.pageSize, margins: { marginType: 'none' },
  };
  const done = (ok, why) => resolve({ ok: !!ok, why: why || '' });
  try { (global.__pdfePrintHook || ((wc, op, cb) => wc.print(op, cb)))(e.sender, opts, done); }
  catch (err) { done(false, String((err && err.message) || err)); }
}));

/* ---------------- auto update ---------------- */
let updater = null;
let updateState = { state: 'idle' };
// electron-updater finds no notes in these releases' latest.yml: the release page's text (the same version) instead
let latestRelease = null;
function setUpdate(s) {
  if ((s.state === 'available' || s.state === 'ready') && !s.notes && latestRelease && String(latestRelease.tag_name || '').replace(/^v/, '') === s.version)
    s = { ...s, notes: notesText(latestRelease.body) };
  updateState = s; send('update', s);
}

// updates come from the Forgejo server named in package.json (updateServer); without it the
// built-in app-update.yml is used. The newest release is looked up through the Forgejo API and
// the updater is pointed at that release's download folder (latest.yml + installer).
const UPD = require('./package.json').updateServer || null;
async function pointFeed() {
  if (!UPD) return;
  const r = await net.fetch(`${UPD.host}/api/v1/repos/${UPD.repo}/releases/latest`, { headers: { Accept: 'application/json' } });
  if (r.status === 404) throw new Error('更新伺服器上還沒有任何版本');
  if (!r.ok) throw new Error(`無法連線到更新伺服器（${r.status}）`);
  const j = await r.json();
  latestRelease = j;
  updater.setFeedURL({ provider: 'generic', url: `${UPD.host}/${UPD.repo}/releases/download/${encodeURIComponent(j.tag_name)}` });
}
async function checkNow() { await pointFeed(); return updater.checkForUpdates(); }
const quietCheck = () => checkNow().catch(e => { if (updateState.state === 'checking' || updateState.state === 'idle') setUpdate({ state: 'error', message: String(e.message || e).split('\n')[0] }); });

function initUpdater() {
  if (isDev) return;
  try { ({ autoUpdater: updater } = require('electron-updater')); } catch (e) { console.error(e); return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowPrerelease = false;
  updater.on('checking-for-update', () => setUpdate({ state: 'checking' }));
  updater.on('update-available', info => setUpdate({ state: 'available', version: info.version, notes: notesText(info.releaseNotes), date: info.releaseDate }));
  updater.on('update-not-available', info => setUpdate({ state: 'latest', version: info.version }));
  updater.on('download-progress', p => setUpdate({ ...updateState, state: 'downloading', percent: Math.round(p.percent), bps: p.bytesPerSecond }));
  updater.on('update-downloaded', info => setUpdate({ state: 'ready', version: info.version, notes: notesText(info.releaseNotes) }));
  updater.on('error', err => setUpdate({ state: 'error', message: String(err && err.message || err).split('\n')[0] }));
  // check shortly after start, then every 4 hours
  setTimeout(quietCheck, 4000);
  setInterval(quietCheck, 4 * 3600 * 1000);
}
global.__pdfeNotesText = n => notesText(n);   // (tests)
function notesText(n) {
  if (!n) return '';
  const s = Array.isArray(n) ? n.map(x => x.note || '').join('\n') : String(n);
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h\d)>/gi, '\n').replace(/<li>/gi, '• ')
    .replace(/<\/?(?:p|br|li|ul|ol|h[1-6]|b|i|u|s|em|strong|del|code|pre|a|span|div|img|hr|blockquote|table|thead|tbody|tr|td|th|sup|sub|details|summary)\b[^<>]*>/gi, '')   // (HTML tags only: 「<5 MB>」, 「<檔名>」, 「<file name>」 stay)
    .replace(/\n{3,}/g, '\n\n').trim();
}
ipcMain.handle('update:state', () => (isDev ? { state: 'dev' } : updateState));
ipcMain.handle('update:check', async () => {
  if (isDev) return { state: 'dev' };
  if (!updater) return { state: 'error', message: '更新模組無法載入' };
  if (['checking', 'downloading', 'ready'].includes(updateState.state)) return updateState;
  try {
    const r = await checkNow();
    if (!r) setUpdate({ state: 'unsupported' });   // updater inactive for this install type
  } catch (e) { setUpdate({ state: 'error', message: String(e.message || e).split('\n')[0] }); }
  return updateState;
});
ipcMain.handle('update:install', () => {
  if (updater && updateState.state === 'ready') setImmediate(() => updater.quitAndInstall(false, true));
  return true;
});

/* ---------------- app lifecycle ---------------- */
app.whenReady().then(async () => {
  W.sweepTemp().catch(() => {});   // (copies of Word files a stopped Word kept: gone once they are an hour old)
  claudeSet = CL.loadSettings(claudeFile()); claudeApply().catch(() => {});
  await loadPicked();
  const root = __dirname;
  protocol.handle('app', req => {
    const { host, pathname } = new URL(req.url);
    if (host !== 'bundle') return new Response('not found', { status: 404 });
    const bk = /^\/__backup\/([0-9a-f]{32})$/.exec(pathname);
    if (bk && req.method === 'POST') return rcSave(bk[1], req).catch(err => new Response(String(err && err.message || err), { status: 500 }));
    const tok = /^\/__file\/([0-9a-f]{32})\//.exec(pathname);
    if (tok) {   // (file:url) the file asked for, once
      const p = fileTokens.get(tok[1]); fileTokens.delete(tok[1]);
      if (!p) return new Response('gone', { status: 410 });
      return net.fetch(pathToFileURL(p).toString()).catch(err => new Response(String(err && err.message || err), { status: 404 }));
    }
    const rel = decodeURIComponent(pathname);
    const full = path.normalize(path.join(root, rel));
    if (!full.startsWith(root)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(full).toString());
  });
  createWindow();
  initUpdater();
});
app.on('open-file', (e, p) => { e.preventDefault(); queueOpen(p); });   // macOS
app.on('window-all-closed', () => app.quit());
