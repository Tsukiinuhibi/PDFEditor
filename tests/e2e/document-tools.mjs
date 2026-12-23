import { launchPath, TMP, ROOT } from './_env.mjs';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
const N = PDFName.of;
const doc = await PDFDocument.create(), ctx = doc.context;
const first = doc.addPage([400,300]); first.drawText('Document test', {x:50,y:150});
first.drawText('Overview', {x:50,y:220,size:42});
first.drawText('- First', {x:50,y:110,size:12});
first.drawText('- Second', {x:50,y:90,size:12});
const second = doc.addPage([600,400]); second.setRotation(degrees(90));
doc.setAuthor('old'); doc.addJavaScript('demo','void(0)');
await doc.attach(new Uint8Array([1,2,3]),'data.txt');
first.node.set(N('Thumb'),ctx.register(ctx.stream('thumb')));
doc.catalog.set(N('Metadata'),ctx.register(ctx.stream('private',{Type:'Metadata',Subtype:'XML'})));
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
    await w.waitForSelector('#mask.show .doc-options');
    await fill?.();
    await w.click('#modal .pri');
    await w.evaluate(() => window.job);
  };
  const read = async () => PDFDocument.load(Uint8Array.from(await w.evaluate(() => Array.from(window.__pdfapp.S.bytes))),{updateMetadata:false});
  await run('properties', () => w.fill('[name=Author]','新作者'));
  assert.equal((await read()).getAuthor(),'新作者');
  await run('properties', () => w.check('[name=clean]'));
  const clean = await read();
  assert(!clean.context.trailerInfo.Info && !clean.catalog.has(N('Metadata')) && !clean.getPage(0).node.has(N('Thumb')));
  const objects = clean.context.enumerateIndirectObjects().map(([,v]) => String(v)).join('');
  assert(!/EmbeddedFile|JavaScript|private|data\.txt/.test(objects));
  console.log('cleaned info, XMP, JS, attachments and thumbnails');
  await run('resizePages', () => w.selectOption('[name=paper]','A5'));
  const sized = await read();
  assert.equal(sized.getPage(0).getWidth(),595.28);
  assert.equal(sized.getPage(1).getHeight(),419.53);
  await run('exportText', () => w.selectOption('[name=format]','md'));
  assert.match(fs.readFileSync(path.join(TMP,'tools.md'),'utf8'),/## 第 1 頁[\s\S]*Document test/);
  assert.match(fs.readFileSync(path.join(TMP,'tools.md'),'utf8'),/### Overview[\s\S]*- First\r?\n- Second/);
  await run('exportText');
  assert.match(fs.readFileSync(path.join(TMP,'tools.txt'),'utf8'),/Document test/);
  console.log('A5 portrait and landscape, TXT, Markdown');
  await run('grayPages', () => w.fill('[name=range]','1'));
  const gray = await read();
  assert.equal(String(gray.getPage(0).node.Resources().lookup(N('XObject')).lookup(N('GrayPage')).dict.get(N('ColorSpace'))),'/DeviceGray');
  await w.evaluate(() => window.__pdfapp.actions.undo());
  assert.equal((await read()).getPage(0).getWidth(),595.28);
  assert.match(await w.evaluate(async () => (await window.__pdfapp.S.pages[0].page.getTextContent()).items.map(t=>t.str).join('')),/Document test/);
  await run('idCopy', async () => {
    for (const side of ['front','back']) await w.setInputFiles('[name='+side+']',path.join(ROOT,'app','img','logo.png'));
    await w.fill('[name=mark]','僅供測試');
    assert.equal(await w.locator('#modal .file-pick').count(),2); assert.equal(await w.textContent('#modal .file-name'),'logo.png');
    if (process.env.PDFE_SCREEN) {
      await w.waitForTimeout(4400);
      await w.screenshot({path:path.join(process.env.PDFE_SCREEN,'id.png')});
    }
  });
  const id = await read();
  assert.equal(id.getPageCount(),1);
  assert.equal(id.getPage(0).getWidth(),595.28);
  assert.equal(id.getPage(0).node.Resources().lookup(N('XObject')).keys().length,2);
  assert.deepEqual(fs.readFileSync(pdf),original);
  console.log('DeviceGray, undo, A4 ID copy and unchanged original');
} finally { await app.evaluate(({app}) => app.exit(0)).catch(()=>{}); }
