// 文字辨識 on clear pictures of text that used to come out empty or cut short: big headings and poster text (read as
// nothing or as junk), the first words of a line on a coloured band or in a loose box (left out), a table with its
// ruling. Each box goes through the tool itself (readRegion) and must read at least 85% of its characters, and not
// much else (a line of junk beside a poster's characters).
import { launch, launchPath, TMP } from './_env.mjs';
import { createRequire } from 'module';
import path from 'path'; import fs from 'fs';
const require = createRequire(import.meta.url);
const { PDFDocument } = require('pdf-lib');
const K = 300 / 72;   // pixels per point of the pictures (a 300 dpi scan)
// [name, text (or a layout), width pt, height pt, font pt, ink, paper, weight]
const CASES = [
  ['heading 36 pt', '年度營運報告', 260, 60, 36, '#111', '#fff'],
  ['poster 96 pt', '公告', 230, 130, 96, '#111', '#fff'],
  ['heavy logo 110 pt to the box edge', '猛揮營造', 470, 150, 110, '#323a45', '#fff', 900],
  ['poster 60 pt, English', 'SALE 50%', 330, 90, 60, '#111', '#fff'],
  ['line on a yellow band', '注意事項：請準時繳費', 220, 30, 14, '#111', '#ffe14d'],
  ['blue line in a loose box', '藍色超連結文字 www.example.com', 280, 30, 14, '#1a5fd0', '#fff'],
  ['table with ruling', 'TABLE', 300, 80, 12, '#111', '#fff'],
  ['white on dark blue', '白字深底的標題 Notice', 300, 40, 18, '#fff', '#1d3d7a'],
  ['red on pink', '紅色文字粉色底', 220, 40, 18, '#c0182a', '#fbd3d8'],
  ['two columns', 'COLS', 400, 90, 11, '#111', '#fff'],
  ['small print 8 pt', '本合約自簽署日起生效，有效期間為一年。', 190, 16, 8, '#222', '#fff'],
];
const WANT = {TABLE:'品名數量單價筆記本1245原子筆3015', COLS:'第一欄的第一行文字第一欄的第二行文字第一欄的第三行文字右邊欄位第一行右邊欄位第二行右邊欄位第三行'};
let { app } = await launch('ocr-clear0.pdf');
let win = await app.firstWindow(); await win.waitForTimeout(3000);
const pics = await win.evaluate(async ({CASES, K}) => {
  await document.fonts.load('400 40px "PDFE Sans"', '繁體中文字');
  return CASES.map(([, text, w, h, fs, fg, bg, weight]) => {
    const c = document.createElement('canvas'); c.width = Math.round(w * K); c.height = Math.round(h * K);
    const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = fg;
    g.font = `${weight || 400} ${fs * K}px "PDFE Sans"`; g.textBaseline = 'middle';
    if (text === 'TABLE') {
      g.strokeStyle = '#333'; g.lineWidth = 2;
      const rows = [['品名', '數量', '單價'], ['筆記本', '12', '45'], ['原子筆', '30', '15']], cw = c.width / 3, rh = c.height / 3;
      for (let r = 0; r <= 3; r++) { g.beginPath(); g.moveTo(0, r * rh); g.lineTo(c.width, r * rh); g.stroke(); }
      for (let q = 0; q <= 3; q++) { g.beginPath(); g.moveTo(q * cw, 0); g.lineTo(q * cw, c.height); g.stroke(); }
      rows.forEach((row, r) => row.forEach((t, q) => g.fillText(t, q * cw + 12, r * rh + rh / 2)));
    } else if (text === 'COLS') {
      ['第一欄的第一行文字', '第一欄的第二行文字', '第一欄的第三行文字'].forEach((t, r) => g.fillText(t, 10, (r + .5) * c.height / 3));
      ['右邊欄位第一行', '右邊欄位第二行', '右邊欄位第三行'].forEach((t, r) => g.fillText(t, c.width * .55, (r + .5) * c.height / 3));
    } else g.fillText(text, (c.width - g.measureText(text).width) / 2, c.height / 2);
    return c.toDataURL('image/png').split(',')[1];
  });
}, {CASES, K});
await app.evaluate(({app}) => app.exit(0)).catch(() => {});

const doc = await PDFDocument.create(), H = 1200, page = doc.addPage([595, H]), boxes = []; let y = 20;
for (let k = 0; k < CASES.length; k++) {
  const [, , w, h] = CASES[k]; page.drawImage(await doc.embedPng(Buffer.from(pics[k], 'base64')), {x:40, y:H - y - h, width:w, height:h});
  boxes.push({x:40, y, w, h}); y += h + 12;
}
const file = path.join(TMP, 'ocr-clear.pdf'); fs.writeFileSync(file, await doc.save());
({ app } = await launchPath(file));
win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message));
await win.waitForTimeout(3500);
await win.click('[data-tool="ocr"]'); await win.waitForTimeout(300);
// how much of the expected text was read: longest common subsequence over the characters (spaces ignored)
const score = (got, want) => { const a = [...got.replace(/\s/g, '')], b = [...want.replace(/\s/g, '')], d = Array(b.length + 1).fill(0);
  for (const x of a) { let prev = 0; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = x === b[j - 1] ? prev + 1 : Math.max(d[j], d[j - 1]); prev = t; } }
  return Math.round(d[b.length] / b.length * 100); };
let bad = 0;
for (let k = 0; k < CASES.length; k++) {
  const t0 = Date.now();
  const r = await win.evaluate(async box => { const A = window.__pdfapp; await A.readRegion(0, box);
    const p = document.querySelector('#ocrPanel'); return {text:A.ocrText(), src:p.querySelector('.ocr-src').textContent, msg:p.querySelector('.ocr-msg').textContent}; }, boxes[k]);
  // and nothing much besides: what was read is at most a third more than the text (no lines of junk)
  const want = WANT[CASES[k][1]] || CASES[k][1], s = score(r.text, want), extra = r.text.replace(/\s/g, '').length / want.replace(/\s/g, '').length, ok = s >= 85 && extra <= 1.34;
  if (!ok) bad++;
  console.log(`${ok ? '✔' : '✘'} ${CASES[k][0]}: ${s}%, ${Math.round(extra * 100)}% as long ${JSON.stringify(r.text.slice(0, 60))} (${r.src}${r.msg ? ' / ' + r.msg : ''}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
console.log(bad ? `\n${bad} check(s) FAILED` : '\nall checks passed');
process.exit(bad ? 1 : 0);
