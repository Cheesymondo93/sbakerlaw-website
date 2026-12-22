/* TA form presets for the PDF Combiner & Editor.
   Takes the TA6, TA7 and TA10 completed online plus the scanned signed pages, in any
   order, works out which is which, swaps each unsigned signature page for the signed
   one and saves each form as its own PDF. Runs after the main script in
   pdf-merger.html and uses its helpers (registerDoc, renderPage, download and so on).
   Scanned pages are read with this site's own copy of Tesseract; no page leaves the tab. */
'use strict';
(() => {
  const FORMS = {
    TA6: { name: 'Property Information Form', code: /\bta\s?[6g]\b/g, title: /property information form/g,
      cues: [/consents (that are )?attached/, /given under any covenants/, /green deal/, /ev charging points/] },
    TA7: { name: 'Leasehold Information Form', code: /\bta\s?7\b/g, title: /leasehold information form/g,
      cues: [/landlord.?s certificate/, /additional information about any of your/] },
    TA10: { name: 'Fittings and Contents Form', code: /\bta\s?[1il][0o]\b/g, title: /fittings and contents form/g,
      cues: [/television and telephone/, /stock of fuel/, /satellite dish/, /liquefied petroleum/] },
  };
  const CODES = Object.keys(FORMS);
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
      const rotation = (pg.rotate + rot) % 360;
      const v1 = pg.getViewport({ scale: 1, rotation });
      const vp = pg.getViewport({ scale: 2300 / Math.max(v1.width, v1.height), rotation });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: g, viewport: vp }).promise;
      if (rot === 0 && isBlank(c)) return { form: null, page: null, total: null, sign: false, blank: true, rot: 0 };
      const r = await (await ocr()).recognize(c);
      c.width = c.height = 0;
      const cls = { ...classify((r.data.text || '').split('\n')), rot, conf: r.data.confidence || 0 };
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
      T.bodies.push({ id: uid('b'), form: r.form, doc, items: r.items, signAt: at, drop: true });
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
    my.busy = false; my.problems = problems; my.saved = '';
    my.bodies.sort((a, b) => CODES.indexOf(a.form) - CODES.indexOf(b.form));
    // match signed pages to forms, leaving any choice already made by hand
    for (const s of my.loose) if (!s.target && !s.touched && s.c.form && s.c.sign) s.target = my.bodies.find(b => b.form === s.c.form)?.id || '';
    say(''); draw();
  }

  // ---- drawing the check screen ----
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const signedFor = b => T.loose.filter(s => s.target === b.id);
  const bodyLabel = b => b.form + (T.bodies.filter(x => x.form === b.form).length > 1 ? ` (${b.doc.name})` : '');
  function thumb(p, caption, cls) {
    const f = el('figure', 'ta-fig ' + (cls || '')); const box = el('div', 'thumb'); const c = document.createElement('canvas');
    const [w, h] = dispSize(p, 150); box.style.width = w + 'px'; box.style.height = h + 'px'; box.append(c);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', caption);
    f.append(box, el('figcaption', '', caption));
    renderPage(p, c, 150, Math.min(2, devicePixelRatio || 1)).catch(e => console.error(e));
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
  function draw() {
    const list = $('taList'); list.replaceChildren();
    const notes = [...T.problems];
    if (T.bodies.length || T.loose.length) for (const f of T.want) if (!T.bodies.some(b => b.form === f)) notes.push(`No completed ${f} found yet.`);
    for (const m of notes) list.append(el('p', 'ta-note warn', m));
    for (const b of T.bodies) {
      const card = el('section', 'ta-card'), signed = signedFor(b), old = b.items[b.signAt];
      const head = el('div', 'ta-head');
      head.append(el('h3', '', `${b.form} ${FORMS[b.form].name}`), el('span', 'muted', `${b.doc.name}, ${b.items.length} pages`));
      card.append(head);
      const row = el('div', 'ta-row');
      if (old) row.append(thumb(old.p, signed.length && b.drop ? `Page ${b.signAt + 1}, removed` : `Page ${b.signAt + 1}, kept`, signed.length && b.drop ? 'gone' : ''));
      for (const s of signed) { const f = thumb(s.p, `Signed page, from ${s.p.name}`, 'new'); f.append(picker(s)); row.append(f); }
      card.append(row);
      if (!signed.length) card.append(el('p', 'ta-note warn', 'No signed page matched, so nothing will be removed from this form.'));
      else if (!old) card.append(el('p', 'ta-note', 'This form has no signature page of its own, so the signed page goes on the end.'));
      else {
        const lab = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = b.drop; cb.dataset.drop = b.id;
        cb.onchange = () => { b.drop = cb.checked; draw(); dlg.querySelector(`[data-drop="${b.id}"]`)?.focus(); };
        lab.append(cb, ' Remove the unsigned page'); card.append(lab);
        const answered = b.drop && old.p.fields.some(f => f.value && f.value !== 'Off' && !/sign|date/i.test(f.name));
        if (answered) card.append(el('p', 'ta-note', 'The unsigned page has answers on it. Check that the signed page shows the same ones.'));
      }
      list.append(card);
    }
    const spare = T.loose.filter(s => !s.target);
    if (spare.length) {
      const card = el('section', 'ta-card'); const head = el('div', 'ta-head');
      head.append(el('h3', '', 'Pages not used')); card.append(head);
      const row = el('div', 'ta-row');
      for (const s of spare) { const f = thumb(s.p, `${s.p.name}, page ${s.p.idx + 1}`); f.append(el('p', 'ta-note', looseNote(s))); if (T.bodies.length) f.append(picker(s)); row.append(f); }
      card.append(row); list.append(card);
    }
    refreshButtons();
  }
  function refreshButtons() {
    const n = T.bodies.length, one = $('taMode').value === 'one';
    $('taAdd').disabled = T.busy; $('taAdd').textContent = n || T.loose.length ? 'Add more files' : 'Choose files';
    $('taDrop').classList.toggle('small', !!(n || T.loose.length));
    $('taSave').disabled = $('taOpen').disabled = T.busy || !n;
    $('taSave').textContent = one || n < 2 ? 'Save PDF' : `Save ${n} PDFs`;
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
        if (flags & (2 | 32) || (type === N('Btn') && ff & 65536)) continue; // hidden fields, and buttons such as Print or Reset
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

  async function buildForms(bodies, title) {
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
    for (const b of bodies) {
      const signed = signedFor(b).map(s => ({ doc: s.doc, p: s.p })); const plan = [];
      b.items.forEach((it, i) => {
        if (i !== b.signAt || !signed.length || !b.drop) plan.push({ doc: b.doc, p: it.p });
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
    }
    return out.save({ useObjectStreams: true });
  }

  async function makeFiles() {
    const ref = $('taRef').value.trim().replace(/[\\/:*?"<>|]+/g, '-'); const end = ref ? ` - ${ref}` : '';
    const used = new Set(), files = [];
    const add = (name, bytes) => { let n = name, i = 2; while (used.has(n)) n = `${name} (${i++})`; used.add(n); files.push({ name: n + '.pdf', bytes }); };
    if ($('taMode').value === 'one') {
      const codes = [...new Set(T.bodies.map(b => b.form))].join(', ');
      const all = T.bodies.every(b => signedFor(b).length);
      add(`${codes}${all ? ' signed' : ''}${end}`, await buildForms(T.bodies, codes));
    } else for (const [i, b] of T.bodies.entries()) {
      say(`Building the ${b.form}…`, i / T.bodies.length); await tick();
      add(`${b.form}${signedFor(b).length ? ' signed' : ''}${end}`, await buildForms([b], `${b.form} ${FORMS[b.form].name}`));
    }
    return files;
  }
  async function finish(then) {
    if (!T || T.busy || !T.bodies.length) return;
    T.busy = true; refreshButtons(); say('Building…', 0);
    try { await then(await makeFiles()); }
    catch (e) { console.error(e); say('The files could not be built: ' + (e.message || e)); }
    if (T) { T.busy = false; refreshButtons(); }
  }

  // ---- the dialog ----
  function open(key) {
    const pr = PRESETS[key]; if (!pr) return;
    T = { want: pr.want, docs: [], bodies: [], loose: [], problems: [], busy: false };
    $('taTitle').textContent = pr.title; $('taRef').value = ''; $('taMode').value = 'each';
    say(''); draw(); dlg.showModal();
  }
  dlg.addEventListener('close', () => {
    for (const d of T ? T.docs : []) { S.docs.delete(d.id); d.pdf.destroy(); }
    T = null; $('taList').replaceChildren();
  });
  for (const id of ['preset', 'ePreset']) $(id).onchange = e => { const v = e.target.value; e.target.value = ''; open(v); };
  $('taClose').onclick = () => dlg.close();
  $('taAdd').onclick = () => { $('taFiles').value = ''; $('taFiles').click(); };
  $('taFiles').onchange = e => addFiles([...e.target.files]);
  $('taMode').onchange = refreshButtons;
  $('taSave').onclick = () => finish(async files => {
    for (const [i, f] of files.entries()) { if (i) await new Promise(r => setTimeout(r, 350)); download(f.bytes, f.name); }
    say(`Saved ${files.map(f => f.name).join(', ')}.` + (files.length > 1 ? ' If only one arrived, allow this site to download multiple files when the browser asks.' : ''));
  });
  $('taOpen').onclick = () => finish(async files => {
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
