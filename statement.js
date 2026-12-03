// statement.js — makes the monthly PDF statement, with no library.
//
// A PDF is a file made of numbered "objects" (pages, fonts, images, drawing
// instructions) plus a table saying where each object starts. This file
// writes one by hand:
//
//   1. FONTS: reads the Geist font files (TrueType) and embeds only the
//      letters the statement uses, so the PDF looks like the app and stays small.
//   2. LAYOUT: decides what goes where on each A4 page (in points; 72 = 1 inch).
//   3. DRAWING: each page gets a list of drawing instructions ("content stream").
//   4. TAGS: so screen readers can read it in order, every piece of text is
//      marked as part of a heading, paragraph or table cell ("tagged PDF").
//      Lines, boxes, dots, the logo and the page footer are "Artifact" (decoration).
//   5. FILE: the objects are joined with the table of byte positions.
//
// Used by app.js:
//   const resources = await SenStatement.load();     // fonts + logo, once
//   SenStatement.build({month, monthLabel, name, email, currency, currencyName, entries, generatedAt}, resources)
//     → {bytes, pages, fileName}

'use strict';

const SenStatement = (() => {
  const PAGE_W = 595.28;   // A4 width in points
  const PAGE_H = 841.89;   // A4 height in points
  const LEFT = 42;          // the design's 56px margins, in points
  const RIGHT = PAGE_W - 42;
  const BOTTOM_LIMIT = PAGE_H - 62; // content stops here; the footer goes below

  // Sen Basic v6, light only: statements are printed on white paper.
  const INK = [0.149, 0.157, 0.173];   // #26282c
  const SUB = [0.333, 0.349, 0.4];     // #555966
  const RULE = [0.89, 0.894, 0.918];   // #e3e4ea
  const LINE = RULE;
  const RED = [0.816, 0.078, 0.161];   // #d01429
  const LOGO = [0.239, 0.027, 0.067];  // #3d0711
  const BAND = [0.957, 0.957, 0.969];  // #f4f4f7
  const CATEGORY_COLORS = {            // the app's category colours (names as shown)
    Food: [1, 0.541, 0.239], Transport: [0.184, 0.584, 0.863], Bills: [0.424, 0.361, 0.906],
    Shopping: [0.941, 0.314, 0.604], Health: [0.184, 0.694, 0.392], Fun: [0.949, 0.718, 0.020],
    Other: [0.553, 0.569, 0.616],
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                  'September', 'October', 'November', 'December'];
  const CATEGORIES = Object.keys(CATEGORY_COLORS);
  // The user's own categories (names, order and colours) for the statement
  // being built; set by build(). Falls back to the built-in ones.
  let catColors = CATEGORY_COLORS;
  let catOrder = CATEGORIES;

  /** '#ff8a3d' → [1, 0.541, 0.239] */
  function hexColor(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return Number.isFinite(n) ? [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] : SUB;
  }

  // -------------------------------------------------------------------------
  // 1. Fonts: reading a TrueType file
  // -------------------------------------------------------------------------
  //
  // A TrueType font is a set of tables, each with a 4-letter name:
  //   cmap — which glyph (shape) number draws each character
  //   hmtx — how wide each glyph is
  //   glyf — the shapes themselves; loca — where each shape starts in glyf
  //   head, hhea, maxp — sizes and counts

  /** Reads the parts of a TrueType font we need. bytes: Uint8Array. */
  function readFont(bytes, name) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tables = {};
    for (let i = 0; i < dv.getUint16(4); i++) {
      const at = 12 + i * 16;
      const tagName = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
      tables[tagName] = { offset: dv.getUint32(at + 8), length: dv.getUint32(at + 12) };
    }
    const head = tables.head.offset;
    const hhea = tables.hhea.offset;
    const numGlyphs = dv.getUint16(tables.maxp.offset + 4);
    const numHMetrics = dv.getUint16(hhea + 34);
    const os2 = tables['OS/2'] ? tables['OS/2'].offset : null;

    const font = {
      name, bytes, dv, tables, numGlyphs,
      unitsPerEm: dv.getUint16(head + 18),
      bbox: [dv.getInt16(head + 36), dv.getInt16(head + 38), dv.getInt16(head + 40), dv.getInt16(head + 42)],
      ascent: dv.getInt16(hhea + 4),
      descent: dv.getInt16(hhea + 6),
      capHeight: os2 && dv.getUint16(os2) >= 2 ? dv.getInt16(os2 + 88) : dv.getInt16(hhea + 4),
      advances: [],
      glyphFor: new Map(),   // character code → glyph number
      used: new Map(),       // glyph number → character, for this statement
    };
    for (let g = 0; g < numGlyphs; g++) {
      font.advances.push(dv.getUint16(tables.hmtx.offset + Math.min(g, numHMetrics - 1) * 4));
    }

    // Where each glyph's shape starts and ends in the glyf table.
    const longLoca = dv.getInt16(head + 50) === 1;
    font.loca = [];
    for (let g = 0; g <= numGlyphs; g++) {
      font.loca.push(longLoca ? dv.getUint32(tables.loca.offset + g * 4) : dv.getUint16(tables.loca.offset + g * 2) * 2);
    }

    // The character map: prefer the full-Unicode table (format 12), else format 4.
    const cmap = tables.cmap.offset;
    let best = null;
    for (let i = 0; i < dv.getUint16(cmap + 2); i++) {
      const platform = dv.getUint16(cmap + 4 + i * 8);
      const encoding = dv.getUint16(cmap + 6 + i * 8);
      const sub = cmap + dv.getUint32(cmap + 8 + i * 8);
      const format = dv.getUint16(sub);
      if (platform === 3 && encoding === 10 && format === 12) best = { sub, format };
      else if (platform === 3 && encoding === 1 && format === 4 && !best) best = { sub, format };
    }
    if (best.format === 12) {
      const groups = dv.getUint32(best.sub + 12);
      for (let i = 0; i < groups; i++) {
        const at = best.sub + 16 + i * 12;
        const start = dv.getUint32(at);
        const end = dv.getUint32(at + 4);
        const first = dv.getUint32(at + 8);
        for (let c = start; c <= end && c <= 0x2ffff; c++) font.glyphFor.set(c, first + c - start);
      }
    } else {
      const segX2 = dv.getUint16(best.sub + 6);
      const ends = best.sub + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const ranges = deltas + segX2;
      for (let i = 0; i < segX2 / 2; i++) {
        const start = dv.getUint16(starts + i * 2);
        const end = dv.getUint16(ends + i * 2);
        const delta = dv.getInt16(deltas + i * 2);
        const range = dv.getUint16(ranges + i * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g = range === 0 ? c + delta : dv.getUint16(ranges + i * 2 + range + (c - start) * 2);
          if (range !== 0 && g !== 0) g += delta;
          g &= 0xffff;
          if (g) font.glyphFor.set(c, g);
        }
      }
    }
    font.question = font.glyphFor.get(63); // "?" for characters Geist doesn't have
    return font;
  }

  /** The glyph numbers for a piece of text (unknown characters become "?"). */
  function glyphs(font, textValue) {
    const out = [];
    for (const ch of String(textValue).replace(/[\t\r\n]/g, ' ')) {
      const code = ch.codePointAt(0);
      const g = font.glyphFor.get(code);
      out.push(g ? { g, ch } : { g: font.question, ch: '?' });
    }
    return out;
  }

  /** Width of text in points at a font size. */
  function width(font, textValue, size) {
    return glyphs(font, textValue).reduce((w, { g }) => w + font.advances[g], 0) * size / font.unitsPerEm;
  }

  /** Shortens text with "…" until it fits maxWidth. */
  function fit(font, textValue, size, maxWidth) {
    if (width(font, textValue, size) <= maxWidth) return textValue;
    let s = String(textValue);
    while (s.length && width(font, s + '…', size) > maxWidth) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }

  /**
   * Makes a small copy of the font with only the glyphs this statement uses
   * (the rest are left empty), so a 125 KB font adds only ~15 KB to the PDF.
   * Glyph numbers stay the same, so text can refer to them directly.
   */
  function subsetFont(font) {
    const { dv, bytes, tables } = font;
    const keep = new Set([0, ...font.used.keys()]);
    // Some glyphs (like "é") are built from others ("e" + accent): keep those too.
    const queue = [...keep];
    while (queue.length) {
      const g = queue.pop();
      const start = tables.glyf.offset + font.loca[g];
      if (font.loca[g + 1] === font.loca[g] || dv.getInt16(start) >= 0) continue;
      let at = start + 10;
      for (;;) {
        const flags = dv.getUint16(at);
        const part = dv.getUint16(at + 2);
        if (!keep.has(part)) { keep.add(part); queue.push(part); }
        at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
        if (!(flags & 0x20)) break;
      }
    }

    // New glyf and loca tables (long offsets).
    const pieces = [];
    const loca = new DataView(new ArrayBuffer((font.numGlyphs + 1) * 4));
    let size = 0;
    for (let g = 0; g < font.numGlyphs; g++) {
      loca.setUint32(g * 4, size);
      if (keep.has(g) && font.loca[g + 1] > font.loca[g]) {
        const piece = bytes.subarray(tables.glyf.offset + font.loca[g], tables.glyf.offset + font.loca[g + 1]);
        pieces.push(piece);
        size += piece.length;
        const padding = (4 - (piece.length % 4)) % 4;
        if (padding) { pieces.push(new Uint8Array(padding)); size += padding; }
      }
    }
    loca.setUint32(font.numGlyphs * 4, size);
    const glyf = joinBytes(pieces);

    // head: say loca uses long offsets, and clear the whole-file checksum.
    const head = bytes.slice(tables.head.offset, tables.head.offset + tables.head.length);
    new DataView(head.buffer).setInt16(50, 1);
    new DataView(head.buffer).setUint32(8, 0);

    const copy = (t) => (tables[t] ? bytes.slice(tables[t].offset, tables[t].offset + tables[t].length) : null);
    const out = { 'cvt ': copy('cvt '), fpgm: copy('fpgm'), glyf, head, hhea: copy('hhea'), hmtx: copy('hmtx'),
                  loca: new Uint8Array(loca.buffer), maxp: copy('maxp'), prep: copy('prep') };
    const names = Object.keys(out).filter((t) => out[t]).sort();

    // Write the font file: a header, a directory of tables, then the tables.
    const headerSize = 12 + names.length * 16;
    let offset = headerSize;
    const directory = new DataView(new ArrayBuffer(headerSize));
    directory.setUint32(0, 0x00010000);
    directory.setUint16(4, names.length);
    let power = 1;
    while (power * 2 <= names.length) power *= 2;
    directory.setUint16(6, power * 16);
    directory.setUint16(8, Math.log2(power));
    directory.setUint16(10, names.length * 16 - power * 16);
    const body = [];
    names.forEach((t, i) => {
      const data = out[t];
      const at = 12 + i * 16;
      for (let k = 0; k < 4; k++) directory.setUint8(at + k, t.charCodeAt(k));
      directory.setUint32(at + 4, checksum(data));
      directory.setUint32(at + 8, offset);
      directory.setUint32(at + 12, data.length);
      const padded = new Uint8Array(Math.ceil(data.length / 4) * 4);
      padded.set(data);
      body.push(padded);
      offset += padded.length;
    });
    return joinBytes([new Uint8Array(directory.buffer), ...body]);
  }

  /** TrueType table checksum: the sum of its 4-byte numbers. */
  function checksum(data) {
    const padded = new Uint8Array(Math.ceil(data.length / 4) * 4);
    padded.set(data);
    const dv = new DataView(padded.buffer);
    let sum = 0;
    for (let i = 0; i < padded.length; i += 4) sum = (sum + dv.getUint32(i)) >>> 0;
    return sum;
  }

  /** Joins byte arrays into one. */
  function joinBytes(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  // -------------------------------------------------------------------------
  // Formatting
  // -------------------------------------------------------------------------

  const number = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sum = (entries) => entries.reduce((sen, e) => sen + Math.round(e.amount * 100), 0) / 100;
  const pad2 = (n) => String(n).padStart(2, '0');
  const shortDate = (textValue) => Number(textValue.slice(8)) + ' ' + MONTHS[Number(textValue.slice(5, 7)) - 1].slice(0, 3);
  const f = (n) => (Math.round(n * 100) / 100).toString(); // numbers in drawing instructions
  const color = (c) => c.map(f).join(' ');

  // -------------------------------------------------------------------------
  // 2–4. Layout, drawing and tags
  // -------------------------------------------------------------------------

  /**
   * A tag (structure element), e.g. {type: 'H1'} or {type: 'TD'}. Its kids
   * are other tags or pieces of marked page content ({page, mcid}).
   */
  function tag(type, parent, attributes) {
    const el = { type, kids: [], parent, attributes };
    if (parent) parent.kids.push(el);
    return el;
  }

  /** Starts a new page. Each page numbers its marked pieces (MCIDs) from 0. */
  function addPage(doc) {
    const page = { ops: [], mcids: [], y: 0 };
    doc.pages.push(page);
    doc.page = page;
    return page;
  }

  /**
   * Draws text with its baseline at `y` (measured from the top of the page)
   * and marks it as content of the tag `owner`, or as decoration if owner is
   * null. Inside a chart (doc.inFigure) it is drawn plain: the chart is one
   * tagged figure with a text description. Font 'R' is Geist Medium, 'B' is
   * Geist SemiBold. align 'right' makes x the right edge; 'center' centres it.
   */
  function text(doc, owner, x, y, str, { font = 'R', size = 11, fill = INK, align = 'left' } = {}) {
    const page = doc.page;
    const face = doc.fonts[font];
    const w = width(face, str, size);
    const drawX = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    const codes = glyphs(face, str).map(({ g, ch }) => {
      if (!face.used.has(g)) face.used.set(g, ch);
      return g.toString(16).padStart(4, '0');
    }).join('').toUpperCase();
    const draw = 'BT /' + (font === 'B' ? 'F2' : 'F1') + ' ' + f(size) + ' Tf ' + color(fill) + ' rg 1 0 0 1 ' +
      f(drawX) + ' ' + f(PAGE_H - y) + ' Tm <' + codes + '> Tj ET';
    if (owner) {
      const mcid = page.mcids.length;
      page.mcids.push(owner);
      owner.kids.push({ page, mcid });
      page.ops.push('/' + owner.type + ' <</MCID ' + mcid + '>> BDC ' + draw + ' EMC');
    } else {
      paint(doc, draw);
    }
  }

  /**
   * Adds drawing instructions that are decoration: marked "Artifact" so
   * screen readers skip them, or drawn plain inside a chart (doc.inFigure).
   */
  function paint(doc, ops) {
    doc.page.ops.push(doc.inFigure ? ops : '/Artifact BMC ' + ops + ' EMC');
  }

  /**
   * Splits text into lines no wider than maxWidth, breaking between words.
   * Used for the "In Progress" notice and chart captions.
   */
  function wrap(doc, str, font, size, maxWidth) {
    const lines = [];
    let line = '';
    for (const word of String(str).split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && width(doc.fonts[font], next, size) > maxWidth) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  /** A thin horizontal line (decoration). */
  function rule(doc, y, x1 = LEFT, x2 = RIGHT, weight = 0.6, stroke = RULE) {
    paint(doc, 'q ' + color(stroke) + ' RG ' + f(weight) + ' w ' +
      f(x1) + ' ' + f(PAGE_H - y) + ' m ' + f(x2) + ' ' + f(PAGE_H - y) + ' l S Q');
  }

  /** The path of a rounded rectangle (top-left at x, top). */
  function roundedPath(x, top, w, h, r) {
    const y = PAGE_H - top - h;
    const k = r * 0.5523; // how far bezier handles reach to draw a quarter circle
    return [
      f(x + r) + ' ' + f(y) + ' m', f(x + w - r) + ' ' + f(y) + ' l',
      f(x + w - r + k) + ' ' + f(y) + ' ' + f(x + w) + ' ' + f(y + r - k) + ' ' + f(x + w) + ' ' + f(y + r) + ' c',
      f(x + w) + ' ' + f(y + h - r) + ' l',
      f(x + w) + ' ' + f(y + h - r + k) + ' ' + f(x + w - r + k) + ' ' + f(y + h) + ' ' + f(x + w - r) + ' ' + f(y + h) + ' c',
      f(x + r) + ' ' + f(y + h) + ' l',
      f(x + r - k) + ' ' + f(y + h) + ' ' + f(x) + ' ' + f(y + h - r + k) + ' ' + f(x) + ' ' + f(y + h - r) + ' c',
      f(x) + ' ' + f(y + r) + ' l',
      f(x) + ' ' + f(y + r - k) + ' ' + f(x + r - k) + ' ' + f(y) + ' ' + f(x + r) + ' ' + f(y) + ' c h',
    ].join(' ');
  }

  /** A rounded rectangle: an outline, a fill, or both (decoration). */
  function box(doc, x, top, w, h, r, { stroke = RULE, fill = null } = {}) {
    const mode = fill && stroke ? 'B' : fill ? 'f' : 'S';
    paint(doc, 'q ' + (fill ? color(fill) + ' rg ' : '') + (stroke ? color(stroke) + ' RG 0.8 w ' : '') +
      roundedPath(x, top, w, h, r) + ' ' + mode + ' Q');
  }

  /**
   * Draws a chart as ONE tagged figure: drawFn's lines and words are drawn
   * plain, and `alt` is the text a screen reader reads instead.
   */
  function figure(doc, alt, drawFn) {
    const el = tag('Figure', doc.root, { Alt: alt });
    const page = doc.page;
    const mcid = page.mcids.length;
    page.mcids.push(el);
    el.kids.push({ page, mcid });
    page.ops.push('/Figure <</MCID ' + mcid + '>> BDC');
    doc.inFigure = true;
    drawFn();
    doc.inFigure = false;
    page.ops.push('EMC');
  }

  /** A small rounded square in a category's colour (decoration: the name is beside it). */
  function swatch(doc, x, top, size, category) {
    paint(doc, 'q ' + color(catColors[category] || SUB) + ' rg ' + roundedPath(x, top, size, size, size / 3) + ' f Q');
  }

  /**
   * Lays out the whole statement (Sen Basic v6). Returns the document.
   * Page 1: the header (logo, "Monthly Statement", the month) over a red
   * rule; Prepared For, Period, Generated and Currency; three totals; By
   * Category (a bar and a table); then All Entries, oldest first, carried on
   * over as many pages as needed, each with a small "continued" header. The
   * last page ends with the totals. Every page has the footer.
   */
  function layout(options, resources) {
    const { month, monthLabel, email, name, entries, generatedAt: now } = options;
    const symbol = options.currency || 'RM';
    const money = (amount) => symbol + ' ' + number.format(amount);
    const doc = { pages: [], root: tag('Document', null), fonts: resources.fonts, logo: resources.logo, inFigure: false };
    for (const face of Object.values(doc.fonts)) face.used = new Map();
    addPage(doc);
    const root = doc.root;
    const [year, monthNumber] = month.split('-').map(Number);
    const monthName = MONTHS[monthNumber - 1];
    const mon = monthName.slice(0, 3);
    const lastDay = new Date(year, monthNumber, 0).getDate();
    const inProgress = now.getFullYear() === year && now.getMonth() + 1 === monthNumber;
    const daysSoFar = inProgress ? now.getDate() : lastDay;
    const total = sum(entries);
    const spendingDays = new Set(entries.map((e) => e.date)).size;
    const h12 = (time) => { if (!time) return '—'; const [hh, mm] = time.split(':').map(Number); return ((hh + 11) % 12 + 1) + ':' + pad2(mm) + (hh < 12 ? ' AM' : ' PM'); };
    const generated = now.getDate() + ' ' + MONTHS[now.getMonth()].slice(0, 3) + ' ' + now.getFullYear() + ', ' + h12(pad2(now.getHours()) + ':' + pad2(now.getMinutes()));

    // --- Header: logo and app name on the left, the month on the right ---
    if (doc.logo) {
      paint(doc, 'q ' + roundedPath(LEFT, 33, 36, 36, 10.5) + ' W n 36 0 0 36 ' + f(LEFT) + ' ' + f(PAGE_H - 69) + ' cm /Logo Do Q');
    }
    text(doc, null, LEFT + 45, 52, 'sen', { font: 'B', size: 21, fill: LOGO });
    text(doc, null, LEFT + 45, 66, 'Sen Tracker', { font: 'B', size: 9.75, fill: SUB });
    text(doc, tag('P', root), RIGHT, 45, 'Monthly Statement', { font: 'B', size: 11.25, fill: RED, align: 'right' });
    text(doc, tag('H1', root), RIGHT, 70, monthLabel, { font: 'B', size: 22.5, align: 'right' });
    rule(doc, 86, LEFT, RIGHT, 2.25, RED);

    // --- Details: label above value ---
    let y = 106;
    const colW = (RIGHT - LEFT - 3 * 13.5) / 4.6; // the design's 1.25fr 1fr 1fr 1.35fr
    const widths = [1.25, 1, 1, 1.35].map((k) => k * colW);
    const details = [
      ['Prepared For', name || email, name ? email : ''],
      ['Period', '1 to ' + daysSoFar + ' ' + mon + ' ' + year, inProgress ? 'So far' : ''],
      // "2 Dec 2026, 4:15 AM": the date, with the time on the line below.
      ['Generated', generated.split(', ')[0], generated.split(', ').slice(1).join(', ')],
      ['Currency', (options.currencyName || 'Malaysian Ringgit') + ' (' + symbol + ')', ''],
    ];
    let x = LEFT;
    details.forEach(([label, value, extra], i) => {
      const p = tag('P', root);
      text(doc, p, x, y, label, { font: 'B', size: 9.75, fill: SUB });
      text(doc, p, x, y + 15, fit(doc.fonts.B, value, 11.25, widths[i]), { font: 'B', size: 11.25 });
      if (extra) text(doc, p, x, y + 28, fit(doc.fonts.R, extra, 9.75, widths[i]), { size: 9.75, fill: SUB });
      x += widths[i] + 13.5;
    });
    y += details.some((d) => d[2]) ? 44 : 34;

    // --- Three totals on a pale band ---
    const bandH = 58;
    box(doc, LEFT, y, RIGHT - LEFT, bandH, 9, { stroke: null, fill: BAND });
    const cellW = (RIGHT - LEFT) / 3;
    [[inProgress ? 'Total So Far' : 'Total Spent', money(total)], ['Entries', String(entries.length)],
     ['Daily Average', money(spendingDays ? total / spendingDays : 0)]].forEach(([label, value], i) => {
      const cx = LEFT + i * cellW;
      if (i) paint(doc, 'q ' + color(LINE) + ' RG 0.75 w ' + f(cx) + ' ' + f(PAGE_H - y) + ' m ' + f(cx) + ' ' + f(PAGE_H - y - bandH) + ' l S Q');
      const p = tag('P', root);
      text(doc, p, cx + 15, y + 21, label, { font: 'B', size: 9.75, fill: SUB });
      text(doc, p, cx + 15, y + 45, fit(doc.fonts.B, value, 19.5, cellW - 26), { font: 'B', size: 19.5 });
    });
    y += bandH + 26;

    // --- By Category: a bar of each category's share, then a table ---
    text(doc, tag('H2', root), LEFT, y, 'By Category', { font: 'B', size: 13.5 });
    y += 11;
    const cats = catOrder.map((c) => { const own = entries.filter((e) => e.category === c); return { name: c, n: own.length, amount: sum(own) }; })
      .filter((c) => c.n > 0); // in the user's own category order, as in the app
    const share = (amount) => Math.round((amount / (total || 1)) * 100) + '%';
    figure(doc, 'Bar of spending by category: ' + cats.map((c) => c.name + ' ' + share(c.amount)).join(', ') + '.', () => {
      const gap = 2.25;
      const usable = RIGHT - LEFT - gap * (cats.length - 1);
      const min = 3;
      let bx = LEFT;
      for (const c of cats) {
        const w = Math.max(min, (c.amount / (total || 1)) * usable);
        paint(doc, 'q ' + color(catColors[c.name] || SUB) + ' rg ' + roundedPath(bx, y, Math.min(w, RIGHT - bx), 9, 2.25) + ' f Q');
        bx += w + gap;
      }
    });
    y += 30;
    const catCols = [[LEFT, 'Category', 'left'], [RIGHT - 210, 'Entries', 'right'], [RIGHT - 60, 'Amount', 'right'], [RIGHT, 'Share', 'right']];
    const catTable = tag('Table', root);
    const head = tag('TR', catTable);
    catCols.forEach(([cx, label, align]) => text(doc, tag('TH', head, { Scope: 'Column' }), cx, y, label, { font: 'B', size: 9.75, fill: SUB, align }));
    rule(doc, y + 6, LEFT, RIGHT, 1.1, INK);
    y += 22;
    for (const c of cats) {
      const row = tag('TR', catTable);
      swatch(doc, LEFT, y - 7.5, 9, c.name);
      text(doc, tag('TD', row), LEFT + 15, y, c.name, { size: 10.9 });
      text(doc, tag('TD', row), catCols[1][0], y, String(c.n), { size: 10.9, align: 'right' });
      text(doc, tag('TD', row), catCols[2][0], y, money(c.amount), { size: 10.9, align: 'right' });
      text(doc, tag('TD', row), catCols[3][0], y, share(c.amount), { size: 10.9, align: 'right' });
      rule(doc, y + 7, LEFT, RIGHT, 0.75, LINE);
      y += 21;
    }
    y += 18;

    // --- All Entries, oldest first; carried on to new pages as needed ---
    const COL = { date: LEFT, time: LEFT + 85.5, cat: LEFT + 144, note: LEFT + 241.5, amount: RIGHT };
    const NOTE_W = RIGHT - 95 - COL.note;
    const entryTable = tag('Table', root);
    const entriesTitle = (title, tagged) => {
      text(doc, tagged ? tag('H2', root) : null, LEFT, y, title, { font: 'B', size: 13.5 });
      y += 22;
      const owner = tagged ? tag('TR', entryTable) : null;
      [[COL.date, 'Date'], [COL.time, 'Time'], [COL.cat, 'Category'], [COL.note, 'Note'], [COL.amount, 'Amount', 'right']].forEach(([cx, label, align]) =>
        text(doc, owner ? tag('TH', owner, { Scope: 'Column' }) : null, cx, y, label, { font: 'B', size: 9.75, fill: SUB, align }));
      rule(doc, y + 6, LEFT, RIGHT, 1.1, INK);
      y += 21;
    };
    const continued = () => {
      addPage(doc);
      text(doc, null, LEFT, 48, 'sen', { font: 'B', size: 16.5, fill: LOGO });
      text(doc, null, RIGHT, 47, 'Monthly Statement · ' + monthLabel + ' · continued', { font: 'B', size: 9.75, fill: SUB, align: 'right' });
      rule(doc, 60, LEFT, RIGHT, 1.1, INK);
      y = 88;
      entriesTitle('All Entries (continued)', false);
    };
    entriesTitle('All Entries', true);
    const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (const e of entries) {
      if (y + 6 > BOTTOM_LIMIT) continued();
      const row = tag('TR', entryTable);
      const dn = Number(e.date.slice(8));
      text(doc, tag('TD', row), COL.date, y, WD[new Date(year, monthNumber - 1, dn).getDay()] + ', ' + dn + ' ' + mon, { size: 10.9 });
      text(doc, tag('TD', row), COL.time, y, h12(e.time), { size: 10.9 });
      swatch(doc, COL.cat, y - 7, 7.5, e.category);
      text(doc, tag('TD', row), COL.cat + 13, y, fit(doc.fonts.R, e.category, 10.9, COL.note - COL.cat - 19), { size: 10.9 });
      text(doc, tag('TD', row), COL.note, y, fit(doc.fonts.R, e.note || '—', 10.9, NOTE_W), { size: 10.9, fill: e.note ? INK : SUB });
      text(doc, tag('TD', row), COL.amount, y, money(e.amount), { font: 'B', size: 10.9, align: 'right' });
      rule(doc, y + 6, LEFT, RIGHT, 0.75, LINE);
      y += 19.5;
    }

    // --- Totals, closing the statement (about 70 points tall) ---
    if (y + 64 > BOTTOM_LIMIT + 10) continued();
    y += 4;
    [['Entries', String(entries.length)], ['Days with Spending', spendingDays + ' of ' + daysSoFar]].forEach(([label, value]) => {
      const p = tag('P', root);
      text(doc, p, LEFT, y, label, { size: 10.9, fill: SUB });
      text(doc, p, RIGHT, y, value, { size: 10.9, align: 'right' });
      y += 18;
    });
    rule(doc, y - 6, LEFT, RIGHT, 1.1, INK);
    const final = tag('P', root);
    text(doc, final, LEFT, y + 13, inProgress ? 'Total as of ' + daysSoFar + ' ' + mon : 'Total for ' + monthName, { font: 'B', size: 12.75 });
    text(doc, final, RIGHT, y + 13, money(total), { font: 'B', size: 12.75, align: 'right' });

    // --- Footer on every page (decoration) ---
    doc.pages.forEach((page, i) => {
      doc.page = page;
      rule(doc, PAGE_H - 45, LEFT, RIGHT, 0.75, LINE);
      text(doc, null, LEFT, PAGE_H - 31, 'This statement is for your own records. It is not a bank statement.', { size: 9, fill: SUB });
      text(doc, null, LEFT, PAGE_H - 20, 'Made on your phone; your expenses stay encrypted there. Receipt photos are not included.', { size: 9, fill: SUB });
      text(doc, null, RIGHT, PAGE_H - 31, 'Page ' + (i + 1) + ' of ' + doc.pages.length, { size: 9, fill: SUB, align: 'right' });
    });
    return doc;
  }

  // -------------------------------------------------------------------------
  // 5. Writing the file
  // -------------------------------------------------------------------------

  /** A PDF text string in (brackets), with \, ( and ) escaped. ASCII only. */
  function literal(textValue) {
    return '(' + String(textValue).replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1') + ')';
  }

  /**
   * The "ToUnicode" map for a font: which character each glyph stands for,
   * so copying text and screen readers get real letters, not glyph numbers.
   */
  function toUnicode(font) {
    const lines = [];
    const entries = [...font.used.entries()];
    for (let i = 0; i < entries.length; i += 100) {
      const chunk = entries.slice(i, i + 100);
      lines.push(chunk.length + ' beginbfchar');
      for (const [g, ch] of chunk) {
        const units = [];
        for (let k = 0; k < ch.length; k++) units.push(ch.charCodeAt(k).toString(16).padStart(4, '0'));
        lines.push('<' + g.toString(16).padStart(4, '0') + '> <' + units.join('') + '>');
      }
      lines.push('endbfchar');
    }
    return '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
      '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' + lines.join('\n') +
      '\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  }

  /** Joins everything into the bytes of a PDF file. */
  function write(doc, title) {
    const objects = [];                       // objects[n - 1] = text or bytes of object n
    const reserve = () => objects.push(null); // the next object number
    const set = (n, body) => { objects[n - 1] = body; };
    const ref = (n) => n + ' 0 R';
    const encoder = new TextEncoder();
    const stream = (dict, data) => [encoder.encode('<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n'), data, encoder.encode('\nendstream')];

    const catalog = reserve();
    const pagesObj = reserve();
    const info = reserve();
    const treeRoot = reserve();
    const parentTree = reserve();

    // Fonts: each is a "Type0" font pointing to the embedded TrueType subset.
    const fontRefs = {};
    Object.entries(doc.fonts).forEach(([key, face], i) => {
      const type0 = reserve();
      const cid = reserve();
      const descriptor = reserve();
      const file = reserve();
      const cmap = reserve();
      const baseName = 'SENAA' + String.fromCharCode(65 + i) + '+' + face.name;
      const scale = 1000 / face.unitsPerEm;
      const widths = [...face.used.keys()].sort((a, b) => a - b).map((g) => g + ' [' + Math.round(face.advances[g] * scale) + ']').join(' ');
      const subset = subsetFont(face);
      set(file, stream('/Length1 ' + subset.length, subset));
      set(descriptor, '<< /Type /FontDescriptor /FontName /' + baseName + ' /Flags 32 /FontBBox [' +
        face.bbox.map((v) => Math.round(v * scale)).join(' ') + '] /ItalicAngle 0 /Ascent ' + Math.round(face.ascent * scale) +
        ' /Descent ' + Math.round(face.descent * scale) + ' /CapHeight ' + Math.round(face.capHeight * scale) +
        ' /StemV 80 /FontFile2 ' + ref(file) + ' >>');
      set(cid, '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' + baseName +
        ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ' + ref(descriptor) +
        ' /CIDToGIDMap /Identity /DW 500 /W [' + widths + '] >>');
      set(cmap, stream('', encoder.encode(toUnicode(face))));
      set(type0, '<< /Type /Font /Subtype /Type0 /BaseFont /' + baseName + ' /Encoding /Identity-H /DescendantFonts [' +
        ref(cid) + '] /ToUnicode ' + ref(cmap) + ' >>');
      fontRefs[key === 'B' ? 'F2' : 'F1'] = type0;
    });

    // The logo: a JPEG image.
    let logoRef = null;
    if (doc.logo) {
      logoRef = reserve();
      set(logoRef, stream('/Type /XObject /Subtype /Image /Width ' + doc.logo.width + ' /Height ' + doc.logo.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', doc.logo.bytes));
    }

    // Pages and their drawing instructions.
    doc.pages.forEach((page) => { page.obj = reserve(); page.contents = reserve(); });
    const resources = '<< /Font << /F1 ' + ref(fontRefs.F1) + ' /F2 ' + ref(fontRefs.F2) + ' >>' +
      (logoRef ? ' /XObject << /Logo ' + ref(logoRef) + ' >>' : '') + ' >>';
    doc.pages.forEach((page, i) => {
      set(page.contents, stream('', encoder.encode(page.ops.join('\n'))));
      set(page.obj, '<< /Type /Page /Parent ' + ref(pagesObj) + ' /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + ']' +
        ' /Resources ' + resources + ' /Contents ' + ref(page.contents) + ' /StructParents ' + i + ' /Tabs /S >>');
    });
    set(pagesObj, '<< /Type /Pages /Kids [' + doc.pages.map((p) => ref(p.obj)).join(' ') + '] /Count ' + doc.pages.length + ' >>');

    // Tags: give every structure element an object number, then write them.
    const all = [];
    (function number(el) {
      el.obj = reserve();
      all.push(el);
      el.kids.forEach((kid) => { if (kid.type) number(kid); });
    })(doc.root);
    for (const el of all) {
      const kids = el.kids.map((kid) => (kid.type ? ref(kid.obj) : '<< /Type /MCR /Pg ' + ref(kid.page.obj) + ' /MCID ' + kid.mcid + ' >>'));
      const attrs = el.attributes && el.attributes.Scope ? ' /A << /O /Table /Scope /' + el.attributes.Scope + ' >>'
        : el.attributes && el.attributes.Alt ? ' /Alt ' + literal(el.attributes.Alt) : '';
      set(el.obj, '<< /Type /StructElem /S /' + el.type + ' /P ' + ref(el.parent ? el.parent.obj : treeRoot) + attrs +
        ' /K [' + kids.join(' ') + '] >>');
    }
    // The parent tree tells a reader which tag owns each marked piece of a page.
    set(parentTree, '<< /Nums [' + doc.pages.map((page, i) => i + ' [' + page.mcids.map((owner) => ref(owner.obj)).join(' ') + ']').join(' ') + '] >>');
    set(treeRoot, '<< /Type /StructTreeRoot /K ' + ref(doc.root.obj) + ' /ParentTree ' + ref(parentTree) +
      ' /ParentTreeNextKey ' + doc.pages.length + ' >>');

    const d = new Date();
    const stamp = 'D:' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
    set(info, '<< /Title ' + literal(title) + ' /Creator (Sen Tracker) /Producer (Sen Tracker) /CreationDate (' + stamp + ') >>');
    set(catalog, '<< /Type /Catalog /Pages ' + ref(pagesObj) + ' /StructTreeRoot ' + ref(treeRoot) +
      ' /MarkInfo << /Marked true >> /Lang (en-MY) /ViewerPreferences << /DisplayDocTitle true >> >>');

    // Join, noting the byte position where each object starts, then the
    // table of positions ("xref") that lets a reader jump to any object.
    const parts = [encoder.encode('%PDF-1.7\n%âã\n')];
    let length = parts[0].length;
    const add = (piece) => { const bytes = typeof piece === 'string' ? encoder.encode(piece) : piece; parts.push(bytes); length += bytes.length; };
    const offsets = [];
    objects.forEach((body, i) => {
      offsets.push(length);
      add((i + 1) + ' 0 obj\n');
      (Array.isArray(body) ? body : [body]).forEach(add);
      add('\nendobj\n');
    });
    const xref = length;
    add('xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' +
      offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
      'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + ref(catalog) + ' /Info ' + ref(info) + ' >>\nstartxref\n' + xref + '\n%%EOF\n');
    return joinBytes(parts);
  }

  // -------------------------------------------------------------------------
  // Public functions
  // -------------------------------------------------------------------------

  let loading = null;

  /**
   * Draws the app's logo, the red flower on its dark tile, on a canvas and
   * saves it as a JPEG for the PDF (the same shapes as the app's icon).
   */
  async function makeLogo() {
    const size = 144;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#3d0711';
    ctx.fillRect(0, 0, size, size);
    const scale = (size * 0.72) / 24;
    ctx.translate(size * 0.14, size * 0.14);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#e3172f';
    ctx.fill(new Path2D('M12 12C7.4 8.85 7.4 1.5 12 1.5C16.6 1.5 16.6 8.85 12 12zM12 12C13.57 6.65 20.56 4.38 21.99 8.76C23.41 13.13 16.42 15.4 12 12zM12 12C17.57 11.84 21.89 17.79 18.17 20.49C14.45 23.2 10.13 17.25 12 12zM12 12C13.87 17.25 9.55 23.2 5.83 20.49C2.11 17.79 6.43 11.84 12 12zM12 12C7.58 15.4 0.59 13.13 2.01 8.76C3.44 4.38 10.43 6.65 12 12z'));
    ctx.fillStyle = '#ffd23f';
    ctx.fill(new Path2D('M10.1 12a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0zM12.61 12.44L17.02 6.37L15.8 5.49L11.39 11.56zM14.81 5.93a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z'));
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: size, height: size };
  }

  /**
   * Loads what every statement needs, once: the two Geist font files and the
   * app's mark (see makeLogo).
   */
  function load() {
    if (!loading) {
      const fetchFont = (file, name) => fetch(file).then((r) => {
        if (!r.ok) throw new Error('Could not load ' + file);
        return r.arrayBuffer();
      }).then((buffer) => readFont(new Uint8Array(buffer), name));
      const logo = makeLogo().catch(() => null); // no logo is better than no statement
      loading = Promise.all([fetchFont('fonts/Geist-Medium.ttf', 'Geist-Medium'), fetchFont('fonts/Geist-SemiBold.ttf', 'Geist-SemiBold'), logo])
        .then(([R, B, logoImage]) => ({ fonts: { R, B }, logo: logoImage }))
        .catch((err) => { loading = null; throw err; });
    }
    return loading;
  }

  /**
   * Builds the statement. entries: the month's saved entries, oldest first,
   * with categories as shown in the app ("Fun", not "Entertainment").
   * options.categories: the user's categories in their order, as
   * [{name, colour: '#rrggbb'}].
   * resources: the result of load(). Returns the file's bytes, its page
   * count and a file name like "sen-tracker-nov-2026.pdf".
   */
  function build(options, resources) {
    if (options.categories && options.categories.length) {
      catOrder = options.categories.map((c) => c.name);
      catColors = Object.fromEntries(options.categories.map((c) => [c.name, hexColor(c.colour)]));
    } else {
      catOrder = CATEGORIES;
      catColors = CATEGORY_COLORS;
    }
    const doc = layout(options, resources);
    const [year, monthNumber] = options.month.split('-').map(Number);
    return {
      bytes: write(doc, 'Sen Tracker Statement, ' + options.monthLabel),
      pages: doc.pages.length,
      fileName: 'sen-tracker-' + MONTHS[monthNumber - 1].slice(0, 3).toLowerCase() + '-' + year + '.pdf',
    };
  }

  return { load, build, readFont };
})();
