// Low-resolution scans with deterministic speckle, compression and mixed scripts.
// Exercise the real PDF renderer, detector, recognizer and text output offline.
import {launch, launchPath, TMP} from './_env.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {PDFDocument} from 'pdf-lib';

const lines = [
  '您好，請於週五前回覆。',
  '會議時間：上午十點（請準時）。',
  '申請資料：姓名、地址及電話。',
  '單價 NT$ 1,234.56，折扣 5%。',
  '備註：這是最後一行',
  '尚未結案（待確認）',
  'Total: $12.50 (USD).',
  '版本 v2.1 / 2026-12-20',
  '注意！資料是否正確？',
  '收件人：王小姐；副本：林先生。',
];
const controls = [
  '編號 S123，項次 04',
  '產品代號 NTS1234',
  '型號 S12.50',
  '序號 NTS1,234.56',
  '小計 $1,235.50',
  '未稅金額 NT$ 20,235',
  'Ref. A-101 / 3.14%',
  'Email: info@example.com',
  '請勿填寫　　保留空白',
  '服務時間（週一至週五）',
];
const sizes = [22,18,15], file = path.join(TMP,'小字辨識.pdf');
const exit = app => app.evaluate(({app}) => app.exit(0)).catch(() => {});
let {app} = await launch('文字.pdf');
try {
  const w = await app.firstWindow();
  await w.waitForFunction(() => window.__pdfapp?.S.pages.length);
  const imgs = await w.evaluate(async ({lines,controls,sizes}) => {
    await document.fonts.load('400 22px "PDFE Sans"','繁體中文');
    return [...sizes,22].map((size,i) => {
      const check = i === sizes.length;
      const c = document.createElement('canvas');
      c.width = 24*size; c.height = 23*size;
      const g = c.getContext('2d');
      g.fillStyle = '#e9e5dc'; g.fillRect(0,0,c.width,c.height);
      g.fillStyle = '#292929'; g.font = size+'px "PDFE Sans"';
      (check ? controls : lines).forEach((line,k) => g.fillText(line,1.5*size,(2*k+2)*size));
      let seed = 65;
      const rnd = () => (seed = seed*16807%2147483647)/2147483647;
      for (let j=0; j<c.width*c.height*.007; j++) {
        g.fillStyle = rnd()<.5 ? 'rgba(0,0,0,.34)' : 'rgba(255,255,255,.6)';
        g.fillRect(rnd()*c.width,rnd()*c.height,1.25,1.25);
      }
      return c.toDataURL(i && !check ? 'image/jpeg' : 'image/png',.77).split(',')[1];
    });
  }, {lines,controls,sizes});
  const doc = await PDFDocument.create();
  for (const [i,base] of imgs.entries()) {
    const p = doc.addPage([300,300]), b = Uint8Array.from(Buffer.from(base,'base64'));
    p.drawImage(i && i < sizes.length ? await doc.embedJpg(b) : await doc.embedPng(b),{x:6,y:12,width:288,height:276});
  }
  fs.writeFileSync(file,await doc.save());
} finally { await exit(app); }

const original = fs.readFileSync(file);
const compact = s => s.replace(/\s/g,'');
app = (await launchPath(file)).app;
try {
  const w = await app.firstWindow();
  await w.waitForFunction(() => window.__pdfapp?.S.st?.[0]?.rendered);
  await w.context().setOffline(true);
  await w.click('[data-tool=ocr]');
  const read = i => w.evaluate(async page => {
    const a = window.__pdfapp;
    await a.readRegion(page,{x:0,y:0,w:300,h:300});
    return a.ocrText();
  },i);
  for (const [i,size] of sizes.entries()) {
    const got = await read(i);
    const out = got.split('\n').map(compact);
    const exact = lines.filter((t,k) => compact(t) === out[k]).length;
    console.log(size+' px',exact+'/'+lines.length,got);
    assert.deepEqual(out,lines.map(compact));
  }
  const controlText = compact(await read(sizes.length));
  console.log('編號、百分比、空白及電子郵件',controlText);
  assert.equal(controlText,compact(controls.join('')));

  // Verify the same recovered punctuation reaches the hidden searchable layer.
  await w.keyboard.press('Escape');
  await w.evaluate(() => {
    window.firstPage = window.__pdfapp.S.pages[0].page;
    window.__pdfapp.actions.ocrPdf();
  });
  await w.fill('#spPages','1');
  await w.selectOption('#spWay','careful');
  await w.getByRole('button',{name:'開始辨識',exact:true}).click();
  await w.waitForFunction(() => !window.__pdfapp.ocrPdfBusy() && window.__pdfapp.S.undo.length === 1 &&
    window.__pdfapp.S.pages[0]?.page && window.__pdfapp.S.pages[0].page !== window.firstPage, null, {timeout:90000});
  const hidden = await w.evaluate(async () =>
    (await window.__pdfapp.S.pages[0].page.getTextContent()).items.map(t => t.str).join(''));
  console.log('隱藏文字層',hidden);
  assert.equal(compact(hidden),compact(lines.join('')));
  assert.deepEqual(fs.readFileSync(file),original);
} finally { await exit(app); }
