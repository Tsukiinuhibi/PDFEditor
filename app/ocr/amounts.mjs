// Review monetary punctuation against strokes in the original line. Coordinates
// are deskewed and scaled to the recognizer's 48 px height.
const digit = s => /^[0-9]$/.test(s);
const separator = s => /^[.,，．:：;；_、]$/.test(s);
const median = list => list.sort((a,b) => a-b)[list.length >> 1];

function strip(image, box) {
  const {x0,x1,y0,y1,slope} = box, k = 48/(y1-y0), w = Math.ceil((x1-x0)*k);
  if (w < 36 || w > 3072) return null;
  const g = new OffscreenCanvas(w,48).getContext('2d');
  g.setTransform(k,-slope*k,0,k,0,0);
  g.drawImage(image,-x0,-y0);
  const pixels = g.getImageData(0,0,w,48).data, ink = new Uint8Array(w*48);
  for (let i=0; i<ink.length; i++) ink[i] = (pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4;
  const bg = median(ink.slice(0,w*4));
  for (let i=0; i<ink.length; i++) ink[i] = Math.abs(ink[i]-bg);
  const contrast = ink.slice().sort()[Math.floor(ink.length*.98)];
  if (contrast < 50) return null;
  return {w,ink,k,x0,contrast};
}

function extent(scan, symbol, threshold) {
  const {w,ink,k,x0} = scan;
  const left = Math.max(0,Math.round((symbol.bbox.x0-x0)*k)+2);
  const right = Math.min(w,Math.round((symbol.bbox.x1-x0)*k)-2);
  let top = 48, bottom = -1;
  for (let x=left; x<right; x++) for (let y=2; y<46; y++) {
    if (ink[y*w+x] > threshold) { top = Math.min(top,y); bottom = Math.max(bottom,y); }
  }
  return {top,bottom};
}

// Compare the ascender and descender with nearby digits, not a fixed font.
// Use two contrast levels: a faint dollar stem can disappear under thresholding.
function measure(scan, digits, prefix, fraction) {
  const threshold = Math.max(30,scan.contrast*fraction);
  const extents = digits.map(t => extent(scan,t,threshold)).filter(t => t.bottom-t.top >= 15);
  if (extents.length < 2) return null;
  const top = median(extents.map(t => t.top)), bottom = median(extents.map(t => t.bottom));
  const mark = extent(scan,prefix,threshold);
  return {top,bottom,up:top-mark.top,down:mark.bottom-bottom};
}

// Inspect the clear space above a small punctuation mark. A comma has a tail
// below the digit baseline. A dot is compact and sits on the baseline.
function point(scan, center, ref) {
  const {w,ink,contrast} = scan, {top,bottom} = ref;
  const cap = bottom-Math.round((bottom-top)*.33);
  let dot = 0, comma = 0, peak = 0, left = w, right = 0;
  for (let x=Math.max(0,Math.round(center)-7); x<Math.min(w,Math.round(center)+8); x++) {
    let upper = 0, base = 0, tail = 0;
    for (let y=top; y<Math.min(48,bottom+8); y++) {
      const v = ink[y*w+x];
      if (y<cap) upper = Math.max(upper,v);
      else if (y<=bottom+1) base = Math.max(base,v);
      else tail = Math.max(tail,v);
    }
    if (upper > contrast*.23 || base < Math.max(29,contrast*.23) || base < upper+18) continue;
    left = Math.min(left,x); right = x+1;
    peak = Math.max(peak,base);
    if (tail >= Math.max(25,contrast*.19) && tail > base*.4) comma++;
    else if (tail < base*.45) dot++;
  }
  if (comma >= 2) return {mark:',',left,right};
  if (!comma && dot >= 3 && peak >= contrast*.28) return {mark:'.',left,right};
  return null;
}

const code = /(?:型[號号]|[編编][號号]|序[號号]|代[號号]|貨號|料號|(?:^|[^A-Za-z])(?:code|serial|sku|ref\.?|id|no\.?))[：:#-]?[A-Za-z]*$/i;
export const isIdentifier = prefix => code.test(prefix);
const money = /(?:NT|US|HK|AU|CA|NZ|TWD|USD|HKD|AUD|CAD|金[額额]|[價价]格|[合小總总][計计]|[單单][價价]|[稅税][額额]|退款|折[讓让]|付款|支出|total|price|tax|amount)[：:+−-]?$/i;
const grouped = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;
const european = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/;

// Recover a lost mark at an actual digit boundary. Narrow only the adjacent
// character boxes. Join split words only across a confirmed separator.
function insertMark(words, left, right, spot, scan) {
  const l = words.find(w => w.symbols.includes(left)), r = words.find(w => w.symbols.includes(right));
  const x0 = Math.max(left.bbox.x0,scan.x0+spot.left/scan.k);
  const x1 = Math.min(right.bbox.x1,scan.x0+spot.right/scan.k);
  left.bbox.x1 = x0; right.bbox.x0 = x1;
  const bbox = {...left.bbox,x0,x1};
  const confidence = Math.min(80,left.confidence,right.confidence);
  l.symbols.splice(l.symbols.indexOf(left)+1,0,{text:spot.mark,confidence,bbox});
  if (l !== r) {
    l.symbols.push(...r.symbols);
    l.bbox.x1 = r.bbox.x1;
    words.splice(words.indexOf(r),1);
  }
}

// A grouping pattern locates candidate gaps, never supplies missing ink.
// Keep valid comma-decimal and period-grouped amounts unchanged.
function planRepair(run, scan, ref, value, words) {
  if (grouped.test(value) || european.test(value) || /^\d+,\d{1,2}$/.test(value)) return false;
  const cents = /[.,:;，．：；_、]\d{2}$/.test(value);
  const lostPoint = /^\d{1,3}(,\d{3})+\d{2}$/.test(value);
  const integer = /^\d+$/.test(value);
  let remaining = run.filter(t => digit(t.text)).length;
  const edits = [];
  let candidate = '';
  for (let j=0; j<run.length; j++) {
    const t = run[j], prev = run[j-1], isDigit = digit(t.text);
    if (j && digit(prev.text)) {
      const places = remaining - (cents || lostPoint ? 2 : 0);
      const expected = !places && !integer ? '.' : places >= 3 && places%3 === 0 ? ',' : '';
      if (expected && t.text !== expected && (!isDigit || cents || lostPoint)) {
        const x = isDigit ? (prev.bbox.x1+t.bbox.x0)/2 : (t.bbox.x0+t.bbox.x1)/2;
        const spot = point(scan,(x-scan.x0)*scan.k,ref);
        if (spot?.mark === expected) {
          if (!isDigit) {
            candidate += expected;
            edits.push(() => { t.text = expected; });
            continue;
          }
          // Do not cut into the strokes of either adjacent digit.
          if (spot.right-spot.left >= 2 && spot.left > (prev.bbox.x0-scan.x0)*scan.k+4 &&
              spot.right < (t.bbox.x1-scan.x0)*scan.k-4) {
            candidate += expected;
            edits.push(() => insertMark(words,prev,t,spot,scan));
          }
        }
      }
    }
    if (isDigit) remaining--;
    candidate += t.text;
  }
  if (!edits.length || !(grouped.test(candidate) || /^\d+\.\d{2}$/.test(candidate))) return false;
  return () => { for (const apply of edits) apply(); };
}

// In a suspected code, an S read as a dollar sign needs two independent
// glyph readings before changing it. Never infer the letter from the label.
async function confirmGlyph(read, box, t, expected) {
  const h = box.y1-box.y0;
  for (const margin of [0,.05]) {
    const x0 = t.bbox.x0-h*margin, x1 = t.bbox.x1+h*margin;
    const y0 = box.y0+(x0-box.x0)*box.slope-h*margin;
    const glyph = await read({x0,x1,y0,y1:y0+h*(1+2*margin),slope:box.slope});
    if (glyph?.text !== expected || glyph.confidence < 75) return false;
  }
  return true;
}

// A dollar has narrow, aligned tips beyond both ends of the digit band.
function stemOffset(scan, first, {top,bottom}, maxWidth, level = .4) {
  const {w,ink,k,x0,contrast} = scan;
  const left = Math.round((first.bbox.x0-x0)*k), right = Math.round((first.bbox.x1-x0)*k);
  const width = right-left, middle = (left+right)/2;
  const tip = (y,step) => {
    let start, end;
    for (let x=left; x<right; x++) {
      if (Math.min(ink[y*w+x],ink[(y+step)*w+x]) < contrast*level) continue;
      if (end != null && x !== end) return null;
      start ??= x;
      end = x+1;
    }
    if (start == null || end-start < 2 || end-start > width*maxWidth) return null;
    const center = (start+end)/2;
    return Math.abs(center-middle) <= width*.25 ? center : null;
  };
  const upper = tip(top-1,-1), lower = tip(bottom+1,1);
  if (upper == null || lower == null || Math.abs(upper-lower) > width*.15) return null;
  return Math.max(-2,Math.min(2,Math.round((upper+lower)/2-middle)))/k;
}

// Recenter just the isolated crop; moving the word boxes could change selection.
function dollarOffset(scan, first, refs) {
  if (refs.length !== 2 || refs.some(r => r.up < 1 || r.down < 1 || r.up+r.down < 4) ||
      refs[1].up < 2 || refs[1].down < 2) return null;
  return stemOffset(scan,first,refs[1],.45);
}

// On a signed amount the minus can touch the currency box, and the model
// sometimes groups the symbol with the next digit. Reread the entire amount
// with less vertical padding. Only the prefix and one grouping comma may vary.
async function reviewSigned(read, box, run, parts, scan, refs, words, stem) {
  const [value,head,mark,tail] = parts, first = run[0];
  // A narrow character box may clip one side of the symbol. Still require
  // two rows of aligned ink at each end, plus independent whole-number reads.
  const candidate = stem && head.length > 1 && first.text === '5' && first.confidence < 95;
  const strong = candidate && stemOffset(scan,first,refs.at(-1),.65) != null;
  const faint = candidate && !strong && stemOffset(scan,first,refs.at(-1),.65,.30) != null;
  // Plan both edits before applying either. A missing comma needs real ink.
  const repair = mark !== ',' && planRepair(run,scan,refs[0],value,words);
  if (mark !== ',' && !repair) return;
  if (!strong && !faint && !repair) return;
  // Keep a reliable full-height result before trying the faint-stroke
  // fallback. A very tight crop can cut off the tail of a real comma.
  if (faint && !repair) {
    const score = await confirmDollar(read,box,run,value.slice(1),scan,refs);
    if (score) {
      first.text = '$';
      first.confidence = score;
      return 'fixed';
    }
  }
  const number = head+','+tail, currency = '$'+number.slice(1);
  const h = box.y1-box.y0, x0 = first.bbox.x0, x1 = run.at(-1).bbox.x1;
  const top = box.y0+(x0-box.x0)*box.slope;
  let agreed, strongest = 0, weakest = 100;
  // Faint tips need agreement at three increasingly tight heights. A wider
  // crop can pull in the neighboring minus and bias a weak symbol toward 5.
  const weak = repair || faint ? 'conflict' : undefined;
  for (const pad of [-.04,-.06,faint ? -.08 : .08]) {
    const y0 = top-pad*h;
    const line = await read({x0,x1,y0,y1:y0+h*(1+2*pad),slope:box.slope});
    const text = line?.text.replace(/\s/g,'');
    // Weak crops can still use the isolated glyph check. Conflicting digits,
    // cents or currency symbols must never be overridden by another attempt.
    if (!text) return weak;
    if (text !== number && !((strong || faint) && text === currency)) return 'conflict';
    if (agreed && text !== agreed) return 'conflict';
    agreed = text;
    const score = line.words[0].symbols[0].confidence;
    if (score < 55) return weak;
    strongest = Math.max(strongest,score);
    weakest = Math.min(weakest,score);
    if (!faint && pad === -.06 && strongest >= 70) break;
  }
  if (strongest < (faint ? 75 : 70)) return weak;
  if (repair) repair();
  if (agreed === currency) {
    first.text = '$';
    first.confidence = weakest;
  }
  return repair || agreed === currency ? 'fixed' : 'confirmed';
}

// The first digit can bias the model toward reading a blurred dollar as 5.
// Never accept a change to the rest of the amount, even on the fallback path.
async function confirmDollar(read, box, run, rest, scan, refs) {
  const h = box.y1-box.y0, x0 = run[0].bbox.x0;
  const top = box.y0+(x0-box.x0)*box.slope;
  const scores = [];
  for (const pad of [0,.05]) {
    const result = await read({x0,x1:run.at(-1).bbox.x1,y0:top-pad*h,y1:top+h*(1+pad),slope:box.slope});
    const text = result?.text.replace(/\s/g,'');
    if (!text || text.slice(1) !== rest || !/^[5$]/.test(text)) return 0;
    const confidence = result.words[0].symbols[0].confidence;
    if (text[0] === '5' && confidence >= 80) return 0;
    scores.push(text[0] === '$' ? confidence : 0);
  }
  if (Math.min(...scores) >= 55 && Math.max(...scores) >= 70) {
    const short = await read({x0,x1:run[1].bbox.x1,y0:top-.05*h,y1:top+1.05*h,slope:box.slope});
    if (short?.text.replace(/\s/g,'') !== '$'+rest[0]) return 0;
    const score = short.words[0].symbols[0].confidence;
    if (score >= 70) return Math.min(...scores,score);
  }
  // Keep the same horizontal bounds, changing only the vertical margin.
  // Any conflicting glyph vetoes the correction. A weak reading requires
  // an extra check with more headroom before we can accept two strong votes.
  const offset = dollarOffset(scan,run[0],refs);
  if (offset == null) return 0;
  const x1 = run[0].bbox.x1+offset;
  const votes = [];
  for (const pad of [.04,-.04,.08]) {
    const y0 = top+offset*box.slope-pad*h;
    const glyph = await read({x0:x0+offset,x1,y0,y1:y0+h*(1+2*pad),slope:box.slope});
    if (glyph?.text !== '$' || glyph.confidence < 55) return 0;
    if (glyph.confidence >= 70) votes.push(glyph.confidence);
    if (votes.length === 2 && Math.min(...votes) >= 75) return Math.min(...votes);
  }
  votes.sort((a,b) => b-a);
  return votes.length >= 2 && (votes[0]+votes[1])/2 >= 75 ? votes[1] : 0;
}

// The model's words and per-character locations drive search, export and editing.
// Keep all three representations consistent, including spaces between words.
export async function reviewAmounts(image, box, line, read) {
  if (!line || !/\d.*\d/.test(line.text)) return line;
  const a = line.words.flatMap(w => w.symbols);
  const parts = line.text.split(/(\s+)/);
  if (parts.filter(s => s.trim()).length !== line.words.length) return line;
  const spacing = new Map(line.words.map((w,i) => [w,i ? parts[i*2-1] : '']));
  let scan, changed = false;
  const h = box.y1-box.y0;
  for (let i=0; i<a.length; i++) {
    if (!digit(a[i].text)) continue;
    const start = i, prefix = a[i-1], sign = prefix?.text || '';
    while (i+1<a.length && a[i+1].bbox.x0-a[i].bbox.x1 < h*.4 &&
           (digit(a[i+1].text) || (separator(a[i+1].text) && digit(a[i+2]?.text)))) i++;
    const run = a.slice(start,i+1), digits = run.filter(t => digit(t.text));
    if (digits.length < 2) continue;
    const maybe = /^[Ss$＄]$/.test(sign);
    const left = a.slice(0,start-(maybe?1:0)).map(t => t.text).join('');
    const value = run.map(t => t.text).join('');
    const context = money.test(left) || /^[元圓]$/.test(a[i+1]?.text);
    const five = !maybe && value.startsWith('5') && digit(run[1]?.text);
    const signed = /^[+−-]$/.test(sign) && (context || i === a.length-1) &&
      /^(\d{1,3})([,;；]?)(\d{3}\.\d{2})$/.exec(value);
    // On a very blurred receipt the label itself can be unreadable. Allow
    // a standalone value or a signed amount with both separators at line end.
    const unlabelled = five && i === a.length-1 && (
      (/^[+−-]?$/.test(left) && /[.,]/.test(value)) ||
      (/[+−-]$/.test(left) && /^\d{2,4}(,\d{3})+\.\d{2}$/.test(value)));
    const identifier = isIdentifier(left);
    if ((!context && !maybe && !unlabelled && !signed) || /[%％]/.test(a[i+1]?.text) || (identifier && sign !== '$')) continue;
    if (!scan) scan = strip(image,box);
    if (!scan) return line;
    const first = maybe ? prefix : digits[0];
    const neighbors = five ? digits.slice(1) : digits;
    const refs = [.30,.44].map(f => measure(scan,neighbors,first,f)).filter(Boolean);
    if (!refs.length) continue;
    const stem = refs.some(r => r.up >= 1 && r.down >= 1 && r.up+r.down >= 4);
    if (identifier) {
      if (!stem && await confirmGlyph(read,box,prefix,'S')) {
        prefix.text = 'S'; changed = true;
      }
      continue;
    }
    if (/^[Ss]$/.test(sign)) {
      const weakStem = context && refs.some(r => r.down >= 2 || r.up >= 2);
      if ((stem && (context || grouped.test(value) || /^\d+\.\d{2}$/.test(value))) ||
          (weakStem && await confirmGlyph(read,box,prefix,'$'))) {
        prefix.text = '$'; changed = true;
      } else {
        if (context) line.reviewAmount ||= {value:sign+value};
        continue;
      }
    }
    if (signed) {
      const result = await reviewSigned(read,box,run,signed,scan,refs,line.words,stem);
      if (result === 'conflict') line.reviewAmount ||= {value:sign+value,leadingFive:five && stem};
      if (result === 'fixed') changed = true;
      if (result) continue;
    }
    if (five && stem) {
      const rest = value.slice(1);
      const valid = grouped.test(rest) || /^\d+\.\d{2}$/.test(rest) || (context && /^\d+$/.test(rest));
      const score = valid && first.confidence < 95 && await confirmDollar(read,box,run,rest,scan,refs);
      if (score) {
        first.text = '$';
        first.confidence = score;
        changed = true;
      } else {
        line.reviewAmount ||= {value:/^[+−-]$/.test(sign) ? sign+value : value,leadingFive:true};
      }
      continue;
    }
    if ((unlabelled || signed) && !context) continue;
    const repair = planRepair(run,scan,refs[0],value,line.words);
    if (repair) { repair(); changed = true; }
    else if (!grouped.test(value) && !european.test(value) && !/^\d+([.,]\d{1,2})?$/.test(value)) {
      line.reviewAmount ||= {value:(maybe ? prefix.text : '')+value};
    }
  }
  if (changed) {
    for (const w of line.words) w.text = w.symbols.map(t => t.text).join('');
    line.text = line.words.map(w => spacing.get(w)+w.text).join('');
  }
  return line;
}
