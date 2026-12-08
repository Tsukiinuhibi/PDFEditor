// 轉存圖片，多個檔案一起：開著兩個檔案時，轉存圖片的視窗可以勾選另一個檔案一起轉存，共用同一組格式、解析度、
// 命名與輸出位置；每個檔案各自選頁；輸出的檔名用各自的檔名；另建子資料夾時每個檔案一個資料夾。
import { launchPath, TMP } from './_env.mjs';
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts } = require('pdf-lib');

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const dir = path.join(TMP, 'multi-export'); fs.mkdirSync(dir);
const make = async (name, n, size) => {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let k = 1; k <= n; k++) doc.addPage(size).drawText('P' + k, {x:30, y:size[1] - 80, size:40, font});
  const f = path.join(dir, name + '.pdf'); fs.writeFileSync(f, await doc.save()); return f;
};
const A = await make('甲', 3, [400, 560]), B = await make('乙', 2, [600, 300]);
const pngSize = f => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

const { app } = await launchPath(A);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000}); await win.waitForTimeout(1200);
const A_ = win.evaluate.bind(win);
const openExport = async () => {
  await win.click('[data-amenu="output"] .sp-arr'); await win.waitForTimeout(300); await win.click('#toolMenu button:has-text("轉存成圖片")'); await win.waitForTimeout(1500);
};
const files = () => A_(() => [...document.querySelectorAll('#exFiles .ex-file')].map(f => ({name:f.querySelector('.nm').textContent, on:f.querySelector('input').checked, focus:f.classList.contains('focus'), cnt:(f.querySelector('.fc') || {}).textContent || ''})));
const gridN = () => A_(() => document.querySelectorAll('#exGrid .pp-card').length);
const names = () => A_(() => [...document.querySelectorAll('#exNames input[data-pi]')].map(i => i.value));
const okText = () => A_(() => document.querySelector('#exOk').textContent);

// one file open: no file list
await openExport();
check('one file open: no list of files', await A_(() => !document.querySelector('#exFiles .ex-file')));
await win.click('.modal button:has-text("取消")'); await win.waitForTimeout(600);

// open the second file
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), B);
await win.waitForFunction(() => document.querySelectorAll('.dtab').length === 2 && window.__pdfapp.S.pages.length === 2, null, {timeout:30000}); await win.waitForTimeout(1200);
await openExport();
let fs1 = await files();
check('two files open: both are listed, only the current one is checked', fs1.length === 2 && fs1.some(f => f.name.includes('乙') && f.on && f.focus) && fs1.some(f => f.name.includes('甲') && !f.on), fs1);
await win.click('.pp-bar [data-q="all"]'); await win.waitForTimeout(200);
check('only the current file: as before', /轉存 2 張/.test(await okText()) && JSON.stringify(await names()) === JSON.stringify(['乙_第1頁', '乙_第2頁']), [await okText(), await names()]);

// check the other file: all its pages are taken
await win.locator('#exFiles .ex-file', {hasText:'甲'}).locator('input').check(); await win.waitForTimeout(300);
check('checking another file adds all of its pages', /轉存 5 張/.test(await okText()), await okText());
// its name shows its pages; take page 2 off
await win.locator('#exFiles .ex-file', {hasText:'甲'}).locator('.nm').click(); await win.waitForTimeout(800);
fs1 = await files();
await win.screenshot({path:TMP + '/export_multi.png'});
check('clicking a file name shows its pages', await gridN() === 3 && fs1.find(f => f.name.includes('甲')).focus, [await gridN(), fs1]);
await win.waitForTimeout(1500);
check('the other file\'s pages show their pictures', await A_(() => [...document.querySelectorAll('#exGrid .pp-card .th img')].filter(i => i.complete && i.naturalWidth > 0).length) === 3);
await win.click('#exGrid .pp-card[data-i="1"]'); await win.waitForTimeout(300);
fs1 = await files();
check('each file keeps its own pages', /轉存 4 張/.test(await okText()) && /2\s*\/\s*3/.test(fs1.find(f => f.name.includes('甲')).cnt) && /2\s*\/\s*2/.test(fs1.find(f => f.name.includes('乙')).cnt), [await okText(), fs1]);
let nm = await names();
check('names use each file\'s own name', JSON.stringify(nm) === JSON.stringify(['乙_第1頁', '乙_第2頁', '甲_第1頁', '甲_第3頁']), nm);
check('the names list says which file', await A_(() => [...document.querySelectorAll('#exNames .ex-fh')].map(h => h.textContent).join('|')).then(t => /乙/.test(t) && /甲/.test(t)));
// back to the first file: its selection is still there
await win.locator('#exFiles .ex-file', {hasText:'乙'}).locator('.nm').click(); await win.waitForTimeout(600);
check('switching back keeps that file\'s pages', await gridN() === 2 && await A_(() => document.querySelectorAll('#exGrid .pp-card.on').length) === 2);
// export: both files' pictures, in the same folder, each the size of its own page
await win.click('#exOk'); await win.waitForSelector('.modal button:has-text("完成")', {timeout:30000});
const out = fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort();
check('both files are exported together', JSON.stringify(out) === JSON.stringify(['乙_第1頁.png', '乙_第2頁.png', '甲_第1頁.png', '甲_第3頁.png'].sort()), out);
const zA = pngSize(path.join(dir, '甲_第3頁.png')), zB = pngSize(path.join(dir, '乙_第1頁.png'));
check('each picture is drawn from its own file', Math.abs(zA[0] - 833) <= 2 && Math.abs(zA[1] - 1167) <= 2 && Math.abs(zB[0] - 1250) <= 2 && Math.abs(zB[1] - 625) <= 2, [zA, zB]);
check('the summary counts every picture', /已轉存\s*4\s*張/.test(await A_(() => document.querySelector('.modal').textContent)), await A_(() => document.querySelector('.modal').textContent.slice(0, 120)));
await win.click('.modal button:has-text("完成")'); await win.waitForTimeout(500);
check('the current tab is still the one it was', await A_(() => window.__pdfapp.S.name) === '乙.pdf');

// with 另建子資料夾: one folder per file
await openExport();
fs1 = await files();
check('the list starts again from the current file', fs1.filter(f => f.on).length === 1, fs1);
// (review) choosing pages of a file that is not checked checks it: it is not left out silently
await win.locator('#exFiles .ex-file', {hasText:'甲'}).locator('.nm').click(); await win.waitForTimeout(600);
await win.click('.pp-bar [data-q="none"]'); await win.waitForTimeout(150);
fs1 = await files();
check('(review) clearing an unchecked file\'s pages leaves it unchecked', !fs1.find(f => f.name.includes('甲')).on, fs1);
await win.click('.pp-bar [data-q="all"]'); await win.waitForTimeout(200);
fs1 = await files();
check('(review) choosing pages of an unchecked file checks it', fs1.find(f => f.name.includes('甲')).on && /轉存 4 張/.test(await okText()), [fs1, await okText()]);
await win.check('#exSub'); await win.waitForTimeout(200);
await win.click('#exOk'); await win.waitForSelector('.modal button:has-text("完成")', {timeout:30000});
const subA = path.join(dir, '甲_圖片'), subB = path.join(dir, '乙_圖片');
const la = fs.existsSync(subA) ? fs.readdirSync(subA).sort() : null, lb = fs.existsSync(subB) ? fs.readdirSync(subB).sort() : null;
check('另建子資料夾: each file in its own folder', JSON.stringify(la) === JSON.stringify(['甲_第1頁.png', '甲_第2頁.png', '甲_第3頁.png']) && lb && lb.length >= 1, [la, lb]);
await win.click('.modal button:has-text("完成")'); await win.waitForTimeout(500);

// (review) the preview's ZIP: files with the same name get their own folders, and the same name twice is numbered
const zp = await A_(() => window.__pdfapp.zipPaths ? window.__pdfapp.zipPaths([{name:'報告.pdf', names:['報告_第1頁.png', '報告_第1頁.png']}, {name:'報告.pdf', names:['報告_第1頁.png']}]) : null);
check('(review) ZIP paths never repeat', JSON.stringify(zp) === JSON.stringify([['報告/報告_第1頁.png', '報告/報告_第1頁 (2).png'], ['報告 (2)/報告_第1頁.png']]), zp);
const zp1 = await A_(() => window.__pdfapp.zipPaths ? window.__pdfapp.zipPaths([{name:'a.pdf', names:['x.png', 'X.png']}]) : null);
check('(review) one file: no folder, repeats numbered', JSON.stringify(zp1) === JSON.stringify([['x.png', 'X (2).png']]), zp1);
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
