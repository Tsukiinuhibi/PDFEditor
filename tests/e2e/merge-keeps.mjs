// 合併, 插入, 貼上, 擷取, 分割 (Chromium): form fields can still be filled in where the pages go (the same name in two files stays two
// fields), the bookmarks of the pages go along when files are merged, taken out or split; nothing of the pages left behind.
import { start, makePdf, check, done, lib, fontkit, TTF } from './_files.mjs';
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString, PDFRef } = lib, N = PDFName.of, x = await start(), {pg, Ev, W} = x;

// a form of two pages: 姓名 (text), 同意 (box), 性別 (radio buttons over both pages), 聯絡.縣市 (list), 備註 (on the second page);
// a bookmark for each page and one inside the first
async function form(who, pages = 2){
  const d = await PDFDocument.create(); d.registerFontkit(fontkit);
  const f = await d.embedFont(TTF(), {subset:true}), F = d.getForm(), ps = [];
  for (let k = 0; k < pages; k++) { const p = d.addPage([595, 842]); ps.push(p); p.drawText(`${who} 第 ${k + 1} 頁`, {x:60, y:760, size:16, font:f}); }
  const t = F.createTextField('姓名'); t.addToPage(ps[0], {x:60, y:700, width:200, height:24}); t.setText(who === '甲' ? 'ALICE' : 'BOB');
  const c = F.createCheckBox('同意'); c.addToPage(ps[0], {x:60, y:660, width:16, height:16}); if (who === '甲') c.check();
  const r = F.createRadioGroup('性別'); r.addOptionToPage('男', ps[0], {x:60, y:620, width:16, height:16}); r.addOptionToPage('女', ps[pages - 1], {x:60, y:580, width:16, height:16});
  const g = F.createDropdown('聯絡.縣市'); g.addOptions(['Taipei', 'Tainan']); g.select('Tainan'); g.addToPage(ps[0], {x:60, y:540, width:120, height:22});
  const last = F.createTextField('備註'); last.addToPage(ps[pages - 1], {x:60, y:500, width:200, height:24}); last.setText('secret-' + (who === '甲' ? 'A' : 'B'));
  const ctx = d.context, root = ctx.nextRef(), it = ps.map(() => ctx.nextRef()), kid = ctx.nextRef();
  it.forEach((q, k) => ctx.assign(q, ctx.obj({Title:PDFHexString.fromText(`${who}第${k + 1}章`), Parent:root, Dest:[ps[k].ref, 'XYZ', 0, 700, 0],
    ...(k ? {Prev:it[k - 1]} : {First:kid, Last:kid, Count:1}), ...(k < it.length - 1 ? {Next:it[k + 1]} : {})})));
  ctx.assign(kid, ctx.obj({Title:PDFHexString.fromText(`${who}第一節`), Parent:it[0], A:{S:'GoTo', D:[ps[pages - 1].ref, 'Fit']}}));
  ctx.assign(root, ctx.obj({Type:'Outlines', First:it[0], Last:it[it.length - 1], Count:pages + 1}));
  d.catalog.set(N('Outlines'), root);
  return Buffer.from(await d.save());
}
const valueOf = f => f.getText ? f.getText() ?? '' : f.isChecked ? f.isChecked() : f.getSelected ? [].concat(f.getSelected() ?? '').join() : '?';
const fields = d => d.getForm().getFields().map(f => f.getName() + '=' + valueOf(f));
// the outline as 名稱→頁(…its own…)
function marks(d){
  const o = d.catalog.lookup(N('Outlines')); if (!(o instanceof PDFDict)) return [];
  const ps = d.getPages().map(p => String(p.ref));
  const walk = r => {
    const out = [];
    for (let q = r, n = 0; q instanceof PDFRef && n < 99; n++) {
      const m = d.context.lookup(q); let t = m.lookup(N('Dest')); if (!t && m.lookup(N('A'))) t = m.lookup(N('A')).lookup(N('D'));
      const kids = m.get(N('First')) ? walk(m.get(N('First'))) : [];
      out.push(m.lookup(N('Title')).decodeText() + '→' + (t instanceof PDFArray ? ps.indexOf(String(t.get(0))) + 1 : '-') + (kids.length ? '(' + kids.join(' ') + ')' : ''));
      q = m.get(N('Next'));
    }
    return out;
  };
  return walk(o.get(N('First')));
}
const load = async w => PDFDocument.load(await x.bytes(w)), tab = async t => { await Ev(t => [...document.querySelectorAll('.dtab')].find(e => e.textContent.includes(t)).click(), t); await W(600); };
await x.open('甲.pdf', await form('甲')); await x.open('乙.pdf', await form('乙')); await x.open('普通.pdf', await makePdf([[['普通文件', 60, 60]]]));

// 合併
await x.act('mergePdf', 600);
{ const m = await x.modal(); check('合併視窗說明書籤和表單欄位會保留', /書籤和表單欄位會保留/.test(m), m.slice(0, 120)); }
await x.ok(100); await pg.waitForFunction(() => window.__pdfapp.S.name === '合併.pdf' && !document.querySelector('#busy.show')); await W(500);
{ const d = await load(), f = fields(d), m = marks(d);
  check('合併後：兩份的欄位都在，內容不變', d.getPageCount() === 5 && f.includes('姓名=ALICE') && f.some(v => /^姓名.+=BOB$/.test(v)) && f.filter(v => /縣市.*=Tainan/.test(v)).length === 2 && f.filter(v => /同意.*=true/.test(v)).length === 1 && f.length === 10, f);
  check('每份檔案一個書籤，底下是它原本的書籤，都指到正確的頁', m.join('|') === '甲→1(甲第1章→1(甲第一節→2) 甲第2章→2)|乙→3(乙第1章→3(乙第一節→4) 乙第2章→4)|普通→5', m); }
{ await x.act('fillForm', 700); const m = await x.modal(); check('合併後可以繼續填寫', /填寫表單/.test(m) && await Ev(() => document.querySelectorAll('#modal .ex-in').length) >= 4, m.slice(0, 200));
  const bob = await Ev(() => [...document.querySelectorAll('#modal input.ex-in')].findIndex(e => e.value === 'BOB'));
  if (bob >= 0) { await (await pg.$$('#modal input.ex-in'))[bob].fill('CAROL'); await x.change(() => x.ok(100)); } else await x.esc();
  const f = fields(await load()); check('…填第二份的姓名，不會改到第一份', f.includes('姓名=ALICE') && f.some(v => /^姓名.+=CAROL$/.test(v)), f); }

// 貼上頁面
await tab('甲.pdf'); await x.thumbs(0); await pg.keyboard.press('Control+c'); await W(700); await tab('普通'); await pg.click('#p-thumbs [data-i="0"]'); await x.change(() => pg.keyboard.press('Control+v'));
{ const d = await load(), f = fields(d), all = Buffer.from(await d.save({useObjectStreams:false}));
  check('把表單的第 1 頁貼到別的檔案：可以繼續填寫', d.getPageCount() === 2 && f.includes('姓名=ALICE') && f.includes('同意=true'), f);
  check('…沒貼過來的第 2 頁，欄位和內容都沒有夾帶', !f.some(v => /備註/.test(v)) && !all.includes('secret') && !all.includes(Buffer.from('secret', 'utf16le').swap16().toString('hex').toUpperCase()), f);
  const w = f.some(v => /^性別/.test(v)) ? d.getForm().getField('性別').acroField.getWidgets().length : 0; check('…單選鈕只留下這一頁的選項', w === 1, w); }
await x.undo(); check('復原後沒有留下欄位', fields(await load()).length === 0);
await tab('甲.pdf'); await pg.click('#p-thumbs [data-i="0"]'); await x.change(() => pg.keyboard.press('Control+v'));
{ const f = fields(await load()); check('貼回同一份文件：新的欄位另外取名，不會和原本的連在一起', f.filter(v => /^姓名/.test(v)).length === 2 && new Set(f.map(v => v.split('=')[0])).size === f.length, f); }
await x.undo();

// 擷取
await x.act('extractPages', 500); await pg.fill('#modal [name=range]', '2'); await x.ok(100); await pg.waitForFunction(() => /擷取/.test(window.__pdfapp.S.name) && !document.querySelector('#busy.show')); await W(400);
{ const d = await load(), f = fields(d), m = marks(d); check('擷取第 2 頁：欄位可以填，書籤只留下指到這頁的', f.some(v => /備註=secret-A/.test(v)) && !f.some(v => /姓名/.test(v)) && m.join('|') === '甲第1章→1(甲第一節→1)|甲第2章→1', [f, m]); }

// 分割
await tab('乙.pdf');
await Ev(() => { window.__parts = {}; const dir = async () => 'C:\\out';
  window.desktop.chooseDir = dir; window.desktop.pickFolder = dir; window.desktop.exportImages = {chooseDir:dir, pickDir:dir, defaultDir:dir, plan:async (d, s, names) => ({files:names.map(n => ({name:n}))}), write:async (d, s, n, b) => { window.__parts[n] = [...new Uint8Array(b)]; }}; });
await x.act('splitPdf', 600); await Ev(() => { document.querySelector('#spEach').click(); const b = [...document.querySelectorAll('#modal button')].find(b => /選擇資料夾/.test(b.textContent)); if (b) b.click(); }); await W(400); await x.ok(2500);
{ const parts = await Ev(() => window.__parts), out = [];
  for (const n of Object.keys(parts)) { const d = await PDFDocument.load(Uint8Array.from(parts[n])); out.push([n, fields(d), marks(d).join('|')]); }
  check('分割：每一份的欄位和書籤都是自己那幾頁的', out.length === 2 && out[0][1].includes('姓名=BOB') && !out[0][1].some(v => /備註/.test(v)) && out[1][1].some(v => /備註=secret-B/.test(v)) && out[0][2] === '乙第1章→1' && out[1][2] === '乙第1章→1(乙第一節→1)|乙第2章→1', [out, await x.toasts(), await x.modal()]); }
await done(x);
