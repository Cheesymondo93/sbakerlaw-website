/* =========================================================
   Cost Sheet Checker: reading the sheet
   Works on plain arrays, with no page or network access, so it
   can be tested outside a browser. Order of work:
     straighten the section > find the ink > find and remove the
     ruled lines > work out rows and columns > gather the ink of
     each cell > try the ways of cutting it into figures > score
     each figure with a small neural network (cost-model.js).
   ========================================================= */
(function (root) {
  "use strict";
  var DIG = 10, POUND = 10, JUNK = 11, PAIR = 12, NCLS = 13, SIDE = 28, NF = 64;

  /* ---------- the picture ---------- */
  function toGray(rgba, n) {
    var g = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 151 + rgba[j + 2] * 28) >> 8;
    return g;
  }
  // 3x3 matrix taking the unit square to a four-cornered shape (clockwise from top left)
  function homography(q) {
    var x0 = q[0].x, y0 = q[0].y, x1 = q[1].x, y1 = q[1].y, x2 = q[2].x, y2 = q[2].y, x3 = q[3].x, y3 = q[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    var den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
  }
  function mapPoint(m, u, v) {
    var w = m[6] * u + m[7] * v + 1;
    return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w };
  }
  // The section inside the four corners, pulled out flat
  function warp(src, W, H, quad, w, h) {
    var m = homography(quad), out = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var p = mapPoint(m, (x + 0.5) / w, (y + 0.5) / h), px = p.x - 0.5, py = p.y - 0.5;
      var ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
      if (px < 0 || py < 0 || ix >= W - 1 || iy >= H - 1) {
        ix = Math.max(0, Math.min(W - 1, Math.round(px))); iy = Math.max(0, Math.min(H - 1, Math.round(py)));
        out[y * w + x] = src[iy * W + ix]; continue;
      }
      var i = iy * W + ix;
      out[y * w + x] = (src[i] * (1 - fx) + src[i + 1] * fx) * (1 - fy) + (src[i + W] * (1 - fx) + src[i + W + 1] * fx) * fy;
    }
    return out;
  }
  // Ink is whatever is darker than the paper around it, so shadows on a photo do not matter
  // faint: a lower bar, for finding rules. skip: points to leave out when judging how dark the writing is, so that
  // black printed rules do not set a bar that thin or light pen strokes cannot reach.
  function findInk(g, w, h, faint, skip) {
    var I = new Float64Array((w + 1) * (h + 1)), x, y, s;
    for (y = 0; y < h; y++) for (x = 0, s = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; }
    var R = Math.max(12, Math.round(Math.max(w, h) / 45)), ink = new Uint8Array(w * h);
    // how strong the ink is on this page: a faint pencil sheet needs a lower bar than a biro one
    var drops = new Uint32Array(256), mean = new Uint8Array(w * h), n = 0;
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
        var mu = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
        mean[y * w + x] = mu;
        var d = mu - g[y * w + x]; if (d > 14 && !(skip && skip[y * w + x])) { drops[Math.min(255, d | 0)]++; n++; }
      }
    }
    var want = n * 0.25, acc = 0, strong = 60;
    for (var k = 255; k >= 0; k--) { acc += drops[k]; if (acc >= want) { strong = k; break; } }
    var bar = Math.max(14, Math.min(55, strong * 0.3)) * (faint ? 0.4 : 1);
    for (var i = 0; i < w * h; i++) { var dk = mean[i] - g[i]; mean[i] = dk > 0 ? dk : 0; ink[i] = dk > bar ? 1 : 0; }
    if (skip) keepFaintParts(ink, mean, w, h, bar);
    ink.depth = mean; // how much darker than the paper each point is
    return ink;
  }
  // The pale stretches of a pen stroke count as ink where they join on to a part that is plainly ink
  function keepFaintParts(ink, depth, w, h, bar) {
    var low = Math.max(9, bar * PALE), stack = [], i;
    for (i = 0; i < w * h; i++) if (ink[i]) stack.push(i);
    while (stack.length) {
      var p = stack.pop(), x = p % w, y = (p / w) | 0;
      for (var Y = Math.max(0, y - 1); Y <= Math.min(h - 1, y + 1); Y++) for (var X = Math.max(0, x - 1); X <= Math.min(w - 1, x + 1); X++) {
        var q = Y * w + X; if (!ink[q] && depth[q] > low) { ink[q] = 1; stack.push(q); }
      }
    }
  }
  var PALE = 0.35;
  // Slope of the writing or ruling, as a fraction (dy/dx): the slope that makes the row profile sharpest
  function slope(ink, w, h) {
    var pts = [], step = Math.max(1, Math.floor(Math.sqrt(w * h / 900000)));
    for (var y = 0; y < h; y += step) for (var x = 0; x < w; x += step) if (ink[y * w + x]) pts.push(x, y);
    if (pts.length < 400) return 0;
    var best = 0, bs = -1;
    function score(t) {
      var b = new Float64Array(h * 2 + 2), s = 0;
      for (var i = 0; i < pts.length; i += 2) b[Math.max(0, Math.min(2 * h + 1, Math.round(pts[i + 1] - pts[i] * t + h / 2)))]++;
      for (i = 0; i < b.length; i++) s += b[i] * b[i];
      return s;
    }
    var t, s;
    for (t = -0.06; t <= 0.0601; t += 0.004) { s = score(t); if (s > bs) { bs = s; best = t; } }
    var c = best;
    for (t = c - 0.004; t <= c + 0.0041; t += 0.001) { s = score(t); if (s > bs) { bs = s; best = t; } }
    return Math.abs(best) < 0.0015 ? 0 : best;
  }

  /* ---------- ruled lines ---------- */
  // A rule is ink that runs on far longer than any stroke of a figure does
  function findLines(ink, w, h, vertical) {
    var n = vertical ? w : h, len = vertical ? h : w, R = 2, i, j, k;
    var least = Math.max(70, len * 0.07);
    // a page rarely lies dead square, so try the lines a little out of true as well and keep the best fit
    var cov = null, tilt = 0, best = -1;
    [0, -0.005, 0.005, -0.01, 0.01, -0.015, 0.015].forEach(function (t) {
      var c = coverage(t), s = 0; for (var i = 0; i < n; i++) if (c[i] > 0.2) s += c[i] * c[i];
      if (s > best * 1.03) { best = s; cov = c; tilt = t; }
    });
    function coverage(t) {
      var cov = new Float32Array(n);
      for (i = 0; i < n; i++) {
        var run = 0, miss = 0, sum = 0;
        for (j = 0; j < len; j++) {
          var hit = false, m = i + Math.round(t * (j - len / 2));
          for (k = Math.max(0, m - R); k <= Math.min(n - 1, m + R) && !hit; k++) hit = !!(vertical ? ink[j * w + k] : ink[k * w + j]);
          if (hit) { run += 1 + miss; miss = 0; } else if (++miss > 3) { if (run >= least) sum += run; run = 0; miss = 0; }
        }
        if (run >= least) sum += run;
        cov[i] = sum / len;
      }
      return cov;
    }
    var out = [];
    for (i = 0; i < n; i++) {
      if (cov[i] < 0.3) continue;
      // the strongest place in this stretch, taking the middle of a level top
      var a = i, top = cov[i]; while (i + 1 < n && cov[i + 1] >= 0.3) { i++; top = Math.max(top, cov[i]); }
      var s = 0, c = 0; for (k = a; k <= i; k++) if (cov[k] > top - 0.02) { s += k; c++; }
      out.push({ at: s / c, cov: top });
    }
    // boxes crossed through side by side can look like a short rule: go by how far the others run
    var usual = median(out.map(function (l) { return l.cov; }));
    out = out.filter(function (l) { return vertical || out.length < 4 || l.cov > usual * 0.6; }).map(function (l) { return l.at; });
    out.tilt = tilt;
    return out;
  }
  // Takes the ruled lines out, leaving any stroke that crosses them or is written along them
  function removeLines(ink, w, h, xs, ys) {
    var out = ink.slice(), depth = ink.depth, REACH = 5, WIN = 70, tracks = { v: [], h: [] };
    function sweep(at, tilt, len, n, idx, list) {
      function base(j) { return at + (tilt || 0) * (j - len / 2); }
      // where the line is at each step, going only by thin marks close to where it should be
      var mids = [], widths = [], darks = [], j, k;
      function runAt(p, j) {
        for (var d = 0; d <= 2; d++) for (var s = -1; s <= 1; s += 2) {
          var q = p + d * s; if (q < 0 || q >= n || !ink[idx(q, j)]) continue;
          var a = q, b = q; while (a > 0 && ink[idx(a - 1, j)]) a--; while (b < n - 1 && ink[idx(b + 1, j)]) b++;
          return [a, b];
        }
        return null;
      }
      // paper is seldom flat, so the search moves with the line as it bends
      var here = 0, last = [];
      for (j = 0; j < len; j++) {
        var got = null;
        for (var d = 0; d <= REACH && got === null; d++) for (var s = -1; s <= 1; s += 2) {
          var q = Math.round(base(j) + here) + d * s, r = q >= 0 && q < n && ink[idx(q, j)] ? runAt(q, j) : null;
          if (r && r[1] - r[0] < 7) { got = (r[0] + r[1]) / 2; widths.push(r[1] - r[0] + 1); darks.push([j, depth[idx(Math.round(got), j)]]); break; }
        }
        mids.push(got);
        if (got !== null) { last.push(got - base(j)); if (last.length > 40) last.shift(); if (last.length > 20 && j % 8 === 0) here = Math.max(-DRIFT, Math.min(DRIFT, median(last))); }
      }
      if (!widths.length) return;
      var lim = median(widths) + 2, dark = 255, place = base(0), path = new Float32Array(len);
      list.push({ path: path, w: median(widths) });
      var wide = [], half = median(widths) / 2, both = new Uint8Array(len), limits = new Float32Array(len);
      for (j = 0; j < len; j++) {
        // the middle of its neighbours, so a figure written across the line cannot drag it off course
        if (j % 10 === 0) { var near = []; for (k = Math.max(0, j - WIN); k < Math.min(len, j + WIN); k += 2) if (mids[k] !== null) near.push(mids[k]); if (near.length > 12) place = median(near); }
        path[j] = place;
        // how dark the line itself is hereabouts: anything much darker along it is writing
        if (j % 20 === 0) { near = []; for (k = 0; k < darks.length; k++) if (Math.abs(darks[k][0] - j) < 160) near.push(darks[k][1]); if (near.length > 40) dark = near.sort(function (a, b) { return a - b; })[Math.floor(near.length * 0.85)] * 1.25 + 14; }
        limits[j] = dark;
        var run = runAt(Math.round(place), j);
        if (!run) continue;
        if (run[1] - run[0] + 1 > lim) { wide.push([j, place, run[0], run[1]]); continue; }
        for (k = run[0]; k <= run[1]; k++) if (depth[idx(k, j)] < dark) out[idx(k, j)] = 0;
      }
      // Writing touches the line here. It is kept where a stroke goes right across, and otherwise only the writing is.
      wide.forEach(function (r) { if (r[2] < r[1] - half - 1 && r[3] > r[1] + half + 1) for (k = Math.max(0, r[0] - 2); k <= Math.min(len - 1, r[0] + 2); k++) both[k] = 1; });
      wide.forEach(function (r) {
        if (both[r[0]]) return;
        for (k = Math.max(r[2], Math.floor(r[1] - half)); k <= Math.min(r[3], Math.ceil(r[1] + half)); k++) if (depth[idx(k, r[0])] < limits[r[0]]) out[idx(k, r[0])] = 0;
      });
    }
    xs.forEach(function (x) { sweep(x, xs.tilt, h, w, function (p, j) { return j * w + p; }, tracks.v); });
    ys.forEach(function (y) { sweep(y, ys.tilt, w, h, function (p, j) { return p * w + j; }, tracks.h); });
    // nothing is left where two lines cross
    tracks.v.forEach(function (v) { tracks.h.forEach(function (t) {
      var x = v.path[Math.min(h - 1, Math.round(t.path[Math.min(w - 1, Math.round(v.path[0]))]))], y = t.path[Math.min(w - 1, Math.round(x))], a = v.w / 2 + 1.5, b = t.w / 2 + 1.5;
      for (var Y = Math.max(0, Math.ceil(y - b)); Y <= Math.min(h - 1, y + b); Y++) for (var X = Math.max(0, Math.ceil(x - a)); X <= Math.min(w - 1, x + a); X++) out[Y * w + X] = 0;
    }); });
    out.tracks = tracks;
    return out;
  }
  var DRIFT = 14;
  // A scrap of ruled line: it lies along the line and is no thicker, so it is never a 1
  function isScrap(c, w, tracks) {
    function along(t, up) {
      var out = 0, most = t.w / 2 + 2.2;
      if ((up ? c.w : c.h) > t.w + 5) return false;
      for (var i = 0; i < c.px.length; i++) { var x = c.px[i] % w, y = (c.px[i] / w) | 0; if (Math.abs(up ? x - t.path[y] : y - t.path[x]) > most) out++; }
      return out <= c.px.length * 0.08;
    }
    return tracks.v.some(function (t) { return along(t, true); }) || tracks.h.some(function (t) { return along(t, false); });
  }
  // Rules too faint or broken to be found whole still give themselves away: thin upright pieces that stand
  // one above another down the page, where the 1s of a column of figures never line up so exactly
  function stackedScraps(comps, fh, rows) {
    var thin = comps.filter(function (c) { return c.h > fh * 0.5 && c.w <= Math.max(4, fh * 0.16); }), bad = [];
    thin.sort(function (a, b) { return a.y0 - b.y0; });
    var used = [];
    thin.forEach(function (c) {
      if (used.indexOf(c) > -1) return;
      var chain = [c], end = c, tall = c.h;
      thin.forEach(function (o) {
        if (o.y0 <= end.y1 || o.y0 - end.y1 > fh * 3 || Math.abs(o.x0 + o.x1 - end.x0 - end.x1) > 4) return;
        chain.push(o); end = o; tall += o.h;
      });
      used = used.concat(chain);
      if (chain.length >= 4 && tall > fh * Math.max(3, rows * 0.3)) bad = bad.concat(chain);
    });
    return bad;
  }

  /* ---------- joined-up patches of ink ---------- */
  function components(ink, w, h) {
    var seen = new Uint8Array(w * h), out = [], stack = [];
    for (var s = 0; s < w * h; s++) {
      if (!ink[s] || seen[s]) continue;
      var px = []; seen[s] = 1; stack.push(s);
      while (stack.length) {
        var p = stack.pop(), x = p % w, y = (p / w) | 0; px.push(p);
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          var q = Y * w + X; if (ink[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
        }
      }
      if (px.length >= 6) out.push(boxOf(px, w));
    }
    return out;
  }
  function boxOf(px, w) {
    var a = 1e9, b = 1e9, c = -1, d = -1;
    for (var i = 0; i < px.length; i++) { var x = px[i] % w, y = (px[i] / w) | 0; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
    return { px: px, x0: a, y0: b, x1: c, y1: d, w: c - a + 1, h: d - b + 1 };
  }
  function median(a) { if (!a.length) return 0; a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; }

  /* ---------- rows and columns ---------- */
  function figureHeight(comps, h) {
    var hs = comps.filter(function (c) { return c.h > 11 && c.h < h * 0.5 && c.w < c.h * 6 && c.h < c.w * 12; }).map(function (c) { return c.h; });
    if (!hs.length) return Math.max(16, h / 12);
    var m = median(hs);
    return median(hs.filter(function (v) { return v > m * 0.6; }));
  }
  // Bands of writing between a and b, along one axis, joining those closer than gap
  function bands(prof, a, b, gap, floor) {
    var out = [], cur = null;
    for (var i = a; i < b; i++) {
      if (prof[i] > floor) { if (cur && i - cur[1] <= gap) cur[1] = i; else { cur = [i, i]; out.push(cur); } }
    }
    return out;
  }
  function edges(lines, bandsOf, size, minGap, slack) {
    // lines closer together than a figure is tall (double rules) count as one
    var L = [], out;
    lines.forEach(function (v) { if (L.length && v - L[L.length - 1] < minGap) L[L.length - 1] = (L[L.length - 1] + v) / 2; else L.push(v); });
    var cuts = [0].concat(L, [size]);
    out = [];
    for (var i = 0; i + 1 < cuts.length; i++) {
      var a = cuts[i], b = cuts[i + 1];
      if (b - a < slack && (i === 0 || i === cuts.length - 2)) continue; // the margin outside the outer rule
      if (!out.length) out.push(a);
      var bs = bandsOf(Math.round(a), Math.round(b));
      for (var k = 0; k + 1 < bs.length; k++) out.push((bs[k][1] + bs[k + 1][0]) / 2);
      out.push(b);
    }
    return out.length > 1 ? out : [0, size];
  }
  function layout(sec) {
    var w = sec.w, h = sec.h, fh = sec.fh, row = new Float32Array(h), i;
    sec.comps.forEach(function (c) {
      if (c.h < fh * 0.35 || c.h > fh * 3.2) return;
      // the middle of each patch marks its row, so tails that dip into the next row do not join them
      var m = c.h * 0.22; for (i = Math.round(c.y0 + m); i <= c.y1 - m; i++) row[i] += c.w;
    });
    var ys = edges(sec.hl, function (a, b) {
      var top = 0; for (var i = a; i < b; i++) top = Math.max(top, row[i]);
      return bands(row, a, b, fh * 0.12, top * 0.12).filter(function (x) { return x[1] - x[0] > fh * 0.25; });
    }, h, fh * 0.7, fh * 0.8);
    var xs = edges(sec.vl, function (a, b) { return [[a, b]]; }, w, fh * 0.5, fh * 0.6);
    if (xs.length > 3) xs = trimMargins(sec, xs, ys);
    sec.ruled = xs.length > 3;
    // Fewer than two rules inside the section says the columns are not ruled, so go by the white space
    if (!sec.ruled) xs = whiteColumns(sec, ys, 5);
    return { xs: xs.map(Math.round), ys: ys.map(Math.round) };
  }

  // Blank paper outside the outer rules is not a column, though a figure or two may have strayed into it
  function trimMargins(sec, xs, ys) {
    var most = Math.max(1, (ys.length - 1) * 0.15);
    function count(a, b) { return sec.comps.filter(function (c) { var m = (c.x0 + c.x1) / 2; return m > a && m < b && c.h > sec.fh * 0.5; }).length; }
    xs = xs.slice();
    if (xs[0] === 0 && count(0, xs[1]) <= most) xs.shift();
    if (xs.length > 3 && xs[xs.length - 1] === sec.w && count(xs[xs.length - 2], sec.w) <= most) xs.pop();
    return xs;
  }

  // Columns with no rules: a place is between columns if nearly every row is blank there, with room to spare.
  // The gaps inside a number are narrower, even when they happen to line up from row to row.
  function whiteColumns(sec, ys, want) {
    var w = sec.w, fh = sec.fh, room = new Float32Array(w), cross = new Float32Array(w), rows = 0, r, x, i;
    for (r = 0; r + 1 < ys.length; r++) {
      var on = new Uint8Array(w), any = 0;
      sec.comps.forEach(function (c) {
        var m = (c.y0 + c.y1) / 2; if (m < ys[r] || m >= ys[r + 1] || c.h > fh * 2.5 || c.px.length < fh * fh * 0.012) return;
        any++; for (var i = c.x0; i <= c.x1; i++) on[i] = 1;
      });
      if (any < 3) continue;
      rows++;
      for (x = 0; x < w; x++) {
        if (on[x]) { cross[x]++; continue; }
        var a = x; while (x + 1 < w && !on[x + 1]) x++;
        var g = Math.min(3 * fh, x - a + 1); for (i = a; i <= x; i++) room[i] += g;
      }
    }
    if (!rows) return [0, w];
    var score = room.map(function (v, x) { return v / rows / fh - cross[x] / rows * 3; }), ink = [], cand = [];
    for (x = 0; x < w; x++) if (cross[x]) ink.push(x);
    if (!ink.length || want < 2) return [0, w];
    var first = ink[0], last = ink[ink.length - 1];
    while (cand.length < 24) {
      // the best places, none too close to another
      var best = -1, bs = 0.2;
      for (x = first + 1; x < last; x++) if (score[x] > bs && cand.every(function (o) { return x < o.a - fh || x > o.b + fh; })) { bs = score[x]; best = x; }
      if (best < 0) break;
      var e = best; while (e + 1 < w && score[e + 1] > bs - 0.02) e++;
      cand.push({ x: (best + e) / 2, a: best, b: e, s: bs });
    }
    cand.sort(function (a, b) { return a.x - b.x; });
    cand.unshift({ x: first, s: 0 }); cand.push({ x: last, s: 0 });
    // Of these, the set that makes the wanted number of columns with the clearest gaps and the most even widths
    var N = cand.length, mean = (last - first) / want, D = [], j, k;
    for (k = 0; k <= want; k++) D.push([]);
    D[0][0] = { s: 0 };
    for (k = 1; k <= want; k++) for (j = 1; j < N; j++) for (i = 0; i < j; i++) {
      var f = D[k - 1][i]; if (!f) continue;
      var v = f.s + cand[j].s - 1.6 * Math.abs(Math.log((cand[j].x - cand[i].x) / mean));
      if (!D[k][j] || v > D[k][j].s) D[k][j] = { s: v, from: f, at: cand[j].x };
    }
    var out = [], end = D[want][N - 1]; if (!end) return evenly(w, want);
    for (end = end.from; end && end.from; end = end.from) out.unshift(Math.round(end.at));
    return [0].concat(out, [w]);
  }
  function evenly(w, n) { var a = []; for (var i = 0; i <= n; i++) a.push(Math.round(w * i / n)); return a; }
  // The user has said how many columns there are
  function setColumns(sec, n) {
    var p = sec.ruled && pairUp(sec.rules, sec.fh);
    if (p && p.xs.length === n + 1) { sec.xs = p.xs; sec.split = p.split; return; }
    sec.xs = sec.ruled && sec.rules.length === n + 1 ? sec.rules.slice() : whiteColumns(sec, sec.ys, n);
    sec.split = noSplit(sec.xs);
  }
  function noSplit(xs) { return xs.slice(1).map(function () { return null; }); }
  // Ledger paper gives each amount a long box for the pounds and a short one for the pence.
  // Working from the right, a short box after a long one is joined to it, and the rule between them is kept as the split.
  function pairUp(rules, fh) {
    var xs = [rules[rules.length - 1]], split = [], n = 0;
    for (var i = rules.length - 1; i > 0;) {
      var wide = rules[i - 1] - rules[i - 2], short = rules[i] - rules[i - 1];
      if (i > 1 && short < wide * 0.68 && short > fh * 0.7) { split.unshift(rules[i - 1]); xs.unshift(rules[i - 2]); i -= 2; n++; }
      else { split.unshift(null); xs.unshift(rules[i - 1]); i--; }
    }
    if (!n) return null;
    if (n > 1) {
      // a column as wide as the paired ones, whose pence rule was too faint to find, is taken to be laid out like them
      var on = split.map(function (_, c) { return c; }).filter(function (c) { return split[c]; });
      var width = median(on.map(function (c) { return xs[c + 1] - xs[c]; })), pence = median(on.map(function (c) { return xs[c + 1] - split[c]; }));
      split = split.map(function (v, c) { return v || (Math.abs(xs[c + 1] - xs[c] - width) < width * 0.12 ? Math.round(xs[c + 1] - pence) : null); });
    }
    return { xs: xs, split: split, pairs: n };
  }
  // The user has said the pence have a box of their own: use the rules found, or else a likely place to drag from
  function splitPence(sec) {
    var p = sec.ruled && !sec.split.some(Boolean) && sec.xs.join() === sec.rules.join() && pairUp(sec.rules, sec.fh);
    if (p) { sec.xs = p.xs; sec.split = p.split; }
    else sec.split = sec.xs.slice(1).map(function (x, c) { return sec.split[c] || Math.round(sec.xs[c] + (x - sec.xs[c]) * 0.7); });
  }

  function nearLines(w, h, tracks) {
    var m = new Uint8Array(w * h), j, d;
    tracks.v.forEach(function (t) { for (j = 0; j < h; j++) for (d = -4; d <= 4; d++) { var x = Math.round(t.path[j]) + d; if (x >= 0 && x < w) m[j * w + x] = 1; } });
    tracks.h.forEach(function (t) { for (j = 0; j < w; j++) for (d = -4; d <= 4; d++) { var y = Math.round(t.path[j]) + d; if (y >= 0 && y < h) m[y * w + j] = 1; } });
    return m;
  }

  // Everything needed from the picture of a section
  function openSection(gray, w, h) {
    var pale = findInk(gray, w, h, true); // rules are often printed fainter than the writing
    var vl = findLines(pale, w, h, true), hl = findLines(pale, w, h, false);
    var ink = findInk(gray, w, h, false, nearLines(w, h, removeLines(pale, w, h, vl, hl).tracks));
    var clean = removeLines(ink, w, h, vl, hl), comps = components(clean, w, h);
    // scraps of rule the sweep missed: long, and too thin to be a figure
    comps = comps.filter(function (c) { return !(c.w <= 4 && c.h > 90) && c.h > 1 && !isScrap(c, w, clean.tracks); });
    // and the specks left where two rules cross
    var by = function (a, v) { return a.some(function (l) { return Math.abs(l - v) < 7; }); };
    comps = comps.filter(function (c) { return !(c.w < 9 && c.h < 9 && by(vl, (c.x0 + c.x1) / 2) && by(hl, (c.y0 + c.y1) / 2)); });
    var sec = { w: w, h: h, gray: gray, ink: clean, vl: vl, hl: hl, comps: comps };
    sec.fh = figureHeight(comps, h);
    // the outer rule of a double border, cut off at the edge of the section
    comps = comps.filter(function (c) { return !((c.x0 < sec.fh * 0.25 || c.x1 > w - sec.fh * 0.25) && c.w < sec.fh * 0.3 && c.h > sec.fh * 0.7 && c.px.length > c.w * c.h * 0.6); }); sec.comps = comps;
    var bad = stackedScraps(comps, sec.fh, hl.length); if (bad.length) sec.comps = comps = comps.filter(function (c) { return bad.indexOf(c) < 0; });
    sec.lean = lean(comps, sec.fh, w);
    var g = layout(sec); sec.xs = g.xs; sec.ys = g.ys; sec.rules = g.xs.slice(); sec.split = noSplit(sec.xs);
    var p = sec.ruled && pairUp(sec.rules, sec.fh);
    if (p && p.pairs > 1) { sec.xs = p.xs; sec.split = p.split; }
    return sec;
  }

  // Hands each patch of ink to the cell its middle is in. Patches that run across cells are cut at the edges.
  function shareInk(sec) {
    var xs = sec.xs, ys = sec.ys, C = xs.length - 1, R = ys.length - 1, w = sec.w, cells = [];
    for (var i = 0; i < R * C; i++) cells.push([]);
    function find(a, v) { for (var i = 0; i + 1 < a.length; i++) if (v >= a[i] && v < a[i + 1]) return i; return -1; }
    function put(box) {
      if (box.h > sec.fh * 1.35 && box.w < sec.fh * 0.22) return; // a stretch of rule, not a figure
      var sx = 0, sy = 0; box.px.forEach(function (p) { sx += p % w; sy += (p / w) | 0; });
      sx /= box.px.length; sy /= box.px.length;
      // writing that strays just past the outside edge still belongs to the last column
      if (sx < xs[0] && sx > xs[0] - sec.fh) sx = xs[0];
      if (sx >= xs[C] && sx < xs[C] + sec.fh) sx = xs[C] - 1;
      var c = find(xs, sx), r = find(ys, sy);
      if (r >= 0 && c >= 0) cells[r * C + c].push(box);
    }
    sec.comps.forEach(function (b) {
      var r0 = find(ys, b.y0 + b.h * 0.25), r1 = find(ys, b.y1 - b.h * 0.25), c0 = find(xs, b.x0 + b.w * 0.2), c1 = find(xs, b.x1 - b.w * 0.2);
      if (b.h <= sec.fh * 1.7 && c0 === c1 || (r0 === r1 && c0 === c1)) { put(b); return; }
      // a tail or part of a figure over the line stays with the rest of it
      var over = function (a, lo, hi, most) { return a.every(function (e) { return e <= lo || e >= hi || Math.min(e - lo, hi - e) < most; }); };
      if (over(xs, b.x0, b.x1, sec.fh * 0.75) && over(ys, b.y0, b.y1, sec.fh * 0.5)) { put(b); return; }
      var parts = {};
      b.px.forEach(function (p) {
        var k = find(ys, (p / w) | 0) + "," + find(xs, p % w); (parts[k] = parts[k] || []).push(p);
      });
      Object.keys(parts).forEach(function (k) { if (parts[k].length > 8) put(boxOf(parts[k], w)); });
    });
    // The end of one amount can run right over into the next box. A figure hard against the left edge, close to the
    // writing before it and well clear of anything after it, goes back to the amount it came from.
    for (i = 0; i < cells.length; i++) {
      var c = i % C, fh = sec.fh; if (!c || !sec.split || !sec.split[c - 1]) continue;
      var here = cells[i], edge = here.filter(function (b) { return b.x0 < xs[c] + fh * 0.35 && b.x1 < xs[c] + fh * 1.1; });
      if (!edge.length || !cells[i - 1].length) continue;
      var end = Math.max.apply(null, edge.map(function (b) { return b.x1; })), start = Math.min.apply(null, edge.map(function (b) { return b.x0; }));
      var rest = here.filter(function (b) { return edge.indexOf(b) < 0; });
      if (rest.some(function (b) { return b.x0 < end + fh * 0.8 && b.w + b.h > fh * 0.4 && b.w < fh * 1.5; })) continue;
      if (!cells[i - 1].some(function (b) { return b.h > fh * 0.5 && b.x1 > start - fh * 0.6; })) continue;
      cells[i - 1] = cells[i - 1].concat(edge); cells[i] = rest;
    }
    return cells;
  }

  /* ---------- the figure reader ---------- */
  var net = null;
  function loadModel(m) {
    var bin = root.atob ? root.atob(m.data) : Buffer.from(m.data, "base64").toString("binary"), at = 0; net = {};
    m.parts.forEach(function (p) {
      var a = new Float32Array(p.n);
      for (var i = 0; i < p.n; i++) { var v = bin.charCodeAt(at++); a[i] = (v > 127 ? v - 256 : v) * p.s; }
      net[p.k] = a;
    });
    return net;
  }
  function conv(x, S, a, b, W, B) {
    // 3x3 filters over an S x S picture with a channels, then the largest of each 2x2 block
    var y = new Float32Array(S * S * b), i, j, o, H = S >> 1, z = new Float32Array(H * H * b);
    for (i = 0; i < S; i++) for (j = 0; j < S; j++) for (var c = 0; c < a; c++) {
      var v = x[(i * S + j) * a + c]; if (!v) continue;
      for (var di = -1; di <= 1; di++) { var I = i - di; if (I < 0 || I >= S) continue;
        for (var dj = -1; dj <= 1; dj++) { var J = j - dj; if (J < 0 || J >= S) continue;
          var wi = (((di + 1) * 3 + dj + 1) * a + c) * b, yi = (I * S + J) * b;
          for (o = 0; o < b; o++) y[yi + o] += v * W[wi + o];
        } }
    }
    for (i = 0; i < H; i++) for (j = 0; j < H; j++) for (o = 0; o < b; o++) {
      var p = (2 * i * S + 2 * j) * b + o, q = p + S * b, t = Math.max(y[p], y[p + b], y[q], y[q + b]) + B[o];
      z[(i * H + j) * b + o] = t > 0 ? t : 0;
    }
    return z;
  }
  // A 28 x 28 picture of one figure, to 64 numbers describing its shape
  function features(img) {
    var x = new Float32Array(SIDE * SIDE), i, o; for (i = 0; i < x.length; i++) x[i] = img[i] / 255;
    x = conv(x, 28, 1, 16, net.c0, net.cb0); x = conv(x, 14, 16, 32, net.c1, net.cb1); x = conv(x, 7, 32, 48, net.c2, net.cb2);
    var f = new Float32Array(NF); for (o = 0; o < NF; o++) f[o] = net.fb[o];
    for (i = 0; i < x.length; i++) if (x[i]) for (o = 0; o < NF; o++) f[o] += x[i] * net.f[i * NF + o];
    for (o = 0; o < NF; o++) if (f[o] < 0) f[o] = 0;
    return f;
  }
  function logProbs(f, head) {
    var z = new Float64Array(NCLS), o, i, m = -1e9, s = 0;
    for (o = 0; o < NCLS; o++) z[o] = head.b[o];
    for (i = 0; i < NF; i++) if (f[i]) for (o = 0; o < NCLS; o++) z[o] += f[i] * head.w[i * NCLS + o];
    for (o = 0; o < NCLS; o++) m = Math.max(m, z[o]);
    for (o = 0; o < NCLS; o++) s += Math.exp(z[o] - m);
    for (o = 0; o < NCLS; o++) z[o] = z[o] - m - Math.log(s);
    return z;
  }
  // Puts one figure's ink in a 28 x 28 frame, its longer side 20, as the reader was taught
  function frame(px, w) {
    var b = boxOf(px, w), k = 20 / Math.max(b.w, b.h), nw = Math.max(1, Math.round(b.w * k)), nh = Math.max(1, Math.round(b.h * k));
    var sum = new Float32Array(nw * nh), kx = nw / b.w, ky = nh / b.h;
    for (var i = 0; i < px.length; i++) {
      var x = (px[i] % w - b.x0) * kx, y = (((px[i] / w) | 0) - b.y0) * ky, x2 = x + kx, y2 = y + ky;
      for (var v = Math.floor(y); v < y2 - 1e-6 && v < nh; v++) for (var u = Math.floor(x); u < x2 - 1e-6 && u < nw; u++)
        sum[v * nw + u] += (Math.min(x2, u + 1) - Math.max(x, u)) * (Math.min(y2, v + 1) - Math.max(y, v));
    }
    var out = new Uint8Array(SIDE * SIDE), ox = (SIDE - nw) >> 1, oy = (SIDE - nh) >> 1;
    for (i = 0; i < nh; i++) for (var j = 0; j < nw; j++) out[(i + oy) * SIDE + j + ox] = Math.min(255, Math.round(sum[i * nw + j] * 255));
    return out;
  }

  /* ---------- learning one person's handwriting ---------- */
  // Keeps the figures already confirmed and nudges the last layer of the reader towards them.
  var MAX_EACH = 60;
  function learner() {
    var L = { items: [], head: null, seen: 0, right: 0, mix: {} };
    L.reset = function () { L.head = { w: net.o.slice(), b: net.ob.slice() }; };
    L.add = function (img, label) {
      var same = []; L.items.forEach(function (s, i) { if (s.y === label) same.push(i); });
      if (same.length >= MAX_EACH) L.items.splice(same[0], 1); // the oldest gives way
      L.items.push({ img: img, y: label, f: features(img) });
    };
    L.fit = function () {
      var N = L.items.length; if (!N) { L.reset(); return; }
      var W = L.head.w, B = L.head.b, w0 = net.o, b0 = net.ob, count = {}, i, o, k, norm = 0;
      L.items.forEach(function (s) { count[s.y] = (count[s.y] || 0) + 1; for (k = 0; k < NF; k++) norm += s.f[k] * s.f[k]; });
      norm = norm / N + 1;
      var lam = L.lambda, rate = 1 / (norm * 0.5 * L.strength(N) + lam);
      var vw = new Float32Array(W.length), vb = new Float32Array(NCLS); // carries on from the last fit, gathering speed as it goes
      for (var it = 0; it < 40; it++) {
        var gw = new Float32Array(NF * NCLS), gb = new Float32Array(NCLS);
        for (i = 0; i < N; i++) {
          var s = L.items[i], p = logProbs(s.f, L.head), c = L.strength(N) / N, m = NCLS, sum = 0;
          // a figure is only weighed against the other figures, so that learning does not make it see figures in scraps
          if (s.y < DIG) { m = DIG; for (o = 0; o < m; o++) sum += Math.exp(p[o]); sum = Math.log(sum); }
          for (o = 0; o < m; o++) { var e = (Math.exp(p[o] - sum) - (o === s.y ? 1 : 0)) * c; gb[o] += e; if (Math.abs(e) > 1e-7) for (k = 0; k < NF; k++) gw[k * NCLS + o] += e * s.f[k]; }
        }
        for (k = 0; k < W.length; k++) W[k] += vw[k] = 0.9 * vw[k] - rate * (gw[k] + lam * (W[k] - w0[k]));
        for (o = 0; o < NCLS; o++) B[o] += vb[o] = 0.9 * vb[o] - rate * (gb[o] + lam * (B[o] - b0[o]));
      }
    };
    L.lambda = 15; L.strength = function (n) { return n; };
    L.reset();
    return L;
  }

  /* ---------- one cell ---------- */
  // A line, or an X, drawn through the box in place of an amount. All of the ink has to lie on it, from end to end.
  function crossedOut(boxes, w, fh) {
    var px = []; boxes.forEach(function (b) { if (b.px.length > fh * fh * 0.02) px = px.concat(b.px); });
    if (px.length < fh) return false;
    var b = boxOf(px, w), n = px.length, i;
    if (b.w < fh * 0.9 || Math.sqrt(b.w * b.w + b.h * b.h) < fh * 1.4) return false;
    function covers(ts, len) { // no long breaks along a stroke
      var N = Math.max(4, Math.round(len / (fh * 0.2))), on = new Uint8Array(N), c = 0;
      ts.forEach(function (t) { on[Math.max(0, Math.min(N - 1, Math.floor(t * N)))] = 1; });
      for (var i = 0; i < N; i++) c += on[i];
      return c >= N * 0.75;
    }
    // one stroke, allowing for the bend of a quick hand: the best curve y = a + bx + cx^2
    var S = [0, 0, 0, 0, 0], T = [0, 0, 0], us = [];
    for (i = 0; i < n; i++) { var u = (px[i] % w - b.x0) / b.w * 2 - 1, y = ((px[i] / w) | 0) - b.y0, q = 1; us.push([u, y]); for (var k = 0; k < 5; k++) { S[k] += q; if (k < 3) T[k] += q * y; q *= u; } }
    var f = solve3([[S[0], S[1], S[2], T[0]], [S[1], S[2], S[3], T[1]], [S[2], S[3], S[4], T[2]]]);
    if (f) {
      var flat = 1 / Math.sqrt(1 + Math.pow(b.h / b.w, 2)), off = 0;
      us.forEach(function (p) { if (Math.abs(p[1] - f[0] - f[1] * p[0] - f[2] * p[0] * p[0]) * flat > fh * 0.13) off++; });
      if (off < n * 0.05 && Math.abs(f[2]) < fh * 0.5 && covers(us.map(function (p) { return (p[0] + 1) / 2; }), b.w)) return true;
    }
    // an X: two strokes between opposite corners
    if (b.w < fh * 1.1 || b.h < fh * 0.4) return false;
    var ends = [null, null, null, null], val = [9, 9, 9, 9];
    var pts = px.map(function (p) { return { x: p % w, y: (p / w) | 0 }; });
    pts.forEach(function (p) {
      var u = (p.x - b.x0) / b.w, v = (p.y - b.y0) / b.h;
      [u + v, -u - v, u - v, v - u].forEach(function (s, k) { if (s < val[k]) { val[k] = s; ends[k] = p; } });
    });
    var on = [[], []], miss = 0, lens = [0, 1].map(function (k) { return Math.sqrt(Math.pow(ends[2 * k + 1].x - ends[2 * k].x, 2) + Math.pow(ends[2 * k + 1].y - ends[2 * k].y, 2)) || 1; });
    if (Math.min(lens[0], lens[1]) < fh) return false;
    pts.forEach(function (p) {
      var hit = false;
      for (var k = 0; k < 2; k++) {
        var a = ends[2 * k], c = ends[2 * k + 1], dx = (c.x - a.x) / lens[k], dy = (c.y - a.y) / lens[k];
        if (Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) < fh * 0.17) { hit = true; on[k].push(((p.x - a.x) * dx + (p.y - a.y) * dy) / lens[k]); }
      }
      if (!hit) miss++;
    });
    return miss < n * 0.1 && covers(on[0], lens[0]) && covers(on[1], lens[1]);
  }
  function solve3(m) {
    for (var i = 0; i < 3; i++) {
      if (Math.abs(m[i][i]) < 1e-9) return null;
      for (var j = 0; j < 3; j++) if (j !== i) { var k = m[j][i] / m[i][i]; for (var c = i; c < 4; c++) m[j][c] -= k * m[i][c]; }
    }
    return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
  }
  // How far the writing leans, as sideways per down: the lean that stands its strokes most upright
  function lean(comps, fh, w) {
    var best = 0, bs = -1, use = comps.filter(function (c) { return c.h > fh * 0.6 && c.h < fh * 1.8 && c.w < fh * 4; }).slice(0, 160);
    for (var t = -0.3; t < 0.81; t += 0.1) {
      var sum = 0;
      use.forEach(function (c) {
        var col = {}; c.px.forEach(function (p) { var u = Math.round(p % w + t * ((p / w) | 0)); col[u] = (col[u] || 0) + 1; });
        for (var k in col) sum += col[k] * col[k];
      });
      if (sum > bs) { bs = sum; best = t; }
    }
    return best;
  }
  // Cuts a wide patch along the lean of the writing where its strokes are thinnest, in case figures touch
  function cutPatch(b, w, dh, t) {
    if (b.w < dh * 0.5 || b.h < dh * 0.45) return [b];
    var at = function (p) { return Math.round(p % w + t * ((p / w) | 0)); }, lo = 1e9, hi = -1e9, i, x;
    b.px.forEach(function (p) { var u = at(p); if (u < lo) lo = u; if (u > hi) hi = u; });
    var W = hi - lo + 1; if (W < dh * 0.5) return [b];
    var col = new Float32Array(W); b.px.forEach(function (p) { col[at(p) - lo]++; });
    var sm = col.map(function (v, i) { return (v + (col[i - 1] || v) + (col[i + 1] || v)) / 3; });
    var edge = Math.max(3, dh * EDGE), reach = Math.max(2, Math.round(dh * 0.08)), cand = [];
    for (x = Math.round(edge); x < W - edge; x++) {
      if (sm[x] > dh * CUTTALL) continue;
      var low = true; for (i = Math.max(0, x - reach); i <= Math.min(W - 1, x + reach) && low; i++) if (sm[i] < sm[x]) low = false;
      if (low) cand.push(x);
    }
    cand.sort(function (a, c) { return sm[a] - sm[c]; });
    var cuts = [], most = Math.min(7, Math.ceil(W / dh * CUTMOST));
    for (i = 0; i < cand.length && cuts.length < most; i++) if (cuts.every(function (c) { return Math.abs(c - cand[i]) > dh * 0.15; })) cuts.push(cand[i]);
    if (!cuts.length) return [b];
    cuts.sort(function (a, c) { return a - c; });
    var parts = cuts.concat([1e9]).map(function () { return []; });
    b.px.forEach(function (p) { var x = at(p) - lo, k = 0; while (cuts[k] <= x) k++; parts[k].push(p); });
    return parts.filter(function (p) { return p.length > 3; }).map(function (p, k) { var q = boxOf(p, w); q.cut = k > 0; return q; });
  }
  var EDGE = 0.15, CUTTALL = 0.7, CUTMOST = 3;
  function lattice(boxes, sec) {
    var w = sec.w, dh = sec.fh, pieces = [];
    var tall = boxes.filter(function (b) { return b.h > dh * 0.5; });
    if (tall.length) dh = Math.max(dh * 0.7, Math.min(dh * 1.5, median(tall.map(function (b) { return b.h; }))));
    boxes = boxes.filter(function (b) { return b.px.length > dh * dh * 0.004 && (b.h > dh * 0.07 || b.w > dh * 0.2); });
    var top = tall.length ? median(tall.map(function (b) { return b.y0; })) : 0, base = tall.length ? median(tall.map(function (b) { return b.y1; })) : 0;
    boxes.forEach(function (b) { cutPatch(b, w, dh, sec.lean || 0).forEach(function (p) { pieces.push(p); }); });
    pieces.sort(function (a, b) { return (a.x0 + a.x1) - (b.x0 + b.x1); });
    return { pieces: pieces, dh: dh, top: top, base: base, w: w, tall: tall.length, memo: {} };
  }
  function spanOf(L, i, j) {
    var k = i + "," + j; if (k in L.memo) return L.memo[k];
    var px = [], gap = 0, right = -1, cuts = 0, own = 0, p, m;
    for (m = i; m < j; m++) {
      p = L.pieces[m];
      if (right >= 0 && !p.cut) gap = Math.max(gap, p.x0 - right);
      right = Math.max(right, p.x1); own = Math.max(own, p.h);
      for (var n = 0; n < p.px.length; n++) px.push(p.px[n]);
    }
    if (L.pieces[i].cut) cuts++;
    // a dot standing clear at the foot of a figure is more likely a decimal point than part of it
    var dot = 0; if (j - i > 1) [i, j - 1].forEach(function (m) { if (loose(L, m)) dot = 1; });
    // two full-height patches side by side are more likely two figures than one
    var tallOnes = [], twin = 0;
    for (m = i; m < j; m++) if (!L.pieces[m].cut && L.pieces[m].h > L.dh * 0.62 && !(L.pieces[m + 1] && L.pieces[m + 1].cut)) tallOnes.push(L.pieces[m]);
    for (m = 1; m < tallOnes.length; m++) if (tallOnes[m].x1 - tallOnes[m - 1].x1 > L.dh * 0.1 && tallOnes[m].x0 > tallOnes[m - 1].x0 + L.dh * 0.1) twin++;
    var b = boxOf(px, L.w), s = null;
    if (b.w <= L.dh * 1.7 && b.h <= L.dh * 2.2 && b.h >= L.dh * 0.42) s = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, w: b.w, h: b.h, gap: Math.max(0, gap) / L.dh, cut: cuts, dot: dot, twin: twin, img: frame(px, L.w) };
    if (s) s.f = features(s.img);
    return (L.memo[k] = s);
  }
  // What a small patch on its own could be: a decimal point or comma, a dash, or a speck
  function smallMark(L, i) {
    var p = L.pieces[i], dh = L.dh, out = [], mid = (p.y0 + p.y1) / 2, rel = L.tall ? (mid - L.top) / Math.max(1, L.base - L.top) : 0.5;
    var joined = p.cut || (L.pieces[i + 1] && L.pieces[i + 1].cut); // a dash may run into the figure beside it
    if (p.w > p.h * 1.7 && p.w > dh * 0.18 && p.h < dh * 0.4 && rel > 0.15 && rel < 0.95) out.push({ t: "-", s: joined ? -1.6 : -0.35 });
    if (joined) return out;
    if (p.h < dh * 0.48 && p.w < dh * 0.42) out.push({ t: ".", s: rel > 0.55 ? -0.15 : rel > 0.25 ? -0.9 : -2.5 });
    if (p.h < dh * 0.42) out.push({ t: "", s: p.px.length < dh * dh * 0.012 ? -0.7 : -2.2 });
    return out;
  }
  var CUT = 0.6, GAP = 5, DOT = 2.5, TWIN = 2, TWO = 1.5; // costs of an odd cut, a wide join and a swallowed point, set by trial
  function loose(L, i) { return !L.pieces[i].cut && smallMark(L, i).some(function (o) { return o.t && o.s > -0.5; }); }
  function spanScore(s) { return -s.cut * CUT - s.gap * GAP - s.dot * DOT - s.twin * TWIN; }

  // With a pence box, the last two figures are always the pence. Writing strays over the rule, so the rule is a guide,
  // not a cut: a reading costs more the further its pence sit to the left of it, or its pounds to the right.
  function settlePence(marks, split, dh) {
    var ds = marks.filter(function (m) { return /^\d$/.test(m.t); }), cost = 0;
    if (ds.length < 2) cost += 2;
    ds.forEach(function (m, i) {
      var off = ((m.x0 + m.x1) / 2 - split) / dh, pence = i >= ds.length - 2;
      cost += STRAY * Math.max(0, pence ? -off : off);
    });
    return -cost;
  }
  var STRAY = 2.2;
  // The best few ways of reading a cell, each a list of marks from left to right
  function readCell(boxes, sec, head, split) {
    var L = lattice(boxes, sec), n = L.pieces.length, beams = [[{ s: 0, m: [] }]], K = split ? 24 : 12, i, j;
    // nothing at all in the pence box: the amount is whole pounds
    var noPence = split && !L.pieces.some(function (p) { return p.h > L.dh * 0.4 && (p.x0 + p.x1) / 2 > split; });
    // a dash, or one in each box
    var flat = L.pieces.concat(boxes).some(function (p) { return p.w > sec.fh * 0.28 && p.w > p.h * 1.8 && p.h < sec.fh * 0.4; });
    if (flat && !boxes.some(function (p) { return p.h > sec.fh * 0.42; })) return { L: L, dash: true, agree: 1, reads: [{ text: "0.00", marks: [], p: 1 }] };
    if (crossedOut(boxes, sec.w, sec.fh)) return { L: L, crossed: true, agree: 1, reads: [{ text: "0.00", marks: [], p: 1 }] };
    // specks and scraps, with nothing among them big enough to be a figure or a dash, are not writing
    if (!L.pieces.some(function (p) { return p.h > sec.fh * 0.42 || p.w > sec.fh * 0.3; })) return { L: L, blank: true, reads: [{ text: "", marks: [], p: 1 }] };
    for (i = 1; i <= n; i++) beams.push([]);
    function push(to, from, mark, s) { beams[to].push({ s: from.s + s, m: from.m.concat([mark]) }); }
    for (i = 0; i < n; i++) {
      var B = trim(beams[i], K);
      if (!B.length) continue;
      smallMark(L, i).forEach(function (o) { var p = L.pieces[i]; B.forEach(function (f) { push(i + 1, f, { t: o.t, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, p: 1 }, o.s - (o.t === "-" && !f.m.some(function (m) { return /\d/.test(m.t); }) && n > 1 ? 2 : 0)); }); });
      for (j = i + 1; j <= Math.min(n, i + 6); j++) {
        var s = spanOf(L, i, j); if (!s) continue;
        var lp = logProbs(s.f, head), base = spanScore(s), order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort(function (a, b) { return lp[b] - lp[a]; }).slice(0, 3);
        // 00 run together in one stroke is read as a pair, with half the patch each
        if (s.w > L.dh * 0.35) {
          var half = (s.x0 + s.x1) / 2, pp = Math.exp(lp[PAIR]), ps = lp[PAIR] - TWO - s.cut * CUT - s.gap * GAP * 0.5 - s.dot * DOT;
          B.forEach(function (f) { beams[j].push({ s: f.s + ps, m: f.m.concat([{ t: "0", x0: s.x0, y0: s.y0, x1: half, y1: s.y1, p: pp }, { t: "0", x0: half, y0: s.y0, x1: s.x1, y1: s.y1, p: pp }]) }); });
        }
        if (s.w > L.dh * 1.45) continue;
        order.forEach(function (d) { B.forEach(function (f) { push(j, f, { t: String(d), i: i, j: j, x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, p: Math.exp(lp[d]) }, lp[d] + base); }); });
        B.forEach(function (f) {
          if (!f.m.some(function (m) { return /\d/.test(m.t); })) push(j, f, { t: "£", x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, p: Math.exp(lp[POUND]) }, lp[POUND] + base);
          if (j === i + 1) push(j, f, { t: "?", x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, p: Math.exp(lp[JUNK]) }, lp[JUNK] + base - 2);
        });
      }
      // a patch that fits nothing is stepped over, at a price
      B.forEach(function (f) { var p = L.pieces[i]; push(i + 1, f, { t: "?", x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, p: 0 }, -9); });
    }
    if (split && !noPence) beams[n].forEach(function (e) { e.s += settlePence(e.m, split, L.dh); });
    var ends = trim(beams[n], 40), byText = {}, list = [], sum = 0;
    ends.forEach(function (e) {
      var t = split ? boxed(e.m, noPence) : tidy(e.m, L.dh), pr = Math.exp(e.s - ends[0].s); sum += pr;
      if (byText[t.text]) byText[t.text].p += pr; else list.push(byText[t.text] = { text: t.text, marks: e.m, p: pr, odd: t.odd });
    });
    list.forEach(function (r) { r.p /= sum; });
    // how sure it is of the figures themselves, whatever it makes of the point
    var bare = function (t) { return t.replace(/\D/g, ""); }, agree = 0;
    list.forEach(function (r) { if (bare(r.text) === bare(list[0].text)) agree += r.p; });
    var digits = /\d/.test(list[0].text);
    return { L: L, blank: false, noPence: !!noPence, agree: agree, dash: !digits && /-/.test(list[0].marks.map(function (m) { return m.t; }).join("")), reads: list.slice(0, 5) };
  }
  function trim(b, k) { return b.sort(function (x, y) { return y.s - x.s; }).slice(0, k); }

  // The amount when the pence have their own box
  function boxed(marks, noPence) {
    var odd = false, str = ""; marks.forEach(function (m) { if (m.t === "?") odd = true; if (/^\d$/.test(m.t)) str += m.t; });
    if (!str) return { text: "", odd: odd };
    if (noPence) return { text: str + ".00", odd: odd };
    if (str.length < 2) return { text: "", odd: true }; // there are always two pence figures, so one alone is not an amount
    return { text: (str.slice(0, -2) || "0") + "." + ("0" + str).slice(-2), odd: odd };
  }

  // Marks to an amount: works out which point, dash or gap divides pounds from pence
  function tidy(marks, dh) {
    var seq = [], odd = false, neg = false;
    marks.forEach(function (m) {
      if (m.t === "?") odd = true;
      if (/^\d$/.test(m.t)) seq.push({ d: m.t, m: m });
      else if (m.t === "." || m.t === "-") { if (seq.length) seq.push({ sep: 1, m: m }); else if (m.t === "-") neg = true; }
    });
    while (seq.length && seq[seq.length - 1].sep) seq.pop();      // "120-" is 120 with no pence
    var ds = seq.filter(function (s) { return s.d; }), str = ds.map(function (s) { return s.d; }).join(""), n = str.length;
    if (!n) return { text: "", odd: odd };
    var tail = 0, last = -1; seq.forEach(function (s, i) { if (s.sep) last = i; });
    if (last >= 0) tail = seq.slice(last + 1).length;
    var point = tail === 2;
    if (last < 0 && n > 2) {
      // no point seen: a clear gap before the last two figures does the same job
      var a = ds[n - 3].m, b = ds[n - 2].m, c = ds[n - 1].m, gap = b.x0 - a.x1, usual = c.x0 - b.x1;
      var others = median(ds.slice(1, -2).map(function (s, i) { return s.m.x0 - ds[i].m.x1; })) || 0;
      if (gap > dh * 0.55 && gap > Math.max(usual, others) + dh * 0.35) point = true;
    }
    var text = point ? (str.slice(0, -2) || "0") + "." + str.slice(-2) : str;
    return { text: (neg ? "-" : "") + text, odd: odd };
  }

  // Given what the cell really says, finds which ink is which figure, to learn from
  function alignTo(res, typed, head) {
    var L = res.L, n = L.pieces.length, want = String(typed).replace(/[^\d.]/g, ""), forms = [want.replace(/\./g, "")];
    if (/\.00$/.test(want)) forms.push(want.slice(0, -3));
    if (/^0\./.test(want)) forms.push(want.slice(2));
    var best = null;
    forms.forEach(function (t) {
      if (!t || t.length > 12) return;
      var D = []; for (var i = 0; i <= n; i++) D.push(new Array(t.length + 1).fill(null));
      D[0][0] = { s: 0, g: null };
      for (i = 0; i < n; i++) for (var k = 0; k <= t.length; k++) {
        var f = D[i][k]; if (!f) continue;
        var to = function (j, q, s, g) { if (!D[j][q] || D[j][q].s < f.s + s) D[j][q] = { s: f.s + s, g: g, from: f }; };
        smallMark(L, i).forEach(function (o) { to(i + 1, k, o.s, null); });
        to(i + 1, k, -8, null);
        for (var j = i + 1; j <= Math.min(n, i + 6); j++) {
          var s = spanOf(L, i, j); if (!s) continue;
          var lp = logProbs(s.f, head);
          if (k === 0) to(j, 0, lp[POUND] + spanScore(s), null);
          if (t[k] === "0" && t[k + 1] === "0" && s.w > L.dh * 0.35) to(j, k + 2, Math.max(-6, lp[PAIR]) - s.cut * CUT - s.gap * GAP * 0.5 - s.dot * DOT, { img: s.img, y: PAIR, lp: lp[PAIR], whole: !L.pieces[i].cut && !(L.pieces[j] && L.pieces[j].cut) });
          if (k < t.length && s.w <= L.dh * 1.45) to(j, k + 1, Math.max(-4.5, lp[+t[k]]) + spanScore(s), { img: s.img, y: +t[k], lp: lp[+t[k]], whole: !L.pieces[i].cut && !(L.pieces[j] && L.pieces[j].cut) });
        }
      }
      var e = D[n][t.length]; if (e && (!best || e.s / t.length > best.s)) best = { s: e.s / t.length, e: e, n: t.length };
    });
    if (!best) return [];
    var out = [], e = best.e; while (e) { if (e.g) out.unshift(e.g); e = e.from; }
    var poor = out.filter(function (g) { return g.lp < -4; }).length;
    // if most of the figures look nothing like what was typed, the cut was probably wrong: learn nothing
    return poor > Math.max(1, out.length / 2) || best.s < -3.5 ? [] : out.filter(function (g) { return g.whole || g.lp > -1.5; }); // figures cut out of a tangle teach the wrong shapes
  }

  /* ---------- amounts, kept in whole pence ---------- */
  function toPence(s) {
    s = String(s == null ? "" : s).replace(/[£,\s]/g, "");
    if (s === "" || /^[-–—]+$/.test(s)) return 0;
    var neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/^[-–—]/.test(s)) { neg = !neg; s = s.slice(1); }
    if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(s)) return null;
    var p = s.split("."), v = (+(p[0] || 0)) * 100 + (+((p[1] || "") + "00").slice(0, 2));
    return neg ? -v : v;
  }
  function money(p) {
    var a = Math.abs(p), t = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, ",") + "." + ("0" + a % 100).slice(-2);
    return p < 0 ? "-" + t : t;
  }

  /* ---------- the learning file ---------- */
  // Each figure is a 28 x 28 picture in 16 shades, written as text
  function packImg(img) { var s = ""; for (var i = 0; i < img.length; i += 2) s += String.fromCharCode((img[i] >> 4) << 4 | img[i + 1] >> 4); return root.btoa ? root.btoa(s) : Buffer.from(s, "binary").toString("base64"); }
  function unpackImg(t) {
    var s = root.atob ? root.atob(t) : Buffer.from(t, "base64").toString("binary"), a = new Uint8Array(SIDE * SIDE);
    if (s.length !== SIDE * SIDE / 2) throw new Error("size");
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a[2 * i] = (c >> 4) * 17; a[2 * i + 1] = (c & 15) * 17; }
    return a;
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function saveLearning(L) {
    var figures = {}; for (var d = 0; d < DIG; d++) figures[d] = shuffle(L.items.filter(function (s) { return s.y === d; }).map(function (s) { return packImg(s.img); }));
    figures["00"] = shuffle(L.items.filter(function (s) { return s.y === PAIR; }).map(function (s) { return packImg(s.img); }));
    return { what: "Cost Sheet Checker handwriting file", version: 1, note: "Small pictures of single figures, grouped by figure and shuffled. No amounts, names or page images.",
      figuresRead: L.seen, figuresRight: L.right, misread: L.mix, figures: figures };
  }
  function loadLearning(L, o) {
    if (!o || o.version !== 1 || !o.figures) throw new Error("format");
    var add = [];
    for (var d = 0; d < DIG; d++) [].concat(o.figures[d] || []).slice(-MAX_EACH).forEach(function (t) { add.push([unpackImg(String(t)), d]); });
    [].concat(o.figures["00"] || []).slice(-MAX_EACH).forEach(function (t) { add.push([unpackImg(String(t)), PAIR]); });
    add.forEach(function (a) { L.add(a[0], a[1]); });
    L.seen += Math.max(0, +o.figuresRead || 0); L.right += Math.max(0, +o.figuresRight || 0);
    Object.keys(o.misread || {}).forEach(function (k) { if (/^\d>\d$/.test(k)) L.mix[k] = (L.mix[k] || 0) + (+o.misread[k] || 0); });
    L.fit();
    return add.length;
  }

  root.SBL_COST = {
    toGray: toGray, warp: warp, homography: homography, mapPoint: mapPoint, findInk: findInk, slope: slope,
    openSection: openSection, setColumns: setColumns, splitPence: splitPence, shareInk: shareInk, readCell: readCell, alignTo: alignTo,
    loadModel: loadModel, learner: learner, features: features, logProbs: logProbs, frame: frame,
    toPence: toPence, money: money, saveLearning: saveLearning, loadLearning: loadLearning
  };
})(typeof window !== "undefined" ? window : globalThis);
