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
// Each pair looks identical if the currency symbol is mistaken for a leading 5.
const pairs = [
  '退款 -$2,490.15', '退款 -52,490.15',
  '合計 NT$ 1,234.56', '合計 NT 51,234.56',
  '小計 $380.00', '小計 5380.00',
  'Amount $92.08', 'Amount 592.08',
  '折讓 -$8,743.21', '折讓 -58,743.21',
];
const harder = [
  '退款 -$3,210.90', '退款 -53,210.90',
  'Total $8,213.00', 'Total 58,213.00',
  '金額 $1,020.40', '金額 51,020.40',
  '付款 $345.00', '付款 5345.00',
  '支出 -$7,650.38', '支出 -57,650.38',
];
const small = ["NT$ 1,250.00","總計 $3,456,789.01","USD 12,500.75","Tax $0.50","價格 $10,450.08","Total NT$ 56,789","NT$ 8,765.43","金額 12,345.60 元","$6,004.90","$98,765.00"];
const refunds = [
  '支出 -$2,647.93', '支出 -52,647.93',
  '折讓 -$7,624.20', '折讓 -57,624.20',
  '退款 -$8,632.19', '退款 -58,632.19',
  'Total $757.60', 'Total 5757.60',
  '稅額 $850.25', '稅額 5850.25',
];
const sizes = [22,18,15], file = path.join(TMP,'金額辨識.pdf');
const samples = [
  {rows:lines, size:22, blur:.70, png:true},
  {rows:lines, size:18, blur:.65},
  {rows:lines, size:15, blur:.55},
  {rows:controls, size:22, blur:.70, png:true},
  {rows:small, size:15, blur:.75, arial:true},
  {rows:small, size:16, blur:.55, arial:true, fade:true},
  {rows:small, size:15, blur:.60, arial:true, fade:true},
  {rows:pairs, size:15, blur:.55},
  {rows:pairs, size:15, blur:.75},
  {rows:harder, size:14, blur:.55},
  {rows:refunds, size:14, blur:.55, seed:967},
  {rows:refunds, size:15, blur:.75, seed:968},
  {rows:refunds, size:16, blur:.70, seed:969},
  {rows:refunds, size:15, blur:.60, seed:970},
];
const exit = app => app.evaluate(({app}) => app.exit(0)).catch(() => {});
let {app} = await launch('文字.pdf');
try {
  const w = await app.firstWindow();
  await w.waitForFunction(() => window.__pdfapp?.S.pages.length);
  // Inject conflicting crop readings to exercise the safety checks independently
  // of which way the bundled model happens to classify a specific blurred glyph.
  const guards = await w.evaluate(async () => {
    const {reviewAmounts} = await import(new URL('ocr/amounts.mjs',location.href));
    const check = async (reads, score=80, stem=true, label='', lostComma=false) => {
      const text = label+(lostComma ? '53210.90' : '53,210.90'), width = text.length*20;
      const image = new OffscreenCanvas(width,48), g = image.getContext('2d');
      g.fillStyle = 'white'; g.fillRect(0,0,width,48);
      g.fillStyle = 'black';
      const symbols = [...text].map((ch,i) => {
        g.fillRect(i*20+5,10,10,26);
        if (i===label.length && stem) {
          if (stem === 'faint') g.fillStyle = '#aaa';
          g.fillRect(i*20+9,6,2,4);
          // An unrelated speck below the baseline should not complete a stem.
          g.fillRect(i*20+(stem==='offset' ? 13 : 9),36,2,4);
          g.fillStyle = 'black';
        }
        return {text:ch,confidence:score,bbox:{x0:i*20,x1:i*20+20}};
      });
      if (lostComma === 'ink') g.fillRect((label.length+2)*20-2,32,4,8);
      const line = {text,words:[{text,symbols}]};
      const read = () => {
        const next = reads.shift() || '';
        const [text,confidence] = Array.isArray(next) ? next : [next,90];
        return {text,confidence,words:[{symbols:[{confidence}]}]};
      };
      await reviewAmounts(image,{x0:0,x1:width,y0:0,y1:48,slope:0},line,read);
      return [line.text,line.words[0].text,symbols.map(t=>t.text).join(''),!!line.reviewAmount];
    };
    const same = () => ['$3,210.90','$3,210.90','$3'];
    const uncertain = () => [['53,210.90',65],['53,210.90',62],'$','$'];
    return [
      await check(same()), await check(['$3,210.90','$3,210.98','$3']),
      await check(['$3,210.90','$3,210.90','53']), await check(same(),99),
      await check(same(),80,false), await check(same(),80,true,'編號-'),
      await check(uncertain()), await check(uncertain(),80,'offset'),
      await check(['53,210.90','53,210.90','$','$']),
      await check([['53,210.90',65],['53,210.90',62],'$','5']),
      await check([['53,210.90',65],['53,210.90',62],'$',['$',60]]),
      await check([['53,210.90',65],['53.210.90',62],'$','$']),
      await check(same(),80,true,'-'),
      await check(same(),99,true,'-'),
      await check(['53,210.90','53,210.90'],80,true,'-'),
      await check(['$3,210.90','53,210.90',...same()],80,true,'-'),
      await check(['$3,210.90','$3,210.98',...same()],80,true,'-'),
      await check(same(),80,true,'-','ink'),
      await check(same(),80,true,'-','blank'),
      await check(['$3,210.90','$3,210.98',...same()],80,true,'-','ink'),
      await check(['$3,210.90',['$3,210.90',40],...same()],80,true,'-','ink'),
      await check([...same(),'$3.210.90'],80,'faint','-'),
      await check(['',...Array(3).fill('$3,210.90')],80,'faint','-'),
      await check(['','$3,210.90','$3,210.90','53,210.90',...same()],80,'faint','-'),
    ];
  });
  const kept = ['53,210.90','53,210.90','53,210.90'];
  const corrected = ['$3,210.90','$3,210.90','$3,210.90',false];
  const signed = (value,warn) => [value,value,value,warn];
  assert.deepEqual(guards,[
    corrected,
    [...kept,true], [...kept,true], [...kept,true], [...kept,false],
    ['編號-53,210.90','編號-53,210.90','編號-53,210.90',false],
    corrected, [...kept,true], [...kept,true], [...kept,true], [...kept,true], [...kept,true],
    signed('-$3,210.90',false), signed('-53,210.90',true), signed('-53,210.90',false),
    signed('-53,210.90',true), signed('-53,210.90',true),
    signed('-$3,210.90',false), signed('-53210.90',true), signed('-53210.90',true), signed('-53210.90',true),
    signed('-$3,210.90',false), signed('-$3,210.90',false), signed('-53,210.90',true),
  ]);

  const imgs = await w.evaluate(async samples => {
    await document.fonts.load('400 22px "PDFE Sans"','繁體中文');
    return samples.map(({rows,size,blur,png,arial,fade,seed=65}) => {
      const c = document.createElement('canvas');
      c.width = 24*size; c.height = 23*size;
      const g = c.getContext('2d');
      g.fillStyle = '#e9e5dc'; g.fillRect(0,0,c.width,c.height);
      g.fillStyle = '#292929'; g.font = size+(arial ? 'px Arial, "PDFE Sans"' : 'px "PDFE Sans"');
      rows.forEach((line,k) => {
        const y = (2*k+2)*size;
        g.fillText(line,1.5*size,y);
        // Simulate a low-contrast scan where small marks lose more ink.
        if (fade) for (const m of line.matchAll(/[,.]/g)) {
          const x = 1.5*size+g.measureText(line.slice(0,m.index)).width;
          g.fillStyle = m[0]==='.' ? 'rgba(233,229,220,.41)' : 'rgba(233,229,220,.29)';
          g.fillRect(x,y-.24*size,g.measureText(m[0]).width,.5*size);
          g.fillStyle = '#292929';
        }
      });
      const rnd = () => (seed = seed*16807%2147483647)/2147483647;
      for (let j=0; j<c.width*c.height*.007; j++) {
        g.fillStyle = rnd()<.5 ? 'rgba(0,0,0,.34)' : 'rgba(255,255,255,.6)';
        g.fillRect(rnd()*c.width,rnd()*c.height,1.25,1.25);
      }
      const out = document.createElement('canvas');
      out.width = c.width; out.height = c.height;
      const gg = out.getContext('2d');
      gg.fillStyle = '#e9e5dc'; gg.fillRect(0,0,c.width,c.height);
      gg.filter = 'blur('+blur+'px)';
      gg.drawImage(c,0,0);
      return out.toDataURL(png ? 'image/png' : 'image/jpeg',arial ? .50 : .68).split(',')[1];
    });
  }, samples);
  const doc = await PDFDocument.create();
  for (const [i,base] of imgs.entries()) {
    const p = doc.addPage([300,300]), b = Uint8Array.from(Buffer.from(base,'base64'));
    p.drawImage(samples[i].png ? await doc.embedPng(b) : await doc.embedJpg(b),{x:6,y:12,width:288,height:276});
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
      assert.ok(out[j].includes(amount),out[j]+' vs '+amount);
    }
    assert.ok(out[7].endsWith('-$3,210.90'));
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
  for (const page of [7,8,9,10,11,12,13]) {
    const rows = (await read(page)).split('\n').map(compact);
    const expected = samples[page].rows;
    console.log('金額與首位數字 5',page+1,rows);
    assert.equal(rows.length,expected.length);
    for (const [j,s] of expected.entries()) {
      const amount = s => compact(s).match(/-?\$?[\d.,]+$/)?.[0];
      const value = amount(s), got = amount(rows[j]);
      assert.equal(got,value,rows[j]);
    }
    assert.doesNotMatch(await w.innerText('.ocr-msg'),/開頭可能是 \$ 或 5/);
    if (page === 8 || page === 9) {
      // A small selection changes the detector scale and character bounds.
      const pair = await w.evaluate(async i => {
        const a = window.__pdfapp;
        await a.readRegion(i,{x:10,y:212,w:218,h:54});
        return a.ocrText();
      },page);
      console.log('只框最後兩行',page+1,pair);
      const amounts = pair.split('\n').map(s => compact(s).match(/-?\$?[\d.,]+$/)?.[0]);
      assert.deepEqual(amounts,expected.slice(-2).map(s => s.split(' ').at(-1)));
      assert.doesNotMatch(await w.innerText('.ocr-msg'),/開頭可能是 \$ 或 5/);
    }
  }
  // Verify recovered dollar signs and punctuation reach the hidden searchable layer.
  await w.keyboard.press('Escape');
  await w.evaluate(() => {
    window.firstPage = window.__pdfapp.S.pages[0].page;
    window.__pdfapp.actions.ocrPdf();
  });
  await w.fill('#spPages','1,3,6-14');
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
  const amounts = await w.evaluate(async () => Promise.all([2,7,8,9,10,11,12,13].map(async i =>
    (await window.__pdfapp.S.pages[i].page.getTextContent()).items.map(t => t.str).join(''))));
  assert.ok(compact(amounts[0]).includes('-$3,210.90'),amounts[0]);
  for (const value of ['-$2,490.15','-52,490.15','$380.00','5380.00']) assert.ok(compact(amounts[1]).includes(value),value);
  for (const [page,expected] of [[2,['-$8,743.21','-58,743.21']],[3,['-$7,650.38','-57,650.38']]]) {
    const text = compact(amounts[page]);
    console.log('核對文字層的貨幣符號與首位數字',text);
    for (const value of expected) assert.equal(text.split(value).length,2,value);
    assert.doesNotMatch(text,/核對/);
  }
  for (const text of amounts.slice(4)) {
    for (const row of refunds) {
      const value = row.split(' ').at(-1);
      assert.equal(compact(text).split(value).length,2,value+' / '+text);
    }
  }
  assert.deepEqual(fs.readFileSync(file),original);
} finally { await exit(app); }
