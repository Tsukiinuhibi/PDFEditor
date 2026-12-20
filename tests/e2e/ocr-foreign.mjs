// 文字辨識: English is read first (it reads mixed lines best), but a whole line of some Chinese print (a Ming face on a
// scanned contract) came out as Latin letters ("HH AME …"). Such lines (ocrForeign: words of letters as
// wide as Chinese characters, read with little confidence) are read again Chinese-only and swapped in (ocrMergeAlt).
// Checked here on Tesseract-like data, and on a scan of English, mixed and sans-serif Chinese lines, which must read as
// before without the Chinese-only reading. (The Ming face itself was checked on the user's scan, not kept here.)
import { openBrowser, ROOT } from './_browser.mjs';
import path from 'path';
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const o = await openBrowser(['C:\\scan.pdf'], {pdf:path.join(ROOT, 'tests/e2e/fixtures/ocr-mixed.pdf')}); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);

// Tesseract-like data: a line of words (each {text, conf, x0, x1}) at y 50–110
const L = (ws, y0 = 50, y1 = 110, conf = 70) => ({text:ws.map(w => w[0]).join(' ') + '\n', confidence:conf, bbox:{x0:ws[0][2], x1:ws[ws.length - 1][3], y0, y1},
  words:ws.map(([text, c, x0, x1]) => ({text, confidence:c, bbox:{x0, x1, y0, y1}, symbols:[...text].map(ch => ({text:ch, confidence:c, bbox:null}))}))});
const D = lines => ({text:lines.map(l => l.text).join(''), confidence:70, blocks:[{paragraphs:[{lines}]}]});
const r = await Ev(({L0, L1, L2, L3}) => {
  const A = window.__pdfapp, set = d => [...A.ocrForeign(d).keys()].map(l => l.text.trim());
  const d0 = {blocks:[{paragraphs:[{lines:[L0, L1, L2, L3]}]}]};
  return set(d0);
}, {
  L0:L([['HH', 46, 0, 150], ['AME', 52, 160, 290], ['LEH', 68, 300, 450], ['12', 68, 470, 520]]),   // Chinese read as letters
  L1:L([['www', 96, 0, 200], ['MMM', 93, 210, 380], ['OK', 95, 390, 510]], 150, 190, 95),          // wide letters, read clearly
  L2:L([['Invoice', 96, 0, 150], ['No.', 96, 160, 210]], 200, 243, 96),                            // narrow letters
  L3:L([['Emait', 60, 0, 140], ['service@example.com', 89, 150, 640]], 250, 304, 80)               // a misread, but narrow
});
check('ocrForeign: a line of Chinese read as wide, unsure letters is found; real English is not', JSON.stringify(r) === JSON.stringify(['HH AME LEH 12']), r);

const bad = L([['HH', 46, 0, 150], ['AME', 52, 160, 290], ['LEH', 68, 300, 450], ['12', 68, 470, 520], ['5%', 61, 530, 600]]);
const keep = L([['Invoice', 96, 0, 150], ['No.', 96, 160, 210]], 200, 243, 96);
const alt = L([['新竹市東區光復路', 90, 0, 450], ['12', 85, 470, 520], ['號,', 88, 530, 600]], 52, 112, 88);
const m = await Ev(({bad, keep, alt, d1, d2}) => {
  const A = window.__pdfapp;
  d1.blocks[0].paragraphs[0].lines = [bad, keep]; const best = {text:d1.text, conf:63, data:d1, junk:new Set(), img:null, note:''};
  const out = A.ocrMergeAlt(best, {blocks:[{paragraphs:[{lines:[alt]}]}]}, new Set([d1.blocks[0].paragraphs[0].lines[0]]), false);
  const none = A.ocrMergeAlt(best, {blocks:[{paragraphs:[{lines:[{...alt, text:'ABC\n', words:[]}]}]}]}, new Set([d1.blocks[0].paragraphs[0].lines[0]]), false);
  const lt = ['台中市 12 號.\n', '電話 (07) 123\n', 'Note)\n', '名稱)\n', 'The end.\n'].map(t => A.ocrLineText({text:t}));
  return {text:out.text, conf:Math.round(out.conf), sym:out.symbols.length, same:none === best, lt};
}, {bad, keep, alt, d1:D([bad, keep]), d2:null});
check('ocrMergeAlt: the line is swapped for the Chinese reading over the same place; the English line stays', m.text === '新竹市東區光復路 12 號\nInvoice No.\n', m);
check('… its confidence and 字型\'s characters are those of the lines now in it', m.conf > 63 && m.sym > 10, m);
check('… a Chinese-only reading with no Chinese there: nothing swapped', m.same, m);
check('a stray . , after Chinese or an unpaired ) at the end of a line read again goes; real ones stay', JSON.stringify(m.lt) === JSON.stringify(['台中市 12 號\n', '電話 (07) 123\n', 'Note\n', '名稱\n', 'The end.\n']), m.lt);

// Chinese read as digits and marks in a bracketed name and phone number (the brackets make the line tall, so the width is
// judged against the Chinese characters read on it): the line has no English read with confidence, so it is swapped whole
const C = (text, c, x0, x1, y0 = 50, y1 = 100) => [text, c, x0, x1];
const tel = L([['(連絡人:', 92, 0, 170], ['2', 30, 190, 214], ['E', 0, 250, 274], ['0912345678)', 93, 300, 560]], 50, 100, 59);
tel.words[0].symbols = [...'(連絡人:'].map((ch, k) => ({text:ch, confidence:92, bbox:{x0:k * 42, x1:k * 42 + (ch === '(' || ch === ':' ? 10 : 40), y0:55, y1:95}}));
const telAlt = L([['(連絡人:', 90, 0, 170], ['王小明', 60, 185, 290], ['0912345678)', 90, 300, 560]], 50, 100, 70);
// a line with English read with confidence and one Chinese character read as "%": only that word is swapped
const mail = L([['聯絡人', 95, 0, 130], ['%', 20, 140, 182], ['Email:', 92, 200, 330], ['a@b.tw', 90, 345, 470]], 200, 250, 80);
mail.words[0].symbols = [...'聯絡人'].map((ch, k) => ({text:ch, confidence:95, bbox:{x0:k * 44, x1:k * 44 + 42, y0:205, y1:245}}));
const mailAlt = L([['聯絡人王', 90, 0, 182], ['Emait:', 60, 200, 330], ['a@b.tw', 80, 345, 470]], 200, 250, 80);
const z = await Ev(({tel, telAlt, mail, mailAlt, D1}) => {
  const A = window.__pdfapp; D1.blocks[0].paragraphs[0].lines = [tel, mail]; const L0 = D1.blocks[0].paragraphs[0].lines;
  const bad = A.ocrForeign(D1), best = {text:D1.text, conf:59, data:D1, junk:new Set(), img:null, note:''};
  const out = A.ocrMergeAlt(best, {blocks:[{paragraphs:[{lines:[telAlt, mailAlt]}]}]}, bad, false);
  return {found:[...bad.keys()].map(l => l.text.trim()), sus:[...bad.values()].map(ws => ws.map(w => w.text)), text:A.tidyOcr(out.text)};   // (tidyOcr: as the window shows it)
}, {tel, telAlt, mail, mailAlt, D1:D([tel, mail])});
check('digits and marks read for Chinese next to a phone number are found (not the number); a % in a line with English too', JSON.stringify(z.found) === JSON.stringify(['(連絡人: 2 E 0912345678)', '聯絡人 % Email: a@b.tw']) && JSON.stringify(z.sus) === '[["2","E"],["%"]]', z);
check('… the line with no English swapped whole; on the line with English only the % (Email: stays as read)', z.text === '(連絡人：王小明 0912345678)\n聯絡人王 Email: a@b.tw', z);

// Exercise Tesseract's Chinese-only retry path through the engine selector.
await Ev(() => { window.__pdfapp.actions.settings(); });
await pg.click('[data-st=ocr]');
await pg.selectOption('#setEngine','tesseract');
await pg.keyboard.press('Escape');
// a scan of English, mixed and sans-serif Chinese lines: read as before, the Chinese-only reading not needed
await Ev(() => { window.__pick = ['C:\\scan.pdf']; window.__pdfapp.actions.open(); }); await W(2500);
const k = 72 / 300, read = async b => Ev(async b => { await window.__pdfapp.readRegion(0, {x:b[0], y:b[1], w:b[2], h:b[3]}, {image:true}); return window.__pdfapp.ocrText(); }, b.map(v => v * k));
const want = [
  [[0, 0, 1059, 171], /^Invoice No\. 2024-0815 Total: USD 1,250\.00$/],
  [[0, 171, 1429, 246], /WWW MMM www\.mommy\.com HUMAN WOMAN\s*\n\s*service manual mm ww OK/i],
  [[0, 417, 937, 246], /合約編號 PDF-2024-001 版本 v4\.28\s*\n\s*聯絡人 ?Email: service@example\.com/],
  [[0, 663, 780, 176], /^新竹市東區光復路二段 ?101 ?巷 ?3 ?之 ?8 ?號$/],
];
for (const [b, re] of want) { const t = await read(b); check('read as before: ' + re.source.slice(0, 30), re.test(t.trim()), t); }
check('… without the Chinese-only reading', !(await Ev(() => window.__pdfapp.ocrAltMade())));
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
