/* ============================================================
   Pocket Slop — slop-zip.js
   ZIP-контейнер без зависимостей: STORE + DEFLATE (inflate),
   опциональный deflate-raw через CompressionStream.
   ES5, работает в Firefox 52 ESR.
   ============================================================ */

(function (PS) {
  var zip = PS.zip = {};

  /* ---------- CRC32 ---------- */

  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  zip.crc32 = function (buf) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };

  /* ---------- UTF-8 ---------- */

  zip.encode = function (str) {
    str = String(str == null ? '' : str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xDC00 && c2 <= 0xDFFF) {
          c = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
          i++;
        }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  };

  zip.decode = function (buf) {
    var s = '';
    var i = 0;
    var n = buf.length;
    if (n >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) i = 3;

    while (i < n) {
      var b = buf[i++];
      var cp;
      if (b < 0x80) cp = b;
      else if (b >= 0xC0 && b < 0xE0) cp = ((b & 31) << 6) | (buf[i++] & 63);
      else if (b >= 0xE0 && b < 0xF0) cp = ((b & 15) << 12) | ((buf[i++] & 63) << 6) | (buf[i++] & 63);
      else if (b >= 0xF0) {
        cp = ((b & 7) << 18) | ((buf[i++] & 63) << 12) | ((buf[i++] & 63) << 6) | (buf[i++] & 63);
      } else cp = 0xFFFD;

      if (cp > 0xFFFF) {
        cp -= 0x10000;
        s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
      } else {
        s += String.fromCharCode(cp);
      }
    }
    return s;
  };

  /* ---------- base64 ---------- */

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  zip.fromBase64 = function (b64) {
    b64 = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
    if (window.atob) {
      var bin = atob(b64);
      var u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u;
    }
    var out = [];
    var buf = 0, bits = 0;
    for (var j = 0; j < b64.length; j++) {
      var ch = b64.charAt(j);
      if (ch === '=') break;
      var v = B64.indexOf(ch);
      if (v < 0) continue;
      buf = (buf << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((buf >> bits) & 255);
      }
    }
    return new Uint8Array(out);
  };

  zip.toBase64 = function (buf) {
    var s = '';
    var chunk = 0x8000;
    for (var i = 0; i < buf.length; i += chunk) {
      s += String.fromCharCode.apply(null, buf.subarray(i, Math.min(i + chunk, buf.length)));
    }
    if (window.btoa) return btoa(s);

    var out = '';
    for (var j = 0; j < s.length; j += 3) {
      var a = s.charCodeAt(j);
      var b = j + 1 < s.length ? s.charCodeAt(j + 1) : NaN;
      var c = j + 2 < s.length ? s.charCodeAt(j + 2) : NaN;
      out += B64.charAt(a >> 2);
      out += B64.charAt(((a & 3) << 4) | (isNaN(b) ? 0 : b >> 4));
      out += isNaN(b) ? '=' : B64.charAt(((b & 15) << 2) | (isNaN(c) ? 0 : c >> 6));
      out += isNaN(c) ? '=' : B64.charAt(c & 63);
    }
    return out;
  };

  /* ---------- INFLATE (method 8) ---------- */

  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function huffman(lengths, n) {
    var counts = new Int32Array(16);
    var i;
    for (i = 0; i < n; i++) counts[lengths[i]]++;
    counts[0] = 0;
    var offs = new Int32Array(16);
    for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
    var symbols = new Int32Array(n);
    for (i = 0; i < n; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
    return { counts: counts, symbols: symbols };
  }

  zip.inflate = function (src, hintSize) {
    var pos = 0, bitbuf = 0, bitcnt = 0;
    var cap = Math.max(4096, hintSize || src.length * 4);
    var out = new Uint8Array(cap);
    var len = 0;

    function ensure(n) {
      if (len + n <= out.length) return;
      var c = out.length;
      while (c < len + n) c *= 2;
      if (c > 512 * 1024 * 1024) throw new Error('zip: слишком большой блок');
      var nb = new Uint8Array(c);
      nb.set(out.subarray(0, len));
      out = nb;
    }

    function bits(n) {
      while (bitcnt < n) {
        if (pos >= src.length) throw new Error('zip: обрыв потока');
        bitbuf |= src[pos++] << bitcnt;
        bitcnt += 8;
      }
      var v = bitbuf & ((1 << n) - 1);
      bitbuf >>>= n;
      bitcnt -= n;
      return v;
    }

    function sym(h) {
      var code = 0, first = 0, index = 0;
      for (var l = 1; l <= 15; l++) {
        code |= bits(1);
        var count = h.counts[l];
        if (code - first < count) return h.symbols[index + (code - first)];
        index += count;
        first = (first + count) << 1;
        code <<= 1;
      }
      throw new Error('zip: битый код Хаффмана');
    }

    function block(lh, dh) {
      for (;;) {
        var s = sym(lh);
        if (s < 256) {
          ensure(1);
          out[len++] = s;
        } else if (s === 256) {
          return;
        } else {
          s -= 257;
          if (s >= LBASE.length) throw new Error('zip: битая длина');
          var l = LBASE[s] + bits(LEXT[s]);
          var d = sym(dh);
          if (d >= DBASE.length) throw new Error('zip: битая дистанция');
          var dist = DBASE[d] + bits(DEXT[d]);
          if (dist > len) throw new Error('zip: ссылка за пределы буфера');
          ensure(l);
          for (var i = 0; i < l; i++) {
            out[len] = out[len - dist];
            len++;
          }
        }
      }
    }

    var fixedL = null, fixedD = null;

    function fixed() {
      if (fixedL) return;
      var ll = new Uint8Array(288);
      var i;
      for (i = 0; i < 144; i++) ll[i] = 8;
      for (i = 144; i < 256; i++) ll[i] = 9;
      for (i = 256; i < 280; i++) ll[i] = 7;
      for (i = 280; i < 288; i++) ll[i] = 8;
      fixedL = huffman(ll, 288);
      var dl = new Uint8Array(30);
      for (i = 0; i < 30; i++) dl[i] = 5;
      fixedD = huffman(dl, 30);
    }

    var last = 0;
    do {
      last = bits(1);
      var type = bits(2);

      if (type === 0) {
        bitbuf = 0;
        bitcnt = 0;
        if (pos + 4 > src.length) throw new Error('zip: обрыв stored-блока');
        var n = src[pos] | (src[pos + 1] << 8);
        pos += 4;
        if (pos + n > src.length) throw new Error('zip: обрыв stored-данных');
        ensure(n);
        out.set(src.subarray(pos, pos + n), len);
        len += n;
        pos += n;
      } else if (type === 1) {
        fixed();
        block(fixedL, fixedD);
      } else if (type === 2) {
        var hlit = bits(5) + 257;
        var hdist = bits(5) + 1;
        var hclen = bits(4) + 4;
        var cl = new Uint8Array(19);
        var i;
        for (i = 0; i < hclen; i++) cl[CORDER[i]] = bits(3);
        var ch = huffman(cl, 19);
        var lengths = new Uint8Array(hlit + hdist);
        var k = 0;
        while (k < hlit + hdist) {
          var s = sym(ch);
          if (s < 16) {
            lengths[k++] = s;
          } else if (s === 16) {
            if (k === 0) throw new Error('zip: битый повтор');
            var prev = lengths[k - 1];
            var rep = 3 + bits(2);
            while (rep-- && k < lengths.length) lengths[k++] = prev;
          } else if (s === 17) {
            var z = 3 + bits(3);
            while (z-- && k < lengths.length) lengths[k++] = 0;
          } else {
            var z2 = 11 + bits(7);
            while (z2-- && k < lengths.length) lengths[k++] = 0;
          }
        }
        block(huffman(lengths.subarray(0, hlit), hlit), huffman(lengths.subarray(hlit), hdist));
      } else {
        throw new Error('zip: неизвестный тип блока');
      }
    } while (!last);

    return out.subarray(0, len);
  };

  /* ---------- DEFLATE (опционально, современные браузеры) ---------- */

  zip.canDeflate = function () {
    try {
      if (!window.CompressionStream || !window.Response || !window.Blob) return false;
      if (!Blob.prototype.stream) return false;
      new CompressionStream('deflate-raw');
      return true;
    } catch (e) {
      return false;
    }
  };

  function deflateRaw(bytes, cb) {
    try {
      var cs = new CompressionStream('deflate-raw');
      var stream = new Blob([bytes]).stream().pipeThrough(cs);
      new Response(stream).arrayBuffer().then(function (buf) {
        var u = new Uint8Array(buf);
        cb(u && u.length && u.length < bytes.length ? u : null);
      }, function () { cb(null); });
    } catch (e) {
      cb(null);
    }
  }

  /* ---------- DOS date ---------- */

  function dosTime(d) {
    return ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
  }

  function dosDate(d) {
    var y = d.getFullYear();
    if (y < 1980) y = 1980;
    return (((y - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  }

  /* ---------- PACK ---------- */

  function assemble(entries) {
    var i;
    var localSize = 0;
    var centralSize = 0;

    for (i = 0; i < entries.length; i++) {
      var e = entries[i];
      e.nameBytes = zip.encode(e.name);
      e.crc = zip.crc32(e.data);
      e.usize = e.data.length;
      e.csize = e.payload.length;
      localSize += 30 + e.nameBytes.length + e.csize;
      centralSize += 46 + e.nameBytes.length;
    }

    var total = localSize + centralSize + 22;
    var buf = new Uint8Array(total);
    var dv = new DataView(buf.buffer);
    var off = 0;
    var now = new Date();
    var time = dosTime(now);
    var date = dosDate(now);

    for (i = 0; i < entries.length; i++) {
      var en = entries[i];
      en.offset = off;

      dv.setUint32(off, 0x04034b50, true);
      dv.setUint16(off + 4, 20, true);
      dv.setUint16(off + 6, 0x0800, true);
      dv.setUint16(off + 8, en.method, true);
      dv.setUint16(off + 10, time, true);
      dv.setUint16(off + 12, date, true);
      dv.setUint32(off + 14, en.crc, true);
      dv.setUint32(off + 18, en.csize, true);
      dv.setUint32(off + 22, en.usize, true);
      dv.setUint16(off + 26, en.nameBytes.length, true);
      dv.setUint16(off + 28, 0, true);
      off += 30;
      buf.set(en.nameBytes, off);
      off += en.nameBytes.length;
      buf.set(en.payload, off);
      off += en.csize;
    }

    var cdStart = off;

    for (i = 0; i < entries.length; i++) {
      var c = entries[i];
      dv.setUint32(off, 0x02014b50, true);
      dv.setUint16(off + 4, 20, true);
      dv.setUint16(off + 6, 20, true);
      dv.setUint16(off + 8, 0x0800, true);
      dv.setUint16(off + 10, c.method, true);
      dv.setUint16(off + 12, time, true);
      dv.setUint16(off + 14, date, true);
      dv.setUint32(off + 16, c.crc, true);
      dv.setUint32(off + 20, c.csize, true);
      dv.setUint32(off + 24, c.usize, true);
      dv.setUint16(off + 28, c.nameBytes.length, true);
      dv.setUint16(off + 30, 0, true);
      dv.setUint16(off + 32, 0, true);
      dv.setUint16(off + 34, 0, true);
      dv.setUint16(off + 36, 0, true);
      dv.setUint32(off + 38, 0, true);
      dv.setUint32(off + 42, c.offset, true);
      off += 46;
      buf.set(c.nameBytes, off);
      off += c.nameBytes.length;
    }

    dv.setUint32(off, 0x06054b50, true);
    dv.setUint16(off + 4, 0, true);
    dv.setUint16(off + 6, 0, true);
    dv.setUint16(off + 8, entries.length, true);
    dv.setUint16(off + 10, entries.length, true);
    dv.setUint32(off + 12, off - cdStart, true);
    dv.setUint32(off + 16, cdStart, true);
    dv.setUint16(off + 20, 0, true);

    return buf;
  }

  zip.pack = function (files) {
    var entries = [];
    for (var i = 0; i < files.length; i++) {
      entries.push({
        name: files[i].name,
        data: files[i].data,
        payload: files[i].data,
        method: 0
      });
    }
    return assemble(entries);
  };

  zip.packAsync = function (files, cb) {
    var entries = [];
    var i;

    for (i = 0; i < files.length; i++) {
      entries.push({
        name: files[i].name,
        data: files[i].data,
        payload: files[i].data,
        method: 0,
        wantDeflate: !!files[i].deflate
      });
    }

    if (!zip.canDeflate()) {
      try { cb(null, assemble(entries)); } catch (e) { cb(e); }
      return;
    }

    var idx = 0;

    function step() {
      if (idx >= entries.length) {
        try { cb(null, assemble(entries)); } catch (e) { cb(e); }
        return;
      }

      var en = entries[idx++];

      if (!en.wantDeflate || en.data.length < 256) {
        step();
        return;
      }

      deflateRaw(en.data, function (res) {
        if (res) {
          en.payload = res;
          en.method = 8;
        }
        step();
      });
    }

    step();
  };

  /* ---------- UNPACK ---------- */

  zip.isZip = function (u8) {
    return u8 && u8.length > 4 &&
      u8[0] === 0x50 && u8[1] === 0x4B &&
      (u8[2] === 0x03 || u8[2] === 0x05 || u8[2] === 0x07) &&
      (u8[3] === 0x04 || u8[3] === 0x06 || u8[3] === 0x08);
  };

  zip.unpack = function (u8) {
    if (!zip.isZip(u8)) throw new Error('Это не ZIP-архив.');

    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var eocd = -1;
    var minPos = Math.max(0, u8.length - 66000);

    for (var p = u8.length - 22; p >= minPos; p--) {
      if (dv.getUint32(p, true) === 0x06054b50) { eocd = p; break; }
    }
    if (eocd < 0) throw new Error('ZIP: не найден конец архива.');

    var count = dv.getUint16(eocd + 10, true);
    var cdSize = dv.getUint32(eocd + 12, true);
    var cdOff = dv.getUint32(eocd + 16, true);

    if (cdOff === 0xFFFFFFFF || count === 0xFFFF) {
      throw new Error('ZIP64 не поддерживается. Пересохрани архив обычным ZIP.');
    }
    if (cdOff + cdSize > u8.length) throw new Error('ZIP: битый каталог.');

    var out = [];
    var off = cdOff;

    for (var i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) throw new Error('ZIP: битая запись каталога.');

      var method = dv.getUint16(off + 10, true);
      var crc = dv.getUint32(off + 16, true);
      var csize = dv.getUint32(off + 20, true);
      var usize = dv.getUint32(off + 24, true);
      var nameLen = dv.getUint16(off + 28, true);
      var extraLen = dv.getUint16(off + 30, true);
      var commentLen = dv.getUint16(off + 32, true);
      var localOff = dv.getUint32(off + 42, true);

      var name = zip.decode(u8.subarray(off + 46, off + 46 + nameLen));
      off += 46 + nameLen + extraLen + commentLen;

      if (/\/$/.test(name)) continue;

      if (dv.getUint32(localOff, true) !== 0x04034b50) throw new Error('ZIP: битый локальный заголовок.');
      var lNameLen = dv.getUint16(localOff + 26, true);
      var lExtraLen = dv.getUint16(localOff + 28, true);
      var dataStart = localOff + 30 + lNameLen + lExtraLen;

      if (dataStart + csize > u8.length) throw new Error('ZIP: данные выходят за границы.');

      var raw = u8.subarray(dataStart, dataStart + csize);
      var data;

      if (method === 0) {
        data = raw;
      } else if (method === 8) {
        data = zip.inflate(raw, usize);
      } else {
        throw new Error('ZIP: метод сжатия ' + method + ' не поддерживается.');
      }

      if (usize && data.length !== usize) throw new Error('ZIP: размер не совпал (' + name + ').');
      if (zip.crc32(data) !== crc) throw new Error('ZIP: контрольная сумма не совпала (' + name + ').');

      out.push({ name: name, data: data, method: method, size: data.length });
    }

    return out;
  };

})(window.PS = window.PS || {});