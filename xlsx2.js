/* بلدي — مولّد ملفات Excel (.xlsx) من غير أي مكتبات خارجية */
(function (global) {
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const enc = (s) => new TextEncoder().encode(s);

  function zip(files) {
    const chunks = [], central = [];
    let offset = 0;
    files.forEach((f) => {
      const name = enc(f.name), data = f.data, crc = crc32(data);
      const lh = new Uint8Array(30 + name.length);
      const dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(8, 0, true);
      dv.setUint16(10, 0, true); dv.setUint16(12, 0, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
      dv.setUint16(26, name.length, true); dv.setUint16(28, 0, true);
      lh.set(name, 30);
      chunks.push(lh, data);
      const ch = new Uint8Array(46 + name.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(name, 46);
      central.push(ch);
      offset += lh.length + data.length;
    });
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    const all = [...chunks, ...central, eocd];
    const total = all.reduce((a, b) => a + b.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    all.forEach((c) => { out.set(c, p); p += c.length; });
    return out;
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  function sheetXml(rows) {
    const body = rows.map((row, r) => {
      const cells = row.map((v, c) => {
        const ref = colName(c) + (r + 1);
        if (v === null || v === undefined || v === '') return `<c r="${ref}"/>`;
        if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
  }

  function build(sheets) {
    const used = sheets.map((s, i) => ({ ...s, name: (s.name || ('ورقة' + (i + 1))).replace(/[\[\]\*\/\\\?:]/g, ' ').slice(0, 31) }));
    const files = [];
    const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${used.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`;
    files.push({ name: '[Content_Types].xml', data: enc(ct) });
    files.push({ name: '_rels/.rels', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`) });
    files.push({ name: 'xl/workbook.xml', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${used.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
</workbook>`) });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${used.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
</Relationships>`) });
    used.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc(sheetXml(s.rows)) }));
    return zip(files);
  }


  /* ---------- قراءة ملفات xlsx ---------- */
  function parseZip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('الملف مش Excel صحيح');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = {};
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const localOff = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      const lnameLen = dv.getUint16(localOff + 26, true);
      const lextraLen = dv.getUint16(localOff + 28, true);
      const start = localOff + 30 + lnameLen + lextraLen;
      out[name] = { method, data: bytes.subarray(start, start + compSize) };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }
  async function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('المتصفح ده مش بيفك ضغط ملفات Excel');
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function partText(zip, name) {
    const e = zip[name];
    if (!e) return '';
    const raw = e.method === 0 ? e.data : await inflateRaw(e.data);
    return new TextDecoder('utf-8').decode(raw);
  }
  const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
  function colIndex(letters) { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }

  function parseSheetXml(xml, shared) {
    const rows = [];
    const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g;
    let rm;
    while ((rm = rowRe.exec(xml))) {
      const cells = [];
      const cellRe = /<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g;
      let cm;
      while ((cm = cellRe.exec(rm[1]))) {
        const attrs = cm[1] || '';
        const inner = cm[3] || '';
        const refM = /r="([A-Z]+)\d+"/.exec(attrs);
        const idx = refM ? colIndex(refM[1]) : cells.length;
        const tM = /t="([^"]+)"/.exec(attrs);
        const type = tM ? tM[1] : 'n';
        let val = '';
        if (type === 'inlineStr') {
          val = (inner.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((x) => unesc(x.replace(/<[^>]+>/g, ''))).join('');
        } else {
          const vM = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
          const raw = vM ? unesc(vM[1]) : '';
          if (type === 's') val = shared[+raw] ?? '';
          else if (type === 'str') val = raw;
          else if (type === 'b') val = raw === '1';
          else val = raw === '' ? '' : (isFinite(+raw) ? +raw : raw);
        }
        cells[idx] = val;
      }
      rows.push(Array.from(cells, (c) => (c === undefined ? '' : c)));
    }
    return rows;
  }

  async function read(bytes) {
    const zip = parseZip(bytes);
    const sharedXml = await partText(zip, 'xl/sharedStrings.xml');
    const shared = [];
    if (sharedXml) {
      const siRe = /<si>([\s\S]*?)<\/si>/g;
      let m;
      while ((m = siRe.exec(sharedXml))) {
        shared.push((m[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((x) => unesc(x.replace(/<[^>]+>/g, ''))).join(''));
      }
    }
    const wb = await partText(zip, 'xl/workbook.xml');
    const rels = await partText(zip, 'xl/_rels/workbook.xml.rels');
    const relMap = {};
    (rels.match(/<Relationship[^>]*>/g) || []).forEach((r) => {
      const id = /Id="([^"]+)"/.exec(r)?.[1], target = /Target="([^"]+)"/.exec(r)?.[1];
      if (id && target) relMap[id] = target.replace(/^\/?xl\//, '');
    });
    const out = {};
    const sheetRe = /<sheet\s([^>]*)\/?>/g;
    let sm;
    while ((sm = sheetRe.exec(wb))) {
      const name = unesc(/name="([^"]*)"/.exec(sm[1])?.[1] || '');
      const rid = /r:id="([^"]+)"/.exec(sm[1])?.[1];
      const target = relMap[rid] || ('worksheets/sheet' + (Object.keys(out).length + 1) + '.xml');
      const xml = await partText(zip, 'xl/' + target);
      if (xml) out[name] = parseSheetXml(xml, shared);
    }
    return out;
  }

  global.BaladiXlsx = { build, read, crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.BaladiXlsx;
})(typeof window !== 'undefined' ? window : globalThis);
