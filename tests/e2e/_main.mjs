// main.js itself, run in plain Node with a stand-in for Electron: its handlers (call('file:save-as', …)), the windows it makes
// and the questions it asks. dialogs: what each kind of question answers with (a value, a function, or a list used up in
// turn); asked: the questions it put. Used by save-fails.mjs and close-unsaved.mjs.
import { createRequire } from 'module';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ROOT } from './_env.mjs';
const req = createRequire(path.join(ROOT, 'main.js')), Module = req('module');
export const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfe-main-'));
export const dialogs = {}, asked = [], windows = [], handlers = {}, listeners = {};
const answer = async (kind, a) => { asked.push({kind, ...(a[a.length - 1] || {})}); const v = dialogs[kind], x = Array.isArray(v) ? v.shift() : v; return typeof x === 'function' ? x(a[a.length - 1]) : x; };
const any = () => new Proxy(function(){}, {get:(t, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : any(), apply:() => any(), construct:() => any()});
let ids = 0;
class Win extends EventEmitter {
  constructor(o){ super(); this.o = o; this.dead = false; this.sent = []; this.webContents = Object.assign(new EventEmitter(), {id:++ids, send:(...a) => this.sent.push(a), setWindowOpenHandler(){}, openDevTools(){}}); windows.push(this); }
  isDestroyed(){ return this.dead; } loadURL(){} getBounds(){ return {x:0, y:0, width:1000, height:800}; } setBounds(){} focus(){} isMinimized(){ return false; } show(){}
  // as Electron does it: 'close', then the page's own say (prevents: it has changes not saved), then 'will-prevent-unload'
  close(){ const e = {defaultPrevented:false, preventDefault(){ this.defaultPrevented = true; }}; this.emit('close', e); if (e.defaultPrevented) return false;
    if (this.prevents) { const u = {defaultPrevented:false, preventDefault(){ this.defaultPrevented = true; }}; this.webContents.emit('will-prevent-unload', u); if (!u.defaultPrevented) return false; }
    this.destroy(); return true; }
  destroy(){ if (this.dead) return; this.dead = true; this.emit('closed'); }
  static fromWebContents(w){ return windows.find(x => x.webContents === w) || null; }
  static getAllWindows(){ return windows.filter(x => !x.dead); }
}
export const app = Object.assign(new EventEmitter(), {isPackaged:false, getPath:() => TMP, setPath(){}, getVersion:() => '0.0.0', getName:() => 'x', getAppPath:() => ROOT, whenReady:() => Promise.resolve(), requestSingleInstanceLock:() => true, setAppUserModelId(){}, commandLine:{appendSwitch(){}}, quit(){ app.quits = (app.quits || 0) + 1; }});
const electron = {app, BrowserWindow:Win, ipcMain:{handle:(n, f) => { handlers[n] = f; }, on:(n, f) => { listeners[n] = f; }},
  dialog:{showSaveDialog:(...a) => answer('save', a), showOpenDialog:(...a) => answer('open', a), showMessageBox:(...a) => answer('box', a), showMessageBoxSync:(...a) => { asked.push({kind:'sync', ...a[a.length - 1]}); return dialogs.sync ?? 1; }},
  shell:any(), Menu:any(), protocol:any(), session:any(), clipboard:any(), net:any(), screen:any(), nativeTheme:any(), safeStorage:any(), nativeImage:any()};
const load = Module._load; Module._load = function(r, ...a){ if (r === 'electron') return electron; if (r === 'electron-updater') return {autoUpdater:any()}; return load.call(this, r, ...a); };
req(path.join(ROOT, 'main.js'));
await new Promise(r => setTimeout(r, 300));
export const from = (w = windows[0]) => ({sender:w ? w.webContents : {id:-1}});
export const call = (ch, ...a) => handlers[ch](from(), ...a), say = (ch, w, ...a) => listeners[ch](from(w), ...a);
let failed = 0;
export const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail) || '').slice(0, 500) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
export const done = () => { fs.rmSync(TMP, {recursive:true, force:true}); console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); process.exit(failed ? 1 : 0); };
