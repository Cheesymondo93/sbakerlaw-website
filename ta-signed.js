/* TA form presets for the PDF Combiner & Editor.
   Takes the TA6, TA7 and TA10 completed online plus the scanned signed pages, in any
   order, works out which is which, puts each form in its own column, swaps the unsigned
   signature page for the signed one and exports each form as its own flattened PDF. Runs after the main script in
   pdf-merger.html and uses its helpers (registerDoc, renderPage, download and so on).
   Scanned pages are read with this site's own copy of Tesseract; no page leaves the tab. */
'use strict';
(() => {
  const FORMS = {
    TA6: { name: 'Property Information Form', pages: 20, code: /\bta\s?[6g]\b/g, title: /property information form/g,
      cues: [/consents (that are )?attached/, /given under any covenants/, /green deal/, /ev charging points/] },
    TA7: { name: 'Leasehold Information Form', pages: 9, code: /\bta\s?7\b/g, title: /leasehold information form/g,
      cues: [/landlord.?s certificate/, /additional information about any of your/] },
    TA10: { name: 'Fittings and Contents Form', pages: 8, code: /\bta\s?[1il][0o]\b/g, title: /fittings and contents form/g,
      cues: [/television and telephone/, /stock of fuel/, /satellite dish/, /liquefied petroleum/] },
  };
  const CODES = Object.keys(FORMS);
  // 'pages' is the length of the current edition, used only when a form's text can't be recognised
  const PRESETS = {
    leasehold: { title: 'Leasehold sale: TA6, TA7 and TA10', want: ['TA6', 'TA7', 'TA10'] },
    freehold: { title: 'Freehold sale: TA6 and TA10', want: ['TA6', 'TA10'] },
    any: { title: 'Any TA6, TA7 or TA10', want: [] },
  };

  // ---- which form, and which page of it, is this? ----
  // The forms print their code in the header or footer, so the edges of the page count
  // for more than a passing mention of another form in a question.
  function classify(lines) {
    const clean = a => a.join('\n').toLowerCase().replace(/[‘’]/g, "'").replace(/[ \t]+/g, ' ');
    lines = lines.filter(l => l.trim());
    const all = clean(lines), edge = clean(lines.length > 10 ? [...lines.slice(0, 4), ...lines.slice(-5)] : lines);
    const hits = (re, s) => (s.match(re) || []).length;
    const score = CODES.map(c => {
      const f = FORMS[c];
      return { c, n: 4 * Math.min(2, hits(f.code, edge)) + 3 * Math.min(1, hits(f.title, edge)) + Math.min(2, hits(f.code, all) + hits(f.title, all)) + 2 * f.cues.filter(r => r.test(all)).length };
    }).sort((a, b) => b.n - a.n);
    const form = score[0].n >= 3 && score[0].n > score[1].n ? score[0].c : null;
    const pn = [...all.matchAll(/page\s*(\d{1,2})\s*of\s*(\d{1,2})/g)].pop();
    let page = pn ? +pn[1] : null, total = pn ? +pn[2] : null;
    if (page > total) page = total = null;
    const sign = /each seller should sign/.test(all) || (hits(/\bsigned\b/g, all) >= 2 && hits(/\bdated\b/g, all) >= 1);
    return { form, page, total, sign: !!form && (sign || (page !== null && page === total)) };
  }

  async function textLines(pg) {
    const rows = [];
    for (const it of (await pg.getTextContent()).items) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5];
      let r = rows.find(q => Math.abs(q.y - y) < 3); if (!r) rows.push(r = { y, items: [] });
      r.items.push({ x, s: it.str });
    }
    return rows.sort((a, b) => b.y - a.y).map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.s).join(' '));
  }

  // ---- has this page been signed? ----
  // Looks for a pen stroke beside the "Signed" labels: a joined-up mark much larger than a
  // printed or typed letter. Returns true, false, or null if the labels can't be found.
  function hasSignature(c, labels, k, form) { // labels: { x, y, w } in canvas pixels, y at the baseline; k: pixels per point
    if (!labels.length) return null;
    const left = Math.max(0, Math.round(Math.min(...labels.map(l => l.x + l.w)) + 3 * k));
    const top = Math.max(0, Math.round(Math.min(...labels.map(l => l.y)) - 28 * k)), bottom = Math.min(c.height, Math.round(Math.max(...labels.map(l => l.y)) + 10 * k));
    const W = Math.round(c.width * (form === 'TA10' ? .62 : .8)) - left, H = bottom - top; if (W < 10 || H < 10) return null; // the TA10 has its dates to the right of the signatures
    const d = c.getContext('2d').getImageData(left, top, W, H).data, ink = new Uint8Array(W * H);
    for (let i = 0; i < ink.length; i++) if (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11 < 150) ink[i] = 1;
    for (const l of labels) for (const m of l.mask || []) // printed words, whose letters can run together in a scan
      for (let y = Math.max(0, m.y0 - top); y < Math.min(H, m.y1 - top); y++) for (let x = Math.max(0, m.x0 - left); x < Math.min(W, m.x1 - left); x++) ink[y * W + x] = 0;
    const stack = [];
    for (let s = 0; s < ink.length; s++) {
      if (!ink[s]) continue;
      let x0 = W, x1 = 0, y0 = H, y1 = 0; ink[s] = 0; stack.push(s);
      while (stack.length) {
        const q = stack.pop(), x = q % W, y = (q - x) / W;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let yy = Math.max(0, y - 2); yy <= Math.min(H - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(W - 1, x + 2); xx++) { const j = yy * W + xx; if (ink[j]) { ink[j] = 0; stack.push(j); } }
      }
      const w = x1 - x0, h = y1 - y0;
      if (Math.max(w, h) >= 16 * k && h >= 4 * k && h > w * .05) return true; // not a ruled or dotted line
    }
    return false;
  }
  async function draught(pg, rot) {
    const rotation = (pg.rotate + rot) % 360, v1 = pg.getViewport({ scale: 1, rotation });
    const vp = pg.getViewport({ scale: 2300 / Math.max(v1.width, v1.height), rotation });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    return { c, vp };
  }
  async function textPageSigned(pg, form) {
    const { c, vp } = await draught(pg, 0), labels = [];
    for (const it of (await pg.getTextContent()).items) if (/^\s*signed\b/i.test(it.str || '')) {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]); labels.push({ x, y, w: 36 * vp.scale });
    }
    const res = hasSignature(c, labels, vp.scale, form); c.width = c.height = 0; return res;
  }
  function scanSigned(c, blocks, k, form) {
    const words = (blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words)));
    const mask = words.filter(w => /s[il1]gned|dated/i.test(w.text)).map(({ bbox: b }) => ({ x0: b.x0 - 3, x1: Math.min(b.x1, b.x0 + Math.round(40 * k)) + 3, y0: b.y0 - 3, y1: b.y1 + 3 }));
    const labels = words.filter(w => /^\W*s[il1]gned/i.test(w.text) && w.bbox.x0 < c.width * .3).map(({ bbox: b }) => ({ x: b.x0, y: b.y1, w: 36 * k, mask }));
    // the TA10's labels run into dotted lines and are often missed, so fall back to where they are printed
    if (!labels.length && form === 'TA10') for (const y of [639, 665]) labels.push({ x: c.width * .05, y: c.height * y / 842, w: 36 * k, mask });
    return hasSignature(c, labels, k, form);
  }

  // ---- reading scanned pages ----
  let ocrWorker = null;
  function ocr() {
    if (ocrWorker) return ocrWorker;
    const abs = p => new URL(p, location.href).href;
    ocrWorker = (async () => {
      if (!window.Tesseract) await new Promise((res, rej) => {
        const s = document.createElement('script'); s.src = 'assets/js/ocr/tesseract.min.js';
        s.onload = res; s.onerror = () => rej(new Error('text reader not available')); document.head.appendChild(s);
      });
      const w = await Tesseract.createWorker('eng', 1, {
        workerPath: abs('assets/js/ocr/worker.min.js'), corePath: abs('assets/js/ocr/core/'), langPath: abs('assets/js/ocr/lang'),
        workerBlobURL: false, cacheMethod: 'none',
      });
      await w.setParameters({ tessedit_pageseg_mode: '4' });
      return w;
    })();
    ocrWorker.catch(() => { ocrWorker = null; });
    return ocrWorker;
  }
  function isBlank(c) {
    // ignore the outer edge, where scanners leave shadows
    const mx = Math.round(c.width * .06), my = Math.round(c.height * .06);
    const d = c.getContext('2d').getImageData(mx, my, c.width - 2 * mx, c.height - 2 * my).data;
    let dark = 0, n = 0; for (let i = 0; i < d.length; i += 16) { n++; if (d[i] + d[i + 1] + d[i + 2] < 420) dark++; }
    return dark / n < 0.0008;
  }
  async function readScan(pg) {
    let best = null;
    for (const rot of [0, 180, 90, 270]) { // most scans are upright; try the others only if it can't be placed
      const { c, vp } = await draught(pg, rot);
      if (rot === 0 && isBlank(c)) return { form: null, page: null, total: null, sign: false, blank: true, rot: 0 };
      const r = await (await ocr()).recognize(c, {}, { text: true, blocks: true });
      const cls = { ...classify((r.data.text || '').split('\n')), rot, conf: r.data.confidence || 0 };
      if (cls.form && cls.sign) cls.signed = scanSigned(c, r.data.blocks, vp.scale, cls.form);
      c.width = c.height = 0;
      if (cls.form) return cls;
      if (!best || cls.conf > best.conf + 15) best = cls;
    }
    return best;
  }

  // ---- state for the open dialog ----
  let T = null;
  const dlg = $('taDlg');
  const say = (msg, frac) => {
    $('taMsg').textContent = msg || '';
    $('taProg').hidden = frac == null; if (frac != null) $('taBar').style.width = (frac * 100).toFixed(1) + '%';
  };

  async function readDoc(doc, label, at, share) {
    const n = doc.pdf.numPages, out = [];
    for (let i = 0; i < n; i++) {
      const lines = await textLines(await doc.pdf.getPage(i + 1));
      out.push({ ...classify(lines), rot: 0, chars: lines.join('').replace(/\s/g, '').length });
    }
    // Pages with no text are scans. So are files whose hidden text (added by some office scanners) made no sense.
    const known = out.some(c => c.form);
    const todo = out.map((c, i) => i).filter(i => !out[i].form && (out[i].chars < 60 || !known));
    for (const [k, i] of todo.entries()) {
      say(`Reading ${label}, scanned page ${k + 1} of ${todo.length}…`, at + share * k / todo.length);
      out[i] = await readScan(await doc.pdf.getPage(i + 1));
    }
    for (const [i, c] of out.entries()) if (c.sign && c.signed === undefined) c.signed = await textPageSigned(await doc.pdf.getPage(i + 1), c.form);
    // too little recognised to be sure: go by the number of pages
    const guess = CODES.find(f => FORMS[f].pages === n && out.every(c => !c.form || c.form === f) && out.filter(c => c.form).length < n / 2);
    if (guess) for (const [i, c] of out.entries()) Object.assign(c, { form: guess, page: i + 1, total: n, sign: i === n - 1, signed: null, guessed: true });
    return out;
  }

  // Split a file into runs of pages belonging to one form. A run that has page 1 (or most
  // of the pages) is a completed form; anything else is a loose page, such as a signed back page.
  function sortPages(doc, cls) {
    const pages = pagesFromDoc(doc); const runs = []; let run = null;
    pages.forEach((p, i) => {
      const c = cls[i]; p.rot = c.rot; const item = { p, c };
      if (!c.form) {
        if (run && isBody(run)) run.items.push(item); else runs.push(run = { form: null, items: [item], last: 0 });
        return;
      }
      if (!run || run.form !== c.form || (c.page !== null && c.page <= run.last)) runs.push(run = { form: c.form, items: [], last: 0 });
      run.items.push(item); if (c.page) run.last = c.page;
    });
    for (const r of runs) {
      if (!isBody(r)) { r.items.forEach(it => T.loose.push({ id: uid('s'), doc, ...it, target: '' })); continue; }
      const nums = r.items.some(it => it.c.page);
      let at = r.items.findIndex(it => it.c.form && it.c.sign);
      if (at < 0 && !nums) at = r.items.length - 1; // no page numbers to go by
      T.bodies.push({ id: uid('b'), form: r.form, doc, items: r.items, signAt: at, drop: null, name: '' });
    }
  }
  const isBody = r => !!r.form && (r.items.some(it => it.c.page === 1) || r.items.length >= Math.max(3, (r.items.find(it => it.c.total)?.c.total || 0) / 2));

  async function addFiles(files) {
    if (!files.length || !T || T.busy) return;
    const my = T; my.busy = true; refreshButtons(); const problems = [];
    for (const [n, file] of files.entries()) {
      const at = n / files.length;
      try {
        say(`Opening ${file.name}…`, at);
        let bytes = new Uint8Array(await file.arrayBuffer());
        if (!/pdf/i.test(file.type) && !/\.pdf$/i.test(file.name)) {
          if (!/^image\//.test(file.type)) { problems.push(`${file.name} is not a PDF or image, so it was skipped.`); continue; }
          bytes = await imageToPdf(bytes, file.type);
        }
        const doc = await registerDoc(bytes, file.name); my.docs.push(doc);
        const cls = await readDoc(doc, file.name, at, 1 / files.length);
        if (T !== my) return;
        sortPages(doc, cls);
      } catch (e) {
        if (T !== my) return;
        console.error(e); problems.push(`${file.name} could not be read: ${e.message || e}`);
      }
    }
    my.busy = false; my.problems = problems;
    for (const b of my.bodies) if (!b.name) {
      const same = my.bodies.filter(x => x !== b && x.form === b.form && x.name).length;
      b.name = `Signed ${b.form}${same ? ` (${same + 1})` : ''}`;
    }
    my.bodies.sort((a, b) => CODES.indexOf(a.form) - CODES.indexOf(b.form));
    // match signed pages to forms, leaving any choice already made by hand
    for (const s of my.loose) if (!s.target && !s.touched && s.c.form && s.c.sign) s.target = my.bodies.find(b => b.form === s.c.form)?.id || '';
    say(''); draw();
  }

  // ---- drawing the check screen ----
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const signedFor = b => T.loose.filter(s => s.target === b.id);
  // The unsigned page goes only if it has no signature and its replacement isn't missing one, unless the user says otherwise.
  const dropping = b => b.signAt >= 0 && signedFor(b).length > 0 && (b.drop ?? (b.items[b.signAt].c.signed !== true && signedFor(b).some(s => s.c.signed !== false)));
  const bodyLabel = b => b.form + (T.bodies.filter(x => x.form === b.form).length > 1 ? ` (${b.doc.name})` : '');
  function thumb(p, caption, cls) {
    const f = el('figure', 'ta-fig ' + (cls || '')); const box = el('div', 'thumb'); const c = document.createElement('canvas');
    const [w, h] = dispSize(p, 138); box.style.width = w + 'px'; box.style.height = h + 'px'; box.append(c);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', caption);
    f.append(box, el('figcaption', '', caption));
    renderPage(p, c, 138, Math.min(2, devicePixelRatio || 1)).catch(e => { if (e.name !== 'RenderingCancelledException') console.error(e); });
    return f;
  }
  function picker(s) {
    const lab = el('label', 'ta-pick', 'Use as '); const sel = document.createElement('select');
    sel.add(new Option('nothing, leave it out', ''));
    for (const b of T.bodies) sel.add(new Option(`${bodyLabel(b)} signed page`, b.id));
    sel.value = s.target; sel.dataset.id = s.id;
    sel.onchange = () => { s.target = sel.value; s.touched = true; draw(); dlg.querySelector(`select[data-id="${s.id}"]`)?.focus(); };
    lab.append(sel); return lab;
  }
  function looseNote(s) {
    if (s.c.blank) return 'This page looks blank.';
    if (!s.c.form) return 'Not recognised. If it is a signed page, choose its form.';
    if (!T.bodies.some(b => b.form === s.c.form)) return `This is from a ${s.c.form}, but the completed ${s.c.form} has not been added.`;
    if (!s.c.sign) return `Page ${s.c.page || '?'} of a ${s.c.form}, not its signature page.`;
    return `Recognised as the ${s.c.form} signature page.`;
  }
  function column(b) {
    const col = el('section', 'ta-card'), signed = signedFor(b), old = b.items[b.signAt], drop = dropping(b);
    const note = (t, warn) => col.append(el('p', 'ta-note' + (warn ? ' warn' : ''), t));
    col.append(el('h3', '', b.form), el('p', 'ta-sub', FORMS[b.form].name));
    const total = b.items.length + signed.length - (drop ? 1 : 0);
    col.append(el('p', 'ta-sub', `${b.doc.name}: ${b.items.length} pages. Finished form: ${total} pages.`));
    if (b.items[0].c.guessed) note(`Most of its text could not be recognised. It was taken as a ${b.form} because it has ${b.items.length} pages, so please check.`, true);
    const row = el('div', 'ta-row');
    if (old) row.append(thumb(old.p, `Page ${b.signAt + 1}, ${drop ? 'removed' : 'kept'}`, drop ? 'gone' : ''));
    for (const s of signed) { const f = thumb(s.p, `Signed page, from ${s.p.name}, page ${s.p.idx + 1}`, 'new'); f.append(picker(s)); row.append(f); }
    col.append(row);
    if (!signed.length) note('No signed page matched yet, so nothing will be removed.', true);
    else if (!old) note('This form has no signature page of its own, so the signed page goes on the end.');
    else {
      const lab = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.checked = drop; cb.dataset.drop = b.id;
      cb.onchange = () => { b.drop = cb.checked; draw(); dlg.querySelector(`[data-drop="${b.id}"]`)?.focus(); };
      lab.append(cb, ` Remove page ${b.signAt + 1} of the completed form`); col.append(lab);
      if (old.c.signed === true) note(`Page ${b.signAt + 1} of the completed form seems to have a signature on it already. Please check which page to keep.`, true);
      else if (old.c.signed === null) note(`Could not tell whether page ${b.signAt + 1} is signed. Please check it.`, true);
      if (signed.some(s => s.c.signed == null)) note('Could not check the scanned page for a signature. Please check it.', true);
      if (signed.every(s => s.c.signed === false)) note('No signature could be seen on the scanned page. Please check it.', true);
      if (drop && old.p.fields.some(f => f.value && f.value !== 'Off' && !/sign|date/i.test(f.name))) note('The page being removed has answers on it. Check that the signed page shows the same ones.');
    }
    const end = el('div', 'ta-export'), lab = el('label', '', 'File name'), inp = el('input'), btn = el('button', 'primary', `Export ${b.form}`);
    inp.type = 'text'; inp.value = b.name; inp.oninput = () => { b.name = inp.value; };
    btn.dataset.export = b.id; btn.onclick = () => finish([b], async files => { download(files[0].bytes, files[0].name); say(`Exported ${files[0].name}, ${fmtSize(files[0].bytes.length)}.`); });
    lab.append(inp); end.append(lab, btn); col.append(end);
    return col;
  }
  function draw() {
    const list = $('taList'); list.replaceChildren();
    for (const m of T.problems) list.append(el('p', 'ta-note warn', m));
    if (T.bodies.length || T.loose.length) {
      const cols = el('div', 'ta-cols');
      for (const f of CODES) {
        const mine = T.bodies.filter(b => b.form === f);
        if (mine.length) cols.append(...mine.map(column));
        else if (T.want.includes(f)) { const c = el('section', 'ta-card none'); c.append(el('h3', '', f), el('p', 'ta-sub', FORMS[f].name), el('p', 'ta-note', `No completed ${f} added yet.`)); cols.append(c); }
      }
      list.append(cols);
    }
    const spare = T.loose.filter(s => !s.target);
    if (spare.length) {
      const card = el('section', 'ta-card'), row = el('div', 'ta-row'); card.append(el('h3', '', 'Pages not used'), row);
      for (const s of spare) { const f = thumb(s.p, `${s.p.name}, page ${s.p.idx + 1}`); f.append(el('p', 'ta-note', looseNote(s))); if (T.bodies.length) f.append(picker(s)); row.append(f); }
      list.append(card);
    }
    refreshButtons();
  }
  function refreshButtons() {
    const n = T.bodies.length, some = !!(n || T.loose.length);
    $('taAdd').disabled = T.busy; $('taAdd').textContent = some ? 'Add more files' : 'Choose files';
    $('taDrop').classList.toggle('small', some);
    $('taSave').disabled = $('taOpen').disabled = T.busy || !n;
    $('taSave').textContent = n > 1 ? `Export all ${n}` : 'Export all';
    dlg.querySelectorAll('[data-export]').forEach(b => { b.disabled = T.busy; });
  }

  // ---- building the finished forms ----
  // Draws each field's own appearance on to the page and removes the field, so the signed
  // form can't be edited. (pdf-lib's own flatten stops at the rich text fields in TA forms.)
  async function flattenFields(src) {
    const { PDFName, PDFDict, PDFStream, PDFArray, PDFNumber, PDFString, PDFHexString, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = PDFLib;
    const N = PDFName.of, ctx = src.context; let helv = null;
    const acro = src.catalog.lookup(N('AcroForm')); const dr = acro instanceof PDFDict ? acro.lookup(N('DR')) : null;
    const inherited = (d, k) => { for (let i = 0; d instanceof PDFDict && i < 12; i++) { const v = d.lookup(N(k)); if (v) return v; d = d.lookup(N('Parent')); } };
    const nums = (a, def) => a instanceof PDFArray ? a.asArray().map(x => { const v = ctx.lookup(x); return v instanceof PDFNumber ? v.asNumber() : 0; }) : def;
    for (const page of src.getPages()) {
      const an = page.node.Annots(); if (!an) continue;
      for (let k = 0; k < an.size(); k++) {
        const w = ctx.lookup(an.get(k)); if (!(w instanceof PDFDict) || w.lookup(N('Subtype')) !== N('Widget')) continue;
        an.remove(k--);
        const type = inherited(w, 'FT'), ff = inherited(w, 'Ff')?.asNumber?.() || 0, flags = w.lookup(N('F'))?.asNumber?.() || 0;
        // skip hidden fields and buttons such as Print or Reset, but keep picture buttons: the TA forms use those for signature images
        const picture = w.lookup(N('MK'))?.lookup?.(N('TP'))?.asNumber?.() === 1;
        if (flags & (2 | 32) || (type === N('Btn') && ff & 65536 && !picture)) continue;
        const [x0, y0, x1, y1] = normRect(nums(w.lookup(N('Rect')), [0, 0, 0, 0]));
        let ap = w.lookup(N('AP')); ap = ap instanceof PDFDict ? ap.get(N('N')) : null;
        if (ctx.lookup(ap) instanceof PDFDict) { const st = w.lookup(N('AS')); ap = st ? ctx.lookup(ap).get(st) : null; }
        const form = ap && ctx.lookup(ap);
        if (form instanceof PDFStream) {
          const box = normRect(nums(form.dict.lookup(N('BBox')), [0, 0, x1 - x0, y1 - y0])), m = nums(form.dict.lookup(N('Matrix')), [1, 0, 0, 1, 0, 0]);
          const xs = [], ys = [];
          for (const x of [box[0], box[2]]) for (const y of [box[1], box[3]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); }
          const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
          if (!bw || !bh) continue;
          const sx = (x1 - x0) / bw, sy = (y1 - y0) / bh;
          form.dict.set(N('Type'), N('XObject')); form.dict.set(N('Subtype'), N('Form'));
          const res = form.dict.lookup(N('Resources'));
          if (dr && !(res instanceof PDFDict)) form.dict.set(N('Resources'), dr);
          else if (dr && !res.lookup(N('Font')) && dr.get(N('Font'))) res.set(N('Font'), dr.get(N('Font')));
          const name = page.node.newXObject('Fld', ap === form ? ctx.register(form) : ap);
          page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, x0 - bx * sx, y0 - by * sy), drawObject(name), popGraphicsState());
        } else if (type === N('Tx') || type === N('Ch')) { // a value saved without an appearance
          const v = inherited(w, 'V'); if (!(v instanceof PDFString || v instanceof PDFHexString)) continue;
          const t = v.decodeText().replace(/\r\n?/g, '\n').trim(); if (!t) continue;
          helv = helv || await src.embedFont(StandardFonts.Helvetica);
          const multi = type === N('Tx') && ff & 4096, size = multi ? 9 : Math.max(6, Math.min(11, (y1 - y0) * 0.65));
          page.drawText(safeText(helv, multi ? t : t.replace(/\n/g, ' ')), { x: x0 + 2, y: multi ? y1 - size - 1 : y0 + (y1 - y0 - size) / 2 + size * 0.22, size, font: helv, lineHeight: size * 1.15, ...(multi ? { maxWidth: x1 - x0 - 4 } : {}) });
        }
      }
    }
    src.catalog.delete(N('AcroForm'));
    return src;
  }

  async function buildForm(b, title) {
    const out = await PDFDocument.create(); out.setTitle(title);
    const loaded = new Map();
    const source = async doc => {
      if (!loaded.has(doc.id)) {
        // an encrypted PDF can't be copied page by page, so its pages go in as images
        const bytes = doc.encrypted ? await rasterize(doc.bytes, 200, 0.88, null, doc.pdf) : doc.bytes;
        loaded.set(doc.id, await flattenFields(await PDFDocument.load(bytes, { updateMetadata: false })));
      }
      return loaded.get(doc.id);
    };
    const signed = signedFor(b).map(s => ({ doc: s.doc, p: s.p })), drop = dropping(b), plan = [];
    b.items.forEach((it, i) => {
      if (i !== b.signAt || !drop) plan.push({ doc: b.doc, p: it.p });
      if (i === b.signAt) plan.push(...signed);
    });
    if (b.signAt < 0) plan.push(...signed);
    const got = new Map(); // copy each file's pages in one go, so fonts and images are shared
    for (const doc of new Set(plan.map(x => x.doc))) {
      const mine = plan.filter(x => x.doc === doc);
      (await out.copyPages(await source(doc), mine.map(x => x.p.idx))).forEach((pg, i) => got.set(mine[i], pg));
    }
    for (const x of plan) {
      const pg = out.addPage(got.get(x));
      if (x.p.rot) pg.setRotation(degrees((pg.getRotation().angle + x.p.rot) % 360));
    }
    return out.save({ useObjectStreams: true });
  }

  async function makeFiles(bodies) {
    const used = new Set(), files = [], size = $('taSize').value, comp = $('taComp').value;
    for (const [i, b] of bodies.entries()) {
      const at = f => say(`Building the ${b.form}…`, (i + f) / bodies.length);
      at(0); await tick();
      let bytes = await buildForm(b, `${b.form} ${FORMS[b.form].name}`);
      if (size) bytes = await normalisePdf(bytes, size);
      if (comp) {
        const [dpi, q] = COMP[comp], small = await rasterize(bytes, dpi, q, at);
        if (small.length < bytes.length) bytes = small; // the fields are flattened either way
      }
      const base = b.name.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-') || `Signed ${b.form}`;
      let n = base, k = 2; while (used.has(n)) n = `${base} (${k++})`; used.add(n);
      files.push({ name: n + '.pdf', bytes });
    }
    return files;
  }
  async function finish(bodies, then) {
    if (!T || T.busy || !bodies.length) return;
    const my = T; my.busy = true; refreshButtons();
    try { const files = await makeFiles(bodies); if (T === my) await then(files); }
    catch (e) { console.error(e); if (T === my) say('The files could not be built: ' + (e.message || e)); }
    if (T === my) { my.busy = false; refreshButtons(); }
  }

  // ---- the dialog ----
  function open(key) {
    const pr = PRESETS[key]; if (!pr) return;
    clear();
    T = { want: pr.want, docs: [], bodies: [], loose: [], problems: [], busy: false };
    $('taTitle').textContent = pr.title; $('taSize').value = 'a4'; $('taComp').value = 'medium';
    say(''); draw(); dlg.showModal();
  }
  function clear() {
    for (const d of T ? T.docs : []) { S.docs.delete(d.id); d.pdf.destroy(); }
    T = null; $('taList').replaceChildren();
  }
  dlg.addEventListener('close', () => { if (!dlg.open) clear(); }); // may arrive after the dialog has been opened again
  for (const id of ['preset', 'ePreset']) $(id).onchange = e => { const v = e.target.value; e.target.value = ''; open(v); };
  $('taClose').onclick = () => dlg.close();
  $('taAdd').onclick = () => { $('taFiles').value = ''; $('taFiles').click(); };
  $('taFiles').onchange = e => addFiles([...e.target.files]);
  $('taSave').onclick = () => finish(T.bodies, async files => {
    for (const [i, f] of files.entries()) { if (i) await new Promise(r => setTimeout(r, 350)); download(f.bytes, f.name); }
    say(`Exported ${files.map(f => f.name).join(', ')}.` + (files.length > 1 ? ' If only one arrived, allow this site to download multiple files when the browser asks.' : ''));
  });
  $('taOpen').onclick = () => finish(T.bodies, async files => {
    const added = [];
    for (const f of files) added.push(...pagesFromDoc(await registerDoc(f.bytes, f.name)));
    snapshot(); S.pages.push(...added); dlg.close(); renderGrid(); toast(`Added ${added.length} pages`);
  });
  // keep shortcuts and dropped files from reaching the page grid behind the dialog
  dlg.addEventListener('keydown', e => e.stopPropagation());
  for (const t of ['dragenter', 'dragover', 'dragleave', 'drop']) dlg.addEventListener(t, e => {
    e.stopPropagation(); if (!hasFiles(e)) return; e.preventDefault();
    $('taDrop').classList.toggle('hot', t === 'dragover' || t === 'dragenter');
    if (t === 'drop') addFiles([...e.dataTransfer.files]);
  });
})();
