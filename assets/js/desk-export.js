/* ==========================================================================
   Sports Maven desk: builds the PDF and Word (.docx) files. No libraries.
   Input is one plain "model" object prepared by desk.js (all numbers already formatted as text).
   Two looks: a quotation (white header, gold rule, striped rows) and a bill / invoice (dark header band,
   boxed details, gridded items, boxed totals, payment status).
   - PDF: written by hand (standard Helvetica fonts, JPEG logo). Text that Helvetica cannot draw (for
     example Hindi or Marathi) is detected, and desk.js then uses the browser's Print > Save as PDF instead.
   - DOCX: a zip (stored, not compressed) of the XML parts Word needs.
   ========================================================================== */
(() => {
  'use strict';
  const enc = new TextEncoder();
  const C = {
    ink: '#1b1326', purple: '#2d0e41', gold: '#b8903a', goldHi: '#f0d675', line: '#e3dccb', grid: '#d9d1bd', mute: '#6b6477', tint: '#f8f3e6', white: '#ffffff',
    band: '#1d0a2c', soft: '#cfc3df', red: '#a1342c', paid: '#1f7a4d', part: '#b36b00', due: '#a1342c', redBg: '#fdecea', greenBg: '#e8f5ee'
  };

  /* ------------------------------------------------------------- text helpers */
  const W1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  const byteOf = ch => { const c = ch.codePointAt(0); if (c === 9 || c === 10 || c === 13) return 32; if (c < 32) return -1; if (c < 127 || (c >= 160 && c <= 255)) return c; return c in W1252 ? W1252[c] : -1; };
  const pdfOk = s => [...String(s ?? '')].every(ch => ch === '₹' || byteOf(ch) >= 0);
  const hexOf = s => [...s].map(ch => { const b = byteOf(ch); return (b < 0 ? 63 : b).toString(16).padStart(2, '0'); }).join('');
  // Helvetica and Helvetica-Bold character widths (1/1000 em), ASCII 32..126
  const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const HB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  const RW = 0.62;                                                       // width of the drawn rupee sign, in em
  const chW = (ch, bold) => { const c = ch.codePointAt(0); return ((c >= 32 && c <= 126) ? (bold ? HB : HW)[c - 32] : (bold ? 611 : 556)) / 1000; };
  const tw = (s, size, bold) => { let w = 0; for (const ch of String(s ?? '')) w += ch === '₹' ? RW : chW(ch, bold); return w * size; };
  function wrap(s, maxW, size, bold) {                                   // -> array of lines
    const out = [];
    for (const para of String(s ?? '').split(/\r?\n/)) {
      let line = '';
      for (const word of para.split(/ +/)) {
        const t = line ? line + ' ' + word : word;
        if (line && tw(t, size, bold) > maxW) { out.push(line); line = word; } else line = t;
        while (tw(line, size, bold) > maxW && line.length > 1) {         // a single very long word: break it
          let k = line.length - 1; while (k > 1 && tw(line.slice(0, k), size, bold) > maxW) k--;
          out.push(line.slice(0, k)); line = line.slice(k);
        }
      }
      out.push(line);
    }
    return out;
  }
  const hexRgb = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3));
  const allText = m => JSON.stringify([m.biz, m.meta, m.to, m.subject, m.cols, m.rows, m.totals, m.words, m.sections, m.pay, m.status, m.sign, m.footer, m.title, m.toLabel]);
  const canPdf = m => pdfOk(allText(m).replace(/\\n|\\r|\\t|\\"|\\\\/g, ' '));
  const bizLines = m => [...m.biz.lines, [m.biz.phone, m.biz.email].filter(Boolean).join('   '), m.biz.web, m.biz.gstin ? 'GSTIN: ' + m.biz.gstin : ''].filter(Boolean);
  const statusFg = m => (m.status.kind === 'paid' ? C.paid : C.red), statusBg = m => (m.status.kind === 'paid' ? C.greenBg : C.redBg);      // due and part paid are red, paid is green

  /* ----------------------------------------------------------------------- PDF */
  function buildPdf(m, A) {
    const bill = m.layout === 'bill';
    const PW = 595.28, PH = 841.89, MX = 40, CW = PW - 2 * MX, TOP = 40, BOT = PH - 60;
    const pages = []; let ops, y;
    const col = (hex, stroke) => `${hexRgb(hex).join(' ')} ${stroke ? 'RG' : 'rg'}`;
    const f2 = n => (+n).toFixed(2);
    function rupee(x, yb, size, color, bold) {                           // the rupee sign, drawn as lines (Helvetica does not have it)
      const s = size / 1000;
      ops.push(`q 1 J 1 j ${col(color, true)} ${bold ? 76 : 60} w ${s.toFixed(5)} 0 0 ${s.toFixed(5)} ${f2(x + 0.04 * size)} ${f2(PH - yb)} cm 80 690 m 540 690 l S 80 545 m 540 545 l S 140 690 m 300 690 l 500 690 500 335 300 335 c 140 335 l S 160 335 m 470 0 l S Q`);
    }
    function text(s, x, yb, size, o = {}) {                              // yb = baseline, measured from the top of the page
      s = String(s ?? ''); const bold = !!o.bold, w = tw(s, size, bold);
      if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
      let cx = x;
      s.split('₹').forEach((p, i) => {
        if (i > 0) { rupee(cx, yb, size, o.color || C.ink, bold); cx += RW * size; }
        if (p) { ops.push(`BT ${col(o.color || C.ink)} /${bold ? 'F2' : 'F1'} ${size} Tf ${f2(cx)} ${f2(PH - yb)} Td <${hexOf(p)}> Tj ET`); cx += tw(p, size, bold); }
      });
      return w;
    }
    const rect = (x, yt, w, h, fill) => ops.push(`${col(fill)} ${f2(x)} ${f2(PH - yt - h)} ${f2(w)} ${f2(h)} re f`);
    const frame = (x, yt, w, h, color, lw) => ops.push(`${col(color, true)} ${lw} w ${f2(x)} ${f2(PH - yt - h)} ${f2(w)} ${f2(h)} re S`);
    const hline = (x1, x2, yy, color, lw) => ops.push(`${col(color, true)} ${lw} w ${f2(x1)} ${f2(PH - yy)} m ${f2(x2)} ${f2(PH - yy)} l S`);
    const vline = (x, y1, y2, color, lw) => ops.push(`${col(color, true)} ${lw} w ${f2(x)} ${f2(PH - y1)} m ${f2(x)} ${f2(PH - y2)} l S`);
    const image = (name, x, yt, w, h) => ops.push(`q ${f2(w)} 0 0 ${f2(h)} ${f2(x)} ${f2(PH - yt - h)} cm /${name} Do Q`);
    const logoH = 46 * A.logo.h / A.logo.w, wmW = 330, wmH = wmW * A.wm.h / A.wm.w;
    const band = A.logoBand || A.logo;

    function newPage(cont) {
      ops = []; pages.push(ops);
      if (m.watermark) image('Im2', (PW - wmW) / 2, (PH - wmH) / 2 - 10, wmW, wmH);
      y = TOP;
      if (cont) {                                                        // small header on the next pages
        image('Im1', MX, y - 4, 22, 22 * A.logo.h / A.logo.w);
        text(m.biz.name, MX + 30, y + 12, 11, { bold: true, color: C.purple });
        text(`${m.title}  ${m.meta[0] ? m.meta[0][1] : ''}`, MX + CW, y + 12, 10, { bold: true, color: C.purple, align: 'right' });
        hline(MX, MX + CW, y + 26, C.gold, 1); y += 40;
      }
    }
    const need = h => { if (y + h > BOT) { newPage(true); return true; } return false; };
    const stampBox = (xRight, yLine, maxW, maxH) => { if (!A.stamp) return; const k = Math.min(maxW / A.stamp.w, maxH / A.stamp.h), w = A.stamp.w * k, h = A.stamp.h * k; image('Im4', xRight - w, yLine - h - 2, w, h); };

    /* ---- quotation: logo and business left, title and numbers right, gold rule ---- */
    function quoteHead() {
      image('Im1', MX, y, 46, logoH);
      let ly = y + 14; const bx = MX + 58, bw = 250;
      text(m.biz.name, bx, ly, 17, { bold: true, color: C.purple }); ly += 14;
      if (m.biz.tagline) { text(m.biz.tagline, bx, ly, 8.5, { color: C.mute }); ly += 12; }
      for (const l of bizLines(m)) for (const wl of wrap(l, bw, 8.5, false)) { text(wl, bx, ly, 8.5, { color: C.mute }); ly += 11; }
      let ry = y + 20; const rx = MX + CW;
      text(m.title, rx, ry, 24, { bold: true, color: C.purple, align: 'right' }); ry += 20;
      for (const [k, v] of m.meta) { if (!v) continue; text(k, rx - 150, ry, 8.5, { color: C.mute }); text(v, rx, ry, 9, { bold: true, align: 'right' }); ry += 14; }
      y = Math.max(ly, ry, y + logoH) + 8; hline(MX, MX + CW, y, C.gold, 1.4); y += 20;
      text(m.toLabel, MX, y, 8, { bold: true, color: C.gold }); y += 14;
      text(m.to.name || ' ', MX, y, 12, { bold: true }); y += 14;
      for (const l of m.to.lines) for (const wl of wrap(l, 280, 9, false)) { text(wl, MX, y, 9, { color: C.ink }); y += 11.5; }
    }
    /* ---- bill: dark header band, then two boxes (billed to, details with payment status) ---- */
    function billHead() {
      const lines = bizLines(m).flatMap(l => wrap(l, 285, 8.5, false));
      const bandH = Math.max(94, 26 + 15 + (m.biz.tagline ? 12 : 0) + lines.length * 11 + 20);
      rect(0, 0, PW, bandH, C.band); rect(0, bandH, PW, 3, C.gold);
      image('Im3', MX, 24, 50, 50 * band.h / band.w);
      let ly = 46; const bx = MX + 64;
      text(m.biz.name, bx, ly, 19, { bold: true, color: C.goldHi }); ly += 15;
      if (m.biz.tagline) { text(m.biz.tagline, bx, ly, 8.5, { color: C.soft }); ly += 12; }
      lines.forEach(l => { text(l, bx, ly, 8.5, { color: C.soft }); ly += 11; });
      text(m.title, MX + CW, 54, 28, { bold: true, color: C.goldHi, align: 'right' });
      text('No. ' + (m.meta[0] ? m.meta[0][1] : ''), MX + CW, 73, 10.5, { bold: true, color: C.white, align: 'right' });
      y = bandH + 3 + 20;
      const bw = (CW - 14) / 2, rows = m.meta.filter(r => r[1]), toL = m.to.lines.flatMap(l => wrap(l, bw - 24, 9, false));
      const leftH = 20 + 12 + 16 + toL.length * 11.5 + 10, rightH = 20 + 10 + (rows.length + 1) * 16 + 4, bh = Math.max(leftH, rightH, 84);
      [MX, MX + bw + 14].forEach((x, i) => {
        frame(x, y, bw, bh, C.grid, 0.8); rect(x + 0.4, y + 0.4, bw - 0.8, 19.6, C.tint); hline(x, x + bw, y + 20, C.grid, 0.8);
        text(i ? `${m.title} DETAILS` : m.toLabel, x + 12, y + 13.5, 8, { bold: true, color: C.gold });
      });
      let ty = y + 38; text(m.to.name || ' ', MX + 12, ty, 12, { bold: true }); ty += 15;
      toL.forEach(l => { text(l, MX + 12, ty, 9, {}); ty += 11.5; });
      const dx = MX + bw + 14; ty = y + 38;
      rows.forEach(([k, v]) => { text(k, dx + 12, ty, 9, { color: C.mute }); text(v, dx + bw - 12, ty, 9.5, { bold: true, align: 'right' }); ty += 16; });
      text('Payment status', dx + 12, ty, 9, { color: C.mute });
      const sw = tw(m.status.label, 8, true) + 18, sx0 = dx + bw - 12 - sw; rect(sx0, ty - 10.5, sw, 15, statusBg(m)); frame(sx0, ty - 10.5, sw, 15, statusFg(m), 0.9); text(m.status.label, dx + bw - 12 - sw / 2, ty, 8, { bold: true, color: statusFg(m), align: 'center' });
      y += bh + 12;
    }
    newPage(false);
    if (bill) billHead(); else quoteHead();
    if (m.subject) { y += 6; for (const wl of wrap('Subject: ' + m.subject, CW, 10, true)) { text(wl, MX, y, 10, { bold: true, color: C.purple }); y += 13; } }
    y += bill ? 2 : 12;

    /* ---- items table (striped for a quotation, gridded for a bill) ---- */
    const colX = []; { let x = MX; for (const c of m.cols) { colX.push([x, c.w * CW]); x += c.w * CW; } }
    const cellX = (i, pad = 6) => { const [x, w] = colX[i]; const a = m.cols[i].align; return a === 'r' ? x + w - pad : a === 'c' ? x + w / 2 : x + pad; };
    const al = i => (m.cols[i].align === 'r' ? 'right' : m.cols[i].align === 'c' ? 'center' : 'left');
    const ii = m.cols.findIndex(c => c.item);                          // the item (name) column
    function tableHead() {
      rect(MX, y, CW, 22, C.purple);
      m.cols.forEach((c, i) => { const lines = wrap(c.label, colX[i][1] - 8, 8, true); lines.forEach((l, k) => text(l, cellX(i), y + (lines.length > 1 ? 9.5 : 14) + k * 9.5, 8, { bold: true, color: C.goldHi, align: al(i) })); });
      y += 22;
    }
    tableHead();
    m.rows.forEach((r, idx) => {
      const iw = colX[ii][1] - 12, nameL = wrap(r.name || ' ', iw, 9.5, true), descL = r.desc ? wrap(r.desc, iw, 8, false) : [];
      const h = Math.max(bill ? 24 : 26, 9 + nameL.length * 12 + descL.length * 10.5 + 5);
      if (y + h > BOT) { newPage(true); tableHead(); }
      if (!bill && idx % 2 === 1) rect(MX, y, CW, h, C.tint);
      let ty = y + 15; nameL.forEach(l => { text(l, cellX(ii), ty, 9.5, { bold: true }); ty += 12; });
      descL.forEach(l => { text(l, cellX(ii), ty - 1, 8, { color: C.mute }); ty += 10.5; });
      r.cells.forEach((v, i) => { const key = m.cols[i].key; if (!m.cols[i].item) text(v, cellX(i), y + 15, key === 'sno' ? 8.5 : 9.5, { align: al(i), color: key === 'sno' ? C.mute : C.ink, bold: key === 'amount' }); });
      hline(MX, MX + CW, y + h, bill ? C.grid : C.line, bill ? 0.8 : 0.6);
      if (bill) { colX.forEach(([x]) => vline(x, y, y + h, C.grid, 0.8)); vline(MX + CW, y, y + h, C.grid, 0.8); }
      y += h;
    });
    if (!m.rows.length) { text('No items', MX + 6, y + 16, 9, { color: C.mute }); y += 26; hline(MX, MX + CW, y, C.line, 0.6); }

    /* ---- quotation: totals right, amount in words left; then notes, terms, payment, signature ---- */
    function quoteSummary() {
      const tx = MX + CW - 240;
      need(m.totals.length * 19 + 24); y += 14;
      const top = y; let ty = y;
      for (const t of m.totals) {
        if (t.strong) { rect(tx, ty - 4, 240, 25, C.purple); text(t.label, tx + 10, ty + 13, 10.5, { bold: true, color: C.goldHi }); text(t.value, tx + 230, ty + 13, 11, { bold: true, color: C.goldHi, align: 'right' }); ty += 29; }
        else { text(t.label, tx + 10, ty + 10, 9.5, { color: C.mute }); text(t.value, tx + 230, ty + 10, 9.5, { align: 'right', color: t.neg ? C.red : C.ink }); ty += 19; }
      }
      const wl = m.words ? wrap(m.words, 240, 9, true) : [];
      if (m.words) { text('AMOUNT IN WORDS', MX, top + 8, 8, { bold: true, color: C.gold }); wl.forEach((l, i) => text(l, MX, top + 22 + i * 12, 9, { bold: true, color: C.purple })); }
      y = Math.max(ty, top + (m.words ? 22 + wl.length * 12 : 0)) + 14;
    }
    function quoteTail() {
      for (const s of m.sections) {
        if (!s.t) continue;
        const lines = wrap(s.t, CW, 8.5, false); need(30); text(s.h, MX, y, 8, { bold: true, color: C.gold }); y += 13;
        for (const l of lines) { if (y + 12 > BOT) newPage(true); text(l, MX, y, 8.5, { color: C.ink }); y += 11.5; }
        y += 8;
      }
      need(A.stamp ? 108 : 86); y += 14; const sx = MX + CW;
      text(m.sign.for, sx, y, 9.5, { bold: true, align: 'right' }); y += A.stamp ? 64 : 44;
      stampBox(sx, y, 150, 54); hline(sx - 170, sx, y, C.ink, 0.7); y += 12;
      if (m.sign.name) { text(m.sign.name, sx, y, 9, { bold: true, align: 'right' }); y += 11.5; }
      if (m.sign.title) text(m.sign.title, sx, y, 8.5, { color: C.mute, align: 'right' });
    }
    /* ---- bill: words box left, boxed totals right (total, paid, balance due highlighted); payment, terms and signature below ---- */
    function billSummary() {
      const rw = 250, lw = CW - rw - 16, tx = MX + CW - rw, hOf = t => (t.kind === 'due' ? 30 : t.kind === 'tot' ? 25 : 20);
      const th = m.totals.reduce((a, t) => a + hOf(t), 0), wl = m.words ? wrap(m.words, lw - 24, 9, true) : [], wh = m.words ? 20 + 14 + wl.length * 12 + 8 : 0;
      need(Math.max(th, wh) + 20); y += 12;
      const top = y;
      if (m.words) { frame(MX, top, lw, wh, C.grid, 0.8); rect(MX + 0.4, top + 0.4, lw - 0.8, 19.6, C.tint); hline(MX, MX + lw, top + 20, C.grid, 0.8); text('AMOUNT IN WORDS', MX + 12, top + 13.5, 8, { bold: true, color: C.gold }); wl.forEach((l, i) => text(l, MX + 12, top + 38 + i * 12, 9, { bold: true, color: C.purple })); }
      let ty = top;
      for (const t of m.totals) {
        const h = hOf(t), mid = ty + h / 2;
        if (t.kind === 'due' && t.tone) { const fg = t.tone === 'red' ? C.red : C.paid, bg = t.tone === 'red' ? C.redBg : C.greenBg; rect(tx, ty, rw, h, bg); frame(tx, ty, rw, h, fg, 1.3); text(t.label, tx + 12, mid + 4, 10.5, { bold: true, color: fg }); text(t.value, tx + rw - 12, mid + 4.5, 12, { bold: true, color: fg, align: 'right' }); }
        else if (t.kind === 'due') { rect(tx, ty, rw, h, C.purple); text(t.label, tx + 12, mid + 4, 10.5, { bold: true, color: C.goldHi }); text(t.value, tx + rw - 12, mid + 4.5, 12, { bold: true, color: C.goldHi, align: 'right' }); }
        else if (t.kind === 'tot') { rect(tx, ty, rw, h, C.tint); hline(tx, tx + rw, ty + h, C.grid, 0.8); text(t.label, tx + 12, mid + 4, 10.5, { bold: true }); text(t.value, tx + rw - 12, mid + 4, 11, { bold: true, align: 'right' }); }
        else { text(t.label, tx + 12, mid + 3.5, 9.5, { color: C.mute }); text(t.value, tx + rw - 12, mid + 3.5, 9.5, { align: 'right', bold: !!t.pos, color: t.neg ? C.red : t.pos ? C.paid : C.ink }); hline(tx, tx + rw, ty + h, C.line, 0.6); }
        ty += h;
      }
      y = Math.max(ty, top + wh) + 14;
    }
    function billNotice() {                                            // red line under the totals while something is pending
      if (!m.notice) return;
      const lines = wrap(m.notice, CW - 30, 9.5, true), h = 14 + lines.length * 13;
      need(h + 10); rect(MX, y, CW, h, C.redBg); rect(MX, y, 4, h, C.red);
      lines.forEach((l, i) => text(l, MX + 16, y + 17 + i * 13, 9.5, { bold: true, color: C.red }));
      y += h + 12;
    }
    function billBottom() {
      const sw = 200, lw = CW - sw - 24;
      need(110); const top = y, sx = MX + CW;
      text(m.sign.for, sx, top + 10, 9.5, { bold: true, align: 'right' });
      stampBox(sx, top + 66, 150, 50); hline(sx - 170, sx, top + 66, C.ink, 0.7);
      if (m.sign.name) text(m.sign.name, sx, top + 79, 9, { bold: true, align: 'right' });
      if (m.sign.title) text(m.sign.title, sx, top + 91, 8.5, { color: C.mute, align: 'right' });
      let ly = top;
      if (m.pay) {
        const lines = wrap(m.pay, lw - 24, 8.5, false), h = 20 + 12 + lines.length * 11.5 + 8;
        frame(MX, ly, lw, h, C.grid, 0.8); rect(MX + 0.4, ly + 0.4, lw - 0.8, 19.6, C.tint); hline(MX, MX + lw, ly + 20, C.grid, 0.8);
        text('PAYMENT DETAILS', MX + 12, ly + 13.5, 8, { bold: true, color: C.gold }); lines.forEach((l, i) => text(l, MX + 12, ly + 36 + i * 11.5, 8.5, {})); ly += h;
      }
      y = Math.max(ly, top + 98) + 12;
      for (const s of m.sections) {                                   // notes and terms run across the full width
        if (!s.t) continue;
        const lines = wrap(s.t, CW, 8.5, false); need(34); text(s.h, MX, y, 8, { bold: true, color: C.gold }); y += 12;
        for (const l of lines) { if (y + 11 > BOT) newPage(true); text(l, MX, y, 8.5, {}); y += 11; }
        y += 8;
      }
      text('Thank you for your business.', PW / 2, Math.min(y + 12, PH - 52), 10.5, { bold: true, color: C.gold, align: 'center' });   // never starts a new page by itself
    }
    if (bill) { billSummary(); billNotice(); billBottom(); } else { quoteSummary(); quoteTail(); }

    /* footer on every page */
    pages.forEach((p, i) => {
      ops = p;
      hline(MX, MX + CW, PH - 42, C.line, 0.7);
      text(m.footer, MX, PH - 28, 8, { color: C.mute });
      text(`Page ${i + 1} of ${pages.length}`, MX + CW, PH - 28, 8, { color: C.mute, align: 'right' });
    });

    /* assemble the file */
    const chunks = []; let len = 0; const off = [];
    const put = u8 => { chunks.push(u8); len += u8.length; };
    const str = s => put(enc.encode(s));
    const obj = (n, head, stream) => { off[n] = len; str(`${n} 0 obj\n${head}\n`); if (stream) { str('stream\n'); put(stream); str('\nendstream\n'); } str('endobj\n'); };
    str('%PDF-1.4\n%âãÏÓ\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const P0 = A.stamp ? 9 : 8;                                         // first page object (object 8 is the signature picture when there is one)
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${P0 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const img = im => `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpg.length} >>`;
    obj(5, img(A.logo), A.logo.jpg); obj(6, img(A.wm), A.wm.jpg); obj(7, img(band), band.jpg); if (A.stamp) obj(8, img(A.stamp), A.stamp.jpg);
    pages.forEach((p, i) => {
      const body = enc.encode(p.join('\n'));
      obj(P0 + 2 * i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 5 0 R /Im2 6 0 R /Im3 7 0 R${A.stamp ? ' /Im4 8 0 R' : ''} >> >> /Contents ${P0 + 1 + 2 * i} 0 R >>`);
      obj(P0 + 1 + 2 * i, `<< /Length ${body.length} >>`, body);
    });
    const info = P0 + 2 * pages.length, d = new Date(), pad = n => String(n).padStart(2, '0');
    obj(info, `<< /Title <${hexOf(m.title + ' ' + (m.meta[0] ? m.meta[0][1] : ''))}> /Producer <${hexOf('Sports Maven desk')}> /CreationDate (D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}) >>`);
    const xref = len, n = info + 1;
    str(`xref\n0 ${n}\n0000000000 65535 f \n`);
    for (let i = 1; i < n; i++) str(`${String(off[i]).padStart(10, '0')} 00000 n \n`);
    str(`trailer\n<< /Size ${n} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }

  /* ---------------------------------------------------------------------- DOCX */
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = crcT[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {                                                  // stored (no compression) zip
    const parts = [], central = []; let off = 0;
    const dt = new Date(), time = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1), date = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + size;
    }
    const cdSize = central.reduce((a, c) => a + c.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)], total = all.reduce((a, c) => a + c.length, 0), out = new Uint8Array(total);
    let p = 0; for (const c of all) { out.set(c, p); p += c.length; } return out;
  }
  const X = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const hx = h => h.slice(1).toUpperCase();
  const FONT = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>';
  const run = (t, o = {}) => `<w:r><w:rPr>${FONT}${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}<w:color w:val="${hx(o.color || C.ink)}"/><w:sz w:val="${Math.round((o.size || 9.5) * 2)}"/><w:szCs w:val="${Math.round((o.size || 9.5) * 2)}"/>${o.shd ? `<w:shd w:val="clear" w:color="auto" w:fill="${hx(o.shd)}"/>` : ''}</w:rPr><w:t xml:space="preserve">${X(t)}</w:t></w:r>`;
  const tabRun = '<w:r><w:tab/></w:r>';
  const para = (inner, o = {}) => {
    const side = (s, c) => `<w:${s} w:val="single" w:sz="4" w:space="${s === 'left' || s === 'right' ? 6 : 3}" w:color="${hx(c)}"/>`;
    const bd = o.box ? `<w:pBdr>${['top', 'left', 'bottom', 'right'].map(s => side(s, C.grid)).join('')}</w:pBdr>`
      : o.border ? `<w:pBdr><w:${o.border} w:val="single" w:sz="${o.bsz || 8}" w:space="1" w:color="${hx(o.bcolor || C.gold)}"/></w:pBdr>` : '';
    return `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${bd}${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${hx(o.shade)}"/>` : ''}${o.tab ? `<w:tabs><w:tab w:val="right" w:pos="${o.tab}"/></w:tabs>` : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 0 : o.after}"/>${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${inner}</w:p>`;
  };
  const jcOf = a => (a === 'r' ? 'right' : a === 'c' ? 'center' : 'left');
  const cell = (w, inner, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.span ? `<w:gridSpan w:val="${o.span}"/>` : ''}${o.borders || ''}${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${hx(o.fill)}"/>` : ''}${o.mar || ''}<w:vAlign w:val="${o.va || 'top'}"/></w:tcPr>${inner}</w:tc>`;
  const noBorders = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
  const gridBorders = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="${hx(C.grid)}"/>`).join('')}</w:tblBorders>`;
  const boxB = `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="${hx(C.grid)}"/>`).join('')}</w:tcBorders>`;
  const tbl = (widths, rows, o = {}) => `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${o.right ? '<w:jc w:val="right"/>' : ''}${o.borders || noBorders}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
  const row = (cells, o = {}) => `<w:tr><w:trPr><w:cantSplit/>${o.head ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
  const EMU = 12700;
  const drawing = (rid, id, name, wPt, hPt, anchor) => {
    const cx = Math.round(wPt * EMU), cy = Math.round(hPt * EMU);
    const gr = `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    if (!anchor) return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${name}"/><wp:cNvGraphicFramePr/>${gr}</wp:inline></w:drawing></w:r>`;
    return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251658240" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="page"><wp:align>center</wp:align></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="${name}"/><wp:cNvGraphicFramePr/>${gr}</wp:anchor></w:drawing></w:r>`;
  };
  function buildDocx(m, A) {
    const bill = m.layout === 'bill', TOTAL = 9890, body = [];
    const logoW = bill ? 50 : 46, logoHt = logoW * A.logo.h / A.logo.w, bl = bizLines(m);
    const sk = A.stamp ? Math.min(150 / A.stamp.w, 54 / A.stamp.h) : 0, sw = A.stamp ? A.stamp.w * sk : 0, sh = A.stamp ? A.stamp.h * sk : 0;
    const stampPara = after => (A.stamp ? para(drawing('rIdStamp', 3, 'Signature', sw, sh), { jc: 'right', after: 40, keep: true }) : para('', { after, keep: true }));
    const pad = '<w:tcMar><w:top w:w="200" w:type="dxa"/><w:left w:w="200" w:type="dxa"/><w:bottom w:w="200" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tcMar>';
    /* ---- header ---- */
    if (bill) {
      const biz = para(run(m.biz.name, { b: true, size: 18, color: C.goldHi })) + (m.biz.tagline ? para(run(m.biz.tagline, { size: 8.5, color: C.soft })) : '') + bl.map(l => para(run(l, { size: 8.5, color: C.soft }))).join('');
      const ttl = para(run(m.title, { b: true, size: 26, color: C.goldHi }), { jc: 'right' }) + para(run('No. ' + (m.meta[0] ? m.meta[0][1] : ''), { b: true, size: 10.5, color: C.white }), { jc: 'right', before: 60 });
      const f = { fill: C.band, mar: pad, va: 'center' };
      body.push(tbl([1150, 5050, 3690], [row([cell(1150, para(drawing('rIdLogo', 1, 'Logo', logoW, logoHt)), f), cell(5050, biz, f), cell(3690, ttl, f)])]));
      body.push(para('', { border: 'bottom', bsz: 24, after: 200 }));
      /* billed to | details with the payment status */
      const rows = m.meta.filter(r => r[1]), W = 4800;
      const left = para(run(m.toLabel, { b: true, size: 8, color: C.gold }), { shade: C.tint, after: 80, keep: true }) + para(run(m.to.name || ' ', { b: true, size: 12 }), { keep: true }) + m.to.lines.map(l => para(run(l, { size: 9 }), { keep: true })).join('') + para('', { after: 40 });
      const kv = (k, v) => para(run(k, { size: 9, color: C.mute }) + tabRun + v, { tab: W - 200, after: 40 });
      const right = para(run(`${m.title} DETAILS`, { b: true, size: 8, color: C.gold }), { shade: C.tint, after: 80, keep: true }) + rows.map(([k, v]) => kv(k, run(v, { b: true, size: 9.5 }))).join('') + kv('Payment status', run(` ${m.status.label} `, { b: true, size: 8.5, color: statusFg(m), shd: statusBg(m) }));
      body.push(tbl([W, 290, W], [row([cell(W, left, { borders: boxB }), cell(290, para('')), cell(W, right, { borders: boxB })])]));
      body.push(para('', { after: 60 }));
      if (m.subject) body.push(para(run('Subject: ' + m.subject, { b: true, size: 10, color: C.purple }), { before: 80, after: 60 }));
    } else {
      const biz = para(run(m.biz.name, { b: true, size: 17, color: C.purple })) + (m.biz.tagline ? para(run(m.biz.tagline, { size: 8.5, color: C.mute })) : '') + bl.map(l => para(run(l, { size: 8.5, color: C.mute }))).join('');
      const meta = para(run(m.title, { b: true, size: 24, color: C.purple }), { jc: 'right', after: 60 }) + m.meta.filter(r => r[1]).map(([k, v]) => para(run(k + '   ', { size: 8.5, color: C.mute }) + run(v, { b: true, size: 9 }), { jc: 'right' })).join('');
      body.push(tbl([1000, 5090, 3800], [row([cell(1000, para(drawing('rIdLogo', 1, 'Logo', logoW, logoHt))), cell(5090, biz), cell(3800, meta)])]));
      body.push(para('', { border: 'bottom', bsz: 10, after: 160 }));
      body.push(para(run(m.toLabel, { b: true, size: 8, color: C.gold }), { after: 40, keep: true }));
      body.push(para(run(m.to.name || ' ', { b: true, size: 12 }), { keep: true }));
      for (const l of m.to.lines) body.push(para(run(l, { size: 9 }), { keep: true }));
      if (m.subject) body.push(para(run('Subject: ' + m.subject, { b: true, size: 10, color: C.purple }), { before: 120 }));
      body.push(para('', { after: 120 }));
    }
    /* ---- items ---- */
    const widths = m.cols.map(c => Math.round(c.w * TOTAL)); widths[m.cols.findIndex(c => c.item)] += TOTAL - widths.reduce((a, b) => a + b, 0);
    const cellB = '<w:tcBorders><w:bottom w:val="single" w:sz="4" w:space="0" w:color="E3DCCB"/></w:tcBorders>';
    const rows = [row(m.cols.map((c, i) => cell(widths[i], para(run(c.label, { b: true, size: 8, color: C.goldHi }), { jc: jcOf(c.align) }), { fill: C.purple, va: 'center' })), { head: true })];
    m.rows.forEach((r, k) => rows.push(row(r.cells.map((v, i) => cell(widths[i], m.cols[i].item
      ? para(run(r.name || ' ', { b: true, size: 9.5 })) + (r.desc ? para(run(r.desc, { size: 8, color: C.mute })) : '')
      : para(run(v, { size: m.cols[i].key === 'sno' ? 8.5 : 9.5, color: m.cols[i].key === 'sno' ? C.mute : C.ink, b: m.cols[i].key === 'amount' }), { jc: jcOf(m.cols[i].align) }), bill ? {} : { borders: cellB, fill: k % 2 ? C.tint : null })))));
    body.push(tbl(widths, rows, bill ? { borders: gridBorders } : {}));
    body.push(para('', { after: 100 }));
    /* ---- totals ---- */
    if (bill) {
      const TW = [2650, 1870], nest = tbl(TW, m.totals.map(t => {
        const kind = t.kind || 'sub', tfg = t.tone === 'green' ? C.paid : C.red, tbg = t.tone === 'green' ? C.greenBg : C.redBg, tb = `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(x => `<w:${x} w:val="single" w:sz="10" w:space="0" w:color="${hx(tfg)}"/>`).join('')}</w:tcBorders>`;
        const f = kind === 'due' ? (t.tone ? { fill: tbg, va: 'center', borders: tb } : { fill: C.purple, va: 'center' }) : kind === 'tot' ? { fill: C.tint, va: 'center', borders: cellB } : { borders: cellB };
        const lc = kind === 'due' ? (t.tone ? tfg : C.goldHi) : kind === 'tot' ? C.ink : C.mute, vc = kind === 'due' ? (t.tone ? tfg : C.goldHi) : t.neg ? C.red : t.pos ? C.paid : C.ink, sz = kind === 'due' ? 11 : kind === 'tot' ? 10.5 : 9.5;
        return row([cell(TW[0], para(run(t.label, { size: sz, b: kind !== 'sub', color: lc })), f), cell(TW[1], para(run(t.value, { size: kind === 'due' ? 12 : sz, b: kind !== 'sub', color: vc }), { jc: 'right' }), f)]);
      }));
      const words = m.words ? para(run('AMOUNT IN WORDS', { b: true, size: 8, color: C.gold }), { box: true, shade: C.tint, keep: true }) + para(run(m.words, { b: true, size: 9, color: C.purple }), { box: true }) : para('');
      body.push(tbl([4950, 240, 4700], [row([cell(4950, words), cell(240, para('')), cell(4700, nest + para(''))])]));
      body.push(para('', { after: 140 }));
      if (m.notice) { body.push(tbl([TOTAL], [row([cell(TOTAL, para(run(m.notice, { b: true, size: 10, color: C.red })), { fill: C.redBg, va: 'center', mar: pad, borders: `<w:tcBorders><w:left w:val="single" w:sz="36" w:space="0" w:color="${hx(C.red)}"/></w:tcBorders>` })])])); body.push(para('', { after: 140 })); }
    } else {
      if (m.words) body.push(para(run('AMOUNT IN WORDS', { b: true, size: 8, color: C.gold }), { keep: true, after: 20 }) + para(run(m.words, { b: true, size: 9, color: C.purple }), { after: 100 }));
      body.push(tbl([2900, 2000], m.totals.map(t => row([
        cell(2900, para(run(t.label, { size: t.strong ? 10.5 : 9.5, b: t.strong, color: t.strong ? C.goldHi : C.mute })), t.strong ? { fill: C.purple, va: 'center' } : {}),
        cell(2000, para(run(t.value, { size: t.strong ? 11 : 9.5, b: t.strong, color: t.strong ? C.goldHi : (t.neg ? C.red : C.ink) }), { jc: 'right' }), t.strong ? { fill: C.purple, va: 'center' } : {})])), { right: true }));
      body.push(para('', { after: 160 }));
    }
    /* ---- payment, notes, terms, signature ---- */
    if (bill) {
      let left = '';
      if (m.pay) left += para(run('PAYMENT DETAILS', { b: true, size: 8, color: C.gold }), { box: true, shade: C.tint, keep: true }) + m.pay.split(/\r?\n/).map(l => para(run(l, { size: 8.5 }), { box: true })).join('') + para('', { after: 60 });
      const sign = para(run(m.sign.for, { b: true, size: 9.5 }), { jc: 'right', keep: true }) + stampPara(700) + para(run(m.sign.name || ' ', { b: true, size: 9 }), { jc: 'right', border: 'top', bsz: 6, bcolor: C.ink, keep: true }) + (m.sign.title ? para(run(m.sign.title, { size: 8.5, color: C.mute }), { jc: 'right' }) : '');
      body.push(tbl([6200, 240, 3450], [row([cell(6200, left || para('')), cell(240, para('')), cell(3450, sign)])]));
      body.push(para('', { after: 80 }));
      for (const s of m.sections) { if (!s.t) continue; body.push(para(run(s.h, { b: true, size: 8, color: C.gold }), { keep: true, after: 30 })); for (const l of s.t.split(/\r?\n/)) body.push(para(run(l, { size: 8.5 }))); body.push(para('', { after: 80 })); }
      body.push(para(run('Thank you for your business.', { b: true, size: 10.5, color: C.gold }), { jc: 'center', before: 160 }));
    } else {
      for (const s of m.sections) {
        if (!s.t) continue;
        body.push(para(run(s.h, { b: true, size: 8, color: C.gold }), { keep: true, after: 30 }));
        for (const l of s.t.split(/\r?\n/)) body.push(para(run(l, { size: 8.5 })));
        body.push(para('', { after: 80 }));
      }
      body.push(para(run(m.sign.for, { b: true, size: 9.5 }), { jc: 'right', before: 200, keep: true }));
      body.push(stampPara(600));
      body.push(para(run(m.sign.name || ' ', { b: true, size: 9 }), { jc: 'right', border: 'top', bsz: 6, bcolor: C.ink, keep: true }));
      if (m.sign.title) body.push(para(run(m.sign.title, { size: 8.5, color: C.mute }), { jc: 'right' }));
    }

    const sect = `<w:sectPr><w:headerReference w:type="default" r:id="rIdHdr"/><w:footerReference w:type="default" r:id="rIdFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="1008" w:bottom="1000" w:left="1008" w:header="450" w:footer="450" w:gutter="0"/></w:sectPr>`;
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}${sect}</w:body></w:document>`;
    const wmW = 330, wmH = wmW * A.wm.h / A.wm.w;
    const hdrXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${m.watermark ? drawing('rIdWm', 2, 'Watermark', wmW, wmH, true) : ''}</w:p></w:hdr>`;
    const fld = (instr, ph) => `<w:r><w:rPr>${FONT}<w:color w:val="${hx(C.mute)}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr>${FONT}<w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:rPr>${FONT}<w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr>${FONT}<w:color w:val="${hx(C.mute)}"/><w:sz w:val="16"/></w:rPr><w:t>${ph}</w:t></w:r><w:r><w:rPr>${FONT}<w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
    const ftrXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${para(run(m.footer + '      Page ', { size: 8, color: C.mute }) + fld('PAGE', '1') + run(' of ', { size: 8, color: C.mute }) + fld('NUMPAGES', '1'), { jc: 'center', border: 'top', bsz: 4, bcolor: C.line })}</w:ftr>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${FONT}<w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="260" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const files = [
      { name: '[Content_Types].xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`) },
      { name: '_rels/.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`) },
      { name: 'word/document.xml', data: enc.encode(docXml) },
      { name: 'word/styles.xml', data: enc.encode(stylesXml) },
      { name: 'word/header1.xml', data: enc.encode(hdrXml) },
      { name: 'word/footer1.xml', data: enc.encode(ftrXml) },
      { name: 'word/_rels/document.xml.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSty" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rIdHdr" Type="${R}/header" Target="header1.xml"/><Relationship Id="rIdFtr" Type="${R}/footer" Target="footer1.xml"/><Relationship Id="rIdLogo" Type="${R}/image" Target="media/logo.png"/>${A.stamp ? `<Relationship Id="rIdStamp" Type="${R}/image" Target="media/stamp.png"/>` : ''}</Relationships>`) },
      { name: 'word/_rels/header1.xml.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdWm" Type="${R}/image" Target="media/watermark.png"/></Relationships>`) },
      { name: 'word/media/logo.png', data: A.logo.png },
      { name: 'word/media/watermark.png', data: A.wm.png },
      ...(A.stamp ? [{ name: 'word/media/stamp.png', data: A.stamp.png }] : [])
    ];
    return zip(files);
  }

  window.DeskExport = { pdf: buildPdf, docx: buildDocx, canPdf, C, _tw: tw };
})();
