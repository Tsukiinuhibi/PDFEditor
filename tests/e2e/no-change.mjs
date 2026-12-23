// 修改連結 and 文件屬性 confirmed as they are: not a change (no undo step, the tab not marked, the file the same); only the look
// of a link changed: where it goes stays exactly as it was. In Chromium (_browser.mjs).
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { openBrowser, ROOT } from './_browser.mjs';
const { PDFDocument, StandardFonts, PDFName, PDFString, PDFHexString } = createRequire(path.join(ROOT, 'package.json'))('pdf-lib');
let bad = 0; const check = (name, ok, got) => { console.log((ok ? '✔' : '✖') + ' ' + name + (ok ? '' : '  → ' + JSON.stringify(got))); if (!ok) bad++; };
const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nochange-')), 'a.pdf'), d = await PDFDocument.create(), H = await d.embedFont(StandardFonts.Helvetica), p = [d.addPage([400, 500]), d.addPage([400, 500])];
p[0].drawText('web', {x:40, y:400, size:20, font:H}); p[0].drawText('page', {x:40, y:340, size:20, font:H}); p[0].drawText('mail', {x:40, y:280, size:20, font:H});
const an = o => d.context.register(d.context.obj({Type:'Annot', Subtype:'Link', F:4, Border:[0, 0, 0], ...o}));
p[0].node.set(PDFName.of('Annots'), d.context.obj([an({Rect:[40, 395, 120, 420], A:{S:'URI', URI:PDFString.of('https://example.com/a')}}), an({Rect:[40, 335, 120, 360], Dest:[p[1].ref, 'XYZ', 0, 321, 0]}), an({Rect:[40, 275, 120, 300], A:{S:'URI', URI:PDFString.of('mailto:a@example.com')}})]));
d.setTitle('標題\n第二行'); d.setAuthor(' 作者 '); fs.writeFileSync(f, await d.save());
const o = await openBrowser(['C:\\docs\\a.pdf'], {pdf:f}); if (!o) process.exit(0);
const pg = o.page, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms); pg.setDefaultTimeout(8000);
await Ev(() => { window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); }); await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0); await W(800);
const st = () => Ev(() => ({v:window.__pdfapp.S.version, undo:window.__pdfapp.S.undo.length, dirty:!!window.__pdfapp.S.dirty}));
const dests = () => Ev(async () => { const doc = await PDFLib.PDFDocument.load(window.__pdfapp.S.bytes); return doc.getPage(0).node.Annots().asArray().map(r => { const a = doc.context.lookup(r), D = a.get(PDFLib.PDFName.of('Dest')); return String(D ? D : a.get(PDFLib.PDFName.of('A'))).replace(/\s+/g, ' '); }); });
const link = async y => { await Ev(() => window.__pdfapp.setTool('link')); await W(400); const q = await Ev(y => { const a = window.__pdfapp, r = a.S.els[0].getBoundingClientRect(); return [r.left + 70 * a.S.scale, r.top + (500 - y) * a.S.scale]; }, y); await pg.mouse.click(...q); await pg.waitForSelector('#lkGo'); await W(150); };
const s0 = await st(), d0 = await dests();
for (const [y, name] of [[407, '網址'], [347, '頁面'], [287, '電子郵件']]) { await link(y); await pg.click('#lkGo'); await W(700); const s = await st(); check(`修改連結（${name}）沒改就按儲存：不算修改`, JSON.stringify(s) === JSON.stringify(s0) && !(await pg.isVisible('#mask.show')), s); }
await Ev(() => { window.__pdfapp.actions.properties(); }); await pg.waitForSelector('#modal [name=Title]'); await W(200); await pg.click('#modal .mf .pri'); await W(700);
check('文件屬性沒改就按套用：不算修改', JSON.stringify(await st()) === JSON.stringify(s0), await st());
await link(347); await pg.selectOption('#lkLook', 'blue'); await pg.click('#lkGo'); await W(900);
check('只改連結的外觀：連到的位置完全不變', (await st()).undo === s0.undo + 1 && (await dests()).join('|') === d0.join('|'), [d0, await dests()]);
await link(347); await pg.fill('#lkPage', '1'); await pg.click('#lkGo'); await W(900);
check('改了頁碼：連結真的改掉', (await st()).undo === s0.undo + 2 && (await dests())[1] !== d0[1], await dests());
await Ev(() => { window.__pdfapp.actions.properties(); }); await pg.waitForSelector('#modal [name=Title]'); await pg.fill('#modal [name=Author]', '新作者'); await pg.click('#modal .mf .pri'); await W(900);
check('改了作者：真的寫進去', (await st()).undo === s0.undo + 3 && await Ev(async () => (await PDFLib.PDFDocument.load(window.__pdfapp.S.bytes)).getAuthor()) === '新作者', await st());
await o.browser.close(); fs.rmSync(path.dirname(f), {recursive:true, force:true}); console.log(bad ? `\n${bad} 項沒過` : '\n全部通過'); process.exit(bad ? 1 : 0);
