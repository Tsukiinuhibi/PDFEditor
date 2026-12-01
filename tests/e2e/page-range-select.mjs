// 刪除頁面 (and every page picker): pages chosen by typing them in the box — 1-5,6,9,22-28 — chosen as it is typed (no
// Enter needed), the box's text replaced when it is clicked into; full-width digits and 、，～ too.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica);
for (let k = 1; k <= 30; k++) doc.addPage([300, 400]).drawText(`P${k}`, {x:40, y:340, size:30, font:f});
const file = path.join(TMP, '三十頁.pdf'); fs.writeFileSync(file, await doc.save());
const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 30), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
const chosen = () => Ev(() => [...document.querySelectorAll('#ppGrid .pp-card.on')].map(c => +c.dataset.i + 1));

await Ev(() => { window.__pdfapp.actions.delPage(); }); await win.waitForTimeout(1000);
check('刪除頁面 opens with the box for page numbers, the current page in it', await Ev(() => !!document.querySelector('#ppRange')) && await Ev(() => document.querySelector('#ppRange').value) === '1');
await win.click('#ppRange'); await win.waitForTimeout(200);
await win.keyboard.type('1-5,6,9,22-28', {delay:20}); await win.waitForTimeout(500);
{ const c = await chosen(), want = [1, 2, 3, 4, 5, 6, 9, 22, 23, 24, 25, 26, 27, 28];
  check('typed (clicked into the box first, no Enter): exactly 1-5, 6, 9, 22-28 chosen', JSON.stringify(c) === JSON.stringify(want), c);
  check('…the count and the button say 14', /14/.test(await Ev(() => document.querySelector('#ppCnt').textContent)) && /14/.test(await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().textContent))); }
// full-width digits and Chinese punctuation
await Ev(() => { const r = document.querySelector('#ppRange'); r.value = '２～４、１０，３０'; r.dispatchEvent(new Event('input', {bubbles:true})); }); await win.waitForTimeout(300);
check('full-width digits and 、，～: 2-4, 10, 30', JSON.stringify(await chosen()) === JSON.stringify([2, 3, 4, 10, 30]), await chosen());
// something not finished yet: the choice stays as it was until it reads
await Ev(() => { const r = document.querySelector('#ppRange'); r.value = '2-4,10,30,abc'; r.dispatchEvent(new Event('input', {bubbles:true})); }); await win.waitForTimeout(300);
check('text that is not a page number: the choice kept, no message while typing', JSON.stringify(await chosen()) === JSON.stringify([2, 3, 4, 10, 30]));
await Ev(() => { const r = document.querySelector('#ppRange'); r.value = '1-5,6,9,22-28'; r.dispatchEvent(new Event('input', {bubbles:true})); }); await win.waitForTimeout(300);
await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().click()); await win.waitForTimeout(3000);
{ const s = await Ev(async () => { const S = window.__pdfapp.S, out = []; for (const p of S.pages) out.push((await p.page.getTextContent()).items.map(t => t.str).join('')); return out; });
  check('刪除: 16 pages left (7, 8, 10-21, 29, 30)', s.length === 16 && s[0] === 'P7' && s[2] === 'P10' && s[14] === 'P29', s); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
