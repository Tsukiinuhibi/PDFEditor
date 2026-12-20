import { fontRoot, useFixtureFonts } from './_fonts.mjs';
// 修改原文選系統字型: the font catalogue knows each font's embedding rights and vertical data, system fonts (single
// files, collections, bold faces, CFF) embed cleanly, and edited page text is written in the chosen font.
import { launch, launchPath, TMP, ROOT } from './_env.mjs';
import { buildRotatedFixture } from './_rotated_fixture.mjs';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';

const FIX = path.join(ROOT, 'tests', 'e2e', 'fixtures');
const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts } = require('pdf-lib');
const fontkitNode = require('@pdf-lib/fontkit');
const b64Of = f => fs.readFileSync(f).toString('base64');
// a font file with another licence (OS/2 fsType), its table checksum fixed, as base64
const withFsType = (file, v) => { const b = Buffer.from(fs.readFileSync(file)), n = b.readUInt16BE(4);
  for (let k = 0; k < n; k++) { const o = 12 + 16 * k; if (b.toString('latin1', o, o + 4) !== 'OS/2') continue;
    const off = b.readUInt32BE(o + 8), len = b.readUInt32BE(o + 12); b.writeUInt16BE(v, off + 8);
    let sum = 0; for (let p = 0; p < len; p += 4) sum = (sum + ((((b[off + p] || 0) << 24) >>> 0) + ((p + 1 < len ? b[off + p + 1] : 0) << 16) + ((p + 2 < len ? b[off + p + 2] : 0) << 8) + (p + 3 < len ? b[off + p + 3] : 0))) >>> 0;
    b.writeUInt32BE(sum, o + 4); }
  return b.toString('base64'); };
const INTER = fontRoot + '/opentype/inter/Inter-Regular.otf';
// (in the page) the first family of a CSS font-family list
const FIRST_FAMILY = `window.firstFamilyOf = s => { s = String(s).trim(); if (s[0] === '"') return s.slice(1, s.indexOf('"', 1)); return s.split(',')[0].trim(); };`;
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const open = async (name, file = null) => {
  const { app } = file ? await launchPath(file) : await launch(name);
  const win = await app.firstWindow(); await useFixtureFonts(win); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
  await win.waitForTimeout(3000);
  return { app, win, A:win.evaluate.bind(win) };
};

// ---- part 1: the catalogue knows embedding rights, vertical data, size and faces ---------------------
let { app, win, A } = await open('rf1.pdf');
await A(() => window.__pdfapp.fontReady());
const an = (family, file) => A(a => window.__pdfapp.fontAnalyse(a), {family, ps:'', b64:b64Of(file)});
const DV = fontRoot + '/truetype/dejavu/DejaVuSerif.ttf';
let r = await an('DejaVu Serif', DV);
check('ok font', !!r && r.embed === 'ok' && r.vert === false, r);
check('bytes counted', !!r && r.bytes === fs.statSync(DV).size, r && r.bytes);
r = await an('PDFE NoSubset Test', path.join(FIX, 'nosubset-test.ttf'));
check('no-subsetting font', !!r && r.embed === 'full', r);
r = await an('PDFE Restricted Test', path.join(FIX, 'restricted-test.ttf'));
check('restricted font', !!r && r.embed === 'no', r);
// (v1.0.52) several licence bits, as old fonts have them: the least restrictive counts (OpenType) — 0x0006 is 預覽與列印
r = await A(a => window.__pdfapp.fontAnalyse(a), {family:'PDFE PreviewPrint Test', ps:'', b64:withFsType(path.join(FIX, 'restricted-test.ttf'), 0x0006)});
check('licence bits 0x0006: the least restrictive (preview & print) counts', !!r && r.embed === 'ok', r);
// (v1.0.52) the face embedded is the one the editor draws (normal width first; no Regular: the weight nearest 400, as
// CSS picks it); bold: never a condensed or narrow face (no other bold face: the regular one, drawn bold)
const fc = (styles, bold) => A(([s, b]) => window.__pdfapp.faceChoice(s, b), [styles, bold]);
const fcs = [await fc(['Light', 'Medium', 'Bold Condensed', 'Light Italic'], false), await fc(['Condensed Light', 'Light', 'Black'], false),
  await fc(['Regular', 'Bold Condensed'], true), await fc(['Regular', 'Bold Narrow', 'Bold'], true), await fc(['Book', 'Bold', 'Oblique'], false)];
check('face choice: no Regular → the normal-width face nearest 400; bold → not a condensed or narrow face', JSON.stringify(fcs) === JSON.stringify([{style:'Medium', synthetic:false},
  {style:'Light', synthetic:false}, {style:'Regular', synthetic:true}, {style:'Bold', synthetic:false}, {style:'Book', synthetic:false}]), fcs);
r = await an('PDFE Vert Test', path.join(FIX, 'vert-test.ttf'));
check('vertical data', !!r && r.vert === true, r);
r = await an('WenQuanYi Zen Hei', fontRoot + '/truetype/wqy/wqy-zenhei.ttc');
check('vmtx without vert is not enough', !!r && r.vert === false, r);
const dv = (await A(() => window.__pdfapp.fontCat())).fams.find(f => f.family === 'DejaVu Serif');
check('faces listed', !!dv && Array.isArray(dv.faces) && dv.faces.some(x => /bold/i.test(x.style)) && dv.faces.some(x => /^(book|regular)$/i.test(x.style)), dv && dv.faces);
check('cache v3', await A(() => !!localStorage.getItem('pdfeditor.fontcat.v3')));
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Vert Test', b64}), b64Of(path.join(FIX, 'vert-test.ttf')));
const vt = (await A(() => window.__pdfapp.fontCat())).fams.find(f => f.family === 'PDFE Vert Test');
check('test font listed', !!vt && vt.vert === true && vt.embed === 'ok', vt);
check('test font usable in the page', await A(() => document.fonts.check('16px "PDFE Vert Test"', '直')));

// ---- part 2: system fonts embed cleanly ----------------------------------------------------------------
// embedCheck: embed the font in a new PDF with only these characters, then read the subset back (TrueType: every glyph's
// outline; any font: pdf.js extracts the text and draws ink)
const ec = a => A(a => window.__pdfapp.embedCheck(a), a);
let e = await ec({family:'WenQuanYi Zen Hei', bold:false, text:'文泉驛正黑測試'});
check('.ttc face embeds', !!e && e.broken === 0 && e.empty === 0 && e.glyphs >= 7 && /WenQuanYi/.test(e.baseFont) && e.text === '文泉驛正黑測試', e);
e = await ec({family:'DejaVu Serif', bold:true, text:'Bold Serif'});
check('bold face used', !!e && /DejaVuSerif-Bold/.test(e.baseFont) && e.broken === 0 && e.text === 'Bold Serif', e);
e = await ec({family:'DejaVu Serif', bold:false, text:'Plain'});
check('regular face for plain text', !!e && /^DejaVuSerif(-\d+)?$/.test(e.baseFont), e);
e = await ec({family:'Inter', bold:false, text:'Inter CFF'});
check('CFF (.otf) embeds', !!e && e.cff === true && e.text === 'Inter CFF' && e.ink > 100, e);
e = await ec({b64:b64Of(path.join(FIX, 'oddglyph-test.ttf')), text:'奇數長度測試ABCDEFGH'});
check('odd-length glyphs survive subsetting', !!e && e.broken === 0 && e.empty === 0 && e.glyphs >= 14, e);
const syn = await A(() => window.__pdfapp.fontBytesInfo('WenQuanYi Zen Hei', true));
check('no bold face: synthetic bold', !!syn && syn.synthetic === true, syn);

// ---- part 3: edited page text is written in each run's own font ------------------------------------
await win.click('[data-view="single"]'); await win.waitForTimeout(500);
await win.click('[data-tool="textbox"]'); await win.waitForTimeout(400);
const fmt = (k, v) => A(([k, v]) => window.__pdfapp.applyTextFormat(k, v), [k, v]);
const commit = async (ms = 3000) => { await win.keyboard.press('Escape'); await win.waitForTimeout(ms); };
// screen point on the first piece of page text containing `str` (scrolled into view)
const at = str => A(async str => { const app = window.__pdfapp, pg = app.S.pages[0], tc = await pg.page.getTextContent(), it = tc.items.find(i => i.str.includes(str)); if (!it) return null;
  const vw = document.querySelector('#viewer'), vr = vw.getBoundingClientRect();
  // half an em into the first character, whichever way the text runs (as rotated-text.mjs does)
  const [a, b, c, d, e, f] = it.transform, fs = Math.hypot(c, d), ux = [a / fs, b / fs], uy = [c / fs, d / fs];
  const k = it.dir === 'ttb' ? [-uy[0] * fs * .5, -uy[1] * fs * .5] : [ux[0] * Math.min(it.width / 2, 40) + uy[0] * fs * .3, ux[1] * Math.min(it.width / 2, 40) + uy[1] * fs * .3];
  const [x, y] = pg.vp1.convertToViewportPoint(e + k[0], f + k[1]);
  let r = app.S.els[0].getBoundingClientRect(); vw.scrollTop += r.top + y * app.S.scale - (vr.top + vr.height / 2); r = app.S.els[0].getBoundingClientRect();
  return {x:r.left + x * app.S.scale, y:r.top + y * app.S.scale}; }, str);
const clickText = async str => { const p = await at(str); if (!p) { console.log('   (no text "' + str + '")'); return false; } await win.waitForTimeout(250); await win.mouse.click(p.x, p.y); await win.waitForTimeout(900); return true; };
const extract = async name => { const b = await A(() => Array.from(window.__pdfapp.S.bytes)); const f = path.join(TMP, name); fs.writeFileSync(f, Buffer.from(b));
  return execFileSync('pdftotext', ['-f', '1', '-l', '1', f, '-']).toString().replace(/\s+/g, ' '); };
const pageFonts = () => A(async () => { const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes, {ignoreEncryption:true}), F = d.getPage(0).node.Resources().lookup(P.PDFName.of('Font'));
  return F ? F.keys().map(k => String(F.lookup(k).get(P.PDFName.of('BaseFont'))).replace(/^\//, '')) : []; });
// the blocks this app wrote on page 1: their text and the fonts (BaseFont) they use
const blockFonts = () => A(async () => {
  const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes, {ignoreEncryption:true}), res = d.getPage(0).node.Resources();
  const props = res.lookup(P.PDFName.of('Properties')), F = res.lookup(P.PDFName.of('Font')), out = [];
  if (!props) return out;
  props.keys().forEach(k => { const b = props.lookup(k); if (!(b instanceof P.PDFDict)) return;
    const rt = b.lookupMaybe(P.PDFName.of('PDFE_RT'), P.PDFHexString, P.PDFString), arr = b.lookupMaybe(P.PDFName.of('PDFE_Fonts'), P.PDFArray); if (!rt) return;
    const names = arr ? arr.asArray().map(n => n.toString().slice(1)) : [];
    out.push({text:JSON.parse(rt.decodeText()).lines.flat().map(r => r.text).join(''),
      fonts:names.filter(n => F && F.has(P.PDFName.of(n))).map(n => String(F.lookup(P.PDFName.of(n)).get(P.PDFName.of('BaseFont'))).replace(/^\//, '').replace(/^[A-Z]{6}\+/, '').replace(/-\d+$/, ''))}); });
  return out; });
const blockOf = async txt => (await blockFonts()).find(b => b.text.includes(txt));
// every glyph of every embedded TrueType font still has its outline (spaces aside)
const glyphCheck = () => A(async () => {
  const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes), out = [];
  d.context.enumerateIndirectObjects().forEach(([, o]) => {
    if (!(o instanceof P.PDFDict) || String(o.get(P.PDFName.of('Type'))) !== '/FontDescriptor') return;
    const ff = o.lookup(P.PDFName.of('FontFile2')); if (!ff) return;
    const f = fontkit.create(P.decodePDFRawStream(ff).decode()); let bad = 0, empty = 0;
    for (let g = 1; g < f.numGlyphs; g++) { try { if (!f.getGlyph(g).path.commands.length) empty++; } catch (_) { bad++; } }
    out.push({font:String(o.get(P.PDFName.of('FontName'))), glyphs:f.numGlyphs - 1, broken:bad, empty});
  });
  return out; });
const editorWidth = () => A(() => { const r = document.createRange(), e = document.querySelector('.tbed'); r.selectNodeContents(e.firstChild); return r.getBoundingClientRect().width / window.__pdfapp.S.scale; });
const contents = () => A(async () => { const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes), pg = d.getPage(0), c = pg.node.Contents();
  const parts = c instanceof P.PDFArray ? c.asArray().map(x => d.context.lookup(x)) : [c];
  return parts.map(s => new TextDecoder('latin1').decode(s instanceof P.PDFRawStream ? P.decodePDFRawStream(s).decode() : s.getContents())).join('\n'); });

// DejaVu Serif on the bold title
check('(page text editor)', await clickText('Sample Report') && await A(() => !!document.querySelector('.tbed.real')));
await win.keyboard.press('Control+a'); await fmt('font', 'DejaVu Serif'); await win.keyboard.press('End'); await win.keyboard.type(' Serif');
const edW = await editorWidth();
await commit();
check('text readable by other programs', /Sample Report Serif/.test(await extract('rf-a.pdf')));
let bk = await blockOf('Sample Report Serif');
check('bold title uses the DejaVu Serif Bold face', !!bk && bk.fonts.includes('DejaVuSerif-Bold'), bk);
let gc = await glyphCheck();
check('every embedded glyph intact', gc.length > 0 && gc.every(g => g.broken === 0), gc);
const itW = await A(async () => { const tc = await window.__pdfapp.S.pages[0].page.getTextContent(); const it = tc.items.find(i => /Serif/.test(i.str)); return it ? it.width : null; });
check('width on the page = width in the editor (±1 pt)', itW !== null && Math.abs(itW - edW) <= 1, [itW, +edW.toFixed(2)]);
// editing it again brings the font back; edits do not pile up fonts; undo
await clickText('Sample Report Serif');
check('re-edit keeps the font', /DejaVu Serif/.test(await A(() => (window.__pdfapp.TBE() || {}).html || '')));
const nf0 = (await pageFonts()).length;
await win.keyboard.press('End'); await win.keyboard.type('!'); await commit();
await clickText('Sample Report Serif'); await win.keyboard.press('End'); await win.keyboard.type('?'); await commit();
await clickText('Sample Report Serif'); await win.keyboard.press('End'); await win.keyboard.type('#'); await commit();
const nf1 = (await pageFonts()).length;
check('editing the same block again does not pile up fonts', nf1 === nf0, [nf0, nf1]);
await win.click('#bUndo'); await win.waitForTimeout(3000);
const afterUndo = await extract('rf-b.pdf');
check('undo', /Serif!\?/.test(afterUndo) && !/Serif!\?#/.test(afterUndo), afterUndo.slice(0, 60));
// no bold face (文泉驛): drawn bold with 2 Tr
check('(subtitle editor)', await clickText('A test document'));
await win.keyboard.press('Control+a'); await win.keyboard.type('文泉粗體'); await win.keyboard.press('Control+a'); await fmt('font', 'WenQuanYi Zen Hei'); await fmt('bold', true);
await commit();
bk = await blockOf('文泉粗體');
check('文泉驛 embedded for the bold text', !!bk && bk.fonts.some(f => /WenQuanYi/.test(f)), bk);
check('fake bold: 2 Tr with a stroke', /\b2 Tr\b/.test(await contents()) && /\bw\b/.test(await contents()));
// several fonts in one block: each (font, weight) once
await clickText('文泉粗體');
await win.keyboard.press('Control+a'); await win.keyboard.type('AAA BBB 文泉 DDD'); await win.keyboard.press('Control+a'); await fmt('font', ''); await fmt('bold', false);
await win.keyboard.press('Home'); for (let k = 0; k < 3; k++) await win.keyboard.press('Shift+ArrowRight'); await fmt('font', 'DejaVu Serif');
await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowRight'); for (let k = 0; k < 3; k++) await win.keyboard.press('Shift+ArrowRight'); await fmt('font', 'DejaVu Serif'); await fmt('bold', true);
await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowRight'); for (let k = 0; k < 2; k++) await win.keyboard.press('Shift+ArrowRight'); await fmt('font', 'WenQuanYi Zen Hei');
await commit();
bk = await blockOf('AAA BBB');
const fams = bk ? bk.fonts : [];
check('one font resource per (font, weight)', fams.length === new Set(fams).size && ['DejaVuSerif', 'DejaVuSerif-Bold'].every(f => fams.includes(f)) && fams.some(f => /WenQuanYi/.test(f)) && fams.some(f => /Noto/.test(f)), fams);
// delete all the DejaVu Serif text: no DejaVu Serif left in the block
await clickText('AAA');   // (each font is a piece of its own on the page)
await win.keyboard.press('Home'); for (let k = 0; k < 8; k++) await win.keyboard.press('Shift+ArrowRight'); await win.keyboard.press('Delete');
await commit();
bk = await blockOf('文泉 DDD');
check('a font whose text is gone is not embedded', !!bk && !bk.fonts.some(f => /DejaVu/.test(f)), bk);
// a font whose file cannot be read: a message, and the text in 思源黑體
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Gone Test', b64}), b64Of(path.join(FIX, 'vert-test.ttf')));
await clickText('DDD');
await win.keyboard.press('Control+a'); await win.keyboard.type('Gone font'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE Gone Test');
await A(() => window.__pdfapp.breakTestFont('PDFE Gone Test'));
await win.keyboard.press('Escape'); await win.waitForTimeout(400);
const toasts = await A(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | '));
await win.waitForTimeout(2600);
check('unreadable font: message', /讀不到字型.+，這段文字改用思源黑體/.test(toasts), toasts);
bk = await blockOf('Gone font');
check('unreadable font: written in 思源黑體', !!bk && bk.fonts.length > 0 && bk.fonts.every(f => /Noto/.test(f)), bk);
// a subset that comes out broken is replaced by the whole font
await A(() => window.__pdfapp.fontkitPatch(false));
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Odd Test', b64}), b64Of(path.join(FIX, 'oddglyph-test.ttf')));
await clickText('Gone font');
await win.keyboard.press('Control+a'); await win.keyboard.type('奇數長度測試'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE Odd Test');
await commit();
await A(() => window.__pdfapp.fontkitPatch(true));
gc = await glyphCheck();
const odd = gc.find(g => /PDFEOddTest/.test(g.font));
check('broken subset: the whole font is embedded instead', !!odd && odd.glyphs >= 14 && odd.broken === 0 && odd.empty === 0, odd);
// (v1.0.52) an emptied editor that takes a font: the text is written where the editor showed it, as when the same
// block is edited without emptying (the editor's own font stays 思源黑體, as at the commit). (Measured against the
// block itself: editor and page differ by up to ~1 pt at some sizes either way, from Chrome's rounding of font metrics)
const edBaseline = () => A(() => { const e = document.querySelector('.tbed'), s = window.__pdfapp.S.scale, p = window.__pdfapp.S.els[0].getBoundingClientRect(); if (!e) return null;
  const line = e.firstElementChild && e.firstElementChild.tagName === 'DIV' ? e.firstElementChild : e, mk = document.createElement('span');
  mk.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; line.insertBefore(mk, line.firstChild);
  const y = (mk.getBoundingClientRect().top - p.top) / s; mk.remove(); return y; });
const pageBaseline = str => A(async str => { const pg = window.__pdfapp.S.pages[0], tc = await pg.page.getTextContent(), it = tc.items.find(t => t.str.includes(str)); return it ? pg.vp1.convertToViewportPoint(it.transform[4], it.transform[5])[1] : null; }, str);
await clickText('奇數長度測試'); const ed0 = await edBaseline(), pg0 = await pageBaseline('奇數長度');
// (v1.0.53) the block is written on the baseline the editor shows (this one is 13 px: Chrome floors the upper half of
// the line spacing, which used to put the written text ~1 pt lower)
check('page text: written on the baseline the editor shows (±0.3 pt, 13 px text)', ed0 != null && pg0 != null && Math.abs(pg0 - ed0) <= .3, {ed0, pg0});
await win.keyboard.press('Control+a'); await win.keyboard.press('Delete'); await win.waitForTimeout(200);
await fmt('font', 'DejaVu Serif'); await win.keyboard.type('Drift line'); await win.waitForTimeout(300);
const ed1 = await edBaseline();
await commit();
const pg1 = await pageBaseline('Drift');
bk = await blockOf('Drift line');
const dd = [ed0, pg0, ed1, pg1].every(v => v != null) ? (pg1 - ed1) - (pg0 - ed0) : NaN;
check('an emptied editor that takes a font: the text is written where the editor showed it (±0.3 pt, against the block as it was)', Math.abs(dd) <= .3 && !!bk && bk.fonts.includes('DejaVuSerif'), {dd, ed0, pg0, ed1, pg1, bk});
// (v1.0.53) an emptied editor, two fonts picked before typing: the run just started takes the second (no run in a run)
await clickText('Drift line'); await win.keyboard.press('Control+a'); await win.keyboard.press('Delete'); await win.waitForTimeout(200);
await fmt('font', 'DejaVu Serif'); await fmt('font', 'DejaVu Sans'); await win.keyboard.type('Nest one'); await win.waitForTimeout(200);
const nest = await A(() => { const e = document.querySelector('.tbed'); return e ? {spans:e.querySelectorAll('span[style*="font-family"]').length, inner:e.querySelectorAll('span span').length} : null; });
await commit();
bk = await blockOf('Nest one');
check('an emptied editor, two fonts picked before typing: one run, in the second font', !!nest && nest.spans === 1 && nest.inner === 0 && !!bk && bk.fonts.includes('DejaVuSans') && !bk.fonts.includes('DejaVuSerif'), {nest, bk});
// (v1.0.53, final review) a block an earlier version wrote (lines split the old way, no layout mark): opened again, the
// editor shows its text where it is, and writing it again leaves it there (it used to move up ~1 pt at 13 px)
await A(() => window.__pdfapp.oldLayout(true));
await clickText('Nest one'); await win.keyboard.press('End'); await win.keyboard.type('!'); await commit();   // (written the old way)
await A(() => window.__pdfapp.oldLayout(false));
const pgOld = await pageBaseline('Nest one');
await clickText('Nest one'); const edOld = await edBaseline();
await win.keyboard.press('End'); await win.keyboard.type('?'); await commit();
const pgNew = await pageBaseline('Nest one');
check('a block an earlier version wrote: the editor shows it where it is, and writing it again leaves it there (±0.3 pt)', [pgOld, edOld, pgNew].every(v => v != null)
  && Math.abs(edOld - pgOld) <= .3 && Math.abs(pgNew - pgOld) <= .3, {pgOld, edOld, pgNew});
await fmt('font', '');   // (the default font for new text back to 思源黑體)
// (v1.0.52) a font list an older version cached (v2: licences read the old way, another face analysed) is not trusted:
// the fonts are read again once, and the old list goes
await app.evaluate(({dialog}) => { dialog.showMessageBoxSync = () => 0; });   // (leave the edited page without asking)
await A(() => { localStorage.removeItem('pdfeditor.fontcat.v3');
  localStorage.setItem('pdfeditor.fontcat.v2', JSON.stringify({'DejaVu Serif|DejaVuSerif':{name:'DejaVu Serif', cjk:false, embed:'no', vert:false, bytes:1}})); });
await win.reload(); await win.waitForTimeout(3000); await useFixtureFonts(win);
await A(() => window.__pdfapp.fontReady());
const stale = await A(() => { const f = window.__pdfapp.fontCat().fams.find(x => x.family === 'DejaVu Serif'); return {embed:f && f.embed, v2:localStorage.getItem('pdfeditor.fontcat.v2')}; });
check('a font list an older version cached is read again (its licences as this version reads them)', stale.embed === 'ok' && stale.v2 === null, stale);
// (v1.0.53) a cached entry keeps whether the font is variable and its default weight (greyed after a restart too)
await A(() => { const k = 'pdfeditor.fontcat.v3', c = JSON.parse(localStorage.getItem(k)); c['DejaVu Serif|DejaVuSerif'] = {...c['DejaVu Serif|DejaVuSerif'], variable:true, weight:700}; localStorage.setItem(k, JSON.stringify(c)); });
await win.reload(); await win.waitForTimeout(3000); await useFixtureFonts(win);
await A(() => window.__pdfapp.fontReady());
const vc = await A(() => { const f = window.__pdfapp.fontCat().fams.find(x => x.family === 'DejaVu Serif'); return f && {variable:f.variable, weight:f.weight}; });
await A(() => { const k = 'pdfeditor.fontcat.v3', c = JSON.parse(localStorage.getItem(k)); delete c['DejaVu Serif|DejaVuSerif']; localStorage.setItem(k, JSON.stringify(c)); });   // (read again next time)
check('a cached font keeps whether it is variable and its default weight', !!vc && vc.variable === true && vc.weight === 700, vc);

// ---- part 4: the font menu for page text, its prompts, and the original font picked up -------------------
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
{ // a page with a plain line and a line in an embedded DejaVu Serif
  const d = await PDFDocument.create(); d.registerFontkit(fontkitNode);
  const pg = d.addPage([595, 842]), helv = await d.embedFont(StandardFonts.Helvetica), dvf = await d.embedFont(fs.readFileSync(DV), {subset:true});
  pg.drawText('Plain line here', {x:60, y:760, size:20, font:helv});
  pg.drawText('Match me', {x:60, y:700, size:20, font:dvf});
  pg.drawText('Count reads', {x:60, y:620, size:20, font:await d.embedFont(fs.readFileSync(fontRoot + '/truetype/dejavu/DejaVuSans.ttf'), {subset:true})});
  fs.writeFileSync(path.join(TMP, 'rf4.pdf'), await d.save());
}
({ app, win, A } = await open('', path.join(TMP, 'rf4.pdf')));
await win.click('[data-view="single"]'); await win.waitForTimeout(500);
await win.click('[data-tool="textbox"]'); await win.waitForTimeout(400);
await A(() => window.__pdfapp.fontReady());
const menuItem = f => A(f => { const b = document.querySelector(`#fontMenu .fm-it[data-f="${CSS.escape(f)}"]`); return b ? {off:b.classList.contains('off'), text:b.textContent.trim()} : null; }, f);
const modalText = () => A(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal').innerText.replace(/\s+/g, ' ') : '');
const tbFont = () => A(() => window.__pdfapp.tbStyle().font);
// (v1.0.52) the first click on text in an installed font whose file is not read yet: the file is read once (its licence
// and its letters from the same reading)
await A(() => { window.__pdfapp.fontCatPatch('DejaVu Sans', {embed:null}); window.__pdfapp.countFaceReads('DejaVu Sans'); });
check('(DejaVu Sans line)', await clickText('Count reads'));
const cr = await A(() => ({reads:window.__faceReads, btn:(document.querySelector('#hint [data-tbfont]') || {}).textContent}));
check('the first click on text in an installed font: its file is read once', cr.reads === 1 && cr.btn === 'DejaVu Sans', cr);
await win.keyboard.press('Escape'); await win.waitForTimeout(1000);
check('(plain page text editor)', await clickText('Plain line here') && await A(() => !!document.querySelector('.tbed.real')));
check('page text has the font button', await A(() => !!document.querySelector('#hint [data-tbfont]')));
await A(() => window.__pdfapp.fontCatAdd([
  {family:'Fake Restricted', name:'Fake Restricted', cjk:false, embed:'no', vert:false, bytes:1e6, faces:[]},
  {family:'Fake Full', name:'Fake Full', cjk:true, embed:'full', vert:true, bytes:23.4e6, faces:[]}]));
await win.keyboard.press('Control+a');
await win.click('#hint [data-tbfont]'); await win.waitForTimeout(300);
let mi = await menuItem('Fake Restricted');
check('restricted font greyed with its reason', !!mi && mi.off && /授權不允許嵌入/.test(mi.text), mi);
await win.click('#fontMenu .fm-it[data-f="Fake Restricted"]', {force:true}); await win.waitForTimeout(300);   // (it is marked disabled: force the click)
check('a greyed font cannot be picked', await tbFont() === '', await tbFont());
if (!(await A(() => getComputedStyle(document.querySelector('#fontMenu')).display !== 'none'))) { await win.click('#hint [data-tbfont]'); await win.waitForTimeout(300); }
await win.click('#fontMenu .fm-it[data-f="Fake Full"]'); await win.waitForTimeout(400);
check('whole-font prompt', (await modalText()).includes('『Fake Full』的授權要求把整個字型放進 PDF，檔案會增加約 22.3 MB。要使用嗎？'), await modalText());
await win.click('#modal button:has-text("取消")'); await win.waitForTimeout(300);
check('取消 keeps the font', await tbFont() === '' && !!(await A(() => window.__pdfapp.TBE())), await tbFont());
await win.click('#hint [data-tbfont]'); await win.waitForTimeout(300);
await win.click('#fontMenu .fm-it[data-f="Fake Full"]'); await win.waitForTimeout(400);
await win.click('#modal button:has-text("使用")'); await win.waitForTimeout(300);
check('使用 applies it', await tbFont() === 'Fake Full', await tbFont());
// characters the font lacks: asked first; 回去修改 keeps the editor; 改用思源黑體 saves
await win.keyboard.press('Control+a'); await win.keyboard.type('Serif中文'); await win.keyboard.press('Control+a'); await fmt('font', 'DejaVu Serif');
await win.keyboard.press('Escape'); await win.waitForTimeout(1200);
let mt = await modalText();
check('missing characters prompt', /字型裡沒有這些字/.test(mt) && mt.includes('『DejaVu Serif』裡沒有這些字：中、文'), mt);
await win.click('#modal button:has-text("回去修改")'); await win.waitForTimeout(400);
check('回去修改 keeps the editor open', !!(await A(() => window.__pdfapp.TBE())) && !(await modalText()));
await win.keyboard.press('Escape'); await win.waitForTimeout(1200);
await win.click('#modal button:has-text("這些字改用思源黑體")'); await win.waitForTimeout(3000);
bk = await blockOf('Serif中文');
check('改用思源黑體: saved with both fonts', !!bk && bk.fonts.includes('DejaVuSerif') && bk.fonts.some(f => /Noto/.test(f)), bk);
// the original font is installed: the editor starts in it
await clickText('Match me');
console.log('   pdf.js font name:', await A(async () => { const app = window.__pdfapp, pg = app.S.pages[0], tc = await pg.page.getTextContent(), it = tc.items.find(i => i.str.includes('Match')); try { return pg.page.commonObjs.get(it.fontName).name; } catch (e) { return String(e); } }));
const om = await A(() => ({btn:(document.querySelector('#hint [data-tbfont]') || {}).textContent, html:((window.__pdfapp.TBE() || {}).html || '').slice(0, 200)}));
check('original font picked up', om.btn === 'DejaVu Serif' && /DejaVu Serif/.test(om.html), om);
await win.keyboard.press('End'); await win.keyboard.type(' now'); await commit();
bk = await blockOf('Match me now');
check('written in the original font', !!bk && bk.fonts.includes('DejaVuSerif'), bk);
const overlap = await A(async () => { const tc = await window.__pdfapp.S.pages[0].page.getTextContent(), its = tc.items.filter(i => i.str.trim() && Math.abs(i.transform[5] - 700) < 8).sort((a, b) => a.transform[4] - b.transform[4]);
  for (let k = 1; k < its.length; k++) if (its[k].transform[4] < its[k - 1].transform[4] + its[k - 1].width - .5) return its.map(i => [i.str, Math.round(i.transform[4]), Math.round(i.width)]); return null; });
check('nothing on that line overlaps', overlap === null, overlap);
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
// vertical page text: fonts without vertical data are greyed
{ const f = path.join(TMP, 'rf4v.pdf'); await buildRotatedFixture(ROOT, f); ({ app, win, A } = await open('', f)); }
await win.click('[data-view="single"]'); await win.waitForTimeout(500);
await win.click('[data-tool="textbox"]'); await win.waitForTimeout(400);
await A(() => window.__pdfapp.fontReady());
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Vert Test', b64}), b64Of(path.join(FIX, 'vert-test.ttf')));
check('(vertical editor)', await clickText('直書') && await A(() => !!document.querySelector('.tbed.vert')));
await win.click('#hint [data-tbfont]'); await win.waitForTimeout(300);
const vDv = await menuItem('DejaVu Serif'), vWq = await menuItem('WenQuanYi Zen Hei'), vOk = await menuItem('PDFE Vert Test');
check('vertical: no vertical data, greyed', !!vDv && vDv.off && /沒有直書資料/.test(vDv.text) && !!vWq && vWq.off, [vDv, vWq]);
check('vertical: a font with vertical data can be picked', !!vOk && !vOk.off, vOk);
await win.keyboard.press('Escape'); await win.waitForTimeout(200); await win.keyboard.press('Escape'); await win.waitForTimeout(1500);

// ---- part 5: vertical page text in a system font with vertical data ------------------------------------
// where each character sits (pt, page view coordinates): in the editor, and later on the page
const edChars = () => A(() => { const e = document.querySelector('.tbed'), s = window.__pdfapp.S.scale, p = window.__pdfapp.S.els[0].getBoundingClientRect(), out = [];
  const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let tn; while ((tn = w.nextNode())) for (let k = 0; k < tn.length; k++) { if (/\s|​/.test(tn.data[k])) continue;
    const r = document.createRange(); r.setStart(tn, k); r.setEnd(tn, k + 1); const b = r.getBoundingClientRect(); out.push([tn.data[k], (b.left + b.width / 2 - p.left) / s, (b.top + b.height / 2 - p.top) / s]); }
  return out; });
const pageChars = str => A(async str => { const pg = window.__pdfapp.S.pages[0], tc = await pg.page.getTextContent(), it = tc.items.find(t => t.str.includes(str)); if (!it) return null;
  const [a, b, c, d, e, f] = it.transform, fs = Math.hypot(c, d), uy = [c / fs, d / fs], chars = [...it.str], step = (it.height || fs * chars.length) / chars.length;
  return chars.map((ch, k) => { const q = [e - uy[0] * (k + .5) * step, f - uy[1] * (k + .5) * step]; const v = pg.vp1.convertToViewportPoint(q[0], q[1]); return [ch, v[0], v[1]]; }); }, str);
check('(vertical editor again)', await clickText('直書') && await A(() => !!document.querySelector('.tbed.vert')));
await win.keyboard.press('Control+a'); await win.keyboard.type('直書測試，'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE Vert Test');
await win.keyboard.press('End'); await win.waitForTimeout(200);
const edPos = await edChars();
await commit();
const pgPos = await pageChars('直書測試');
const worst = edPos && pgPos ? Math.max(...edPos.slice(0, pgPos.length).map((c, k) => Math.hypot(c[1] - pgPos[k][1], c[2] - pgPos[k][2]))) : NaN;
check('vertical: each character where the editor showed it (±1 pt)', Number.isFinite(worst) && worst <= 1, {worst:Number.isFinite(worst) ? +worst.toFixed(2) : String(worst), editor:edPos && edPos.map(c => c.map(v => typeof v === 'number' ? +v.toFixed(1) : v)), page:pgPos && pgPos.map(c => c.map(v => typeof v === 'number' ? +v.toFixed(1) : v))});
const vf = await A(async () => { const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes), out = [];
  d.context.enumerateIndirectObjects().forEach(([, o]) => { if (!(o instanceof P.PDFDict) || String(o.get(P.PDFName.of('Subtype'))) !== '/Type0') return;
    const base = String(o.get(P.PDFName.of('BaseFont'))); if (!/PDFEVertTest/.test(base)) return;
    const df = o.lookup(P.PDFName.of('DescendantFonts')).lookup(0), w2 = df.lookup(P.PDFName.of('W2'));
    out.push({base, enc:String(o.get(P.PDFName.of('Encoding'))), w2:w2 ? w2.size() : 0}); });
  return out; });
check('vertical font: Identity-V with W2 metrics', vf.length === 1 && vf[0].enc === '/Identity-V' && vf[0].w2 > 0, vf);
const vtext = execFileSync('pdftotext', ['-raw', '-f', '1', '-l', '1', await (async () => { const b = await A(() => Array.from(window.__pdfapp.S.bytes)); const f = path.join(TMP, 'rf5.pdf'); fs.writeFileSync(f, Buffer.from(b)); return f; })(), '-']).toString();
check('vertical text readable by other programs', /直書測試/.test(vtext.replace(/\s/g, '')), vtext.slice(0, 80));
gc = await glyphCheck();
check('vertical font glyphs intact', gc.filter(g => /PDFEVertTest/.test(g.font)).every(g => g.broken === 0), gc.filter(g => /PDFEVertTest/.test(g.font)));

// ---- part 6: what the branch review found ----------------------------------------------------------------
const contentsHas = re => contents().then(c => re.test(c));
// (vertical) a bold run in a font without a bold face is drawn bold (2 Tr) in vertical text too
check('(vertical block again)', await clickText('直書'));
await win.keyboard.press('Control+a'); await fmt('bold', true); await commit();
check('vertical fake bold', await contentsHas(/\b2 Tr\b[^\n]*PDFE_F/) || await contentsHas(/PDFE_F[^\n]*\b2 Tr\b/) || await contentsHas(/2 Tr [\d.]+ w/), (await contents()).match(/.{0,40}2 Tr.{0,40}/g));
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
{ // mixed-font line (digits in DejaVu Serif, Chinese in 文泉驛), a line in the odd-glyph font, two plain lines
  const d = await PDFDocument.create(); d.registerFontkit(fontkitNode);
  const pg = d.addPage([595, 842]), helv = await d.embedFont(StandardFonts.Helvetica);
  const dvf = await d.embedFont(fs.readFileSync(DV), {subset:true});
  const vtf = await d.embedFont(fs.readFileSync(path.join(FIX, 'vert-test.ttf')), {subset:true});
  const odd = await d.embedFont(fs.readFileSync(path.join(FIX, 'oddglyph-test.ttf')), {subset:false});
  pg.drawText('2026 ', {x:60, y:760, size:20, font:dvf});
  pg.drawText('直書測試', {x:60 + dvf.widthOfTextAtSize('2026 ', 20), y:760, size:20, font:vtf});
  pg.drawText('奇數長度測試', {x:60, y:700, size:20, font:odd});
  pg.drawText('Edit me', {x:60, y:640, size:20, font:helv});
  pg.drawText('Second line', {x:60, y:580, size:20, font:helv});
  fs.writeFileSync(path.join(TMP, 'rf6.pdf'), await d.save());
}
({ app, win, A } = await open('', path.join(TMP, 'rf6.pdf')));
await win.click('[data-view="single"]'); await win.waitForTimeout(500);
await win.click('[data-tool="textbox"]'); await win.waitForTimeout(400);
await A(() => window.__pdfapp.fontReady());
await app.evaluate(({dialog}) => { global.__saves = 0; dialog.showSaveDialog = async () => { global.__saves++; return {canceled:true}; }; });
// (1) a line in two fonts: each piece keeps its own font, and opening it and pressing Esc asks nothing
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Vert Test', b64}), b64Of(path.join(FIX, 'vert-test.ttf')));
check('(mixed line editor)', await clickText('2026'));
await A(FIRST_FAMILY);
const mixed = await A(() => [...document.querySelectorAll('.tbed span')].map(sp => [sp.textContent, firstFamilyOf(getComputedStyle(sp).fontFamily)]));
check('each piece keeps its own font', JSON.stringify(mixed).includes('"2026') && mixed.some(([t, f]) => /2026/.test(t) && f === 'DejaVu Serif') && mixed.some(([t, f]) => /直書測試/.test(t) && f === 'PDFE Vert Test'), mixed);
await win.keyboard.press('Escape'); await win.waitForTimeout(1500);
check('opening and closing unchanged asks nothing', !(await modalText()) && !(await A(() => window.__pdfapp.TBE())), await modalText());
if (await modalText()) { await win.click('#modal button:has-text("這些字改用思源黑體")'); await win.waitForTimeout(2500); }
// (3) the matched font cannot be read: the editor still opens (in 思源黑體)
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Odd Test', b64}), b64Of(path.join(FIX, 'oddglyph-test.ttf')));
await A(() => window.__pdfapp.breakTestFont('PDFE Odd Test'));
check('unreadable matched font: the editor still opens', await clickText('奇數長度') && !!(await A(() => window.__pdfapp.TBE())));
await win.keyboard.press('Escape'); await win.waitForTimeout(2000);
// (2) 回去修改 really keeps the editing: no tool switch, no save
check('(plain line editor)', await clickText('Edit me'));
await win.keyboard.press('Control+a'); await win.keyboard.type('Edit 中文'); await win.keyboard.press('Control+a'); await fmt('font', 'DejaVu Serif');
await win.click('[data-tool="select"]'); await win.waitForTimeout(1200);
check('(prompt on tool switch)', /字型裡沒有這些字/.test(await modalText()), await modalText());
await win.click('#modal button:has-text("回去修改")'); await win.waitForTimeout(500);
check('回去修改 keeps the text tool and the editor', await A(() => window.__pdfapp.S.tool) === 'textbox' && !!(await A(() => window.__pdfapp.TBE())), await A(() => window.__pdfapp.S.tool));
if (await A(() => window.__pdfapp.S.tool) !== 'textbox') { await win.click('[data-tool="textbox"]'); await win.waitForTimeout(400); }   // (so the next checks still run)
await A(() => { window.__pdfapp.actions.save(); }); await win.waitForTimeout(1200);   // (Ctrl+S inside the editor stays in the editor)
if (/字型裡沒有這些字/.test(await modalText())) { await win.click('#modal button:has-text("回去修改")'); await win.waitForTimeout(800); }
check('回去修改 stops the save', await app.evaluate(() => global.__saves) === 0 && !!(await A(() => window.__pdfapp.TBE())), await app.evaluate(() => global.__saves));
await win.keyboard.press('Control+a'); await win.keyboard.type('Edit me'); await win.keyboard.press('Control+a'); await fmt('font', 'DejaVu Serif');
await commit();
// (4) re-editing leaves no stale font programs behind; regular and fake bold of one font share one embedding
const fontFiles = () => A(async () => { const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes); let n = 0; const names = [];
  d.context.enumerateIndirectObjects().forEach(([, o]) => { if (o instanceof P.PDFDict && String(o.get(P.PDFName.of('Type'))) === '/FontDescriptor') { n++; names.push(String(o.get(P.PDFName.of('FontName')))); } }); return {n, names}; });
const ff0 = await fontFiles();
for (let k = 0; k < 3; k++) { await clickText('Edit me'); await win.keyboard.press('End'); await win.keyboard.type(String(k)); await commit(); }
const ff1 = await fontFiles();
check('(the block was edited three more times)', !!(await blockOf('Edit me012')), (await blockFonts()).map(b => b.text));
check('re-editing leaves no stale fonts in the file', ff1.n === ff0.n, [ff0, ff1]);
await clickText('Second line'); await win.keyboard.press('Control+a'); await win.keyboard.type('文泉 粗'); await win.keyboard.press('Control+a'); await fmt('font', 'WenQuanYi Zen Hei');
await win.keyboard.press('End'); await win.keyboard.press('Shift+ArrowLeft'); await fmt('bold', true); await commit();
check('(the bold block was written)', !!(await blockOf('文泉 粗')), (await blockFonts()).map(b => b.text));
const wqFiles = (await fontFiles()).names.filter(n => /WenQuanYi/.test(n));
check('regular and fake bold share one embedding', wqFiles.length === 1, wqFiles);
// (5) an embedding that fails when saving keeps the text (思源黑體, with a message)
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Fail Test', b64}), b64Of(path.join(FIX, 'vert-test.ttf')));
await A(() => window.__pdfapp.failEmbed('PDFE Fail Test'));
await clickText('文泉'); await win.keyboard.press('Control+a'); await win.keyboard.type('字型測試'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE Fail Test');   // (characters the test font has)
await win.keyboard.press('Escape'); await win.waitForTimeout(500);
const failToast = await A(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | '));
await win.waitForTimeout(2500);
bk = await blockOf('字型測試');
check('failed embedding: text kept in 思源黑體 with a message', !!bk && bk.fonts.every(f => /Noto/.test(f)) && /改用思源黑體/.test(failToast), [bk, failToast]);
// (8) the licence is read from the font that is embedded: a restricted font is never embedded; a no-subsetting font
// whose catalogue entry is not read yet still goes in whole
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Restricted Test', b64}), b64Of(path.join(FIX, 'restricted-test.ttf')));
await clickText('字型測試'); await win.keyboard.press('Control+a'); await win.keyboard.type('禁止嵌入'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE Restricted Test'); await commit();
bk = await blockOf('禁止嵌入');
check('restricted font never embedded', !!bk && !bk.fonts.some(f => /Restricted/.test(f)), bk);
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE NoSubset Test', b64}), b64Of(path.join(FIX, 'nosubset-test.ttf')));
await A(() => window.__pdfapp.fontCatPatch('PDFE NoSubset Test', {embed:null}));
await clickText('禁止嵌入'); await win.keyboard.press('Control+a'); await win.keyboard.type('無子'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE NoSubset Test'); await commit();
gc = await glyphCheck();
const ns = gc.find(g => /PDFENoSubsetTest/.test(g.font));
check('no-subsetting font goes in whole', !!ns && ns.glyphs >= 8, ns);
// (9) a collection face is found by its family when the PostScript name does not match
check('collection face by family', await A(b64 => window.__pdfapp.collectionFace(b64, 'NoSuchPostScriptName', 'WenQuanYi Zen Hei Mono'), b64Of(fontRoot + '/truetype/wqy/wqy-zenhei.ttc')) === 'WenQuanYiZenHeiMono');
// (6) variable fonts: bold from a default-regular file is a fake bold; a file whose default is not regular is greyed
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Var Test', b64}), b64Of(path.join(FIX, 'var-test.ttf')));
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE Var Test', b64, style:'Bold'}), b64Of(path.join(FIX, 'var-test.ttf')));
check('variable font: bold is drawn bold', (await A(() => window.__pdfapp.fontBytesInfo('PDFE Var Test', true))).synthetic === true);
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE VarBold Test', b64}), b64Of(path.join(FIX, 'varbold-test.ttf')));
await clickText('無子');
await win.click('#hint [data-tbfont]'); await win.waitForTimeout(300);
const vb = await menuItem('PDFE VarBold Test');
check('variable font with a bold default: greyed', !!vb && vb.off && /可變字型/.test(vb.text), vb);
await win.keyboard.press('Escape'); await win.waitForTimeout(200);
// (10) the editor shows a fake bold for fonts without a bold face
check('editor can draw a fake bold', await A(() => getComputedStyle(document.querySelector('.tbed')).fontSynthesisWeight) === 'auto');
await win.keyboard.press('Escape'); await win.waitForTimeout(1500);
// (v1.0.52) licence bits 0x0006 (restricted + preview & print): the least restrictive counts, the font is embedded
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE PreviewPrint Test', b64}), withFsType(path.join(FIX, 'restricted-test.ttf'), 0x0006));
await clickText('無子'); await win.keyboard.press('Control+a'); await win.keyboard.type('禁止嵌入'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE PreviewPrint Test'); await commit();
bk = await blockOf('禁止嵌入');
check('licence bits 0x0006: embedded', !!bk && bk.fonts.some(f => /Restricted/.test(f)), bk);
// (v1.0.52) a CFF (.otf) font embedded whole: written as CFF (/FontFile3 marked /OpenType), not as a TrueType font
// (v1.0.53: and its CIDFontType0 has no /CIDToGIDMap, which only a CIDFontType2 has)
// (pdf-lib's /FontFile2, which poppler calls a mismatch); its text reads back
await A(b64 => window.__pdfapp.registerTestFont({family:'PDFE CFF Whole Test', b64}), withFsType(INTER, 0x0100));
await A(() => window.__pdfapp.fontCatPatch('PDFE CFF Whole Test', {embed:null}));
await clickText('禁止嵌入'); await win.keyboard.press('Control+a'); await win.keyboard.type('CFF whole'); await win.keyboard.press('Control+a'); await fmt('font', 'PDFE CFF Whole Test'); await commit();
bk = await blockOf('CFF whole');
const cw = await A(async () => { const P = PDFLib, d = await P.PDFDocument.load(window.__pdfapp.S.bytes), out = [];
  d.context.enumerateIndirectObjects().forEach(([, o]) => { if (!(o instanceof P.PDFDict)) return;
    const t = String(o.get(P.PDFName.of('Type'))), st = String(o.get(P.PDFName.of('Subtype')));
    if (t === '/Font' && /^\/CIDFontType/.test(st) && /Inter/.test(String(o.get(P.PDFName.of('BaseFont'))))) out.push({cid:st, map:o.has(P.PDFName.of('CIDToGIDMap'))});
    if (t !== '/FontDescriptor') return;
    const f3 = o.lookup(P.PDFName.of('FontFile3')); if (f3) out.push({name:String(o.get(P.PDFName.of('FontName'))), sub:String(f3.dict.get(P.PDFName.of('Subtype')))}); });
  return out; });
const cwi = cw.find(f => /Inter/.test(f.name)), cwt = await extract('cffwhole.pdf'), pf = spawnSync('pdffonts', [path.join(TMP, 'cffwhole.pdf')]), pfErr = pf.stderr.toString();
check('a CFF (.otf) font embedded whole: /FontFile3 marked /OpenType, poppler sees no mismatch, its text reads back', !!bk && bk.fonts.some(f => /Inter/.test(f)) && !!cwi && cwi.sub === '/OpenType'
  && !/Mismatch/i.test(pfErr) && /Inter-Regular\S*\s+CID Type 0C \(OT\)/.test(pf.stdout.toString()) && cwt.includes('CFF whole')
  && cw.some(c => c.cid) && cw.filter(c => c.cid).every(c => c.cid === '/CIDFontType0' && !c.map), {bk, cw, pdffonts:pf.stdout.toString().split('\n').filter(l => /Inter/.test(l)), pfErr:pfErr.slice(0, 200), text:cwt.slice(0, 80)});

// ---- end --------------------------------------------------------------------------------------
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
