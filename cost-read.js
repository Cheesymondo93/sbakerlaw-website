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
  var DIG = 10, POUND = 10, JUNK = 11, NCLS = 12, SIDE = 28, NF = 64;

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
  function findInk(g, w, h, faint) {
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
        var d = mu - g[y * w + x]; if (d > 14) { drops[Math.min(255, d | 0)]++; n++; }
      }
    }
    var want = n * 0.25, acc = 0, strong = 60;
    for (var k = 255; k >= 0; k--) { acc += drops[k]; if (acc >= want) { strong = k; break; } }
    var bar = Math.max(14, Math.min(55, strong * 0.42)) * (faint ? 0.55 : 1);
    for (var i = 0; i < w * h; i++) ink[i] = mean[i] - g[i] > bar ? 1 : 0;
    return ink;
  }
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
    var n = vertical ? w : h, len = vertical ? h : w, cov = new Float32Array(n), R = 2, i, j, k;
    var least = Math.max(70, len * 0.07);
    for (i = 0; i < n; i++) {
      var run = 0, miss = 0, sum = 0;
      for (j = 0; j < len; j++) {
        var hit = false;
        for (k = Math.max(0, i - R); k <= Math.min(n - 1, i + R) && !hit; k++) hit = !!(vertical ? ink[j * w + k] : ink[k * w + j]);
        if (hit) { run += 1 + miss; miss = 0; } else if (++miss > 2) { if (run >= least) sum += run; run = 0; miss = 0; }
      }
      if (run >= least) sum += run;
      cov[i] = sum / len;
    }
    var out = [];
    for (i = 0; i < n; i++) {
      if (cov[i] < 0.38) continue;
      // the strongest place in this stretch, taking the middle of a level top
      var a = i, top = cov[i]; while (i + 1 < n && cov[i + 1] >= 0.38) { i++; top = Math.max(top, cov[i]); }
      var s = 0, c = 0; for (k = a; k <= i; k++) if (cov[k] > top - 0.02) { s += k; c++; }
      out.push(s / c);
    }
    return out;
  }
  // Takes the ruled lines out, leaving any stroke that crosses them
  function removeLines(ink, w, h, xs, ys) {
    var out = ink.slice();
    function sweep(at, len, n, get, clear) {
      // follow the line, as it is rarely quite straight, and learn how thick it is
      var pos = at, widths = [], runs = [], j;
      for (j = 0; j < len; j++) {
        var best = null;
        for (var d = 0; d <= 4 && !best; d++) for (var s = -1; s <= 1; s += 2) {
          var p = Math.round(pos) + d * s;
          if (p < 0 || p >= n || !get(p, j)) continue;
          var a = p, b = p; while (a > 0 && get(a - 1, j)) a--; while (b < n - 1 && get(b + 1, j)) b++;
          best = [a, b]; break;
        }
        runs.push(best);
        if (best) { widths.push(best[1] - best[0] + 1); if (best[1] - best[0] < 9) pos += ((best[0] + best[1]) / 2 - pos) * 0.15; }
      }
      if (!widths.length) return;
      widths.sort(function (a, b) { return a - b; });
      var lim = widths[widths.length >> 1] + 2;
      runs.forEach(function (r, j) { if (r && r[1] - r[0] + 1 <= lim) for (var k = r[0]; k <= r[1]; k++) clear(k, j); });
    }
    xs.forEach(function (x) { sweep(x, h, w, function (p, j) { return ink[j * w + p]; }, function (p, j) { out[j * w + p] = 0; }); });
    ys.forEach(function (y) { sweep(y, w, h, function (p, j) { return ink[p * w + j]; }, function (p, j) { out[p * w + j] = 0; }); });
    return out;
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
    sec.ruled = xs.length > 3;
    // Fewer than two rules inside the section says the columns are not ruled, so go by the white space
    if (!sec.ruled) xs = whiteColumns(sec, ys, 5);
    return { xs: xs.map(Math.round), ys: ys.map(Math.round) };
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
  function setColumns(sec, n) { sec.xs = sec.ruled && sec.rules.length === n + 1 ? sec.rules.slice() : whiteColumns(sec, sec.ys, n); }

  // Everything needed from the picture of a section
  function openSection(gray, w, h) {
    var ink = findInk(gray, w, h);
    var pale = findInk(gray, w, h, true); // rules are often printed fainter than the writing
    var vl = findLines(pale, w, h, true), hl = findLines(pale, w, h, false);
    var clean = removeLines(ink, w, h, vl, hl), comps = components(clean, w, h);
    // scraps of rule the sweep missed: long, and too thin to be a figure
    comps = comps.filter(function (c) { return !(c.h <= 4 && c.w > 40) && !(c.w <= 4 && c.h > 90) && c.h > 1; });
    var sec = { w: w, h: h, gray: gray, ink: clean, vl: vl, hl: hl, comps: comps };
    sec.fh = figureHeight(comps, h);
    var g = layout(sec); sec.xs = g.xs; sec.ys = g.ys; sec.rules = g.xs.slice();
    return sec;
  }

  // Hands each patch of ink to the cell its middle is in. Patches that run across cells are cut at the edges.
  function shareInk(sec) {
    var xs = sec.xs, ys = sec.ys, C = xs.length - 1, R = ys.length - 1, w = sec.w, cells = [];
    for (var i = 0; i < R * C; i++) cells.push([]);
    function find(a, v) { for (var i = 0; i + 1 < a.length; i++) if (v >= a[i] && v < a[i + 1]) return i; return -1; }
    function put(box) {
      var sx = 0, sy = 0; box.px.forEach(function (p) { sx += p % w; sy += (p / w) | 0; });
      var c = find(xs, sx / box.px.length), r = find(ys, sy / box.px.length);
      if (r >= 0 && c >= 0) cells[r * C + c].push(box);
    }
    sec.comps.forEach(function (b) {
      var r0 = find(ys, b.y0 + b.h * 0.25), r1 = find(ys, b.y1 - b.h * 0.25), c0 = find(xs, b.x0 + b.w * 0.2), c1 = find(xs, b.x1 - b.w * 0.2);
      if (b.h <= sec.fh * 1.7 && c0 === c1 || (r0 === r1 && c0 === c1)) { put(b); return; }
      var parts = {};
      b.px.forEach(function (p) {
        var k = find(ys, (p / w) | 0) + "," + find(xs, p % w); (parts[k] = parts[k] || []).push(p);
      });
      Object.keys(parts).forEach(function (k) { if (parts[k].length > 8) put(boxOf(parts[k], w)); });
    });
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
      L.reset();
      var N = L.items.length; if (!N) return;
      var W = L.head.w, B = L.head.b, w0 = net.o, b0 = net.ob, count = {}, i, o, k, norm = 0;
      L.items.forEach(function (s) { count[s.y] = (count[s.y] || 0) + 1; for (k = 0; k < NF; k++) norm += s.f[k] * s.f[k]; });
      norm = norm / N + 1;
      var lam = L.lambda, rate = 1 / (norm * 0.5 * L.strength(N) + lam);
      for (var it = 0; it < 40; it++) {
        var gw = new Float32Array(NF * NCLS), gb = new Float32Array(NCLS);
        for (i = 0; i < N; i++) {
          var s = L.items[i], p = logProbs(s.f, L.head), c = L.strength(N) / N;
          for (o = 0; o < NCLS; o++) { var e = (Math.exp(p[o]) - (o === s.y ? 1 : 0)) * c; gb[o] += e; if (Math.abs(e) > 1e-7) for (k = 0; k < NF; k++) gw[k * NCLS + o] += e * s.f[k]; }
        }
        for (k = 0; k < W.length; k++) W[k] -= rate * (gw[k] + lam * (W[k] - w0[k]));
        for (o = 0; o < NCLS; o++) B[o] -= rate * (gb[o] + lam * (B[o] - b0[o]));
      }
    };
    L.lambda = 5; L.strength = function (n) { return n; };
    L.reset();
    return L;
  }

  /* ---------- one cell ---------- */
  // Cuts a wide patch where its strokes are thinnest, in case two figures touch
  function cutPatch(b, w, dh) {
    if (b.w < dh * 0.6 || b.h < dh * 0.45) return [b];
    var col = new Float32Array(b.w), i, x; b.px.forEach(function (p) { col[p % w - b.x0]++; });
    var sm = col.map(function (v, i) { return (v + (col[i - 1] || v) + (col[i + 1] || v)) / 3; });
    var edge = Math.max(4, dh * 0.2), cand = [];
    for (x = Math.round(edge); x < b.w - edge; x++) if (sm[x] < dh * 0.42) cand.push(x);
    cand.sort(function (a, c) { return sm[a] - sm[c]; });
    var cuts = [], most = Math.min(5, Math.ceil(b.w / dh * 2.2));
    for (i = 0; i < cand.length && cuts.length < most; i++) if (cuts.every(function (c) { return Math.abs(c - cand[i]) > dh * 0.2; })) cuts.push(cand[i]);
    if (!cuts.length) return [b];
    cuts.sort(function (a, c) { return a - c; });
    var parts = cuts.concat([1e9]).map(function () { return []; });
    b.px.forEach(function (p) { var x = p % w - b.x0, k = 0; while (cuts[k] <= x) k++; parts[k].push(p); });
    return parts.filter(function (p) { return p.length > 3; }).map(function (p, k) { var q = boxOf(p, w); q.cut = k > 0; return q; });
  }
  function lattice(boxes, sec) {
    var w = sec.w, dh = sec.fh, pieces = [];
    var tall = boxes.filter(function (b) { return b.h > dh * 0.5; });
    if (tall.length) dh = Math.max(dh * 0.7, Math.min(dh * 1.5, median(tall.map(function (b) { return b.h; }))));
    boxes = boxes.filter(function (b) { return b.px.length > dh * dh * 0.004 && (b.h > dh * 0.07 || b.w > dh * 0.2); });
    var top = tall.length ? median(tall.map(function (b) { return b.y0; })) : 0, base = tall.length ? median(tall.map(function (b) { return b.y1; })) : 0;
    boxes.forEach(function (b) { cutPatch(b, w, dh).forEach(function (p) { pieces.push(p); }); });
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
    var b = boxOf(px, L.w), s = null;
    if (b.w <= L.dh * 1.45 && b.h <= L.dh * 2.2 && b.h >= L.dh * 0.42) s = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, w: b.w, h: b.h, gap: Math.max(0, gap) / L.dh, cut: cuts, dot: dot, img: frame(px, L.w) };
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
  var CUT = 1.2, GAP = 5, DOT = 2.5; // costs of an odd cut, a wide join and a swallowed point, set by trial
  function loose(L, i) { return !L.pieces[i].cut && smallMark(L, i).some(function (o) { return o.t && o.s > -0.5; }); }
  function spanScore(s) { return -s.cut * CUT - s.gap * GAP - s.dot * DOT; }

  // The best few ways of reading a cell, each a list of marks from left to right
  function readCell(boxes, sec, head) {
    var L = lattice(boxes, sec), n = L.pieces.length, beams = [[{ s: 0, m: [] }]], K = 12, i, j;
    if (!n) return { L: L, blank: true, reads: [{ text: "", marks: [], p: 1 }] };
    for (i = 1; i <= n; i++) beams.push([]);
    function push(to, from, mark, s) { beams[to].push({ s: from.s + s, m: from.m.concat([mark]) }); }
    for (i = 0; i < n; i++) {
      var B = trim(beams[i], K);
      if (!B.length) continue;
      smallMark(L, i).forEach(function (o) { var p = L.pieces[i]; B.forEach(function (f) { push(i + 1, f, { t: o.t, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, p: 1 }, o.s - (o.t === "-" && !f.m.some(function (m) { return /\d/.test(m.t); }) && n > 1 ? 2 : 0)); }); });
      for (j = i + 1; j <= Math.min(n, i + 5); j++) {
        var s = spanOf(L, i, j); if (!s) continue;
        var lp = logProbs(s.f, head), base = spanScore(s), order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort(function (a, b) { return lp[b] - lp[a]; }).slice(0, 3);
        order.forEach(function (d) { B.forEach(function (f) { push(j, f, { t: String(d), i: i, j: j, x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, p: Math.exp(lp[d]) }, lp[d] + base); }); });
        B.forEach(function (f) {
          if (!f.m.some(function (m) { return /\d/.test(m.t); })) push(j, f, { t: "£", x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, p: Math.exp(lp[POUND]) }, lp[POUND] + base);
          if (j === i + 1) push(j, f, { t: "?", x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, p: Math.exp(lp[JUNK]) }, lp[JUNK] + base - 2);
        });
      }
      // a patch that fits nothing is stepped over, at a price
      B.forEach(function (f) { var p = L.pieces[i]; push(i + 1, f, { t: "?", x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, p: 0 }, -9); });
    }
    var ends = trim(beams[n], 40), byText = {}, list = [], sum = 0;
    ends.forEach(function (e) {
      var t = tidy(e.m, L.dh), pr = Math.exp(e.s - ends[0].s); sum += pr;
      if (byText[t.text]) byText[t.text].p += pr; else list.push(byText[t.text] = { text: t.text, marks: e.m, p: pr, odd: t.odd });
    });
    list.forEach(function (r) { r.p /= sum; });
    // how sure it is of the figures themselves, whatever it makes of the point
    var bare = function (t) { return t.replace(/\D/g, ""); }, agree = 0;
    list.forEach(function (r) { if (bare(r.text) === bare(list[0].text)) agree += r.p; });
    var digits = /\d/.test(list[0].text);
    return { L: L, blank: false, agree: agree, dash: !digits && /-/.test(list[0].marks.map(function (m) { return m.t; }).join("")), reads: list.slice(0, 5) };
  }
  function trim(b, k) { return b.sort(function (x, y) { return y.s - x.s; }).slice(0, k); }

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
        for (var j = i + 1; j <= Math.min(n, i + 5); j++) {
          var s = spanOf(L, i, j); if (!s) continue;
          var lp = logProbs(s.f, head);
          if (k === 0) to(j, 0, lp[POUND] + spanScore(s), null);
          if (k < t.length) to(j, k + 1, Math.max(-4.5, lp[+t[k]]) + spanScore(s), { img: s.img, y: +t[k], lp: lp[+t[k]] });
        }
      }
      var e = D[n][t.length]; if (e && (!best || e.s / t.length > best.s)) best = { s: e.s / t.length, e: e, n: t.length };
    });
    if (!best) return [];
    var out = [], e = best.e; while (e) { if (e.g) out.unshift(e.g); e = e.from; }
    var poor = out.filter(function (g) { return g.lp < -4; }).length;
    // if most of the figures look nothing like what was typed, the cut was probably wrong: learn nothing
    return poor > Math.max(1, out.length / 2) || best.s < -3.5 ? [] : out;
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
    return { what: "Cost Sheet Checker handwriting file", version: 1, note: "Small pictures of single figures, grouped by figure and shuffled. No amounts, names or page images.",
      figuresRead: L.seen, figuresRight: L.right, misread: L.mix, figures: figures };
  }
  function loadLearning(L, o) {
    if (!o || o.version !== 1 || !o.figures) throw new Error("format");
    var add = [];
    for (var d = 0; d < DIG; d++) [].concat(o.figures[d] || []).slice(-MAX_EACH).forEach(function (t) { add.push([unpackImg(String(t)), d]); });
    add.forEach(function (a) { L.add(a[0], a[1]); });
    L.seen += Math.max(0, +o.figuresRead || 0); L.right += Math.max(0, +o.figuresRight || 0);
    Object.keys(o.misread || {}).forEach(function (k) { if (/^\d>\d$/.test(k)) L.mix[k] = (L.mix[k] || 0) + (+o.misread[k] || 0); });
    L.fit();
    return add.length;
  }

  root.SBL_COST = {
    toGray: toGray, warp: warp, homography: homography, mapPoint: mapPoint, findInk: findInk, slope: slope,
    openSection: openSection, setColumns: setColumns, shareInk: shareInk, readCell: readCell, alignTo: alignTo,
    loadModel: loadModel, learner: learner, features: features, logProbs: logProbs, frame: frame,
    toPence: toPence, money: money, saveLearning: saveLearning, loadLearning: loadLearning
  };
})(typeof window !== "undefined" ? window : globalThis);
