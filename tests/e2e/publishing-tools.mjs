import { launchPath, TMP, ROOT } from './_env.mjs';
import { PDFDocument, PDFName, PDFString, degrees } from 'pdf-lib';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
const N = PDFName.of;
const doc = await PDFDocument.create(), ctx = doc.context;
const first = doc.addPage([400,300]); first.drawText('Document test', {x:50,y:150});
const second = doc.addPage([600,400]); second.setRotation(degrees(90));
doc.setAuthor('old'); doc.addJavaScript('demo','void(0)');
await doc.attach(new Uint8Array([1,2,3]),'data.txt');
first.node.set(N('Thumb'),ctx.register(ctx.stream('thumb')));
doc.catalog.set(N('Metadata'),ctx.register(ctx.stream('private',{Type:'Metadata',Subtype:'XML'})));
const item = ctx.register(ctx.obj({Title:PDFString.of('Results'),Dest:[second.ref,'Fit']}));
doc.catalog.set(N('Outlines'),ctx.obj({Type:'Outlines',First:item,Last:item,Count:1}));
const pdf = path.join(TMP,'tools.pdf'), original = Buffer.from(await doc.save());
fs.writeFileSync(pdf,original);
const {app} = await launchPath(pdf);
try {
  const w = await app.firstWindow();
  w.setDefaultTimeout(12000);
  w.on('pageerror', e => console.log('PAGEERR',e.message));
  await w.waitForFunction(() => window.__pdfapp?.S.pages.length === 2);
  await app.evaluate(({dialog}, dir) => {
    dialog.showSaveDialog = async (_,o) => ({filePath:dir + '/' + o.defaultPath.split(/[\\/]/).pop()});
  },TMP);
  const run = async (name,fill) => {
    await w.evaluate(n => { window.job = window.__pdfapp.actions[n](); },name);
    await w.waitForSelector('#mask.show .pri');
    await fill?.();
    await w.click('#modal .pri');
    await w.evaluate(() => window.job);
  };
  const read = async () => PDFDocument.load(Uint8Array.from(await w.evaluate(() => Array.from(window.__pdfapp.S.bytes))),{updateMetadata:false});
  await run('letterhead', async () => {
    await w.fill('[name=title]', '測試公司');
    await w.setInputFiles('[name=logo]',path.join(ROOT,'app','img','logo.png'));
  });
  const text = i => w.evaluate(async i => (await window.__pdfapp.S.pages[i].page.getTextContent()).items.map(t=>t.str).join(''),i);
  assert.match(await text(1),/測試公司/);
  await run('contents');
  const result = await read();
  assert.equal(result.getPageCount(),3);
  assert.match(await text(0),/Results.*3/);
  assert.equal(result.getPage(0).node.Annots().lookup(0).lookup(N('Dest')).get(0),result.getPage(2).ref);
  console.log('rotated letterhead, clickable contents and shifted target page');
  await run('longImage',()=>w.fill('[name=range]','2-3'));
  const image = fs.readFileSync(path.join(TMP,'tools_長圖.png'));
  assert.equal(image.readUInt32BE(16),1200);
  assert.equal(image.readUInt32BE(20),2700);
  const other = path.join(TMP,'copy.pdf'); fs.writeFileSync(other,original);
  await run('longImage',async()=>{await w.fill('[name=range]','2');await w.selectOption('[name=format]','webp');});
  assert.equal(fs.readFileSync(path.join(TMP,'tools_長圖.webp')).subarray(8,12).toString(),'WEBP');
  await run('bates',async () => {
    await w.setInputFiles('[name=sources]',[pdf,other]);
    await w.click('[data-i="1"][data-shift="-1"]');
    await w.fill('[name=prefix]','CASE-');
    await w.fill('[name=start]','98');
    if (process.env.PDFE_SCREEN) {
      await w.waitForTimeout(4000);
      await w.screenshot({path:path.join(process.env.PDFE_SCREEN,'bates.png')});
    }
  });
  const zip = fs.readFileSync(path.join(TMP,'Bates_連續編號.zip'));
  let pos=0;
  for (let j=0;j<2;j++) {
    const len=zip.readUInt32LE(pos+18), n=zip.readUInt16LE(pos+26);
    assert.equal(zip.subarray(pos+30,pos+30+n).toString(),j?'002_tools.pdf':'001_copy.pdf');
    pos+=30+n;
    const bytes=zip.subarray(pos,pos+len); pos+=len;
    const file=path.join(TMP,'numbered'+j+'.pdf'); fs.writeFileSync(file,bytes);
    await app.evaluate(({dialog},p)=>{dialog.showOpenDialog=async()=>({filePaths:[p]});},file);
    await w.evaluate(()=>window.__pdfapp.actions.open());
    assert((await text(0)).includes(j?'CASE-000100':'CASE-000098'));
    assert((await text(1)).includes(j?'CASE-000101':'CASE-000099'));
  }
  console.log('long PNG, ordered ZIP, continuous Bates numbers on four pages');
  const broken = path.join(TMP,'broken.pdf');
  fs.writeFileSync(broken,original.subarray(0,original.lastIndexOf('startxref')));
  await run('repair',()=>w.setInputFiles('[name=source]',broken));
  assert.equal((await read()).getPageCount(),2);
  assert.match(await text(0),/Document test/);
  assert.match(await w.evaluate(()=>window.__pdfapp.S.name),/已修復/);
  assert.deepEqual(fs.readFileSync(pdf),original);
  console.log('rebuilt missing startxref and EOF, original unchanged');
} finally { await app.evaluate(({app}) => app.exit(0)).catch(()=>{}); }
