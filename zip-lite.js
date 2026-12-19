/* =========================================================
   zip-lite: reads and writes the ZIP files that Word documents
   are made of, in the browser. Deflate uses the browser's own
   CompressionStream. No library, no network.
   Exposes window.SBL_ZIP. Used by the Mirror Will and the
   Standard Letter Writer.
   ========================================================= */
(function () {
  "use strict";

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function streamBytes(bytes, stream) {
    var out = new Blob([bytes]).stream().pipeThrough(stream);
    return new Response(out).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot open Word files. Please use an up-to-date Chrome, Edge, Firefox or Safari."));
    return streamBytes(bytes, new DecompressionStream("deflate-raw"));
  }
  function deflate(bytes) {
    if (typeof CompressionStream === "undefined") return Promise.resolve(null);
    return streamBytes(bytes, new CompressionStream("deflate-raw")).catch(function () { return null; });
  }

  function readZip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not-zip");
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true);
    var entries = [];
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("not-zip");
      var flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
      var crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
      var nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var off = dv.getUint32(p + 42, true);
      var nameBytes = u8.slice(p + 46, p + 46 + nlen);
      var name = new TextDecoder().decode(nameBytes);
      var lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true);
      var start = off + 30 + lnl + lxl;
      entries.push({ name: name, nameBytes: nameBytes, flags: flags, method: method, crc: crc, csize: csize, size: size,
        time: dv.getUint16(p + 12, true), date: dv.getUint16(p + 14, true), raw: u8.subarray(start, start + csize) });
      p += 46 + nlen + xlen + clen;
    }
    return entries;
  }
  function entryBytes(e) {
    if (e.method === 0) return Promise.resolve(e.raw);
    if (e.method === 8) return inflate(e.raw);
    return Promise.reject(new Error("unsupported"));
  }

  function writeZip(entries) {
    var parts = [], central = [], offset = 0;
    entries.forEach(function (e) {
      var flags = (e.flags & ~0x0008) & 0xFFFF; // sizes are now in the header, so no data descriptor
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, flags, true);
      lh.setUint16(8, e.method, true); lh.setUint16(10, e.time, true); lh.setUint16(12, e.date, true);
      lh.setUint32(14, e.crc, true); lh.setUint32(18, e.raw.length, true); lh.setUint32(22, e.size, true);
      lh.setUint16(26, e.nameBytes.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), e.nameBytes, e.raw);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, flags, true);
      ch.setUint16(10, e.method, true); ch.setUint16(12, e.time, true); ch.setUint16(14, e.date, true);
      ch.setUint32(16, e.crc, true); ch.setUint32(20, e.raw.length, true); ch.setUint32(24, e.size, true);
      ch.setUint16(28, e.nameBytes.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), e.nameBytes);
      offset += 30 + e.nameBytes.length + e.raw.length;
    });
    var cdSize = central.reduce(function (s, a) { return s + a.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var out = new Uint8Array(offset + cdSize + 22), q = 0;
    all.forEach(function (a) { out.set(a, q); q += a.length; });
    return out;
  }

  // a new entry for writeZip, stored or deflated
  function makeEntry(name, data) {
    var enc = new TextEncoder();
    var bytes = typeof data === "string" ? enc.encode(data) : data;
    var d = new Date();
    var base = {
      name: name, nameBytes: enc.encode(name), flags: 0x0800, crc: crc32(bytes), size: bytes.length,
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    };
    return deflate(bytes).then(function (z) {
      return Object.assign(base, z ? { method: 8, raw: z } : { method: 0, raw: bytes });
    });
  }

  window.SBL_ZIP = { crc32: crc32, inflate: inflate, deflate: deflate, readZip: readZip, entryBytes: entryBytes, writeZip: writeZip, makeEntry: makeEntry };
})();
