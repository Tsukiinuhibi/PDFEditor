// (v4.40.0) With 選取, a right-click on an empty spot of a page offers what can be put there (paste, a note, a text box, a
// check, a picture, the signature), the page's words, a bookmark and turning that page. With another tool it still only goes
// back to 選取, and objects, notes and selected words keep their own menus.
import { start, makePdf, lib, check, done } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x;
const menu = () => Ev(() => { const m = document.querySelector('#ctx'); return m && m.style.display === 'block' ? [...m.querySelectorAll('.hd,button')].map(b => b.textContent.trim()) : null; });
const rc = async (i, px, py) => { const p = await x.at(i, px, py); await pg.mouse.click(...p, {button:'right'}); await W(700); return menu(); };
const pick = re => Ev(re => [...document.querySelectorAll('#ctx button')].find(b => new RegExp(re).test(b.textContent)).click(), re);
const anns = i => Ev(i => window.__pdfapp.getAnns(i).then(l => l.map(a => ({s:a.subtype, x:a.x, y:a.y, w:a.w, h:a.h, k:a.kind, t:a.contents}))), i);
await Ev(() => { window.__clip = ''; Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText:async t => { window.__clip = t; }, readText:async () => window.__clip}}); });
await x.open('空白處.pdf', await makePdf([[['第一頁的第一行', 60, 80, 14], ['第一頁的第二行', 60, 110, 14]], [['第二頁的內容', 60, 80, 14]], []]));

await x.tool('rect'); check('another tool: back to 選取, no menu', (await rc(0, 300, 500)) === null && await x.S('tool') === 'select');
let m = await rc(0, 300, 500); check('選取: the menu of the page', !!m && /第 1 頁/.test(m[0]), m); if (!m) { await done(x); process.exit(1); }
check('…what can be put there', ['貼上', '便利貼', '文字方塊', '打勾', '插入圖片', '簽名'].every(t => m.some(b => b.includes(t))), m); check('…and what can be done with the page', ['複製這一頁的文字', '書籤', '向左轉', '向右轉'].every(t => m.some(b => b.includes(t))), m);
await x.esc(); check('Esc closes it', await menu() === null);

await rc(0, 300, 500); await x.change(() => pick('打勾')); { const a = (await anns(0)).pop(); check('打勾: a check where the pointer was', !!a && Math.abs(a.x + a.w / 2 - 300) < 6 && Math.abs(a.y + a.h / 2 - 500) < 8 && await x.S('tool') === 'select', a); await x.undo(); }
await rc(0, 300, 500); await pick('加便利貼'); await W(500); check('加便利貼: its window opens to write in', await Ev(() => { const p = document.querySelector('.npop'); return !!p && p.contains(document.activeElement); })); await pg.keyboard.type('要再確認'); await x.change(() => pg.keyboard.press('Escape')); { const a = (await anns(0)).find(a => a.s === 'Text'); check('…and stands where the pointer was', !!a && Math.abs(a.x + 10 - 300) < 3 && Math.abs(a.y + 10 - 500) < 3 && a.t === '要再確認', a); }
m = await rc(0, 300, 500); check('on the note: its own menu', !!m && !m.some(b => /向左轉/.test(b)), m); await x.esc();
await rc(0, 320, 560); await pick('加文字方塊'); await W(500); check('加文字方塊: an editor there, ready to type', await Ev(() => !!document.activeElement && document.activeElement.isContentEditable)); await pg.keyboard.type('備註'); await W(100); await x.change(() => pg.keyboard.press('Escape')); { const a = (await anns(0)).find(a => a.s === 'FreeText'); check('…the box starts at the pointer', !!a && Math.abs(a.x - 320) < 8 && Math.abs(a.y + a.h / 2 - 560) < 14, a); } await x.tool('select');

await rc(0, 300, 640); await pick('複製這一頁的文字'); await W(500); { const t = await Ev(() => window.__clip); check('複製這一頁的文字', /第一頁的第一行\n第一頁的第二行/.test(t) && !/第二頁/.test(t), t); check('…it says so', (await x.toasts()).some(t => /第 1 頁/.test(t)), await x.toasts()); }

// 貼上: a picture on the clipboard, put where the right-click was (not where the menu item was)
const n0 = (await anns(1)).length; await rc(1, 200, 420); await pick('貼上'); await x.change(() => Ev(async () => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 60, 40); const b = await new Promise(r => c.toBlob(r, 'image/png')), d = new DataTransfer(); d.items.add(new File([b], 'image.png', {type:'image/png'})); window.dispatchEvent(new ClipboardEvent('paste', {clipboardData:d, bubbles:true, cancelable:true})); }));
{ const a = (await anns(1)).pop(); check('貼上: at the place of the right-click, on that page', (await anns(1)).length === n0 + 1 && Math.abs(a.x + a.w / 2 - 200) < 4 && Math.abs(a.y + a.h / 2 - 420) < 4, a); }
// objects copied in the program go there too
{ const a = (await anns(1)).pop(), p = await x.at(1, a.x + a.w / 2, a.y + a.h / 2); await pg.mouse.click(...p); await W(300); await pg.keyboard.press('Control+c'); await W(400); await rc(0, 420, 700); await x.change(() => pick('貼上')); const b = (await anns(0)).find(q => q.k === a.k && Math.abs(q.x + q.w / 2 - 420) < 30 && Math.abs(q.y + q.h / 2 - 700) < 30); check('貼上 an object copied here: there as well', !!b, await anns(0)); }

// turning: that page alone, whatever is chosen in the thumbnails
await Ev(() => { window.__pdfapp.S.thumbSel = new Set([0, 2]); }); await rc(1, 300, 640); await x.change(() => pick('向右轉')); { const d = await lib.PDFDocument.load(await x.bytes()); check('向右轉: that page only', [0, 1, 2].map(i => d.getPage(i).getRotation().angle).join() === '0,90,0', [0, 1, 2].map(i => d.getPage(i).getRotation().angle)); await x.undo(); }
await rc(1, 300, 640); await pick('書籤'); await W(600); check('加書籤: the panel with a name to type, for that page', await Ev(() => document.querySelector('#p-marks').classList.contains('on') && !!document.querySelector('.bm-ren') && document.querySelector('.bm-ren').value === '第二頁的內容'), await Ev(() => (document.querySelector('.bm-ren') || {}).value)); await x.esc();
m = await rc(2, 300, 400); check('an empty page: nothing about its words', !!m && !m.some(b => /文字$|辨識/.test(b) && !/文字方塊/.test(b)), m); await x.esc();

// a scan: reading it instead of copying
{ const png = Buffer.from(await Ev(async () => { const c = document.createElement('canvas'); c.width = 620; c.height = 877; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 620, 877); g.fillStyle = '#000'; g.font = '40px sans-serif'; g.fillText('HELLO', 80, 160); const b = await new Promise(r => c.toBlob(r, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())]; })), d = await lib.PDFDocument.create(), im = await d.embedPng(png); d.addPage([595, 842]).drawImage(im, {x:0, y:0, width:595, height:842}); await x.open('掃描頁.pdf', Buffer.from(await d.save())); await x.tool('select');
  m = await rc(0, 300, 400); check('a scan: 辨識這一頁的文字 instead', !!m && m.some(b => /辨識這一頁/.test(b)) && !m.some(b => /複製這一頁/.test(b)), m); if (m) { await pick('辨識這一頁'); await W(400); check('…opens the result window', await Ev(() => !!document.querySelector('#ocrPanel') && getComputedStyle(document.querySelector('#ocrPanel')).display !== 'none')); } }
await done(x);
