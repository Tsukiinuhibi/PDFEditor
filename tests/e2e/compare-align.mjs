// 比對兩個版本: pages are matched before they are compared (Chromium + stand-in): one page more or less at the front leaves the
// others the same; a page moved is said to be moved; scans (no text) are matched by how they look.
import { openBrowser } from './_browser.mjs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const HEAD = 'Contract No 2026 between the buyer and the supplier';
const TXT = {A:['Scope of work and delivery of all goods', 'delivery within thirty days'], B:['Payment terms and invoices to the buyer', 'sixty days after invoice date'], C:['Warranty of the machines and spare parts', 'two years from acceptance'], D:['Liability and insurance of both parties', 'limited to the contract price'], E:['Termination and notice in writing', 'three months before'], N:['Definitions used in this document only', 'words with capital letters'], B2:['Payment terms and invoices to the buyer', 'ninety days after invoice date'], X:['Something completely unrelated here now', 'nothing in common anywhere']};
const text = async keys => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const k of keys) { const p = d.addPage([595, 842]); [HEAD, ...TXT[k], ...TXT[k].map(t => t + ' again')].forEach((t, n) => p.drawText(t, {x:60, y:760 - n * 40, size:16, font:f})); } return Buffer.from(await d.save()); };
// pages with no text at all: bars at places of their own
const scan = async keys => { const d = await PDFDocument.create(); for (const k of keys) { const p = d.addPage([595, 842]), c = k.charCodeAt(0); for (let n = 0; n < 22; n++) p.drawRectangle({x:60, y:740 - n * 30, width:120 + ((c * 37 + n * 53 * (c % 7 + 1)) % 340), height:12, color:rgb(.15, .15, .15)}); } return Buffer.from(await d.save()); };
const { browser, page:pg } = await openBrowser([]); pg.on('pageerror', e => console.log('PAGEERR', e.message));
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__in = {}; window.desktop.readFile = async p => ({name:p.split('\\').pop(), path:p, data:Uint8Array.from(atob(window.__in[p]), c => c.charCodeAt(0))}); window.desktop.fileExists = async () => true; });
const open = async (name, b) => { await Ev(([n, b]) => { const P = 'C:\\docs\\' + n; window.__in[P] = b; window.__pick = [P]; window.__pdfapp.actions.open(); }, [name, b.toString('base64')]); await pg.waitForFunction(n => window.__pdfapp.S.name === n && !document.querySelector('#busy.show'), name, {timeout:15000}); await W(250); };
let run = 0;
const compare = async (a, b, make = text) => { const A = `舊${++run}.pdf`, B = `新${run}.pdf`; await open(A, await make(a)); await open(B, await make(b)); await Ev(() => { window.__pdfapp.actions.compare(); }); await pg.waitForSelector('#modal [data-tab]');
  await Ev(A => [...document.querySelectorAll('#modal label')].find(l => l.textContent.includes(A)).querySelector('input').click(), A); await pg.click('#modal .mf .pri'); await pg.waitForSelector('.cmp-sum', {timeout:30000}); await W(500);
  const r = await Ev(() => ({rows:[...document.querySelectorAll('.cmp-row')].map(r => ({t:r.innerText.replace(/\s+/g, ' ').trim(), diff:r.classList.contains('diff')})), sum:document.querySelector('.cmp-sum').childNodes[0].textContent.trim()})); r.A = A; return r; };
const done = async () => { await pg.click('#modal .mf .pri'); await W(150); };
const row = (r, k, re, diff) => r.rows[k] && re.test(r.rows[k].t) && r.rows[k].diff === diff;

{ const r = await compare('ABCDE'.split(''), ['N', ...'ABCDE']); check('最前面多一頁：只有那一頁不同，其他五頁都相同', r.rows.length === 6 && r.rows.filter(x => x.diff).length === 1 && row(r, 0, /第 1 頁.*只有目前的文件有這頁/, true) && r.rows.slice(1).every(x => /相同/.test(x.t)), r);
  check('…寫出是對方的第幾頁', row(r, 1, /第 2 頁.*第 1 頁/, false) && row(r, 5, /第 6 頁.*第 5 頁/, false), r.rows[1]); check('…總結說 1 頁不同：第 1 頁', /6 頁，1 頁不同：第 1 頁$/.test(r.sum), r.sum);
  await pg.click('.cmp-row >> nth=3'); await W(700); const same = await Ev(() => { const px = id => { const c = document.querySelector(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let k = 0; k < d.length; k += 4) h = Math.imul(h, 31) + d[k] | 0; return c.width + ':' + h; }; return [px('#cmpL'), px('#cmpR')]; }); check('…點第 4 頁：左右畫出來的是同一頁（對方的第 3 頁）', same[0] === same[1], same); await done(); }
{ const r = await compare('ABCDE'.split(''), 'ACDE'.split('')); check('刪掉第 2 頁：只說那一頁只有對方有，其他都相同', r.rows.length === 5 && r.rows.filter(x => x.diff).length === 1 && r.rows.some(x => x.diff && /第 2 頁/.test(x.t) && x.t.includes(`只有「${r.A}」有這頁`)), r); await done(); }
{ const r = await compare('ABCDE'.split(''), ['N', 'A', 'B2', 'C', 'D', 'E']); check('多一頁又改了一頁：改的那頁和它原本那頁比，只差一個字', r.rows.filter(x => x.diff).length === 2 && row(r, 2, /第 3 頁.*文字 [1-4] 處不同/, true), r.rows); await done(); }
{ const r = await compare('ABCDE'.split(''), 'ACDEB'.split('')); check('一頁移到最後：說它移了位置，其他相同', r.rows.length === 5 && r.rows.filter(x => /移/.test(x.t)).length === 1 && r.rows.some(x => /第 5 頁/.test(x.t) && /第 2 頁/.test(x.t) && /移/.test(x.t)) && r.rows.filter(x => /只有/.test(x.t)).length === 0, r.rows); await done(); }
{ const r = await compare('ABC'.split(''), 'AXC'.split('')); check('同一個位置整頁換掉：仍然一對一比，算一頁不同', r.rows.length === 3 && r.rows.filter(x => x.diff).length === 1 && row(r, 1, /第 2 頁.*文字 \d+ 處不同/, true), r.rows); await done(); }
{ const r = await compare('ABC'.split(''), 'ABC'.split('')); check('完全一樣', /完全一樣/.test(r.sum) && r.rows.every(x => !x.diff), r.sum); await done(); }
{ const r = await compare('ABCDE'.split(''), ['Z', ...'ABCDE'], scan); check('掃描檔（沒有文字）最前面多一頁：只有那一頁不同', r.rows.length === 6 && r.rows.filter(x => x.diff).length === 1 && r.rows[0].diff, r.rows); await done(); }
console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await browser.close();
