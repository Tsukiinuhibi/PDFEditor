// The program closed with changes not saved, the main process's side (main.js itself, with a stand-in for Electron): the
// window stays and asks itself; it closes once it says so; a window that does not answer can still be closed.
import { app, dialogs, asked, windows, from, say, check, done } from './_main.mjs';
const w = windows[0], W = ms => new Promise(r => setTimeout(r, ms)), sent = () => w.sent.map(x => x[0]);
check('程式開好一個視窗', windows.length === 1);
const ready = async x => { const { handlers } = await import('./_main.mjs'); await handlers['renderer-ready'](from(x)); };
await ready(w); w.prevents = true; dialogs.sync = 1; dialogs.box = {response:1};
w.close(); await W(50);
check('有沒存的修改：視窗還在，請視窗自己問', !w.dead && sent().includes('win:close-ask') && !asked.length, {sent:sent(), asked});
say('win:close-seen', w, true); await W(3200);
check('　視窗有回應：不會再跳出另一個詢問', !asked.length && !w.dead, asked);
say('win:close-go', w); await W(50); check('　問完可以關：真的關閉', w.dead);
// a page that never answers
const n = windows.length; const { handlers } = await import('./_main.mjs'); handlers['win:open'](from(w), {}); await W(50);
const b = windows[n]; await ready(b); b.prevents = true; asked.length = 0; dialogs.box = {response:1};
b.close(); await W(3200); check('視窗沒有回應：改用系統的詢問', asked.some(a => a.kind === 'box') && !b.dead, asked.map(a => a.kind));
asked.length = 0; dialogs.box = {response:0}; b.close(); await W(3200); check('　選〔不儲存並關閉〕：關得掉', b.dead, asked.map(a => a.kind));
// busy: the window says it cannot ask now
handlers['win:open'](from(b), {}); await W(50); const c = windows[n + 1]; await ready(c); c.prevents = true; asked.length = 0; dialogs.box = {response:1};
c.close(); say('win:close-seen', c, false); await W(100); check('正在處理中：馬上用系統的詢問', asked.some(a => a.kind === 'box') && !c.dead, asked.map(a => a.kind));
// a reload (not a close) with changes not saved: asked as before
asked.length = 0; dialogs.sync = 0; const u = {preventDefault(){ this.p = true; }}; c.webContents.emit('will-prevent-unload', u); check('重新載入：照原本的方式問', asked.some(a => a.kind === 'sync') && u.p === true, asked.map(a => a.kind));
done();
