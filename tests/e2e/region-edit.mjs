// Editing inside a selection, existing PDF text and scan. No user's file or profile is used.
import {launch,launchPath,TMP} from './_env.mjs';
import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const file = path.join(TMP,'年度報告.pdf');
let {app} = await launch('source.pdf');
const exit = () => app.evaluate(({app}) => app.exit(0)).catch(() => {});
try {
  const w = await app.firstWindow();
  await w.waitForFunction(() => window.__pdfapp?.S.pages.length);
  const pic = await w.evaluate(async () => {
    await document.fonts.load('48px "PDFE Sans"','年度營運報告');
    const c=document.createElement('canvas'); c.width=640; c.height=100;
    const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,640,100);
    g.fillStyle='#12305c'; g.font='48px "PDFE Sans"'; g.fillText('年度營運報告',16,70);
    return c.toDataURL().split(',')[1];
  });
  const d = await PDFDocument.create(), p = d.addPage([595,842]);
  p.drawText('2025 Annual Report',{font:await d.embedFont(StandardFonts.HelveticaBold),size:24,x:52,y:766,color:rgb(.06,.19,.38)});
  p.drawText('Draft 2025 copy',{font:await d.embedFont(StandardFonts.Courier),size:18,x:52,y:718});
  p.drawImage(await d.embedPng(Buffer.from(pic,'base64')),{x:48,y:605,width:320,height:50});
  fs.writeFileSync(file,await d.save());
} finally { await exit(); }
const original = fs.readFileSync(file);
app = (await launchPath(file)).app;
try {
  const w = await app.firstWindow();
  w.on('pageerror',e => console.log('PAGEERR',e.message));
  w.on('console',m => { if (m.type() === 'error') console.log('C',m.text().slice(0,200)); });
  await w.waitForFunction(() => window.__pdfapp?.S.pages.length);
  await w.context().setOffline(true);
  const ev = w.evaluate.bind(w);
  const read = box => ev(b => window.__pdfapp.readRegion(0,b),box);
  const text = () => ev(async()=> (await window.__pdfapp.S.pages[0].page.getTextContent()).items.map(t=>t.str).join(' '));
  const apply = async n => {
    await ev(() => { window.oldPage = window.__pdfapp.S.pages[0].page; });
    await w.click('#regionActions [data-edit=apply]');
    await w.waitForFunction(n => window.__pdfapp.S.undo.length===n && window.__pdfapp.S.pages[0]?.page && window.__pdfapp.S.pages[0].page!==window.oldPage,n);
    await w.waitForTimeout(400);
  };
  const drag = async box => {
    await w.waitForFunction(async () => {
      const a = window.__pdfapp;
      if (a.S.tool !== 'textbox' || !a.S.st[0]?.rendered) return false;
      const position = () => JSON.stringify([a.S.els[0].getBoundingClientRect(),a.S.scale]);
      const first = position();
      await new Promise(r => setTimeout(r,350));
      return first === position();
    });
    const from = await ev(b => {
      const a=window.__pdfapp, r=a.S.els[0].getBoundingClientRect();
      return {x:r.x+b.x*a.S.scale,y:r.y+b.y*a.S.scale,s:a.S.scale};
    },box);
    await w.mouse.move(from.x,from.y); await w.mouse.down();
    await w.mouse.move(from.x+box.w*from.s,from.y+box.h*from.s,{steps:8}); await w.mouse.up();
    await w.waitForSelector('#regionActions',{timeout:60000});
  };
  const part = {x:115,y:101,w:45,h:32};
  await w.click('[data-tool=textbox]');
  await drag(part);
  assert.equal(await ev(()=>getSelection().toString()),'2025');
  assert.match(await w.innerText('#regionActions'),/18 pt/);
  await w.click('#regionActions [data-edit=cancel]');
  await w.click('[data-tool=ocr]');
  await read(part);
  assert.equal(await w.inputValue('.ocr-tx'),'2025');
  await w.click('[data-o=edit]');
  await w.waitForSelector('#regionActions');
  assert.equal(await ev(()=>getSelection().toString()),'2025');
  console.log('原文字型',await w.innerText('#regionActions'));
  await w.keyboard.insertText('2026');
  await w.click('#regionActions [data-edit=cancel]');
  assert.equal(await ev(()=>window.__pdfapp.S.undo.length),0);
  await w.click('[data-tool=ocr]'); await read(part);
  await w.fill('.ocr-tx','2026'); await w.click('[data-o=edit]');
  await apply(1);
  const edited = await text();
  console.log('局部替換',edited);
  assert.match(edited,/Draft\s*2026\s*copy/);
  assert.match(edited,/2025 Annual Report/);
  await w.click('[data-tool=ocr]');
  await ev(()=>{window.__pdfapp.actions.ocrPdf();});
  await w.selectOption('#spEngine','ppocr'); await w.keyboard.press('Escape');
  await w.click('[data-tool=textbox]');
  await drag({x:48,y:187,w:160,h:50});
  console.log('掃描字型',await w.innerText('#regionActions'));
  assert.match(await w.innerText('#regionActions'),/相似度/);
  assert.match(await w.innerText('.tbed:not(.hold)'),/年度營運報告/);
  await w.keyboard.insertText('年度總結');
  assert.equal(await ev(()=>window.__pdfapp.S.undo.length),1); // preview only
  await w.screenshot({path:path.join(TMP,'edit-preview.png')});
  await apply(2);
  console.log('掃描頁改字',await text());
  assert.match(await text(),/年度總結/);
  const rt = await ev(()=>window.__pdfapp.blockRTs(0));
  const run = rt.at(-1).lines[0][0];
  assert.ok(Math.abs(run.size-24) < 2.5);
  assert.equal(run.color,'#12305c');
  await w.keyboard.press('Control+z');
  await w.waitForFunction(()=>window.__pdfapp.S.undo.length === 1 && window.__pdfapp.S.pages[0]?.page);
  await w.waitForFunction(async()=>!(await window.__pdfapp.S.pages[0].page.getTextContent()).items.some(x=>x.str.includes('年度總結')));
  assert.match(await text(),/Draft\s*2026\s*copy/);
  assert.deepEqual(fs.readFileSync(file),original);
} finally { await exit(); }
