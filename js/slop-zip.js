/* ============================================================
   Pocket Slop — slop-zip.js v2
   Тонкая обёртка над fflate. Весь самописный inflate — на свалку.
   API PS.zip прежний: encode/decode/base64/crc32/pack/unpack.
   ============================================================ */
(function (PS) {
  'use strict';
  const F = window.fflate;
  if (!F) { console.error('Подключи js/vendor/fflate.js перед slop-zip.js'); return; }

  const zip = PS.zip = {};
  const te = new TextEncoder(), td = new TextDecoder('utf-8');

  zip.encode = s => te.encode(String(s ?? ''));
  zip.decode = u8 => td.decode(u8);

  zip.fromBase64 = b64 => {
    const bin = atob(String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, ''));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  };
  zip.toBase64 = u8 => {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000)
      s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return btoa(s);
  };

  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  zip.crc32 = buf => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };

  zip.canDeflate = () => true;
  zip.inflate = F.inflateSync; // на случай старых вызовов
  zip.isZip = u8 => !!u8 && u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4B;

  const toMap = files => {
    const m = {};
    for (const f of files) m[f.name] = [f.data, { level: f.deflate ? 6 : 0 }];
    return m;
  };

  // Проекты маленькие — синхронно быстрее и без возни с воркерами.
  zip.pack = files => F.zipSync(toMap(files));
  zip.packAsync = (files, cb) => {
    try { cb(null, F.zipSync(toMap(files))); } catch (e) { cb(e); }
  };

  zip.unpack = u8 => {
    if (!zip.isZip(u8)) throw new Error('Это не ZIP-архив.');
    const map = F.unzipSync(u8);
    return Object.keys(map)
      .filter(name => !name.endsWith('/'))
      .map(name => ({ name, data: map[name], size: map[name].length }));
  };
})(window.PS = window.PS || {});