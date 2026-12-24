// Files dropped into the window: refused, and why, while a window is open; a PDF let go on the thumbnails puts its pages there;
// several pictures at once lie side by side, one step, all selected.
import { start, makePdf, lib, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(6000);
const doc = (name, n) => makePdf(Array.from({length:n}, (_, k) => [[`${name}${k + 1}`, 60, 60]]), {size:[400, 300]});
await o.open('甲.pdf', await makePdf(Array.from({length:4}, (_, k) => [[`甲${k + 1}`, 60, 60]]))); await W(500);
const texts = async () => { const l = []; for (let i = 0, n = await o.n(); i < n; i++) l.push((await o.text(i)).trim()); return l.join(' '); };
const tabs = () => Ev(() => document.querySelectorAll('.dtab').length), atts = () => Ev(async () => Object.keys(await window.__pdfapp.S.pdf.getAttachments() || {}).length);
// what the mouse does with files from outside, at a place on the screen: over it, then let go
const pic = async (w, h, c) => Buffer.from(await Ev(async ([w, h, c]) => { const k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, w, h); return k.toDataURL('image/png').split(',')[1]; }, [w, h, c]), 'base64');
const dropAt = ([x, y], files, {leave = false} = {}) => Ev(async ([x, y, files, leave]) => {
  const dt = new DataTransfer(); files.forEach(([n, b, t]) => dt.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, {type:t}))); const el = document.elementFromPoint(x, y);
  const fire = (t, more = {}) => el.dispatchEvent(new DragEvent(t, {bubbles:true, cancelable:true, clientX:x, clientY:y, dataTransfer:dt, ...more})); fire('dragenter'); fire('dragover');
  await new Promise(r => setTimeout(r, 60)); const m = document.querySelector('.th-mark'), r = m && getComputedStyle(m).display !== 'none' ? m.getBoundingClientRect() : null;
  const seen = {mark:r ? Math.round(r.top + r.height / 2) : null, lit:document.querySelector('#viewer').classList.contains('drop')}; fire(leave ? 'dragleave' : 'drop'); return seen;
}, [x, y, files.map(([n, b, t]) => [n, Buffer.from(b).toString('base64'), t]), leave]);
const PDFT = 'application/pdf', red = await pic(1600, 1200, '#c33'), green = await pic(1200, 1600, '#3a3'), blue = await pic(1600, 900, '#36c');
const thumb = (i, f) => Ev(([i, f]) => { const t = document.querySelector(`.thumb[data-i="${i}"]`); t.scrollIntoView({block:'center'}); const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * f, Math.round(r.top), Math.round(r.bottom)]; }, [i, f]);
// ④ a window open
{ const n = await o.steps(), t = await tabs(); await o.act('pageMarks', 700); check('（頁首頁尾的視窗開著）', !!(await o.modal())); const was = await o.modal();
  await o.clear(); await dropAt([640, 400], [['照片.png', red, 'image/png']]); await W(500); let l = await o.toasts();
  check('視窗開著時拖入圖片：不收，說明原因', l.length === 1 && /先.*視窗/.test(l[0]) && await o.steps() === n && await atts() === 0, [l, await o.steps() - n, await atts()]);
  await o.clear(); await dropAt([640, 400], [['乙.pdf', await doc('乙', 2), PDFT]]); await W(700); l = await o.toasts(); check('　拖入 PDF 也一樣，不會在後面開新分頁', l.length === 1 && /先.*視窗/.test(l[0]) && await tabs() === t, [l, await tabs()]);
  check('　視窗還在，內容沒變；頁面沒有標示可以放', await o.modal() === was && !await Ev(() => document.querySelector('#viewer').classList.contains('drop'))); await o.esc(); await W(200); if (await o.modal()) { await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /取消|不要/.test(b.textContent)).click()); await W(200); } }
await o.clear(); { const t = await tabs(); await o.drop([['丁.pdf', await doc('丁', 1), PDFT]]); await pg.waitForFunction(t => document.querySelectorAll('.dtab').length === t + 1, t); await W(500); check('關掉視窗後：拖到頁面上還是開啟', await texts() === '丁1'); await Ev(() => document.querySelectorAll('.dtab')[0].click()); await W(800); }
// ⑤ a PDF on the thumbnails
const t0 = await tabs(), s0 = await o.steps(); await o.clear();
{ const q = await thumb(1, .2); let r; await o.change(async () => { r = await dropAt(q, [['乙.pdf', await doc('乙', 2), PDFT]]); }).catch(() => {}); await W(400); const l = await texts();
  check('PDF 拖到第 2 頁縮圖的上半：插在第 1、2 頁之間', l === '甲1 乙1 乙2 甲2 甲3 甲4', l); check('　拖曳時有插入線，頁面區沒有亮起', r && r.mark != null && Math.abs(r.mark - q[2]) <= 6 && !r.lit, [r, q]);
  check('　沒有開新分頁，算一步，說明插入幾頁', await tabs() === t0 && await o.steps() === s0 + 1 && (await o.toasts()).some(x => /乙\.pdf.*2 頁/.test(x)), [await tabs(), await o.steps() - s0, await o.toasts()]);
  check('　插入線收掉了', await Ev(() => !document.querySelector('.th-mark'))); await o.undo(); check('　可以復原', await texts() === '甲1 甲2 甲3 甲4', await texts()); }
{ const q = await thumb(3, .9); await o.change(async () => { await dropAt(q, [['丙10.pdf', await doc('丙十', 1), PDFT], ['丙2.pdf', await doc('丙二', 1), PDFT]]); }).catch(() => {}); await W(400); const l = await texts(); check('兩份一起拖到最後：照檔名順序接在最後，一次復原', l === '甲1 甲2 甲3 甲4 丙二1 丙十1' && await o.steps() === s0 + 1, [l, await o.steps() - s0]); await o.undo(); }
{ await o.clear(); const n = await o.steps(); await dropAt(await thumb(0, .1), [['壞.pdf', Buffer.from('不是 PDF'), PDFT]]); await W(900); check('讀不到的 PDF：說明，沒有改變', (await o.toasts()).some(x => /壞\.pdf.*損壞/.test(x)) && await o.steps() === n && await tabs() === t0, await o.toasts()); }
{ const c = await lib.PDFDocument.load(await doc('封面', 1)); await c.attach(await doc('內頁', 2), '內頁.pdf', {mimeType:PDFT}); c.catalog.set(lib.PDFName.of('Collection'), c.context.obj({Type:'Collection'})); const b = Buffer.from(await c.save({useObjectStreams:false}));
  await dropAt(await thumb(2, .2), [['包.pdf', b, PDFT]]); await pg.waitForFunction(() => document.querySelector('#mask').classList.contains('show')); await W(500); const m = await Ev(() => { const s = document.querySelector('select[data-x=pos]'); return s && s.selectedOptions[0].textContent; });
  check('PDF 包拖到縮圖：打開選頁的視窗，位置已選好', m === '拖放的位置（第 2 頁之後）', m); await o.change(() => o.ok()); check('　插在那個位置', await texts() === '甲1 甲2 內頁1 內頁2 甲3 甲4', await texts()); await o.undo(); }
{ const r = await dropAt(await thumb(1, .2), [['乙.pdf', await doc('乙', 1), PDFT]], {leave:true}); await W(100); check('拖出去沒有放開：插入線收掉', r.mark != null && await Ev(() => !document.querySelector('.th-mark')), r); }
// ⑥ several pictures on a page
const pics = () => Ev(async () => (await window.__pdfapp.getAnns(0)).filter(a => a.subtype === 'Stamp').map(a => [a.x, a.y, a.w, a.h].map(v => Math.round(v))));
const apart = l => l.every((a, i) => l.every((b, j) => i >= j || a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1])), inside = l => l.every(a => a[0] >= 0 && a[1] >= 0 && a[0] + a[2] <= 595 && a[1] + a[3] <= 842), shape = (l, r) => l.every((a, i) => Math.abs(a[2] / a[3] - r[i]) < .03);
await o.clear(); { const n = await o.steps(); await o.change(async () => { await dropAt(await o.at(0, 300, 420), [['一.png', red, 'image/png'], ['二.png', green, 'image/png'], ['三.png', blue, 'image/png']]); }).catch(() => {}); await pg.waitForFunction(async () => (await window.__pdfapp.getAnns(0)).filter(a => a.subtype === 'Stamp').length === 3).catch(() => {}); await W(700); const l = await pics();
  check('三張圖片一起拖到頁面：分開排，不重疊，都在頁面裡', l.length === 3 && apart(l) && inside(l), l); check('　沒有變形，夠大', shape(l, [4 / 3, 3 / 4, 16 / 9]) && l.every(a => Math.max(a[2], a[3]) > 150), l);
  const x0 = Math.min(...l.map(a => a[0])), x1 = Math.max(...l.map(a => a[0] + a[2])), y0 = Math.min(...l.map(a => a[1])), y1 = Math.max(...l.map(a => a[1] + a[3])); check('　整組在放開的位置附近', Math.abs((x0 + x1) / 2 - 300) < 60 && Math.abs((y0 + y1) / 2 - 420) < 80, [x0, x1, y0, y1]);
  check('　算一步，三張一起選取', await o.steps() === n + 1 && await Ev(() => document.querySelectorAll('.asel.multi').length) === 3 && (await o.toasts()).some(x => /3 張圖片/.test(x)), [await o.steps() - n, await o.toasts()]); check('　頁面區的標示收掉了', !await Ev(() => document.querySelector('#viewer').classList.contains('drop'))); await o.undo(); check('　復原一次就全部拿掉', !(await pics()).length); }
{ await o.change(async () => { await dropAt(await o.at(0, 560, 40), Array.from({length:12}, (_, k) => [`${k}.png`, k % 2 ? red : green, 'image/png'])); }).catch(() => {}); await W(900); const l = await pics(); check('十二張拖到角落：全部在頁面裡，不重疊', l.length === 12 && apart(l) && inside(l), l); while (await o.steps() > s0) await o.undo(); }
{ await o.clear(); await o.change(async () => { await dropAt(await o.at(0, 300, 300), [['壞.png', Buffer.from('xx'), 'image/png'], ['好.png', red, 'image/png']]); }).catch(() => {}); await W(600); const l = await pics(); check('其中一張讀不到：說明，其他的照樣放在放開的位置', l.length === 1 && Math.abs(l[0][0] + l[0][2] / 2 - 300) < 5 && Math.abs(l[0][1] + l[0][3] / 2 - 300) < 5 && (await o.toasts()).length === 2, [l, await o.toasts()]); await o.undo(); }
{ await o.clear(); const n = await o.steps(); await dropAt(await o.at(0, 300, 300), [['照片.heic', Buffer.from('\0\0\0\x18ftypheic'), '']]); await W(600); check('拖入 HEIC：說明，不會變成附件', (await o.toasts()).some(x => /HEIC/.test(x)) && await o.steps() === n && await atts() === 0, await o.toasts()); }
await done(o);
