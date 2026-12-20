// Blurred monetary values and similar identifiers, through the real offline OCR pipeline.
import {launch, launchPath, TMP} from './_env.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {PDFDocument} from 'pdf-lib';

const lines = [
  '合計 NT$ 1,234.56',
  '未稅金額 NT$ 20,235',
  '小計 $12,345.67',
  'Total: $987.65',
  '應付金額 $1,000,000.00',
  '稅額 NT$ 0.05',
  '單價 $75.50',
  '退款 -$3,210.90',
  '金額 98,765.43 元',
  'US$ 2,345.60',
];
const controls = [
  '編號 S123，項次 04',
  '產品代號 NTS1234',
  '型號 S12.50',
  '序號 NTS1,234.56',
  'Code S1,250.00',
  'S123456789',
  '日期 2026.12.20',
  '版本 v1.2.3',
  '折扣 3.14%',
  'EUR 1.234,56',
];
const small = ["NT$ 1,250.00","總計 $3,456,789.01","USD 12,500.75","Tax $0.50","價格 $10,450.08","Total NT$ 56,789","NT$ 8,765.43","金額 12,345.60 元","$6,004.90","$98,765.00"];
const sizes = [22,18,15], file = path.join(TMP,'金額辨識.pdf');
const exit = app => app.evaluate(({app}) => app.exit(0)).catch(() => {});
let {app} = await launch('文字.pdf');
try {
  const w = await app.firstWindow();
  await w.waitForFunction(() => window.__pdfapp?.S.pages.length);
  const imgs = await w.evaluate(async ({lines,controls,sizes,small}) => {
    await document.fonts.load('400 22px "PDFE Sans"','繁體中文');
    return [...sizes,22,15,16,15].map((size,i) => {
      const check = i === sizes.length;
      const c = document.createElement('canvas');
      c.width = 24*size; c.height = 23*size;
      const g = c.getContext('2d');
      g.fillStyle = '#e9e5dc'; g.fillRect(0,0,c.width,c.height);
      g.fillStyle = '#292929'; g.font = size+(i>=4 ? 'px Arial, "PDFE Sans"' : 'px "PDFE Sans"');
      const sample = check ? controls : i>=4 ? small : lines;
      sample.forEach((line,k) => {
        const y = (2*k+2)*size;
        g.fillText(line,1.5*size,y);
        // Simulate a low-contrast scan where small marks lose more ink.
        if (i >= 5) for (const m of line.matchAll(/[,.]/g)) {
          const x = 1.5*size+g.measureText(line.slice(0,m.index)).width;
          g.fillStyle = m[0]==='.' ? 'rgba(233,229,220,.41)' : 'rgba(233,229,220,.29)';
          g.fillRect(x,y-.24*size,g.measureText(m[0]).width,.5*size);
          g.fillStyle = '#292929';
        }
      });
      let seed = 65;
      const rnd = () => (seed = seed*16807%2147483647)/2147483647;
      for (let j=0; j<c.width*c.height*.007; j++) {
        g.fillStyle = rnd()<.5 ? 'rgba(0,0,0,.34)' : 'rgba(255,255,255,.6)';
        g.fillRect(rnd()*c.width,rnd()*c.height,1.25,1.25);
      }
      const out = document.createElement('canvas');
      out.width = c.width; out.height = c.height;
      const gg = out.getContext('2d');
      gg.fillStyle = '#e9e5dc'; gg.fillRect(0,0,c.width,c.height);
      gg.filter = 'blur('+[.7,.65,.55,.7,.75,.55,.6][i]+'px)';
      gg.drawImage(c,0,0);
      return out.toDataURL(i && !check ? 'image/jpeg' : 'image/png',i>=4 ? .50 : .68).split(',')[1];
    });
  }, {lines,controls,sizes,small});
  const doc = await PDFDocument.create();
  for (const [i,base] of imgs.entries()) {
    const p = doc.addPage([300,300]), b = Uint8Array.from(Buffer.from(base,'base64'));
    p.drawImage(i && i !== sizes.length ? await doc.embedJpg(b) : await doc.embedPng(b),{x:6,y:12,width:288,height:276});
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
    console.log(size+' px',out);
    assert.equal(out.length,lines.length);
    for (const [j,text] of lines.entries()) {
      const amount = compact(text).match(/(?:NT|US)?\$?[\d.,]+/)[0];
      if (size === 15 && j === 7) {
        // At this resolution the scan can turn a dollar glyph into a leading 5.
        // Never silently drop a digit. Flag the ambiguity if it persists.
        if (!out[j].includes(amount)) {
          assert.match(out[j],/-53,210\.90$/);
          assert.match(await w.innerText('.ocr-msg'),/核對金額「53,210\.90」/);
        }
      } else assert.ok(out[j].includes(amount),out[j]+' vs '+amount);
    }
  }
  const controlText = compact(await read(sizes.length));
  console.log('代碼、日期及不同數字格式',controlText);
  for (const s of ['S123','NTS1234','S12.50','NTS1,234.56','S1,250.00','S123456789','2026.12.20','3.14%','EUR1.234,56']) {
    assert.ok(controlText.includes(s),s);
  }
  assert.doesNotMatch(controlText,/\$/);
  const blurred = compact(await read(sizes.length+1));
  console.log('千分位與小數點',blurred);
  for (const amount of ['$10,450.08','12,345.60元','$6,004.90']) assert.ok(blurred.includes(amount),amount);

  const faint = compact(await read(sizes.length+2));
  const faded = compact(await read(sizes.length+3));
  console.log('淡化標點',faint,faded);
  for (const amount of ['NT$1,250.00','$10,450.08','USD12,500.75','12,345.60元']) assert.ok(faint.includes(amount),amount);
  assert.ok(faded.includes('NT$8,765.43'));
  // Verify recovered dollar signs and punctuation reach the hidden searchable layer.
  await w.keyboard.press('Escape');
  await w.evaluate(() => {
    window.firstPage = window.__pdfapp.S.pages[0].page;
    window.__pdfapp.actions.ocrPdf();
  });
  await w.fill('#spPages','1,6,7');
  await w.selectOption('#spWay','careful');
  await w.getByRole('button',{name:'開始辨識',exact:true}).click();
  await w.waitForFunction(() => !window.__pdfapp.ocrPdfBusy() && window.__pdfapp.S.undo.length === 1 &&
    window.__pdfapp.S.pages[0]?.page && window.__pdfapp.S.pages[0].page !== window.firstPage, null, {timeout:150000});
  const hidden = await w.evaluate(async () =>
    (await window.__pdfapp.S.pages[0].page.getTextContent()).items.map(t => t.str).join(''));
  console.log('隱藏文字層',hidden);
  for (const value of ['NT$1,234.56','NT$20,235','US$2,345.60','-$3,210.90']) assert.ok(compact(hidden).includes(value),value);
  const recovered = await w.evaluate(async () => Promise.all([5,6].map(async i =>
    (await window.__pdfapp.S.pages[i].page.getTextContent()).items.map(t => t.str).join(''))));
  assert.ok(compact(recovered[0]).includes('NT$1,250.00'));
  assert.ok(compact(recovered[1]).includes('NT$8,765.43'));
  assert.deepEqual(fs.readFileSync(file),original);
} finally { await exit(app); }
