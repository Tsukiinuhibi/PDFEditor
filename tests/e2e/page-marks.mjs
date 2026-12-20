// 頁碼、頁首頁尾、浮水印 (加頁 ▾ → 頁碼浮水印): text written into the pages themselves (its own content stream, marked
// PDFE_HF, so it can be taken off or put again without doubling), upright on turned pages, in 思源黑體 (Chinese works):
// a page number in a chosen place and format, header and footer texts with {頁碼} {總頁數} {日期} {檔名}, a watermark
// (size, colour, opacity, angle, over or under the page), on all pages, a range, odd or even pages, the first left out.
import { launchPath, TMP, ROOT } from './_env.mjs';
import { PDFDocument, StandardFonts, degrees, PDFName, PDFDict, PDFArray, decodePDFRawStream } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), helv = await doc.embedFont(StandardFonts.Helvetica);
for (let k = 0; k < 4; k++) { const p = doc.addPage([595, 842]); p.drawText(`Body ${k + 1}`, {x:200, y:420, size:30, font:helv}); }
doc.getPage(2).setRotation(degrees(90));
const file = path.join(TMP, '施工規範.pdf'); fs.writeFileSync(file, await doc.save());
// each page's q count and the names in its Font and ExtGState resources, in the document as it is now (or in a file)
const shape = async bytes => { const d = await PDFDocument.load(bytes), out = [];
  for (const pg of d.getPages()) { const c = pg.node.lookup(PDFName.of('Contents')), list = c instanceof PDFArray ? c.asArray().map(r => d.context.lookup(r)) : [c];
    const text = list.map(st => Buffer.from(decodePDFRawStream(st).decode()).toString('latin1')).join('\n'), res = pg.node.Resources();
    const keys = k => { const v = res && res.lookup(PDFName.of(k)); return v instanceof PDFDict ? v.keys().map(String).sort() : []; };
    out.push({q:(text.match(/(^|\s)q(?=\s)/g) || []).length, font:keys('Font'), gs:keys('ExtGState'),pics:keys('XObject').filter(k=>k.startsWith('/PDFE_HFI'))}); }
  return out; };
const before = await shape(fs.readFileSync(file));
const nowBytes = async () => Buffer.from(await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }), 'base64');

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 4), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
// each page's text as pdf.js reads it now, with each piece's place on the page as seen (top-left origin)
const texts = () => Ev(async () => { const S = window.__pdfapp.S, out = [];
  for (let i = 0; i < S.pages.length; i++) { const pg = S.pages[i], tc = await pg.page.getTextContent();
    out.push(tc.items.filter(t => t.str.trim()).map(t => { const m = pdfjsLib.Util.transform(pg.vp1.transform, t.transform); return {s:t.str, x:Math.round(m[4]), y:Math.round(m[5]), up:Math.abs(m[1]) < 1e-3 && m[0] > 0}; })); }
  return out; });
const open = async () => { await Ev(() => { window.__pdfapp.actions.pageMarks(); }); await win.waitForTimeout(700); };
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);

check('加頁 ▾ has 頁碼浮水印', await Ev(() => window.__pdfapp.menuItems('pageAdd').some(x => /頁碼/.test(x))), await Ev(() => window.__pdfapp.menuItems('pageAdd')));
await open();
check('the window 頁碼、頁首頁尾、浮水印 opens', await Ev(() => document.querySelector('#modal .mh').textContent) === '頁碼、頁首頁尾、浮水印');
await set('#hfNumOn', true); await set('#hfNumPos', 'fc'); await set('#hfNumFmt', '第 {頁碼} 頁／共 {總頁數} 頁');
await set('#hf_hr', '{檔名}　{日期}');
await set('#hfWm', '草稿'); await set('#hfWmOp', '30'); await set('#hfWmAng', '45');
await set('#hfSkipFirst', true);
await press('套用'); await win.waitForTimeout(3500);
let t = await texts();
const all = i => t[i].map(x => x.s).join('|');
check('page numbers: 第 N 頁／共 4 頁 on pages 2–4, page 1 left out', !/第 1 頁/.test(all(0)) && /第 2 頁／共 4 頁/.test(all(1)) && /第 4 頁／共 4 頁/.test(all(3)), t.map((_, i) => all(i)));
{ const n = t[1].find(x => /第 2 頁/.test(x.s)); check('…at the bottom, in the middle (page 2)', !!n && n.y > 842 - 60 && Math.abs(n.x - 297) < 120, n); }
{ const n = t[2].find(x => /第 3 頁/.test(x.s)), w = await Ev(() => ({w:window.__pdfapp.S.pages[2].w, h:window.__pdfapp.S.pages[2].h}));
  check('…on the turned page 3: upright, at the bottom of the page as seen', !!n && n.up && n.y > w.h - 60, {n, w}); }
check('the header: the file\'s name and the date, at the top right', t[1].some(x => /施工規範/.test(x.s) && x.y < 60 && x.x > 297) && t[1].some(x => /\d{4}\/\d{2}\/\d{2}/.test(x.s) && x.y < 60 && x.x > 297), t[1]);   // (pdf.js reads the two apart at the wide space)
check('the watermark 草稿 on pages 2–4 (not 1)', /草稿/.test(all(1)) && /草稿/.test(all(3)) && !/草稿/.test(all(0)), t.map((_, i) => all(i)));
check('one undo step', await Ev(() => window.__pdfapp.S.undo.length) === 1);

// an edit that writes into the page's content (text added, text hidden) makes it one stream: the marks still known
await Ev(async () => { for (let i = 0; i < 4; i++) await window.__pdfapp.appendContent(i, ''); });
await win.waitForTimeout(1500);
// put again with another format: replaced, not doubled
await open(); await set('#hfNumFmt', '{頁碼}'); await set('#hfSkipFirst', false); await set('#hfWm', ''); await set('#hf_hr', '');
await press('套用'); await win.waitForTimeout(3500);
t = await texts();
check('put again (another format, every page, no watermark): replaced, nothing doubled', t.every((p, i) => p.filter(x => x.s.trim() === String(i + 1)).length === 1) && !t.some(p => p.some(x => /第 .* 頁|草稿|施工規範/.test(x.s))), t.map((_, i) => all(i)));

// An image watermark on a rotated page is removed when the next set of marks replaces it.
await open(); await set('#hfRange','some'); await set('#hfSome','3');
await win.selectOption('#hfWmPos','br');
await win.setInputFiles('#hfPic',path.join(ROOT,'app','img','logo.png'));
await press('套用'); await win.waitForTimeout(3500);
const imageMarks = await shape(await nowBytes());
check('image watermark appears on the specified page only',imageMarks.every((v,i)=>v.pics.length===(i===2?1:0)),imageMarks);
check('the photo is not remembered',await Ev(()=>!Object.values(localStorage).some(v=>v.includes('wmPic'))));

// only odd pages, a range
await open(); await set('#hfRange', 'odd'); await press('套用'); await win.waitForTimeout(3500);
t = await texts();
check('odd pages only: pages 1 and 3 numbered, 2 and 4 not', t[0].some(x => x.s.trim() === '1') && t[2].some(x => x.s.trim() === '3') && !t[1].some(x => x.s.trim() === '2') && !t[3].some(x => x.s.trim() === '4'), t.map((_, i) => all(i)));

// 移除
await open(); await press('移除全部'); await win.waitForTimeout(3500);
t = await texts();
check('移除全部: every page as it was (only its own text)', t.every((p, i) => p.length === 1 && p[0].s === `Body ${i + 1}`), t.map((_, i) => all(i)));
{ const now = await shape(await nowBytes());
  check('…nothing of the marks left in the pages: no more q … Q than before, no font or opacity of theirs left in the resources', JSON.stringify(now) === JSON.stringify(before), {before, now}); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
