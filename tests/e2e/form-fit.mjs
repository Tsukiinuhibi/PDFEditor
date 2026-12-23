// 填寫表單: what is typed shows whole in the field (Chromium + stand-in). A multi-line field breaks its lines where they are too
// wide, Chinese too (no spaces to break at), punctuation not at a line's start; text that does not fit is written smaller,
// and said so; the value stored is what was typed.
import { openBrowser } from './_browser.mjs';
import { PDFDocument, PDFName } from 'pdf-lib';
import fs from 'fs'; import os from 'os'; import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const d = await PDFDocument.create(), form = d.getForm(), p = d.addPage([595, 842]);
const add = (n, x, y, w, h, o = {}) => { const t = form.createTextField(n); if (o.multi) t.enableMultiline(); if (o.max) { t.setMaxLength(o.max); t.enableCombing(); } t.addToPage(p, {x, y, width:w, height:h}); if (o.size) t.setFontSize(o.size); };
const BOX = {memo:[60, 640, 300, 110], full:[60, 520, 200, 60], auto:[60, 420, 300, 80], en:[60, 330, 200, 60], short:[60, 290, 200, 22], long:[60, 250, 150, 22], comb:[60, 210, 300, 26], way:[60, 160, 80, 20]};
add('memo', ...BOX.memo, {multi:true, size:12}); add('full', ...BOX.full, {multi:true, size:12}); add('auto', ...BOX.auto, {multi:true}); add('en', ...BOX.en, {multi:true, size:12});
add('short', ...BOX.short, {size:12}); add('long', ...BOX.long, {size:12}); add('comb', ...BOX.comb, {max:10, size:14}); add('way', ...BOX.way, {size:12});
{ const t = form.getTextField('auto').acroField; t.setDefaultAppearance('0 0 0 rg /Helvetica 0 Tf'); t.getWidgets()[0].dict.delete(PDFName.of('DA')); }   // (no size said; after the last look pdf-lib draws, which writes one)
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdfe-fit-')), '申請表.pdf'); fs.writeFileSync(file, await d.save({updateFieldAppearances:false}));
const F = 'C:\\docs\\申請表.pdf', { browser, page:pg } = await openBrowser([F], {pdf:file}); pg.on('pageerror', e => console.log('PAGEERR', e.message));
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(F => { window.__pick = [F]; window.__pdfapp.actions.open(); }, F); await pg.waitForFunction(() => window.__pdfapp.S.pages.length === 1); await W(900);
const V = {memo:'第一行備註內容比較長，需要自動換行才放得下。這裡繼續寫到超過一行的長度為止（包含括號），還有 English words 混在中間，最後一句。\n第二段', full:'這個欄位很小，要寫的內容卻很多。'.repeat(6), auto:'沒有指定字級的欄位，內容也要完整顯示，不可以被切掉，也不能變得很大。', en:'The supplier shall deliver the goods within thirty days after the order.',
  short:'王小明', long:'臺北市中正區重慶南路一段一百二十二號', comb:'A123456789', way:'這個欄位窄到不管怎麼縮小都不可能放得下這麼多的字'.repeat(3)};
await Ev(() => { window.__pdfapp.actions.fillForm(); }); await pg.waitForSelector('#modal [data-fld]'); for (const [k, v] of Object.entries(V)) await pg.fill(`#modal [data-fld="${k}"] input, #modal [data-fld="${k}"] textarea`, v);
const v0 = await Ev(() => window.__pdfapp.S.version); await pg.click('#modal .mf .pri'); await pg.waitForFunction(v => window.__pdfapp.S.version !== v, v0, {timeout:20000}); await W(400);
const toasts = await Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
// each field's look as drawn: its pieces of text, with where they are and how big
const looks = await Ev(async () => { const pg = window.__pdfapp.S.pages[0].page, l = await pg.getOperatorList({annotationMode:pdfjsLib.AnnotationMode.ENABLE}), O = pdfjsLib.OPS, U = pdfjsLib.Util, out = []; let ctm = [1, 0, 0, 1, 0, 0], st = [], tm = [1, 0, 0, 1, 0, 0], tl = tm, fs = 0, box = null, cur = null;
  l.fnArray.forEach((f, k) => { const a = l.argsArray[k]; if (f === O.save) st.push(ctm); else if (f === O.restore) ctm = st.pop() || ctm; else if (f === O.transform) ctm = U.transform(ctm, a); else if (f === O.beginAnnotation) { cur = {rect:a[1], t:[], ctm}; out.push(cur); ctm = U.transform(U.transform(ctm, a[2]), a[3]); st = []; } else if (f === O.endAnnotation) { ctm = cur.ctm; cur = null; } else if (f === O.beginText) tm = tl = [1, 0, 0, 1, 0, 0]; else if (f === O.setTextMatrix) tm = tl = a[0].length ? [...a[0]] : [...a]; else if (f === O.moveText) tm = tl = U.transform(tl, [1, 0, 0, 1, a[0], a[1]]); else if (f === O.setFont) fs = a[1];
    else if (f === O.showText && cur) { let w = 0, s = ''; a[0].forEach(g => { if (typeof g === 'number') w -= g / 1000 * fs; else if (g) { w += g.width / 1000 * fs; s += g.unicode; } }); const m = U.transform(ctm, tm); cur.t.push({s, x:m[4], y:m[5], w, fs}); } }); return out; });
const look = k => { const [x, y] = BOX[k]; const l = looks.find(l => Math.abs(l.rect[0] - x) < 2 && Math.abs(l.rect[1] - y) < 2); return l ? l.t : []; };
const inside = k => { const [x, y, w, h] = BOX[k]; return look(k).every(t => t.x >= x - .5 && t.x + t.w <= x + w + .5 && t.y >= y - .5 && t.y + t.fs * .75 <= y + h + .5); };
const all = k => look(k).map(t => t.s).join('').replace(/\s/g, ''), whole = k => all(k) === V[k].replace(/\s/g, '');
check('多行欄位：中文自動換行，全部的字都在欄位裡面', whole('memo') && inside('memo') && look('memo').length >= 4, look('memo'));
check('…字級照原本的 12，沒有不必要地縮小', look('memo').every(t => Math.abs(t.fs - 12) < .01), look('memo').map(t => t.fs));
check('…標點不在行首，英文單字不切開', look('memo').every(t => !/^[，。、）！？]/.test(t.s)) && /English/.test(look('memo').map(t => t.s).join('|')) && !/Eng\||word\|s/.test(look('memo').map(t => t.s).join('|')), look('memo').map(t => t.s));
check('放不下的多行欄位：縮小到全部放得下', whole('full') && inside('full') && look('full')[0].fs < 12 && look('full')[0].fs >= 5, look('full').map(t => [t.s, t.fs]));
check('沒有指定字級的多行欄位：全部放得下，字不會變得很大', whole('auto') && inside('auto') && look('auto')[0].fs <= 12.01 && look('auto')[0].fs >= 8, look('auto').map(t => [t.s, t.fs]));
check('英文照單字換行', whole('en') && inside('en') && !look('en').some(t => /^(lier|iver|thin|rty)/.test(t.s)), look('en').map(t => t.s));
check('單行欄位放得下的照原本的字級', whole('short') && look('short')[0].fs === 12, look('short'));
check('單行欄位太長：縮小到全部放得下', whole('long') && inside('long') && look('long')[0].fs < 12, look('long'));
check('一格一字的欄位照舊', look('comb').length === 10 && look('comb').every(t => t.fs === 14), look('comb').length);
check('縮小了會說', toasts.some(t => /縮小/.test(t) && /full/.test(t) && /long/.test(t) && !/auto|memo/.test(t)), toasts);
check('縮到最小還是放不下：提醒印出來會看不到', toasts.some(t => /way/.test(t) && /放不下/.test(t)), toasts);
const vals = await Ev(async () => { const o = await window.__pdfapp.S.pdf.getFieldObjects(); return Object.fromEntries(Object.entries(o).map(([k, l]) => [k, l.find(x => x.type).value])); });
check('欄位裡存的是原本輸入的文字，沒有多出換行', Object.entries(V).every(([k, v]) => String(vals[k]).replace(/\r\n?/g, '\n') === v), vals);
const da = await Ev(async () => { const b = window.__pdfapp.S.bytes; let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); });
{ const q = await PDFDocument.load(Buffer.from(da, 'base64')), f = q.getForm(); const size = n => { const af = f.getTextField(n).acroField, w = af.getWidgets()[0]; return String(w.dict.lookup(PDFName.of('DA')) || af.dict.lookup(PDFName.of('DA'))); }; check('欄位原本設定的字級不變（在別的程式再修改時照原本的）', / 12 Tf/.test(size('full')) && / 12 Tf/.test(size('long')), [size('full'), size('long')]); }
console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await browser.close();
