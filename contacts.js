/* =========================================================
   Conveyancing contacts directory
   Static data in contacts-data.js. Searching and filtering
   run in the browser; nothing is fetched or sent.
   ========================================================= */
(function () {
  "use strict";
  var C = window.CONTACTS;
  if (!C) return;
  var list = document.getElementById("ct-list");
  var q = document.getElementById("ct-q");
  var catsBox = document.getElementById("ct-cats");
  var count = document.getElementById("ct-count");
  var cat = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  /* only https links from the data are made clickable */
  function safeUrl(u) { return /^https:\/\/[^\s"<>]+$/.test(u || "") ? u : null; }
  function linkify(text) {
    return esc(text).replace(/https:\/\/[^\s"<>]+[^\s"<>.,;)]/g, function (u) {
      return '<a class="text-link" href="' + u + '" target="_blank" rel="noopener">' + u.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "") + "</a>";
    });
  }
  function host(u) { return u.replace(/^https:\/\/(www\.)?/, "").split("/")[0]; }
  function ukDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : iso;
  }
  /* the first number in a phone string, for a tel: link */
  function telLinks(p) {
    return esc(p).replace(/(\+?\d[\d ()]{7,}\d)/g, function (n) {
      var digits = n.replace(/\(0\)/, "").replace(/[^\d+]/g, "");
      return '<a href="tel:' + digits + '">' + n + "</a>";
    });
  }

  var cats = [];
  C.forEach(function (c) { if (cats.indexOf(c.category) < 0) cats.push(c.category); });
  catsBox.innerHTML = '<button type="button" class="ct-cat" aria-pressed="true" data-cat="">All</button>' +
    cats.map(function (c) { return '<button type="button" class="ct-cat" aria-pressed="false" data-cat="' + esc(c) + '">' + esc(c) + "</button>"; }).join("");

  function row(label, html) { return html ? "<div><dt>" + label + "</dt><dd>" + html + "</dd></div>" : ""; }

  function render() {
    var term = q.value.trim().toLowerCase(), shown = 0, h = "";
    cats.forEach(function (k) {
      if (cat && cat !== k) return;
      var items = C.filter(function (c) {
        if (c.category !== k) return false;
        if (!term) return true;
        return [c.name, c.phone, c.email, c.notes, c.address, c.category].join(" ").toLowerCase().indexOf(term) > -1;
      });
      if (!items.length) return;
      shown += items.length;
      h += '<section class="ct-group"><h2>' + esc(k) + "</h2>";
      items.forEach(function (c) {
        var web = safeUrl(c.web), src = safeUrl(c.source);
        h += '<article class="ct-item"><h3>' + esc(c.name) + '</h3><dl class="ct-rows">' +
          row("Phone", c.phone ? telLinks(c.phone) : "") +
          row("Email", c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a>" : "") +
          row("Website", web ? '<a class="text-link" href="' + esc(web) + '" target="_blank" rel="noopener">' + esc(host(web)) + "</a>" : "") +
          row("Address", c.address ? esc(c.address) : "") +
          row("Hours", c.hours ? esc(c.hours) : "") +
          row("Notes", c.notes ? linkify(c.notes) : "") +
          "</dl>" +
          (src ? '<p class="ct-src">Source: <a href="' + esc(src) + '" target="_blank" rel="noopener">' + esc(host(src)) + "</a>, read " + esc(ukDate(c.read)) + "</p>" : "") +
          "</article>";
      });
      h += "</section>";
    });
    list.innerHTML = h || '<p class="ct-none">Nothing matches that search.</p>';
    count.textContent = shown === C.length ? C.length + " organisations" : shown + " of " + C.length + " organisations";
  }

  q.addEventListener("input", render);
  catsBox.addEventListener("click", function (e) {
    var b = e.target.closest(".ct-cat");
    if (!b) return;
    cat = b.getAttribute("data-cat");
    catsBox.querySelectorAll(".ct-cat").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    render();
  });

  var read = document.getElementById("ct-read");
  if (read && window.CONTACTS_READ) read.textContent = ukDate(window.CONTACTS_READ);
  var gaps = document.getElementById("ct-gaps");
  if (gaps) gaps.innerHTML = (window.CONTACTS_GAPS || []).map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("");
  render();
})();
