// Real offline PP-OCRv5 models, OCR text layer, engine selection and persistence.
import {launch,launchPath,TMP} from './_env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
const file = path.join(TMP,'引擎測試.pdf');
const lines = ['年度營運報告','新臺幣壹萬貳仟參佰肆拾伍元整','總金額 NT$ 12,345','Annual Report 2026'];
const box = {x:12,y:12,w:320,h:180};
const exit = a => a.evaluate(({app}) => app.exit(0)).catch(() => {});
let {app} = await launch('seed.pdf');
try {
  const win = await app.firstWindow();
  await win.waitForFunction(() => window.__pdfapp?.S.pages.length);
  const pic = await win.evaluate(async lines => {
    await document.fonts.load('48px "PDFE Sans"',lines.join(''));
    const c = document.createElement('canvas'); c.width = 1200; c.height = 720;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height);
    g.fillStyle = '#111'; g.font = '48px "PDFE Sans"';
    lines.forEach((s,i) => g.fillText(s,20,70+i*150));
    return c.toDataURL().split(',')[1];
  }, lines);
  const d = await PDFDocument.create(), p = d.addPage([400,500]);
  p.drawImage(await d.embedPng(Buffer.from(pic,'base64')),{x:16,y:304,width:300,height:180});
  d.addPage([400,500]).drawText('Native PDF text',{x:24,y:460,size:18});
  fs.writeFileSync(file,await d.save());
} finally { await exit(app); }
const bytes = fs.readFileSync(file);
const open = async () => {
  app = (await launchPath(file)).app;
  const win = await app.firstWindow();
  win.on('pageerror',e => console.log('PAGEERR',e.message));
  await win.waitForFunction(() => window.__pdfapp?.S.pages.length === 2);
  await win.context().setOffline(true);
  await win.click('[data-tool=ocr]');
  return win;
};
const read = w => w.evaluate(b => window.__pdfapp.readRegion(0,b),box);
const switchTo = async (w,engine) => {
  await w.selectOption('#ocrEngine',engine);
  await w.waitForFunction(() => !document.querySelector('#ocrPanel [data-o=copy]').disabled);
  return w.inputValue('.ocr-tx');
};
try {
  const win = await open();
  await win.evaluate(() => window.__pdfapp.readRegion(1,{x:10,y:8,w:220,h:50}));
  assert.equal(await win.inputValue('#ocrEngine'),'ppocr');
  assert.match(await win.inputValue('.ocr-tx'),/Native PDF text/);
  // Read a real scan with the default before touching any engine selector.
  await read(win);
  const got = await win.inputValue('.ocr-tx');
  console.log('框選',got);
  assert.equal(got.replace(/\s/g,''),lines.join('').replace(/\s/g,''));
  assert.equal(await win.evaluate(() => localStorage.getItem('pdfeditor.ocrEngine.v1')),null);
  assert.match(await switchTo(win,'tesseract'),/Annual|2026/);
  console.log('初次使用預設 PP-OCRv5 mobile，切換至 Tesseract 成功');
} finally { await exit(app); }
try {
  const win = await open();
  await win.evaluate(() => window.__pdfapp.readRegion(1,{x:10,y:8,w:220,h:50}));
  assert.equal(await win.inputValue('#ocrEngine'),'tesseract');
  await win.selectOption('#ocrEngine','ppocr');
  await read(win); // supersede the first read
  assert.match(await win.inputValue('.ocr-tx'),/年度營運報告/);
  console.log('重新啟動後仍保留 Tesseract，切回 PP-OCRv5 mobile 成功');
  await win.keyboard.press('Escape');
  await win.keyboard.press('Control+f'); await win.fill('#findQ','年度營運報告');
  await win.click('[data-fo=scans]');
  await win.waitForFunction(() => window.__pdfapp.find().hits.some(h => h.i === 0 && h.ocr));
  assert.equal(await win.evaluate(() => window.__pdfapp.findWorker()),false);
  console.log('可離線切換兩個引擎，掃描頁搜尋採用新引擎');
} finally { await exit(app); }
try {
  const win = await open();
  await win.evaluate(() => { window.initialScan = window.__pdfapp.S.pages[0].page; window.__pdfapp.actions.ocrPdf(); });
  assert.equal(await win.inputValue('#spEngine'),'ppocr');
  await win.selectOption('#spWay','quick');
  await win.getByRole('button',{name:'開始辨識',exact:true}).click();
  await win.waitForFunction(() => !window.__pdfapp.ocrPdfBusy() && window.__pdfapp.S.undo.length === 1 && window.__pdfapp.S.pages[0]?.page && window.__pdfapp.S.pages[0].page !== window.initialScan);
  const txt = await win.evaluate(() => Promise.all(window.__pdfapp.S.pages.map(async p => (await p.page.getTextContent()).items.map(x => x.str).join(''))));
  console.log('重開後快速辨識',txt);
  assert.match(txt[0],/年度營運報告/); assert.match(txt[0],/12,345/);
  assert.equal(txt[1],'Native PDF text'); assert.deepEqual(fs.readFileSync(file),bytes);
  // Editing the visible scan must also retire that line's old searchable text.
  await win.waitForFunction(() => window.__pdfapp.S.st[0]?.rendered);
  await win.click('[data-tool=ocr]');
  await win.evaluate(() => window.__pdfapp.readRegion(0,{x:14,y:14,w:94,h:29}));
  assert.match(await win.inputValue('.ocr-tx'),/年度營運報告/);
  await win.click('[data-o=edit]');
  await win.waitForSelector('#regionActions',{timeout:60000});
  assert.match(await win.innerText('#regionActions'),/原圖仍保留/);
  await win.keyboard.insertText('年度總結');
  await win.evaluate(() => { window.beforeReplace = window.__pdfapp.S.pages[0].page; });
  await win.click('#regionActions [data-edit=apply]');
  await win.waitForFunction(() => window.__pdfapp.S.pages[0]?.page && window.__pdfapp.S.pages[0].page !== window.beforeReplace);
  const after = await win.evaluate(async () => (await window.__pdfapp.S.pages[0].page.getTextContent()).items.map(t => t.str).join(''));
  console.log('修改有文字層的掃描頁',after);
  assert.match(after,/年度總結/);
  assert.doesNotMatch(after,/年度營運報告/);
  assert.match(after,/12,345/);
  assert.deepEqual(fs.readFileSync(file),bytes);
} finally { await exit(app); }
