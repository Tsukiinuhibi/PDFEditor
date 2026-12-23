// 取代 / 全部取代 on the page's own text: only the words replaced change. They are written in the font they stood in when it has
// the characters, else in another font, and the rest of the line keeps its font; what follows moves along, a column after a
// wide gap stays where it is. In Chromium (_browser.mjs).
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { openBrowser, ROOT } from './_browser.mjs';
const req = createRequire(path.join(ROOT, 'package.json')), { PDFDocument, StandardFonts, PDFName, PDFArray, PDFDict, degrees } = req('pdf-lib'), N = PDFName.of, fkm = req('@pdf-lib/fontkit');
const pdfjs = await import(path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'));
let bad = 0; const check = (name, ok, got) => { console.log((ok ? '✔' : '✖') + ' ' + name + (ok ? '' : '  → ' + JSON.stringify(got))); if (!ok) bad++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keepfont-')), file = path.join(dir, 'a.pdf');
const d = await PDFDocument.create(), F = {T:await d.embedFont(StandardFonts.TimesRoman), I:await d.embedFont(StandardFonts.TimesRomanItalic), H:await d.embedFont(StandardFonts.HelveticaBold)};
d.registerFontkit(fkm.default || fkm); F.C = await d.embedFont(fs.readFileSync(path.join(ROOT, 'app/fonts/', fs.readdirSync(path.join(ROOT, 'app/fonts')).find(x => /Regular.*\.(otf|ttf)$/i.test(x)))), {subset:true}); F.V = await d.embedFont(fs.readFileSync(path.join(ROOT, 'app/fonts/', fs.readdirSync(path.join(ROOT, 'app/fonts')).find(x => /Regular.*\.(otf|ttf)$/i.test(x)))), {subset:true, features:{vert:true}});
const page = (ops, o = {}) => { const p = d.addPage([500, 400]); const names = Object.fromEntries(Object.entries(F).map(([k, f]) => [k, f.ref])); p.node.set(N('Resources'), d.context.obj({Font:names})); p.node.set(N('Contents'), d.context.register(d.context.stream(ops))); if (o.rotate) p.setRotation(degrees(o.rotate)); return p; };
const hex = (f, t) => F[f].encodeText(t).toString();
page(`BT /T 14 Tf 1 0 0 1 40 340 Tm (Amount AAA due in 30 days) Tj ET BT /T 14 Tf 1 0 0 1 40 300 Tm (Again AAA and AAA here) Tj ET
BT /H 12 Tf 40 260 Td (Total: ) Tj /T 12 Tf (AAA) Tj /I 12 Tf ( dollars) Tj ET
BT /T 12 Tf 0.5 Tc 2 Tw 40 220 Td [(K) 80 (ern ) -40 (A) 10 (A) 20 (A) (  spaced text)] TJ 0 Tc 0 Tw ET
BT /T 12 Tf 16 TL 40 190 Td (first line) Tj (next AAA line) ' ET
BT /T 12 Tf 1 0 0 1 40 140 Tm (Item AAA) Tj ET BT /T 12 Tf 1 0 0 1 108 140 Tm (Column) Tj ET
BT /T 12 Tf 1 0 0 1 40 110 Tm (Gone BBB too) Tj ET BT /H 12 Tf 1 0 0 1 40 80 Tm (Split CC) Tj /T 12 Tf (CC over) Tj ET`);
page(`BT /C 16 Tf 1 0 0 1 40 340 Tm ${hex('C', '甲方應付新臺幣壹仟元整。')} Tj ET BT /C 16 Tf 1 0 0 1 40 300 Tm ${hex('C', '乙方同意，丙方見證。')} Tj ET`);
page(`BT /T 14 Tf 0 1 -1 0 100 60 Tm (Turned AAA text) Tj ET BT /T -14 Tf -1 0 0 -1 200 200 Tm (Flipped AAA text) Tj ET`);
page('BT /T 14 Tf 1 0 0 1 60 200 Tm (Rotated AAA page) Tj ET', {rotate:90});
page(`BT /V 16 Tf 1 0 0 1 300 340 Tm ${hex('V', '直書甲乙文字')} Tj ET`);
page(`BT 1 0 0 rg 1 Tc /I 14 Tf 40 340 Td 18 TL (Slanted AAA words) Tj ( tail) Tj T* (after it) Tj ET BT 0 Tc 80 Tz /T 14 Tf 0 0 1 rg 1 0 0 1 40 280 Tm (Narrow AAA words) Tj ET
q 2 Tr .5 w 0 .5 0 rg 0 .5 0 RG BT 100 Tz /T 14 Tf 1 0 0 1 40 240 Tm (Heavy AAA words) Tj ET Q`);
await d.save(); { const D = d.context.lookup(F.V.ref); D.set(N('Encoding'), N('Identity-V')); }
fs.writeFileSync(file, await d.save());
// a page as a reader has it: each piece {t, font, x, y, w}
async function read(bytes, k){
  const D = await pdfjs.getDocument({data:new Uint8Array(bytes), verbosity:0}).promise, p = await D.getPage(k), tc = await p.getTextContent(); await p.getOperatorList();
  const out = tc.items.filter(t => t.str.trim()).map(t => ({t:t.str, font:p.commonObjs.get(t.fontName).name.replace(/^[A-Z]{6}\+/, '').replace(/-\d+$/, ''), x:+t.transform[4].toFixed(2), y:+t.transform[5].toFixed(2), w:+t.width.toFixed(2), sk:+(t.transform[2] / t.transform[3]).toFixed(2), h:+t.height.toFixed(2)})); await D.destroy(); return out;
}
const row = (l, y) => l.filter(t => Math.abs(t.y - y) < 1).sort((a, b) => a.x - b.x), text = l => l.map((t, k) => (k && Math.abs(t.y - l[k - 1].y) < 1 && t.x - l[k - 1].x - l[k - 1].w > t.h * .15 ? ' ' : '') + t.t).join('').replace(/\s+/g, ' ').trim(), fonts = l => [...new Set(l.map(t => t.font))].sort().join();
const o = await openBrowser(['C:\\docs\\a.pdf'], {pdf:file}); if (!o) process.exit(0);
const pg = o.page, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms); pg.setDefaultTimeout(9000);
await Ev(() => { window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); }); await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0); await W(800);
const bytes = async () => Buffer.from(await Ev(() => { const b = window.__pdfapp.S.bytes; let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }), 'base64');
await pg.keyboard.press('Control+f'); await W(200); await pg.click('[data-fa="rep"]');
const rep = async (q, r) => { await pg.fill('#findQ', q); await pg.waitForFunction(q => window.__pdfapp.find().q === q && window.__pdfapp.find().n > 0, q); await W(350); await pg.fill('#findR', r); const v = await Ev(() => window.__pdfapp.S.version); await pg.click('[data-fa="all"]'); await pg.waitForFunction(v => window.__pdfapp.S.version !== v, v); await W(400); return bytes(); };
const fontCount = async k => (await PDFDocument.load(await bytes())).getPage(k - 1).node.Resources().lookup(N('Font'), PDFDict).keys().length;
const undo = async () => { const v = await Ev(() => window.__pdfapp.S.version); await Ev(() => { window.__pdfapp.actions.undo(); }); await pg.waitForFunction(v => window.__pdfapp.S.version !== v, v); await W(300); };
const b0 = await bytes(), P = []; for (let k = 1; k <= 6; k++) P[k] = await read(b0, k);
const near = (a, b, e = .06) => Math.abs(a - b) < e, wd = (f, t, s) => [...t].reduce((n, c) => n + F[f].widthOfTextAtSize(c, s), 0);   // (no kerning, as the page has it)

// ---- the same width: nothing else moves; the font stays ----
{ const b = await rep('AAA', 'KKK'), l = await read(b, 1), names = Object.keys(await (async () => { const D = await PDFDocument.load(b); return Object.fromEntries(D.getPage(0).node.Resources().lookup(N('Font'), PDFDict).entries().map(([k]) => [String(k), 1])); })());
  check('全部取代：每一行都換好了', ['Amount KKK due in 30 days', 'Again KKK and KKK here', 'Total: KKK dollars', 'Kern KKK spaced text'].every((t, n) => text(row(l, [340, 300, 260, 220][n])) === t) && text(row(l, 174)) === 'next KKK line', l.map(t => t.t));
  check('整行都還是原本的字型，頁面沒有多出別的字型', fonts(l) === fonts(P[1]) && names.sort().join() === '/C,/H,/I,/T,/V', [fonts(l), names]);
  check('字型不同的幾段各自保持原樣（粗體、斜體都在）', row(l, 260).map(t => t.font).join() === 'Helvetica-Bold,Times-Roman,Times-Italic', row(l, 260));
  check('一樣寬的字：取代後其他字完全沒有移動', (() => { const a = row(P[1], 260), c = row(l, 260); return near(a[0].x, c[0].x) && near(c[2].x - a[2].x, wd('T', 'KKK', 12) - wd('T', 'AAA', 12)); })(), [row(P[1], 260), row(l, 260)]);
  check('轉向、上下顛倒寫的文字也只換那幾個字', text(await read(b, 3)) === 'Turned KKK textFlipped KKK text' && fonts(await read(b, 3)) === 'Times-Roman', await read(b, 3));
  check('頁面有旋轉也一樣', text(await read(b, 4)) === 'Rotated KKK page' && fonts(await read(b, 4)) === 'Times-Roman', await read(b, 4));
  await undo(); check('復原一次就完全回來', (await bytes()).equals(b0), 0); }
// ---- longer, shorter, nothing ----
{ const l = await read(await rep('AAA', '1,234,567'), 1), a = row(l, 340), t = a.at(-1), c = row(l, 260), k = row(l, 140);
  check('換成比較長的字：後面的字跟著往後移，不會疊在一起', text(a) === 'Amount 1,234,567 due in 30 days' && near(t.x + t.w, 40 + wd('T', 'Amount 1,234,567 due in 30 days', 14), .3) && near(c[2].x, c[1].x + c[1].w + wd('I', ' ', 12), .1), [a, c]);
  check('後面的欄位隔得不夠開：讓出位置，不會疊到', text(k) === 'Item 1,234,567 Column' && k.at(-1).x + k.at(-1).w - wd('T', 'Column', 12) > 40 + wd('T', 'Item 1,234,567', 12) + 2, k);
  check('有調整字距的文字，後面的字也跟著移', text(row(l, 220)) === 'Kern 1,234,567 spaced text' && fonts(row(l, 220)) === 'Times-Roman', row(l, 220)); await undo(); }
{ const k = row(await read(await rep('AAA', '12,345'), 1), 140); check('同一行後面隔很開的欄位留在原位', text(k) === 'Item 12,345 Column' && near(k.at(-1).x, 108), k); await undo(); }
{ const l = await read(await rep('BBB ', ''), 1); check('換成空白：那幾個字拿掉，後面補上來，字型不變', text(row(l, 110)) === 'Gone too' && fonts(row(l, 110)) === 'Times-Roman' && near(row(l, 110).at(-1).x + row(l, 110).at(-1).w, 40 + wd('T', 'Gone too', 12), .3), row(l, 110)); await undo(); }
{ const l = await read(await rep('CCCC', 'ok'), 1); check('要換的字跨兩種字型：用開頭那一段的字型，其他照舊', text(row(l, 80)) === 'Split ok over' && row(l, 80).map(t => t.font).join() === 'Helvetica-Bold,Times-Roman', row(l, 80)); await undo(); }
// ---- a font that holds only some characters ----
const zh = P[2][0].font;
{ const l = await read(await rep('壹仟', '丙乙'), 2); check('中文：嵌入的字型裡有的字，用原本的字型寫', text(row(l, 340)) === '甲方應付新臺幣丙乙元整。' && row(l, 340).length === 1 && fonts(l) === zh && (await fontCount(2)) === 5, l); await undo(); }
{ const b = await rep('壹仟', '貳萬'), l = await read(b, 2), a = row(l, 340), old = a.filter(t => /甲方|元整/.test(t.t));
  check('中文：原本的字型裡沒有的字，只有那幾個字換字型', text(a) === '甲方應付新臺幣貳萬元整。' && a.length === 3 && a[1].t === '貳萬' && old.length === 2 && near(old[0].x, 40) && near(old[1].x, 40 + 16 * 9), a);
  check('換上的字和原本的字一樣大、在同一條線上，沒有疊到別的字', near(a[1].h, 16, .1) && near(a[1].y, a[0].y, .1) && near(a[1].x, 40 + 16 * 7, .2) && near(a[1].x + a[1].w, a[2].x, .2), a);
  // and once more on the same line: the line is part original, part new
  const m = row(await read(await rep('新臺幣', '甲乙丙丙'), 2), 340); check('同一行再取代一次：還是只動那幾個字', text(m) === '甲方應付甲乙丙丙貳萬元整。' && m.find(t => /貳萬/.test(t.t)) && near(m.at(-1).x + m.at(-1).w, 40 + 16 * 13, .5), m); await undo(); await undo(); }
{ const b = await rep('甲乙', '書直'), l = await read(b, 5); check('直書：用原本的字型就地換', l.map(t => t.t).join('') === '直書書直文字' && fonts(l) === fonts(P[5]), l); await undo(); }
// ---- a font without the characters, in text with a look of its own: leaning, spaced, narrow, drawn bold, coloured ----
{ const b = await rep('AAA', '中文字'), l = await read(b, 6), a = row(l, 340), n = row(l, 280), v = row(l, 240), end = t => t.x + t.w;
  check('斜體字裡換上原字型沒有的字：新的字也是斜的，前後的字型不變，後面接得上', text(a) === 'Slanted 中文字 words tail' && a.find(t => t.t.includes('中文字')).sk > .2 && a.filter(t => !t.t.includes('中文字')).every(t => t.font === 'Times-Italic' && t.sk === 0) && a.every((t, k) => !k || t.x >= end(a[k - 1]) - 1.1), a);
  check('下一行沒有跟著移動或變斜', JSON.stringify(row(l, 322)) === JSON.stringify(row(P[6], 322)), [row(P[6], 322), row(l, 322)]);
  check('壓窄的字、外框加粗的字：新的字一樣窄、位置接得上', text(n) === 'Narrow 中文字 words' && near(n.find(t => t.t.includes('中文字')).w, 14 * 3 * .8, 3.5) && text(v) === 'Heavy 中文字 words', [n, v]);
  const c = await PDFDocument.load(b), D = await pdfjs.getDocument({data:new Uint8Array(b), verbosity:0}).promise, L = await (await D.getPage(6)).getOperatorList(), O = pdfjs.OPS; let col = '', tr = 0; const seen = [], st = [];
  L.fnArray.forEach((f, k) => { const g = L.argsArray[k]; if (f === O.save) st.push([col, tr]); if (f === O.restore) [col, tr] = st.pop(); if (f === O.setFillRGBColor) col = [...g].join(); if (f === O.setTextRenderingMode) tr = g[0]; if (f === O.showText && g[0].some(x => x && x.unicode === '中')) seen.push([col, tr]); }); await D.destroy();
  check('新的字沿用原本的顏色和粗細', seen.length === 3 && new Set(seen.map(x => x[0])).size === 3 && seen[2][1] === 2 && seen[0][1] === 0, seen); await undo(); }
await o.browser.close(); fs.rmSync(dir, {recursive:true, force:true}); console.log(bad ? `\n${bad} 項沒過` : '\n全部通過'); process.exit(bad ? 1 : 0);
