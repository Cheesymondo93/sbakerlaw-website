/* =========================================================
   Address lookup without sending the postcode anywhere.
   The streets for each postcode area (SW, B, LS ...) are files
   on this site, built from the ONS Postcode Directory and OS
   Open Names (Open Government Licence). The page asks this site
   for the area's file, so the full postcode never leaves the
   browser. Exposes window.SBL_ADDR. Needs capture-types.js.
   ========================================================= */
(function () {
  "use strict";
  var T = window.SBL_TYPES;
  var cache = {};

  function areaOf(pc) { var m = /^([A-Z]{1,2})\d/.exec(pc); return m ? m[1] : ""; }

  function loadArea(area) {
    if (!/^[A-Z]{1,2}$/.test(area) || area === "BT") return Promise.resolve(null);
    if (cache[area]) return cache[area];
    cache[area] = fetch("assets/addr/" + area + ".json", { credentials: "omit" }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("addr");
      return r.json();
    }).catch(function (e) { delete cache[area]; throw e; });
    return cache[area];
  }

  function unitsOf(data, outward) {
    var d = data && data.d[outward];
    if (!d) return null;
    if (typeof d === "string") {
      var map = {};
      d.split(";").forEach(function (u) {
        map[u.slice(0, 3)] = u.length > 3 ? u.slice(3).split(".").map(function (x) { return parseInt(x, 36); }) : [];
      });
      data.d[outward] = d = map;
    }
    return d;
  }

  function street(data, i) {
    var s = data.s[i];
    return { name: s[0], town: s[1] >= 0 ? data.t[s[1]] : "" };
  }

  // Looks a postcode up. Resolves to null if it is not a postcode shape,
  // or { postcode, found, streets: [{ name, town }], town }.
  function lookup(text) {
    var pc = T.formatPostcode(text);
    if (!pc) return Promise.resolve(null);
    var out = pc.split(" ")[0], inw = pc.split(" ")[1];
    return loadArea(areaOf(pc)).then(function (data) {
      var units = unitsOf(data, out);
      var sids = units && units[inw];
      if (!sids) return { postcode: pc, found: false, known: !!data, streets: [], town: "" };
      var streets = sids.map(function (i) { return street(data, i); });
      return { postcode: pc, found: true, known: true, streets: streets, town: streets.length ? streets[0].town : "" };
    });
  }

  // The postcode as read, or the nearest real postcode once the usual
  // reading mix-ups are undone (O and 0, I and 1, S and 5, B and 8).
  function correct(text) {
    var raw = String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (raw.length < 5 || raw.length > 7) return Promise.resolve(null);
    var swaps = { O: "0", "0": "O", I: "1", "1": "I", L: "1", S: "5", "5": "S", B: "8", "8": "B", Z: "2", "2": "Z", G: "6", "6": "G" };
    var cands = [raw], seen = {};
    seen[raw] = 1;
    // one swap, then two
    for (var round = 0; round < 2; round++) {
      cands.slice().forEach(function (c) {
        for (var i = 0; i < c.length; i++) {
          var r = swaps[c[i]];
          if (!r) continue;
          var n = c.slice(0, i) + r + c.slice(i + 1);
          if (!seen[n]) { seen[n] = 1; cands.push(n); }
        }
      });
    }
    var shaped = cands.map(function (c) { return T.formatPostcode(c.slice(0, -3) + " " + c.slice(-3)); })
      .filter(function (c, i, a) { return c && a.indexOf(c) === i; });
    if (!shaped.length) return Promise.resolve(null);
    var i = 0;
    function next() {
      if (i >= shaped.length) return Promise.resolve(null);
      var c = shaped[i++];
      return lookup(c).then(function (r) { return r && r.found ? r : next(); }, function () { return next(); });
    }
    return next();
  }

  /* ---------- street names ---------- */
  var ABBR = { rd: "road", st: "street", str: "street", ave: "avenue", av: "avenue", cl: "close", dr: "drive", ln: "lane", cres: "crescent", cresc: "crescent",
    gdns: "gardens", gdn: "gardens", pl: "place", sq: "square", ct: "court", tce: "terrace", terr: "terrace", gr: "grove", gro: "grove", pk: "park", hse: "house",
    mt: "mount", wk: "walk", pde: "parade", rise: "rise", bvd: "boulevard", hts: "heights", n: "north", s: "south", e: "east", w: "west" };
  function norm(s) {
    return String(s || "").toLowerCase().replace(/[.,']/g, "").split(/\s+/).filter(Boolean)
      .map(function (w) { return ABBR[w] || w; }).join(" ");
  }
  function lev(a, b) {
    if (a === b) return 0;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function districtStreets(data, outward) {
    var units = unitsOf(data, outward), seen = {}, list = [];
    if (!units) return list;
    Object.keys(units).forEach(function (u) {
      units[u].forEach(function (i) { if (!seen[i]) { seen[i] = 1; list.push(street(data, i)); } });
    });
    return list;
  }
  // "12 Clifton Pk Ave" -> { number: "12", street: "Clifton Park Avenue" } when
  // a street of that name is in the postcode district
  function matchStreet(line, data, outward, near) {
    var m = /^((?:flat|apartment|unit)\s+\S+,?\s+)?(\d+[a-z]?(?:\s*-\s*\d+[a-z]?)?,?\s+)?(.+)$/i.exec(T.clean(line));
    if (!m || !/[a-z]{3}/i.test(m[3])) return null;
    var want = norm(m[3]);
    var pool = (near || []).concat(districtStreets(data, outward));
    var best = null, bestScore = 1;
    pool.forEach(function (s) {
      var n = norm(s.name);
      var d = lev(want, n) / Math.max(want.length, n.length);
      if (d < bestScore) { bestScore = d; best = s; }
    });
    if (!best || bestScore > 0.25) return null;
    return { before: (m[1] || "") + (m[2] || ""), street: best.name, town: best.town, exact: bestScore === 0 };
  }

  // Checks a whole address: the postcode (corrected if it was misread), the
  // street name against the streets in its district, and adds the town if
  // it is missing. Resolves to { address, notes, result } or null.
  function checkAddress(text) {
    var lines = String(text || "").split("\n").map(T.clean).filter(Boolean);
    var pcIdx = -1, pcText = "";
    for (var i = lines.length - 1; i >= 0; i--) {
      var f = T.findPostcode(lines[i]) || (/^[A-Z0-9]{2,4}\s?[A-Z0-9]{3}$/i.test(lines[i]) ? { value: lines[i], match: lines[i] } : null);
      if (f) { pcIdx = i; pcText = f.match; break; }
    }
    if (pcIdx < 0) return Promise.resolve(null);
    return correct(pcText).then(function (r) {
      if (!r) return lookup(pcText).then(function (x) { return { address: lines.join("\n"), notes: [x && x.known ? "The postcode " + T.formatPostcode(pcText) + " was not found. Check it, or it may be newer than February 2026." : "That is not a whole UK postcode, so it could not be looked up."], result: x }; });
      var notes = [], outward = r.postcode.split(" ")[0];
      var before = T.formatPostcode(pcText) || pcText.toUpperCase();
      if (before !== r.postcode) notes.push("Postcode corrected from " + before + " to " + r.postcode + ".");
      var rest = lines.slice(0, pcIdx).concat(lines.slice(pcIdx + 1)).map(function (l) { return T.clean(l.replace(pcText, "")); }).filter(Boolean);
      return loadArea(areaOf(r.postcode)).then(function (data) {
        var streetHit = null, streetAt = -1;
        for (var k = 0; k < rest.length && !streetHit; k++) {
          var hit = matchStreet(rest[k], data, outward, r.streets);
          if (hit) {
            streetHit = hit; streetAt = k;
            var fixed = (hit.before + hit.street).trim();
            if (norm(fixed) !== norm(rest[k])) notes.push("\u201c" + rest[k] + "\u201d read as " + fixed + ".");
            rest[k] = fixed;
          }
        }
        var town = (streetHit && streetHit.town) || r.town;
        // the town is added when nothing follows the street line
        if (town && (streetHit ? streetAt === rest.length - 1 : rest.length <= 1) && !rest.some(function (l) { return norm(l).indexOf(norm(town)) >= 0 || norm(town).indexOf(norm(l)) >= 0 && l.length > 3; })) {
          rest.push(town);
          notes.push("Added " + town + ", the place OS Open Names gives for this street.");
        }
        if (!streetHit && r.streets.length) notes.push("No line matched a street near " + r.postcode + ". Streets nearby: " + r.streets.map(function (s) { return s.name; }).join(", ") + ".");
        rest.push(r.postcode);
        return { address: rest.join("\n"), notes: notes, result: r };
      });
    });
  }

  window.SBL_ADDR = { lookup: lookup, correct: correct, checkAddress: checkAddress, loadArea: loadArea };
})();
