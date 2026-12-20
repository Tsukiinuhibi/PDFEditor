// 轉存 Word → 保留原本版面: the .docx looks as the PDF does. Each line of text is a text box where it is on the page (a
// wide gap splits it: table cells, columns), with its size, style and colour; pictures, lines and fills, and text that is
// turned, are one picture behind. The .docx is laid out by LibreOffice here and compared with the PDF: every word in the
// same place (within 3 pt) and the page's pixels close.
// - the choice is remembered; 一般段落 still makes paragraphs
import { pathToFileURL } from 'url';
import { launchPath, TMP, ROOT } from './_env.mjs';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
const H = await doc.embedFont(StandardFonts.Helvetica), HB = await doc.embedFont(StandardFonts.HelveticaBold), TR = await doc.embedFont(StandardFonts.TimesRoman);
const TC = await doc.embedFont(fs.readFileSync(path.join(ROOT, 'app', 'fonts', 'NotoSansTC-Regular.ttf')), {subset:true});
const p1 = doc.addPage([595, 842]);
p1.drawRectangle({x:60, y:740, width:475, height:50, color:rgb(.85, .92, 1)});   // a band of colour behind the title
p1.drawText('Quarterly Report 2026', {x:72, y:757, size:24, font:HB, color:rgb(.1, .2, .5)});
p1.drawLine({start:{x:60, y:725}, end:{x:535, y:725}, thickness:1.5, color:rgb(.3, .3, .3)});
const body = ['The figures below compare this quarter with the last one,', 'and the notes after the table explain what changed and why.'];
body.forEach((t, k) => p1.drawText(t, {x:72, y:690 - k * 16, size:12, font:TR}));
p1.drawText('本季營收比上一季成長百分之十二，主要來自新產品。', {x:72, y:640, size:13, font:TC});
p1.drawText('Important:', {x:72, y:612, size:12, font:HB, color:rgb(.85, .1, .1)});
p1.drawText('read the notes first.', {x:72 + HB.widthOfTextAtSize('Important: ', 12), y:612, size:12, font:H});
// a table: three cells a row, wide gaps between
const rows = [['Item', 'Q1', 'Q2'], ['Sales', '1,200', '1,344'], ['Costs', '800', '820']];
rows.forEach((r, k) => { const y = 560 - k * 22; [72, 300, 450].forEach((x, j) => p1.drawText(r[j], {x, y, size:12, font:k ? H : HB})); p1.drawLine({start:{x:66, y:y - 6}, end:{x:530, y:y - 6}, thickness:.5, color:rgb(.5, .5, .5)}); });
p1.drawText('DRAFT', {x:380, y:200, size:60, font:HB, color:rgb(.8, .8, .8), rotate:degrees(30)});   // turned: stays in the picture
const page2 = doc.addPage([842, 595]); page2.drawText('Landscape page two', {x:72, y:500, size:18, font:H});
const PDF = path.join(TMP, 'layout.pdf'); fs.writeFileSync(PDF, await doc.save());

const { app } = await launchPath(PDF);
// Simulate a computer without Office while exercising the real IPC handlers.
if (process.platform === 'win32') await app.evaluate(({app}) => {
  const office = process.mainModule.require(app.getAppPath() + '/word.js');
  office.officeVersion = office.wordVersion = async () => 0;
});
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 2), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const answerSave = out => app.evaluate(({ipcMain}, out) => { ipcMain.removeHandler('file:choose-save'); ipcMain.handle('file:choose-save', () => out); }, out);
const waitFile = async (f, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fs.existsSync(f) && fs.statSync(f).size > 0) { await win.waitForTimeout(500); return true; } await win.waitForTimeout(250); } return false; };
const exportTo = async (out, lay) => {
  await answerSave(out);
  await Ev(() => { window.__pdfapp.actions.exportWord(); }); await win.waitForTimeout(1200);
  const seen = await Ev(() => ({lay:document.querySelector('#wdLay').value, how:getComputedStyle(document.querySelector('#wdHowF')).display, note:document.querySelector('#wdLayNote').textContent}));
  if (lay) await Ev(v => { const s = document.querySelector('#wdLay'); s.value = v; s.dispatchEvent(new Event('change', {bubbles:true})); }, lay);
  await win.click('#wdGo');
  const ok = await waitFile(out);
  await Ev(() => { const b = document.querySelector('#wdCancel'); if (b) b.click(); }); await win.waitForTimeout(500);
  return {seen, ok};
};
const unzip = (f, part) => execFileSync('unzip', ['-p', f, part]).toString('utf8');
// LibreOffice lays the .docx out as a PDF
const toPdf = f => { const dir = path.join(TMP, 'lo-' + path.basename(f, '.docx')); fs.mkdirSync(dir, {recursive:true});
  execFileSync(process.platform === 'win32' ? 'soffice.com' : 'soffice', ['-env:UserInstallation=' + pathToFileURL(path.join(TMP, 'lo-profile')).href, '--headless', '--convert-to', 'pdf', '--outdir', dir, f], {timeout:180000, stdio:'ignore'});
  return path.join(dir, path.basename(f, '.docx') + '.pdf'); };
// the words of a PDF with where they are: [{page, w, x, y}]
const words = f => { const x = execFileSync('pdftotext', ['-bbox', f, '-']).toString('utf8'), out = []; let pg = -1;
  for (const l of x.split('\n')) { if (/<page /.test(l)) pg++; const m = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/.exec(l); if (m) out.push({page:pg, w:m[5], x:+m[1], y:+m[4]}); }
  return out; };

// 1. 保留原本版面 (the choice at first)
const OUT = path.join(TMP, 'layout.docx');
let r = await exportTo(OUT);
check('the window: 版面 保留原本版面 at first, 轉換方式 not shown for it, and what it means', r.seen.lay === 'keep' && r.seen.how === 'none' && /原本的位置/.test(r.seen.note), r.seen);
check('the .docx is made', r.ok);
const xml = r.ok ? unzip(OUT, 'word/document.xml') : '';
const boxes = [...xml.matchAll(/<w:txbxContent>([\s\S]*?)<\/w:txbxContent>/g)].map(m => [...m[1].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(x => x[1]).join(''));
check('each line a text box with its words', boxes.includes('Quarterly Report 2026') && boxes.some(b => b.startsWith('The figures below')) && boxes.some(b => /本季營收/.test(b)) && boxes.includes('Landscape page two'), boxes);
check('a table row: each cell its own box', ['Item', 'Q1', 'Q2', 'Sales', '1,200', '1,344'].every(t => boxes.includes(t)), boxes);
check('styles: the title bold and blue, 「Important:」 red then plain text in the same box', /<w:b\/>[\s\S]{0,200}<w:color w:val="1[9A]3[23][78][0-9A-F]"\/>[\s\S]{0,300}Quarterly/.test(xml) && /<w:color w:val="D[89A]1[9A]1[9A]"\/>[\s\S]{0,200}Important:/.test(xml) && boxes.some(b => /^Important: ?read the notes first\.$/.test(b)), boxes.find(b => /Important/.test(b)));
check('the turned DRAFT is not a text box (it is in the picture behind)', !boxes.some(b => /DRAFT/.test(b)));
check('a picture behind page 1 (page 2 has only text: none); pages as large as the PDF', (xml.match(/behindDoc="1"/g) || []).length === 1 && /<w:pgSz w:w="11900" w:h="16840"\/>/.test(xml) && /<w:pgSz w:w="16840" w:h="11900" w:orient="landscape"\/>/.test(xml), (xml.match(/<w:pgSz[^>]*>/g) || []));

// laid out by LibreOffice: the words where they are in the PDF, the page looking the same
const LO = r.ok ? toPdf(OUT) : null;
const A = words(PDF), B = LO && fs.existsSync(LO) ? words(LO) : [];
const near = A.filter(a => !/^[DRAFT]+$/.test(a.w)).map(a => ({a, b:B.find(b => b.page === a.page && b.w === a.w && Math.abs(b.x - a.x) < 3 && Math.abs(b.y - a.y) < 3)}));
const miss = near.filter(x => !x.b).map(x => [x.a.w, x.a.x.toFixed(1), x.a.y.toFixed(1), (B.find(b => b.w === x.a.w) || {}).x, (B.find(b => b.w === x.a.w) || {}).y]);
check('LibreOffice: two pages, every word within 3 pt of where it is in the PDF', LO && execFileSync('pdfinfo', [LO]).toString().includes('Pages:           2') && near.length > 20 && !miss.length, {n:near.length, miss});
// the pages' pixels: the PDF and LibreOffice's, at 50 dpi, gray, how many differ much
const px = (f, pg) => { const o = path.join(TMP, 'px' + Math.random().toString(36).slice(2)); execFileSync('pdftoppm', ['-r', '50', '-gray', '-f', String(pg), '-l', String(pg), '-singlefile', f, o]); const b = fs.readFileSync(o + '.pgm'); const m = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(b.toString('latin1', 0, 30)); return {w:+m[1], h:+m[2], d:b.subarray(m[0].length)}; };
if (LO && fs.existsSync(LO)) {
  // (each blurred over 3 × 3 first: a hairline drawn as a vector or inside a picture spreads its ink differently over the pixels)
  const blur = p => { const o = new Float64Array(p.d.length); for (let y = 1; y < p.h - 1; y++) for (let x = 1; x < p.w - 1; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += p.d[(y + dy) * p.w + x + dx]; o[y * p.w + x] = s / 9; } return o; };
  const diffs = [1, 2].map(pg => { const a = px(PDF, pg), b = px(LO, pg); if (a.w !== b.w || a.h !== b.h) return 1; const A = blur(a), B = blur(b); let n = 0, ink = 0; for (let k = 0; k < A.length; k++) { if (a.d[k] < 200) ink++; if (Math.abs(A[k] - B[k]) > 60) n++; } return n / Math.max(1, ink); });
  check('LibreOffice: the pages look the same (blurred a little: few pixels differ much, against the ink there is)', diffs.every(d => d < 0.05), diffs);
}

// 2. the choice remembered; 一般段落 still paragraphs
const OUT2 = path.join(TMP, 'flow.docx');
r = await exportTo(OUT2, 'flow');
const xml2 = r.ok ? unzip(OUT2, 'word/document.xml') : '';
check('一般段落: paragraphs as before, no text boxes', r.ok && !/txbxContent/.test(xml2) && /The figures below compare this quarter with the last one, and the notes/.test(xml2), xml2.slice(0, 200));
r = await exportTo(path.join(TMP, 'flow2.docx'));
check('the last choice (一般段落) is remembered', r.seen.lay === 'flow' && r.seen.how !== 'none', r.seen);

await app.evaluate(({app}) => app.exit(0)).catch(() => {});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
