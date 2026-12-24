/* 複製表格: which characters of a page stand in the cells of a table, so that a selection is copied with a Tab between the
   columns and pastes into the cells of a spreadsheet. A table with ruled lines is cut into cells by its lines (rulesOf,
   gridsOf); one without them by its pieces of text: rows with wide gaps that line up (looseTables).
   A character here is as in index.html's textChars: {ch, it:{fs, base, a0, a1, rot, vert}, f0, f1, x, y, w, h}. */

// the straight lines drawn on a page, in the view's units: {h:[{at, a, b}], v:[{at, a, b}]} (thin filled boxes are lines too)
export function rulesOf(ops, vt, lib){
  const O = lib.OPS, mul = lib.Util.transform, h = [], v = [], stack = []; let m = vt, path = null;
  const pt = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const line = (p, q) => { const dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]); if (dy < 1 && dx > 3) h.push({at:(p[1] + q[1]) / 2, a:Math.min(p[0], q[0]), b:Math.max(p[0], q[0])}); else if (dx < 1 && dy > 3) v.push({at:(p[0] + q[0]) / 2, a:Math.min(p[1], q[1]), b:Math.max(p[1], q[1])}); };
  const thin = s => { const xs = s.map(p => p[0]), ys = s.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (y1 - y0 < 3 && x1 - x0 > 3 * (y1 - y0) && x1 - x0 > 3) h.push({at:(y0 + y1) / 2, a:x0, b:x1}); else if (x1 - x0 < 3 && y1 - y0 > 3 * (x1 - x0) && y1 - y0 > 3) v.push({at:(x0 + x1) / 2, a:y0, b:y1}); };
  ops.fnArray.forEach((fn, k) => {
    const a = ops.argsArray[k];
    if (fn === O.save) stack.push(m); else if (fn === O.restore) m = stack.pop() || m; else if (fn === O.transform) m = mul(m, a);
    else if (fn === O.paintFormXObjectBegin) { stack.push(m); if (a && a[0]) m = mul(m, a[0]); } else if (fn === O.paintFormXObjectEnd) m = stack.pop() || m;
    else if (fn === O.constructPath && a) {
      const [list, c] = a; let j = 0, s = null; path = path || [];
      for (const op of list) {
        if (op === O.rectangle) { const [x, y, w, t] = c.slice(j, j + 4); j += 4; path.push([pt(x, y), pt(x + w, y), pt(x + w, y + t), pt(x, y + t), pt(x, y)]); s = null; }
        else if (op === O.moveTo) { path.push(s = [pt(c[j], c[j + 1])]); j += 2; } else if (op === O.lineTo) { if (!s) path.push(s = []); s.push(pt(c[j], c[j + 1])); j += 2; }
        else if (op === O.curveTo) { j += 6; if (s) s.bent = true; } else if (op === O.curveTo2 || op === O.curveTo3) { j += 4; if (s) s.bent = true; } else if (op === O.closePath) { if (s && s.length) s.push(s[0]); }
      }
    } else if (path) {   // what is done with it
      const st = [O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].includes(fn), fi = st ? fn !== O.stroke && fn !== O.closeStroke : fn === O.fill || fn === O.eoFill;
      if (h.length + v.length < 20000) for (const s of path) if (!s.bent && s.length > 1) { if (st) for (let n = 1; n < s.length; n++) line(s[n - 1], s[n]); else if (fi) thin(s); }
      if (st || fi || fn === O.endPath) path = null;
    }
  });
  // pieces of one line put together (each cell often draws its own)
  const joined = l => { const out = []; l.sort((p, q) => p.at - q.at || p.a - q.a); const rows = [];
    for (const s of l) { const r = rows[rows.length - 1]; if (r && s.at - r.at < 1.5) r.l.push(s); else rows.push({at:s.at, l:[s]}); }
    for (const r of rows) { r.l.sort((p, q) => p.a - q.a); let c = null; for (const s of r.l) { if (c && s.a - c.b < 3) c.b = Math.max(c.b, s.b); else out.push(c = {at:r.at, a:s.a, b:s.b}); } } return out; };
  return {h:joined(h), v:joined(v)};
}

// the ruled tables of a page: lines that touch belong together: [{h, v, xs, ys}] (xs, ys: where columns and rows begin)
export function gridsOf({h, v}){
  const T = 3, all = [...h.map(s => ({...s, h:true})), ...v.map(s => ({...s, h:false}))], up = all.map((_, k) => k), root = k => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; };
  if (all.length > 4000) return [];
  h.forEach((p, a) => v.forEach((q, b) => { if (q.at > p.a - T && q.at < p.b + T && p.at > q.a - T && p.at < q.b + T) up[root(a)] = root(h.length + b); }));
  const by = new Map(); all.forEach((s, k) => { const r = root(k); if (!by.has(r)) by.set(r, []); by.get(r).push(s); });
  const marks = l => l.map(s => s.at).sort((p, q) => p - q).reduce((o, x) => { if (!o.length || x - o[o.length - 1] > T) o.push(x); return o; }, []);
  return [...by.values()].map(l => ({h:l.filter(s => s.h), v:l.filter(s => !s.h)})).filter(g => g.h.length > 1 && g.v.length > 1).map(g => ({...g, xs:marks(g.v), ys:marks(g.h)})).filter(g => g.xs.length > 2 || g.ys.length > 2);
}
// the cell a point is in: {row, col, x0, x1, y0, y1}, or null (not between four lines of it)
export function cellAt(g, x, y){
  let l = null, r = null, t = null, b = null;
  for (const s of g.v) if (y > s.a - 1 && y < s.b + 1) { if (s.at <= x && (!l || s.at > l.at)) l = s; if (s.at > x && (!r || s.at < r.at)) r = s; }
  for (const s of g.h) if (x > s.a - 1 && x < s.b + 1) { if (s.at <= y && (!t || s.at > t.at)) t = s; if (s.at > y && (!b || s.at < b.at)) b = s; }
  if (!l || !r || !t || !b) return null;
  const n = (list, z) => { let k = 0; while (k + 1 < list.length && list[k + 1] <= z + 1) k++; return k; };
  return {row:n(g.ys, t.at), col:n(g.xs, l.at), x0:l.at, x1:r.at, y0:t.at, y1:b.at};
}

const LIST_MARK = /^(?:[(（〔【]?(?:[0-9０-９]{1,3}|[一二三四五六七八九十百]{1,4}|[甲乙丙丁戊己庚辛壬癸]|[A-Za-z]|[ivxIVX]{1,4}|[①-⑳])[.．、:：)）〕】]?|第[一二三四五六七八九十百0-9０-９]{1,5}[條章節款項點]|[•●■◆○◇□‧·※*＊\-–—])$/;
const way = it => it.vert ? (it.rot + 90) % 360 : it.rot, same = (a, b) => a.rot === b.rot && !!a.vert === !!b.vert;
export const inRow = (a, b) => same(a, b) && Math.abs(a.base - b.base) < Math.min(a.fs, b.fs) * .5;

/* tables without lines: rows of pieces that stand apart (three or more, or two with three columns), the gaps in line from
   row to row; a line of text right across, a numbered list or the lines of a paragraph are none. Sets lab[k]. */
function looseTables(C, lab){
  const lines = []; let p = null, L = null, g = null;
  C.forEach((c, k) => {   // the lines, each cut where there is a wide gap
    if (lab[k]) { L = null; return; } if (!c.ch.trim()) return;
    const it = c.it, w = it.a1 - it.a0, a = it.a0 + w * c.f0, b = it.a0 + w * c.f1;
    if (!L || !inRow(p, it) || a < g.b - it.fs * .5) { lines.push(L = {it, base:it.base, fs:it.fs, g:[]}); g = null; }
    if (!g || a - g.b > it.fs * .75) L.g.push(g = {a, b, from:k, to:k + 1, t:''});
    g.b = Math.max(g.b, b); g.to = k + 1; g.t += c.ch; p = it;
  });
  const glue = (l, n, m) => { const x = l.g[n], y = l.g[n + m - 1]; l.g.splice(n, m, {a:x.a, b:y.b, from:x.from, to:y.to, t:l.g.slice(n, n + m).map(z => z.t).join('')}); };
  for (const l of lines) {
    for (let n = 0; n < l.g.length; n++) {   // a heading spread out (品    名): one piece
      let m = n; while (m < l.g.length && /^[\u3400-\u9fff]$/.test(l.g[m].t) && (m === n || l.g[m].a - l.g[m - 1].b < l.fs * 3.5)) m++;
      if (m - n > 1 && m - n < 5) glue(l, n, m - n);
    }
    if (l.g.length === 2 && LIST_MARK.test(l.g[0].t)) glue(l, 0, 2);   // (1. and the text beside it: a list)
  }
  const over = (x, y) => Math.min(x.b, y.b) - Math.max(x.a, y.a) > 0, down = (x, y) => x.it.vert ? x.base - y.base : y.base - x.base, many = l => l.g.length > 1;
  const columns = l => { const out = []; l.slice().sort((x, y) => x.a - y.a).forEach(x => { const c = out[out.length - 1]; if (c && x.a < c.b) c.b = Math.max(c.b, x.b); else out.push({a:x.a, b:x.b}); }); return out; };
  for (let n = 0; n < lines.length; n++) {
    if (!many(lines[n])) continue;
    let last = n, all = [lines[n]];   // (as far as the last line in pieces, with at most 6 lines of one piece between two of them: cells of several lines, or nearly empty rows)
    for (let m = n + 1; m < lines.length && m - last <= 7; m++) {
      const l = lines[m], cols = columns(all.flatMap(o => o.g)); if (!same(l.it, lines[n].it) || Math.abs(down(lines[last], l)) > l.fs * 10 || l.g.some(x => cols.filter(c => over(c, x)).length > 1)) break;
      if (many(l)) { last = m; all.push(l); }
    }
    // the columns: where the pieces of the rows stand, one over the other (a heading over several columns does not join them)
    const cols = columns(all.flatMap(l => l.g.filter(x => all.filter(o => o !== l && o.g.filter(y => over(x, y)).length > 1).length < Math.max(2, all.length / 2))));
    if (cols.length < 2 || all.length < 2 || (all.length < 3 && cols.length < 3)) { n = last; continue; }
    const colOf = x => { let k = cols.findIndex(c => over(c, x)); if (k < 0) { k = cols.findIndex(c => c.a > x.a); k = k < 0 ? cols.length - 1 : Math.max(0, k - 1); } return k; };
    const steps = all.map((l, k) => k ? down(all[k - 1], l) : 0).filter(d => d > 0).sort((a, b) => a - b), step = steps[steps.length >> 1] || Infinity;
    const close = (x, y) => { const d = down(x, y); return d > 0 && d < Math.min(y.fs * 1.75, step * .8); };   // (the next line of the same cell)
    while (last + 1 < lines.length && !many(lines[last + 1]) && same(lines[last + 1].it, lines[n].it) && close(lines[last], lines[last + 1]) && cols.filter(c => over(c, lines[last + 1].g[0])).length === 1) last++;
    const own = lines.slice(n, last + 1), T = {}; let rows = 0;
    own.forEach((l, k) => {
      const q = own[k - 1]; l.c0 = colOf(l.g[0]); l.c1 = colOf(l.g[l.g.length - 1]);
      if (q && l.c0 > q.c1 && down(q, l) < q.fs * .4) {   // beside, or back up beside, what came before: the same row — and the lines of the cell before it are one cell
        let j = k - 1; while (j > 0 && !many(own[j]) && own[j - 1].c1 === own[j].c0 && (down(own[j - 1], l) < l.fs * .4 || close(own[j - 1], own[j])) && down(own[j - 1], own[j]) > 0) j--;
        for (let m = j; m <= k; m++) l.row = own[m].row = own[j].row;
      } else if (q && !many(l) && l.c0 === q.c1 && close(q, l)) l.row = q.row;
      else l.row = rows++;
    });
    for (const l of own) for (const x of l.g) { const col = colOf(x), o = {T, row:l.row, col, right:cols[col].b, left:cols[col].a}; for (let k = x.from; k < x.to; k++) lab[k] = o; }
    n = last;
  }
}
// which cell each character is in: [{T, row, col, left, right} or null] (T: one object for each table)
export function cellsOf(C, grids, W, H){
  const lab = C.map(() => null);
  for (const g of grids) {
    const T = {}, seen = new Map();   // (a cell with a whole text in it — a frame around the page, the sheet of a drawing — is none)
    C.forEach((c, k) => { if (lab[k] || !c.ch.trim() || way(c.it) !== 0) return; const q = cellAt(g, c.x + c.w / 2, c.y + c.h / 2); if (!q) return;
      const key = q.row + ':' + q.col, o = seen.get(key) || {T, row:q.row, col:q.col, left:q.x0, right:q.x1, big:(q.x1 - q.x0) * (q.y1 - q.y0) > W * H * .35, bases:new Set()}; seen.set(key, o); o.bases.add(Math.round(c.it.base)); lab[k] = o; });
    C.forEach((c, k) => { if (lab[k] && lab[k].T === T && (lab[k].big || lab[k].bases.size > 14)) lab[k] = null; });
  }
  looseTables(C, lab);
  for (let k = 1; k < C.length; k++) if (!lab[k] && !C[k].ch.trim()) lab[k] = lab[k - 1];   // (a space: with what is before it)
  return lab;
}

// characters in a row as text: a new line where the line changes, a space where there is a gap
export function plainText(l){
  let t = '';
  l.forEach((c, k) => {
    const p = k && l[k - 1];
    if (p && p.it !== c.it) { if (!inRow(p.it, c.it) || c.it.a0 < p.it.a0) t = t.trimEnd() + '\n'; else if (c.it.a0 - p.it.a1 > c.it.fs * .2 && !/\s$/.test(t) && c.ch.trim()) t += ' '; }
    t += c.ch;
  });
  return t.trim();
}
// what is in one cell, on one line: a line that went on to the next is joined to it; after one that ended early, a space
function cellText(l, o){
  const rows = []; l.forEach((c, k) => { if (!k || (l[k - 1].it !== c.it && (!inRow(l[k - 1].it, c.it) || c.it.a0 < l[k - 1].it.a0))) rows.push([]); rows[rows.length - 1].push(c); });
  let t = '', end = null;
  for (const r of rows) {
    const s = plainText(r).replace(/\s+/g, ' '); if (!s) continue; const a = r.find(c => c.ch.trim()), z = r.filter(c => c.ch.trim()).pop();
    const early = end && way(z.it) === 0 && o.right - (end.x + end.w) > end.it.fs * 2.5 && Math.abs(a.x - o.left) < end.it.fs * 1.2;
    t += (t && (early || (/[\w.,;:)%]$/.test(t) && /^[\w(]/.test(s))) ? ' ' : '') + s; end = z;
  }
  return t;
}
// a selection C[lo..hi) as text, and the size of the tables in it: {t, rows, cols, all: nothing but one table}
export function selectionText(C, lab, lo, hi){
  const out = [], tabs = new Map(); let run = [], rows = 0, cols = 0;
  for (let k = lo; k < hi; k++) { const o = lab[k]; if (o && !tabs.has(o.T)) tabs.set(o.T, {cs:new Set(), l:null}); if (o && C[k].ch.trim()) tabs.get(o.T).cs.add(o.col); }
  const flush = () => { const t = plainText(run); if (t) out.push(t); run = []; };
  for (let k = lo; k < hi; k++) {
    const o = lab[k], G = o && tabs.get(o.T); if (!o || G.cs.size < 2) { run.push(C[k]); continue; }   // (within one column: as any text)
    if (!G.l) { flush(); G.l = new Map(); out.push(G); }
    const key = o.row + ':' + o.col; if (!G.l.has(key)) G.l.set(key, {o, c:[]}); G.l.get(key).c.push(C[k]);
  }
  flush();
  const t = out.map(G => { if (typeof G === 'string') return G;
    const c0 = Math.min(...G.cs), c1 = Math.max(...G.cs), R = [...new Set([...G.l.values()].map(x => x.o.row))].sort((a, b) => a - b); rows += R.length; cols = Math.max(cols, c1 - c0 + 1);
    return R.map(r => Array.from({length:c1 - c0 + 1}, (_, k) => { const x = G.l.get(r + ':' + (c0 + k)); return x ? cellText(x.c, x.o) : ''; }).join('\t')).join('\n'); }).join('\n');
  return {t, rows, cols, all:out.length === 1 && rows > 0};
}
