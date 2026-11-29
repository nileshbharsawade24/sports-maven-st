/* ==========================================================================
   Sports Maven desk: a private page to make quotations and bills (PDF, Word, print).
   - Not linked anywhere on the website. The page name is the first lock, a passcode is the second.
   - Everything stays in this browser (localStorage). Nothing is sent anywhere.
   Honest note: on a static website this is a polite lock, not bank-grade security. Nothing secret is stored here,
   and the passcode is only kept as a salted hash (see tools/set-desk-passcode.js).
   ========================================================================== */
(() => {
  'use strict';
  const root = document.getElementById('desk');
  const D = window.DESK || {}, EX = window.DeskExport;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
  };
  const K = { cfg: 'sm_desk_cfg', docs: 'sm_desk_docs', draft: 'sm_desk_draft', ok: 'sm_desk_ok' };
  const toast = (msg, ms = 3400) => { let t = $('.tn-toast'); if (!t) { t = document.createElement('div'); t.className = 'tn-toast'; document.body.appendChild(t); } t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms); };
  const status = (msg, bad) => { const el = $('#dk-status'); if (el) { el.textContent = msg; el.className = 'dk-status' + (bad ? ' bad' : ''); } if (bad) toast(msg, 9000); };
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
  const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* ------------------------------------------------------------------ passcode */
  const fromHex = h => Uint8Array.from(h.match(/../g), b => parseInt(b, 16));
  const toHex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
  async function derive(pass) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
    return toHex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(D.salt), iterations: D.iter }, key, 256)));
  }
  function gate() {
    root.innerHTML = `<div class="dk-lock"><form class="dk-lockbox" id="dk-lock" autocomplete="off">
      <img src="../../assets/img/logo-mark-small.svg" alt="" width="64" height="83">
      <h1>Sports Maven <em>desk</em></h1>
      <p class="tn-muted">Private. Enter the passcode to continue.</p>
      <input type="password" name="pass" placeholder="Passcode" autocomplete="off" autofocus required>
      <p class="tn-error" id="dk-err" role="alert"></p>
      <button class="btn btn-primary" type="submit">Unlock</button>
    </form></div>`;
    let fails = 0, until = 0;
    $('#dk-lock').addEventListener('submit', async e => {
      e.preventDefault(); const err = $('#dk-err'), f = e.target; err.textContent = '';
      if (!window.crypto || !crypto.subtle) return void (err.textContent = 'This page must be opened over https (or on localhost).');
      if (Date.now() < until) return void (err.textContent = `Too many tries. Wait ${Math.ceil((until - Date.now()) / 1000)} seconds.`);
      const btn = $('button', f); btn.disabled = true;
      let ok = false; try { ok = (await derive(f.elements.pass.value.trim())) === D.hash; } catch { /* wrong or unsupported */ }
      btn.disabled = false;
      if (ok) { try { sessionStorage.setItem(K.ok, D.hash); } catch { /* private mode */ } start(); }
      else { fails++; f.elements.pass.value = ''; err.textContent = 'That passcode is not right.'; if (fails >= 5) { until = Date.now() + 30000; fails = 0; err.textContent = 'Too many tries. Wait 30 seconds.'; } }
    });
  }

  /* ----------------------------------------------------------------- settings */
  const DEF = {
    name: 'Sports Maven', tagline: 'Sports equipment and academy partners', address: '', phone: '+91 98346 80994', email: 'sportsmaven.hub@gmail.com', web: '', gstin: '',
    currency: '₹', taxLabel: 'GST', tax: 0, validDays: 15, discount: true, billTitle: 'INVOICE', pay: '', signName: '', signTitle: 'Authorised signature / stamp', stamp: '',
    qTerms: '1. This quotation is valid until the date shown above. Prices and any discount may change after that date.\n2. To place an order, confirm on WhatsApp or email and pay the advance (or the full amount) using the payment details shown.\n3. Delivery time is confirmed when the order is placed. The balance is paid on delivery unless we agree otherwise.\n4. Prices and discounts apply only to the items and quantities quoted here.',
    bTerms: '1. Payment is due by the date shown above, or on delivery if no date is shown. The pending amount (shown in red) must be paid in full by then.\n2. Part payments are accepted. What you have paid is shown as \"Paid\" and what is still left as \"Pending amount\". Please pay the pending amount to the payment details shown, quoting the bill number.\n3. Further supply may be held until a pending amount is cleared.\n4. Goods once sold are not taken back or exchanged, except for manufacturing defects reported within 7 days.',
    counters: { quote: 0, bill: 0 }
  };
  const OLD_TERMS = { qTerms: '1. This quotation is valid until the date shown above.\n2. Prices may change after the validity date.\n3. Delivery time and payment terms are confirmed when the order is placed.', bTerms: '1. Goods once sold are not taken back or exchanged, except for manufacturing defects.\n2. Please quote the bill number with any payment or query.' };
  let cfg = { ...DEF, ...store.get(K.cfg, {}) }; cfg.counters = { ...DEF.counters, ...(cfg.counters || {}) };
  ['qTerms', 'bTerms'].forEach(k => { if (cfg[k] === OLD_TERMS[k]) cfg[k] = DEF[k]; });
  if (cfg.signTitle === 'Authorised signatory') cfg.signTitle = DEF.signTitle;
  const saveCfg = () => store.set(K.cfg, cfg);

  /* ----------------------------------------------------------------- documents */
  const PREFIX = { quote: 'QTN-', bill: 'INV-' }, OLD_PREFIX = { bill: 'BILL-' };       // bills used to be numbered BILL-0001
  const nextNo = type => PREFIX[type] + String((cfg.counters[type] || 0) + 1).padStart(4, '0');
  const today = () => new Date().toISOString().slice(0, 10);
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const blankItem = () => ({ name: '', desc: '', qty: '1', price: '', disc: '', dtype: 'pct' });
  const termsFor = type => (type === 'quote' ? cfg.qTerms : cfg.bTerms);
  const DEFCOLS = { sno: true, qty: true, price: true, disc: true, final: true, amount: true };      // which columns the item table shows
  const colsOf = d => ({ ...DEFCOLS, ...(d.cols || {}) });
  const discountOn = d => (d.type === 'quote' ? d.discount !== false : d.discount === true);          // quotations default to on, bills to off
  function normDoc(d) {                                                                              // fills in newer fields on documents saved by older versions
    d.cols = { ...DEFCOLS, ...(d.cols || {}) };
    if (typeof d.discount !== 'boolean') d.discount = d.type === 'quote';
    if (d.tdtype !== 'amt') d.tdtype = 'pct';
    if (d.tdisc == null) d.tdisc = '';
    return d;
  }
  function newDoc(type) {
    const date = today();
    return { id: uid(), type, no: nextNo(type), date, valid: addDays(date, +cfg.validDays || 15), ref: '', subject: '', to: { name: '', addr: '', phone: '', email: '', gstin: '' }, items: [blankItem()], tax: String(cfg.tax || 0), split: false, paid: '', payStatus: 'due', payMethod: '', payOther: '', payRef: '', showStamp: true, due: '', discount: type === 'quote' ? cfg.discount !== false : false, cols: { ...DEFCOLS }, tdisc: '', tdtype: 'pct', notes: '', terms: termsFor(type), showPay: true, watermark: true, updated: Date.now() };
  }
  let doc = store.get(K.draft, null) || newDoc('quote');
  if (!doc.items || !doc.items.length) doc.items = [blankItem()];
  normDoc(doc);
  { const k = doc.type === 'quote' ? 'qTerms' : 'bTerms'; if (doc.terms === OLD_TERMS[k]) doc.terms = cfg[k]; }      // a draft that still has the old standard terms gets the new ones
  const docs = () => store.get(K.docs, []);
  const isBlank = d => !d.to.name.trim() && d.items.every(i => !i.name.trim() && !(+i.price));

  /* ------------------------------------------------------------------- numbers */
  const r2 = n => Math.round((+n || 0) * 100 + (n < 0 ? -1e-9 : 1e-9)) / 100;
  const fmtNum = n => (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = n => `${cfg.currency} ${fmtNum(n)}`;
  const fmtQty = q => (Number.isInteger(+q) ? String(+q) : String(+(+q).toFixed(3)));
  const fmtDate = iso => { if (!iso) return ''; const d = new Date(iso + 'T00:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const below1000 = n => (n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 < 20 ? ONES[n % 100] : TENS[Math.floor((n % 100) / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
  function words(total) {                                                // Indian system: lakh, crore
    const rupees = Math.floor(total + 1e-9), paise = Math.round((total - rupees) * 100);
    if (!rupees && !paise) return '';
    const parts = [[Math.floor(rupees / 1e7), 'Crore'], [Math.floor(rupees % 1e7 / 1e5), 'Lakh'], [Math.floor(rupees % 1e5 / 1e3), 'Thousand'], [rupees % 1e3, '']];
    const w = parts.filter(p => p[0]).map(p => below1000(p[0]) + (p[1] ? ' ' + p[1] : '')).join(' ');
    return `Rupees ${w || 'Zero'}${paise ? ` and ${below1000(paise)} Paise` : ''} Only`;
  }
  const payState = d => (d.payStatus === 'paid' || d.payStatus === 'part' || d.payStatus === 'due' ? d.payStatus : (+d.paid > 0 ? 'part' : 'due'));
  function calc(d) {
    const quote = discountOn(d), useQty = colsOf(d).qty, rows = [];          // a discount only counts when it is switched on; with Qty switched off every item counts as 1
    d.items.forEach(it => {
      if (!it.name.trim() && !(+it.price)) return;
      const qty = useQty ? Math.max(0, +it.qty || 0) : 1, price = Math.max(0, +it.price || 0);
      let disc = 0, pct = 0;
      if (quote) {
        if (it.dtype === 'amt') { disc = Math.min(price, Math.max(0, +it.disc || 0)); pct = price ? disc / price * 100 : 0; }
        else { pct = Math.min(100, Math.max(0, +it.disc || 0)); disc = r2(price * pct / 100); }
      }
      const final = r2(price - disc);
      rows.push({ it, qty, price, disc, pct, final, orig: r2(price * qty), amount: r2(final * qty) });
    });
    const orig = r2(rows.reduce((a, r) => a + r.orig, 0)), net = r2(rows.reduce((a, r) => a + r.amount, 0)), discount = r2(orig - net);
    const tv = Math.max(0, +d.tdisc || 0), tdisc = !tv ? 0 : d.tdtype === 'amt' ? Math.min(net, tv) : r2(net * Math.min(100, tv) / 100);     // discount on the whole total, taken before tax
    const rate = Math.max(0, +d.tax || 0), tax = r2((net - tdisc) * rate / 100), total = r2(net - tdisc + tax);
    const ps = d.type === 'bill' ? payState(d) : 'due';                     // Paid = the whole total, Due = nothing yet, Part paid = the amount typed
    const paid = ps === 'paid' ? total : ps === 'part' ? Math.min(total, Math.max(0, +d.paid || 0)) : 0;
    return { rows, orig, net, discount, tdisc, rate, tax, total, paid, ps, balance: r2(total - paid) };
  }

  /* --------------------------------------------------------------------- model */
  const showDiscount = discountOn;
  const PAY_METHODS = { upi: 'UPI', cash: 'Cash', cheque: 'Cheque', bank: 'Bank Transfer' };
  const payText = d => (d.payMethod === 'other' ? ((d.payOther || '').trim() || 'Other') : (PAY_METHODS[d.payMethod] || ''));
  function buildModel(d) {
    const k = calc(d), q = d.type === 'quote', sd = discountOn(d), cs = colsOf(d);
    const hasDisc = sd && k.discount > 0;                               // nothing about discounts is shown unless an item really has one
    const unit = q ? 'price' : 'rate';                                  // every column can be switched on or off; the item column is always there
    const defs = [
      { key: 'sno', label: q ? '#' : 'S.No', align: 'c', w: 0.07, on: cs.sno },
      { key: 'item', label: q ? 'Item' : 'Description', align: 'l', item: true, on: true },
      { key: 'qty', label: 'Qty', align: 'c', w: 0.08, on: cs.qty },
      { key: 'price', label: hasDisc ? `Original ${unit}` : unit[0].toUpperCase() + unit.slice(1), align: 'r', w: 0.14, on: cs.price },
      { key: 'disc', label: 'Discount', align: 'r', w: 0.13, on: hasDisc && cs.disc },
      { key: 'final', label: `${unit[0].toUpperCase() + unit.slice(1)} after discount`, align: 'r', w: 0.15, on: hasDisc && cs.final },
      { key: 'amount', label: 'Amount', align: 'r', w: 0.17, on: cs.amount }
    ].filter(c => c.on);
    const others = defs.reduce((a, c) => a + (c.item ? 0 : c.w), 0), itemW = Math.max(0.26, 1 - others), whole = itemW + others;
    const cols = defs.map(c => ({ key: c.key, label: c.label, align: c.align, item: !!c.item, w: (c.item ? itemW : c.w) / whole }));
    const rows = k.rows.map((r, i) => ({
      name: r.it.name.trim(), desc: (r.it.desc || '').trim(),
      cells: cols.map(c => ({ sno: String(i + 1), item: null, qty: fmtQty(r.qty), price: money(r.price), disc: r.disc ? (r.it.dtype === 'amt' ? money(r.disc) : `${+(+r.pct).toFixed(2)}%`) : '-', final: money(r.final), amount: money(r.amount) }[c.key]))
    }));
    const taxLines = () => {
      if (!(k.rate > 0)) return [];
      if (d.split) { const a = r2(k.tax / 2), b = r2(k.tax - a); return [{ label: `CGST (${+(k.rate / 2)}%)`, value: money(a) }, { label: `SGST (${+(k.rate / 2)}%)`, value: money(b) }]; }
      return [{ label: `${cfg.taxLabel || 'Tax'} (${+k.rate}%)`, value: money(k.tax) }];
    };
    const totals = [];
    const itemDisc = hasDisc && cs.disc;
    if (itemDisc) { totals.push({ label: 'Sub total', value: money(k.orig) }); totals.push({ label: 'Total discount', value: '- ' + money(k.discount), neg: true }); }
    if (k.rate > 0 || k.tdisc > 0) totals.push({ label: itemDisc ? 'Amount after discount' : 'Sub total', value: money(k.net) });      // only when it differs from the grand total
    if (k.tdisc > 0) totals.push({ label: `Discount on total${d.tdtype === 'amt' ? '' : ` (${+Math.min(100, +d.tdisc)}%)`}`, value: '- ' + money(k.tdisc), neg: true });
    totals.push(...taxLines());
    if (q) totals.push({ label: 'Grand total', value: money(k.total), strong: true, kind: 'due' });
    else {                                                              // a bill always shows all three: total, paid so far, pending
      totals.push({ label: 'Grand total', value: money(k.total), kind: 'tot' });
      totals.push({ label: 'Paid', value: money(k.paid), pos: k.paid > 0 });
      if (k.balance > 0) totals.push({ label: 'Pending amount', value: money(k.balance), strong: true, kind: 'due', tone: 'red' });      // nothing pending (paid in full): no row
    }
    const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const toLines = [...lines(d.to.addr), d.to.phone, d.to.email, d.to.gstin ? 'GSTIN: ' + d.to.gstin : ''].filter(Boolean);
    const title = q ? 'QUOTATION' : (cfg.billTitle || 'INVOICE'), noLabel = q ? 'Quotation No.' : (title === 'BILL' ? 'Bill No.' : 'Invoice No.');
    const meta = q ? [[noLabel, d.no], ['Date', fmtDate(d.date)], ['Valid until', fmtDate(d.valid)], ['Reference', d.ref]] : [[noLabel, d.no], ['Date', fmtDate(d.date)], ['Due date', fmtDate(d.due)], ['Reference', d.ref], ['Payment method', payText(d)], ['Payment ref.', d.payMethod ? (d.payRef || '').trim() : '']];
    const fullyPaid = !q && k.total > 0 && k.balance <= 0 && k.ps !== 'due';        // paid in full, whether chosen as Paid or Part paid with the whole amount
    const status = q ? null : (fullyPaid ? { label: 'PAID', kind: 'paid' } : k.ps === 'part' ? { label: 'PART PAID', kind: 'part' } : { label: 'PAYMENT DUE', kind: 'due' });
    const pay = d.showPay ? (cfg.pay || '').trim() : '';
    const notice = !q && !fullyPaid && k.balance > 0 ? `${k.ps === 'part' ? 'PART PAYMENT RECEIVED' : 'PAYMENT DUE'}: ${money(k.balance)} is pending${d.due ? ', please pay by ' + fmtDate(d.due) : ''}.${pay ? ' Please pay using the payment details below.' : ''}` : '';
    return {
      type: d.type, layout: q ? 'quote' : 'bill', title, watermark: !!d.watermark, status, notice,
      biz: { name: cfg.name, tagline: cfg.tagline, lines: lines(cfg.address), phone: cfg.phone, email: cfg.email, web: cfg.web, gstin: cfg.gstin },
      meta, toLabel: q ? 'QUOTATION FOR' : 'BILLED TO', to: { name: d.to.name.trim(), lines: toLines }, subject: (d.subject || '').trim(),
      cols, rows, totals, words: /^(₹|Rs\.)$/.test(cfg.currency) ? words(k.total) : '',
      sections: [{ h: 'NOTES', t: (d.notes || '').trim() }, { h: 'TERMS & CONDITIONS', t: (d.terms || '').trim() }, ...(q ? [{ h: 'PAYMENT DETAILS', t: pay }] : [])],
      pay: q ? '' : pay,                                                  // on a bill the payment details get their own box
      sign: { for: 'For ' + cfg.name, name: cfg.signName, title: cfg.signTitle }, stampUrl: d.showStamp !== false ? (cfg.stamp || '') : '',
      footer: [cfg.name, cfg.phone, cfg.email].filter(Boolean).join('  |  ')
    };
  }
  const bizLines = m => [...m.biz.lines, [m.biz.phone, m.biz.email].filter(Boolean).join('   '), m.biz.web, m.biz.gstin ? 'GSTIN: ' + m.biz.gstin : ''].filter(Boolean);
  const alignOf = a => (a === 'r' ? 'right' : a === 'c' ? 'center' : 'left');
  const nlbr = s => esc(s).replace(/\n/g, '<br>');
  const wmImg = m => (m.watermark ? '<img class="sh-wm" src="../../assets/img/logo-mark.svg" alt="">' : '');
  const itemsTable = (m, cls) => `<table class="sh-items ${cls}"><colgroup>${m.cols.map(c => `<col style="width:${(c.w * 100).toFixed(2)}%">`).join('')}</colgroup>
        <thead><tr>${m.cols.map(c => `<th style="text-align:${alignOf(c.align)}">${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${m.rows.length ? m.rows.map(r => `<tr>${r.cells.map((v, i) => m.cols[i].item ? `<td><b>${esc(r.name) || '&nbsp;'}</b>${r.desc ? `<em>${nlbr(r.desc)}</em>` : ''}</td>` : `<td style="text-align:${alignOf(m.cols[i].align)}" ${m.cols[i].key === 'amount' ? 'class="amt"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${m.cols.length}" class="none">No items yet</td></tr>`}</tbody></table>`;
  const signBox = m => `<div class="sh-sign"><b>${esc(m.sign.for)}</b><div class="sh-line ${m.stampUrl ? 'has' : ''}">${m.stampUrl ? `<img class="sh-stamp" src="${m.stampUrl}" alt="">` : ''}</div>${m.sign.name ? `<b>${esc(m.sign.name)}</b>` : ''}${m.sign.title ? `<span>${esc(m.sign.title)}</span>` : ''}</div>`;
  function sheetHtml(m, printing) {
    if (m.layout === 'bill') return billSheetHtml(m, printing);
    return `<div class="sh ${printing ? 'sh-print' : ''}">
      ${wmImg(m)}
      <div class="sh-head">
        <img class="sh-logo" src="../../assets/img/logo-mark-small.svg" alt="">
        <div class="sh-biz"><b>${esc(m.biz.name)}</b>${m.biz.tagline ? `<span>${esc(m.biz.tagline)}</span>` : ''}${bizLines(m).map(l => `<span>${esc(l)}</span>`).join('')}</div>
        <div class="sh-ttl"><h2>${esc(m.title)}</h2>${m.meta.filter(r => r[1]).map(([k, v]) => `<p><span>${esc(k)}</span><b>${esc(v)}</b></p>`).join('')}</div>
      </div>
      <div class="sh-rule"></div>
      <div class="sh-to"><small>${esc(m.toLabel)}</small><b>${esc(m.to.name) || '&nbsp;'}</b>${m.to.lines.map(l => `<span>${esc(l)}</span>`).join('')}</div>
      ${m.subject ? `<p class="sh-sub">Subject: ${esc(m.subject)}</p>` : ''}
      ${itemsTable(m, '')}
      <div class="sh-sum"><div class="sh-words">${m.words ? `<small>AMOUNT IN WORDS</small><b>${esc(m.words)}</b>` : ''}</div>
        <table class="sh-tot">${m.totals.map(t => `<tr class="${t.strong ? 'strong' : ''}"><td>${esc(t.label)}</td><td class="${t.neg ? 'neg' : ''}">${esc(t.value)}</td></tr>`).join('')}</table></div>
      ${m.sections.filter(s => s.t).map(s => `<div class="sh-sec"><small>${esc(s.h)}</small><p>${nlbr(s.t)}</p></div>`).join('')}
      ${signBox(m)}
      <div class="sh-foot">${esc(m.footer)}</div>
    </div>`;
  }
  function billSheetHtml(m, printing) {                                   // the bill / invoice: dark header band, boxed details, gridded items, boxed totals
    const kv = m.meta.filter(r => r[1]);
    return `<div class="sh sh-bill ${printing ? 'sh-print' : ''}">
      ${wmImg(m)}
      <div class="bl-band">
        <img class="bl-logo" src="../../assets/img/logo-mark-small.svg" alt="">
        <div class="bl-biz"><b>${esc(m.biz.name)}</b>${m.biz.tagline ? `<span>${esc(m.biz.tagline)}</span>` : ''}${bizLines(m).map(l => `<span>${esc(l)}</span>`).join('')}</div>
        <div class="bl-title"><h2>${esc(m.title)}</h2><span>No. ${esc(kv[0] ? kv[0][1] : '')}</span></div>
      </div>
      <div class="bl-info">
        <div class="bl-box"><small>${esc(m.toLabel)}</small><div><b>${esc(m.to.name) || '&nbsp;'}</b>${m.to.lines.map(l => `<span>${esc(l)}</span>`).join('')}</div></div>
        <div class="bl-box"><small>${esc(m.title)} DETAILS</small><div>${kv.map(([k, v]) => `<p class="bl-row"><span>${esc(k)}</span><b>${esc(v)}</b></p>`).join('')}<p class="bl-row"><span>Payment status</span><i class="bl-badge ${m.status.kind}">${esc(m.status.label)}</i></p></div></div>
      </div>
      ${m.subject ? `<p class="sh-sub">Subject: ${esc(m.subject)}</p>` : ''}
      ${itemsTable(m, 'bl-grid')}
      <div class="bl-sum"><div>${m.words ? `<div class="bl-card"><small>AMOUNT IN WORDS</small><b>${esc(m.words)}</b></div>` : ''}</div>
        <table class="bl-tot">${m.totals.map(t => `<tr class="${t.kind || 'sub'} ${t.tone ? 'pend-' + t.tone : ''}"><td>${esc(t.label)}</td><td class="${t.neg ? 'neg' : t.pos ? 'pos' : ''}">${esc(t.value)}</td></tr>`).join('')}</table></div>
      ${m.notice ? `<div class="bl-notice">${esc(m.notice)}</div>` : ''}
      <div class="bl-bottom"><div>${m.pay ? `<div class="bl-card"><small>PAYMENT DETAILS</small><p>${nlbr(m.pay)}</p></div>` : ''}</div>${signBox(m)}</div>
      ${m.sections.filter(s => s.t).map(s => `<div class="sh-sec"><small>${esc(s.h)}</small><p>${nlbr(s.t)}</p></div>`).join('')}
      <p class="bl-thanks">Thank you for your business.</p>
      <div class="sh-foot">${esc(m.footer)}</div>
    </div>`;
  }

  /* -------------------------------------------------------------- the app screen */
  const val = (v, def = '') => esc(v == null ? def : v);
  function itemCard(it, i, q, sd) {
    return `<div class="dk-item" data-row="${i}">
      <button type="button" class="dk-x" data-rm="${i}" aria-label="Remove item ${i + 1}" title="Remove">&times;</button>
      <label class="dk-w2">Item<input data-i="${i}" data-f="name" value="${val(it.name)}" placeholder="e.g. Cricket bat, kashmir willow" maxlength="120"></label>
      <label class="dk-w2">Details (optional)<input data-i="${i}" data-f="desc" value="${val(it.desc)}" placeholder="size, brand, colour" maxlength="160"></label>
      ${colsOf(doc).qty ? `<label>Qty<input data-i="${i}" data-f="qty" type="number" inputmode="decimal" min="0" step="any" value="${val(it.qty)}"></label>` : ''}
      <label>${sd ? 'Original price' : q ? 'Price' : 'Rate'}${colsOf(doc).qty ? ' (each)' : ''}<input data-i="${i}" data-f="price" type="number" inputmode="decimal" min="0" step="any" value="${val(it.price)}" placeholder="0.00"></label>
      ${sd ? `<label>Discount${colsOf(doc).qty ? ' (each)' : ''}<span class="dk-inl"><input data-i="${i}" data-f="disc" type="number" inputmode="decimal" min="0" step="any" value="${val(it.disc)}" placeholder="0"><select data-i="${i}" data-f="dtype" aria-label="Discount type"><option value="pct" ${it.dtype !== 'amt' ? 'selected' : ''}>%</option><option value="amt" ${it.dtype === 'amt' ? 'selected' : ''}>${esc(cfg.currency)}</option></select></span></label>` : ''}
      <div class="dk-calc" data-calc="${i}"></div></div>`;
  }
  function renderCfgBox() {                                                // the discount switch and the "columns to show" ticks
    const box = $('#dk-cfgbox'); if (!box) return;
    const q = doc.type === 'quote', da = discountOn(doc), cs = colsOf(doc);
    const list = [['sno', q ? '#' : 'S.No'], ['qty', 'Qty'], ['price', q ? 'Price' : 'Rate'], ['disc', 'Discount'], ['final', 'Price after discount'], ['amount', 'Amount']];
    box.innerHTML = `<label class="tn-check"><input type="checkbox" data-f="discount" ${da ? 'checked' : ''}> Give a discount (lets you type a discount on each item; the original price, discount and price after discount are shown only once an item really has a discount)</label>
      <span class="dk-lab">Columns to show on the ${q ? 'quotation' : 'bill'} (tick only what you want the customer to see)</span>
      <div class="dk-cols">${list.map(([k, l]) => `<label class="tn-check"><input type="checkbox" data-f="cols.${k}" ${cs[k] ? 'checked' : ''} ${(k === 'disc' || k === 'final') && !da ? 'disabled' : ''}> ${l}</label>`).join('')}</div>
      ${!cs.qty ? '<span class="tn-muted">Qty is switched off, so every item counts as 1.</span>' : ''}${!da ? '<span class="tn-muted">Discount columns need "Give a discount".</span>' : ''}`;
  }
  function renderItems() {
    const q = doc.type === 'quote', sd = showDiscount(doc);
    $('#dk-items').innerHTML = doc.items.map((it, i) => itemCard(it, i, q, sd)).join('');
    updateCalcLines();
  }
  function updateCalcLines() {
    const k = calc(doc), q = showDiscount(doc), byItem = new Map(k.rows.map(r => [r.it, r]));
    doc.items.forEach((it, i) => {
      const el = $(`[data-calc="${i}"]`); if (!el) return;
      const r = byItem.get(it);
      const uq = colsOf(doc).qty;
      el.innerHTML = r ? (uq ? (q ? `Price after discount <b>${esc(money(r.final))}</b> &times; ${esc(fmtQty(r.qty))} = <b>${esc(money(r.amount))}</b>` : `${esc(fmtQty(r.qty))} &times; ${esc(money(r.price))} = <b>${esc(money(r.amount))}</b>`) : (q ? `Price after discount <b>${esc(money(r.final))}</b>` : `Amount <b>${esc(money(r.amount))}</b>`)) : '<span class="tn-muted">Fill in the item and price</span>';
    });
    const pn = $('#dk-paynote'); if (pn) pn.innerHTML = `Grand total <b>${esc(money(k.total))}</b> &middot; Paid <b>${esc(money(k.paid))}</b> &middot; Pending <b>${esc(money(k.balance))}</b>`;
    const sum = $('#dk-sum'); if (sum) sum.innerHTML = `${k.rows.length} item${k.rows.length === 1 ? '' : 's'}${q && k.discount > 0 ? ` &middot; discount ${esc(money(k.discount))}` : ''} &middot; <b>Grand total ${esc(money(k.total))}</b>`;
  }
  let raf = 0, saveT = 0;
  function update() {
    updateCalcLines();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { $('#dk-sheet').innerHTML = sheetHtml(buildModel(doc), false); fit(); });
    clearTimeout(saveT); saveT = setTimeout(() => { doc.updated = Date.now(); store.set(K.draft, doc); }, 350);
  }
  function fit() {
    const wrap = $('#dk-sheetwrap'), sheet = $('#dk-sheet'); if (!wrap || !sheet) return;
    const s = Math.min(1, (wrap.clientWidth - 2) / 794); sheet.style.transform = `scale(${s})`; wrap.style.height = Math.ceil(sheet.offsetHeight * s) + 2 + 'px';
  }
  function app() {
    normDoc(doc);
    const q = doc.type === 'quote';
    root.innerHTML = `<div class="dk">
      <header class="dk-top"><a class="dk-brand" href="#" onclick="return false"><img src="../../assets/img/logo-mark-small.svg" alt="" width="30" height="39"><span>Sports Maven <em>desk</em></span></a>
        <div class="dk-topbtns"><button class="btn btn-ghost btn-sm" data-a="docs">My documents</button><button class="btn btn-ghost btn-sm" data-a="settings">Settings</button><button class="btn btn-ghost btn-sm" data-a="lock">Lock</button></div></header>
      <div class="dk-tabs" role="tablist"><button data-tab="edit" class="on">Edit</button><button data-tab="view">Preview</button></div>
      <div class="dk-main" data-show="edit">
        <section class="dk-form" id="dk-form">
          <div class="dk-seg" role="group" aria-label="Document type"><button type="button" data-type="quote" class="${q ? 'on' : ''}">Quotation</button><button type="button" data-type="bill" class="${q ? '' : 'on'}">Bill</button></div>
          <div class="dk-card"><h3>Details</h3><div class="dk-grid">
            <label>${q ? 'Quotation' : 'Bill'} number<input data-f="no" value="${val(doc.no)}" maxlength="30"></label>
            <label>Date<input type="date" data-f="date" value="${val(doc.date)}"></label>
            ${q ? `<label>Valid until<input type="date" data-f="valid" value="${val(doc.valid)}"></label>` : `<label>Payment due by (optional)<input type="date" data-f="due" value="${val(doc.due)}"></label>`}
            <label>Reference (optional)<input data-f="ref" value="${val(doc.ref)}" placeholder="${q ? 'enquiry or PO number' : 'quotation or order number'}" maxlength="40"></label>
            <label class="dk-full">Subject (optional)<input data-f="subject" value="${val(doc.subject)}" placeholder="e.g. Cricket kit for annual sports day" maxlength="140"></label>
            ${q ? '' : `<div class="dk-full dk-paybox"><span class="dk-lab">Payment status (shown on the bill)</span>
              <div class="dk-seg dk-paystat" role="group" aria-label="Payment status">${[['due', 'Due'], ['part', 'Part paid'], ['paid', 'Paid']].map(([v, l]) => `<button type="button" data-pay="${v}" class="${payState(doc) === v ? 'on ' + v : ''}">${l}</button>`).join('')}</div>
              <label id="dk-paidwrap" class="dk-paid" ${payState(doc) === 'part' ? '' : 'hidden'}>Amount paid so far<input data-f="paid" type="number" inputmode="decimal" min="0" step="any" value="${val(doc.paid)}" placeholder="0.00"></label>
              <span class="dk-paynote" id="dk-paynote"></span>
              <label class="dk-full">Payment method<select data-f="payMethod">${[['', 'Not specified'], ['upi', 'UPI'], ['cash', 'Cash'], ['cheque', 'Cheque'], ['bank', 'Bank Transfer'], ['other', 'Other (type your own)']].map(([v, l]) => `<option value="${v}" ${(doc.payMethod || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
              <label id="dk-othwrap" ${doc.payMethod === 'other' ? '' : 'hidden'}>Name of the payment method<input data-f="payOther" value="${val(doc.payOther)}" placeholder="e.g. Card, Net banking, Credit" maxlength="40"></label>
              <label id="dk-refwrap" ${doc.payMethod ? '' : 'hidden'}>Payment reference (optional)<input data-f="payRef" value="${val(doc.payRef)}" placeholder="UPI ref no., cheque number, transaction ID" maxlength="60"></label></div>`}</div></div>
          <div class="dk-card"><h3>${q ? 'Quotation for' : 'Bill to'}</h3><div class="dk-grid">
            <label class="dk-full">Name<input data-f="to.name" value="${val(doc.to.name)}" placeholder="Person, school or organisation" maxlength="120"></label>
            <label class="dk-full">Address<textarea data-f="to.addr" rows="2" maxlength="300">${val(doc.to.addr)}</textarea></label>
            <label>Phone<input data-f="to.phone" value="${val(doc.to.phone)}" maxlength="40"></label>
            <label>Email<input data-f="to.email" value="${val(doc.to.email)}" maxlength="80"></label>
            <label>GSTIN (optional)<input data-f="to.gstin" value="${val(doc.to.gstin)}" maxlength="30"></label></div></div>
          <div class="dk-card"><h3>Items</h3><div id="dk-cfgbox" class="dk-cfgbox"></div><div id="dk-items"></div>
            <div class="dk-additem"><button type="button" class="btn btn-ghost btn-sm" data-a="add">+ Add item</button><span class="dk-sum" id="dk-sum"></span></div></div>
          <div class="dk-card"><h3>Totals and notes</h3><div class="dk-grid">
            <label class="dk-full">Discount on the total (optional, leave empty for none)<span class="dk-inl"><input data-f="tdisc" type="number" inputmode="decimal" min="0" step="any" value="${val(doc.tdisc)}" placeholder="0"><select data-f="tdtype" aria-label="Discount on total type"><option value="pct" ${doc.tdtype !== 'amt' ? 'selected' : ''}>%</option><option value="amt" ${doc.tdtype === 'amt' ? 'selected' : ''}>${esc(cfg.currency)}</option></select></span></label>
            <label>${esc(cfg.taxLabel || 'Tax')} % (0 for none)<input data-f="tax" type="number" inputmode="decimal" min="0" step="any" value="${val(doc.tax)}"></label>
            <label class="tn-check dk-full"><input type="checkbox" data-f="split" ${doc.split ? 'checked' : ''}> Show the tax as CGST + SGST (half each)</label>
            <label class="dk-full">Notes (optional)<textarea data-f="notes" rows="2" maxlength="600">${val(doc.notes)}</textarea></label>
            <label class="dk-full">Terms and conditions<textarea data-f="terms" rows="4" maxlength="1200">${val(doc.terms)}</textarea></label>
            <label class="tn-check"><input type="checkbox" data-f="showPay" ${doc.showPay ? 'checked' : ''}> Show payment details (from Settings)</label>
            <label class="tn-check"><input type="checkbox" data-f="watermark" ${doc.watermark ? 'checked' : ''}> Logo watermark</label>
            ${cfg.stamp ? `<label class="tn-check"><input type="checkbox" data-f="showStamp" ${doc.showStamp !== false ? 'checked' : ''}> Show the signature / stamp picture</label>` : ''}</div></div>
        </section>
        <section class="dk-view">
          <div class="dk-actions"><button class="btn btn-primary btn-sm" data-a="pdf">Download PDF</button><button class="btn btn-primary btn-sm" data-a="docx">Download Word</button><button class="btn btn-ghost btn-sm" data-a="print">Print</button><button class="btn btn-ghost btn-sm" data-a="save">Save</button>
            ${q ? '<button class="btn btn-ghost btn-sm" data-a="tobill">Make a bill from this</button>' : ''}<button class="btn btn-ghost btn-sm" data-a="new">New</button></div>
          <p class="dk-status" id="dk-status" role="status" aria-live="polite"></p>
          <div class="dk-sheetwrap" id="dk-sheetwrap"><div class="sheetbox" id="dk-sheet"></div></div>
        </section></div></div>`;
    renderCfgBox(); renderItems(); update();
  }

  /* ----------------------------------------------------------------- modals */
  function modal(html, wide) {
    const el = document.createElement('div'); el.className = 'tn-modal'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="tn-modal-box ${wide ? 'dk-wide' : ''}">${html}</div>`;
    const close = () => { document.removeEventListener('keydown', onKey); el.remove(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    el.addEventListener('mousedown', e => { if (e.target === el) close(); });
    document.addEventListener('keydown', onKey); document.body.appendChild(el);
    return { el, close };
  }
  function settingsModal() {
    const fld = (k, label, o = {}) => `<label class="${o.full ? 'dk-full' : ''}">${label}${o.area ? `<textarea data-s="${k}" rows="${o.area}">${val(cfg[k])}</textarea>` : `<input data-s="${k}" value="${val(cfg[k])}" ${o.type ? `type="${o.type}" step="any" min="0"` : ''}>`}</label>`;
    const m = modal(`<h3>Settings</h3><p class="tn-muted">These details appear on every quotation and bill. They are saved in this browser only.</p>
      <div class="dk-grid">${fld('name', 'Business name')}${fld('tagline', 'Tagline (optional)')}${fld('address', 'Address (optional)', { area: 2, full: true })}${fld('phone', 'Phone')}${fld('email', 'Email')}${fld('web', 'Website (optional)')}${fld('gstin', 'Your GSTIN (optional)')}
      <label class="tn-check dk-full"><input type="checkbox" data-s="discount" ${cfg.discount !== false ? 'checked' : ''}> Show the discount columns on new quotations</label>
      <label>Title on bills<select data-s="billTitle">${['INVOICE', 'TAX INVOICE', 'BILL', 'CASH MEMO'].map(t => `<option ${cfg.billTitle === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Currency<select data-s="currency">${['₹', 'Rs.', '$'].map(c => `<option ${cfg.currency === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>${fld('taxLabel', 'Tax name (for example GST)')}${fld('tax', 'Usual tax % (0 for none)', { type: 'number' })}${fld('validDays', 'Quotation valid for (days)', { type: 'number' })}
      ${fld('pay', 'Payment details (bank, UPI) - shown when ticked', { area: 3, full: true })}${fld('signName', 'Signatory name (optional)')}${fld('signTitle', 'Signatory title')}
      ${fld('qTerms', 'Usual quotation terms', { area: 4, full: true })}${fld('bTerms', 'Usual bill terms', { area: 4, full: true })}</div>
      <div class="dk-stampbox"><span class="dk-lab">Signature or stamp picture (optional): shown above the signature line</span><div class="dk-stampprev" id="dk-stampprev"></div>
        <div class="dk-backup"><button class="btn btn-ghost btn-sm" data-m="stampbtn">Choose picture</button><button class="btn btn-ghost btn-sm" data-m="stampdel">Remove picture</button><input type="file" id="dk-stampfile" accept="image/*" hidden></div>
        <p class="tn-muted">A PNG with a transparent background looks best: your signature, your round stamp, or both in one picture. It is shrunk and saved only in this browser. Each document has a tick to show or hide it.</p></div>
      <p class="tn-muted">The usual terms and tax % are used for new documents. Existing ones keep what they have.</p>
      <div class="dk-backup"><button class="btn btn-ghost btn-sm" data-m="backup">Download backup</button><button class="btn btn-ghost btn-sm" data-m="restore">Restore from file</button><input type="file" id="dk-file" accept=".json,application/json" hidden></div>
      <div class="tn-modal-btns"><button class="btn btn-ghost" data-m="cancel">Cancel</button><button class="btn btn-primary" data-m="save">Save settings</button></div>`, true);
    m.el.addEventListener('click', e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'cancel') return m.close();
      if (b.dataset.m === 'backup') return backup();
      if (b.dataset.m === 'restore') return $('#dk-file', m.el).click();
      if (b.dataset.m === 'stampbtn') return $('#dk-stampfile', m.el).click();
      if (b.dataset.m === 'stampdel') { stampDraft = ''; return showStamp(); }
      cfg.stamp = stampDraft;
      $$('[data-s]', m.el).forEach(i => { const k = i.dataset.s; cfg[k] = i.type === 'checkbox' ? i.checked : (k === 'tax' || k === 'validDays') ? (+i.value || 0) : i.value.trim(); });
      saveCfg(); m.close(); toast('Settings saved'); app();
    });
    $('#dk-file', m.el).addEventListener('change', e => { restore(e.target.files[0], m); e.target.value = ''; });
    let stampDraft = cfg.stamp || '';                                      // only kept when you press Save settings
    const showStamp = () => { $('#dk-stampprev', m.el).innerHTML = stampDraft ? `<img src="${stampDraft}" alt="Signature or stamp">` : '<span class="tn-muted">No picture yet</span>'; };
    showStamp();
    $('#dk-stampfile', m.el).addEventListener('change', async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      try { stampDraft = await readStamp(file); showStamp(); } catch (er) { toast(er.message || 'Could not use that picture', 6000); }
    });
  }
  async function readStamp(file) {                                         // a picture file -> a small PNG (or JPEG if it is a big photo) as text
    if (!/^image\//.test(file.type) || /svg/.test(file.type)) throw new Error('Please choose a PNG or JPG picture.');
    if (file.size > 8e6) throw new Error('That picture is too big (over 8 MB).');
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read that file.')); r.readAsDataURL(file); });
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not a picture this browser can open.')); i.src = url; });
    const k = Math.min(1, 420 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
    let out = c.toDataURL('image/png');
    if (out.length > 260000) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); out = c.toDataURL('image/jpeg', 0.85); }      // a big photo: JPEG keeps it small
    return out;
  }
  function docsModal() {
    const list = docs().sort((a, b) => b.updated - a.updated);
    const m = modal(`<h3>My documents</h3><p class="tn-muted">Saved in this browser. Press Save on a document to keep it here.</p>
      <div class="dk-list">${list.length ? list.map(d => { const k = calc(d); return `<div class="dk-doc"><span><b>${esc(d.no)}</b> <i class="dk-pill">${d.type === 'quote' ? 'Quotation' : 'Bill'}</i><small>${esc(d.to.name || 'No name')} &middot; ${esc(fmtDate(d.date))} &middot; ${esc(money(k.total))}${d.type === 'bill' ? ` &middot; pending ${esc(money(k.balance))}` : ''}</small></span>
        <span class="dk-docbtns"><button class="btn btn-ghost btn-sm" data-open="${d.id}">Open</button><button class="btn btn-ghost btn-sm" data-copy="${d.id}">Copy</button><button class="btn btn-ghost btn-sm tn-danger" data-del="${d.id}">Delete</button></span></div>`; }).join('') : '<p class="tn-muted">Nothing saved yet.</p>'}</div>
      <div class="tn-modal-btns"><button class="btn btn-ghost" data-m="close">Close</button></div>`, true);
    m.el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.m === 'close') return m.close();
      const id = b.dataset.open || b.dataset.copy || b.dataset.del; if (!id) return;
      const d = docs().find(x => x.id === id); if (!d) return;
      if (b.dataset.open) { autosaveCurrent(); doc = JSON.parse(JSON.stringify(d)); store.set(K.draft, doc); m.close(); app(); }
      else if (b.dataset.copy) { autosaveCurrent(); doc = { ...JSON.parse(JSON.stringify(d)), id: uid(), no: nextNo(d.type), date: today(), updated: Date.now() }; store.set(K.draft, doc); m.close(); app(); toast('Copied as a new document'); }
      else if (confirm(`Delete ${d.no}? This cannot be undone.`)) { store.set(K.docs, docs().filter(x => x.id !== id)); m.close(); docsModal(); }
    });
  }

  /* --------------------------------------------------------- save, backup, files */
  function commitNumber(d) {
    const mm = String(d.no).match(/^(.*?)(\d+)$/);
    if (mm && (mm[1] === PREFIX[d.type] || mm[1] === OLD_PREFIX[d.type]) && +mm[2] > (cfg.counters[d.type] || 0)) { cfg.counters[d.type] = +mm[2]; saveCfg(); }
  }
  function saveDoc(quiet) {
    doc.updated = Date.now(); const list = docs(), i = list.findIndex(x => x.id === doc.id);
    if (i >= 0) list[i] = JSON.parse(JSON.stringify(doc)); else list.push(JSON.parse(JSON.stringify(doc)));
    const ok = store.set(K.docs, list); store.set(K.draft, doc); commitNumber(doc);
    if (!quiet) toast(ok ? 'Saved in this browser' : 'This browser has no room left. Download a backup, then delete old documents.');
    return ok;
  }
  const autosaveCurrent = () => { if (!isBlank(doc)) saveDoc(true); };
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); }
  function backup() {
    download(new Blob([JSON.stringify({ app: 'sports-maven-desk', version: 1, saved: new Date().toISOString(), cfg, docs: docs() })], { type: 'application/json' }), `sports-maven-desk-backup-${today()}.json`);
    toast('Backup saved. Keep it private.');
  }
  async function restore(file, m) {
    if (!file) return; if (file.size > 20e6) return toast('That file is too big to be a backup');
    let b; try { b = JSON.parse(await file.text()); } catch { b = null; }
    if (!b || b.app !== 'sports-maven-desk' || !Array.isArray(b.docs)) return toast('That file is not a Sports Maven desk backup');
    if (!confirm(`Restore ${b.docs.length} document${b.docs.length === 1 ? '' : 's'} and the settings from this file? Newer documents here are kept.`)) return;
    const have = new Map(docs().map(d => [d.id, d]));
    for (const d of b.docs) if (d && d.id && d.items && d.to && (!have.has(d.id) || (have.get(d.id).updated || 0) < (d.updated || 0))) have.set(d.id, d);
    store.set(K.docs, [...have.values()]);
    if (b.cfg) { cfg = { ...DEF, ...b.cfg }; cfg.counters = { ...DEF.counters, ...(b.cfg.counters || {}) }; saveCfg(); }
    if (m) m.close(); toast('Restored'); app();
  }

  /* ------------------------------------------------------------------- exports */
  let imgs = null;
  async function assets() {
    if (imgs) return imgs;
    const L = window.DESK_LOGO; if (!L) throw new Error('the logo data is missing (assets/js/desk-logo.js)');
    // the logo comes from desk-logo.js (not fetched), so this also works when the page is opened straight from a folder
    const load = svg => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('the logo picture could not be loaded')); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const small = await load(L.small), full = await load(L.full);     // small = the header logo, full = the big faded watermark
    const make = (w, o) => { const h = Math.round(w * 339 / 262), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, w, h); } x.globalAlpha = o.alpha; x.drawImage(o.img, 0, 0, w, h); return c; };
    const jpg = c => Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]), ch => ch.charCodeAt(0));
    const png = c => new Promise(res => c.toBlob(async b => res(new Uint8Array(await b.arrayBuffer())), 'image/png'));
    const lb = make(320, { img: small, bg: '#1d0a2c', alpha: 1 }), l1 = make(320, { img: small, bg: '#ffffff', alpha: 1 }), l2 = make(320, { img: small, alpha: 1 }), w1 = make(640, { img: full, bg: '#ffffff', alpha: 0.07 }), w2 = make(640, { img: full, alpha: 0.075 });
    imgs = { logo: { jpg: jpg(l1), png: await png(l2), w: l1.width, h: l1.height }, logoBand: { jpg: jpg(lb), w: lb.width, h: lb.height }, wm: { jpg: jpg(w1), png: await png(w2), w: w1.width, h: w1.height } };
    return imgs;
  }
  const fileBase = () => `${slug(doc.no) || 'document'}${doc.to.name.trim() ? '-' + slug(doc.to.name).slice(0, 30) : ''}`;
  function hasItems() { if (!calc(doc).rows.length) { toast('Add at least one item with a price first.'); return false; } return true; }
  function printNow() {
    $('#print-root').innerHTML = sheetHtml(buildModel(doc), true);
    const imgsIn = $$('#print-root img'); Promise.all(imgsIn.map(i => (i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })))).then(() => setTimeout(() => window.print(), 60));
  }
  async function stampAsset() {
    if (doc.showStamp === false || !cfg.stamp) return null;
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('the signature picture could not be loaded')); i.src = cfg.stamp; });
    const w = im.naturalWidth, h = im.naturalHeight, a = document.createElement('canvas'), b = document.createElement('canvas');
    a.width = b.width = w; a.height = b.height = h;
    const ax = a.getContext('2d'); ax.fillStyle = '#fff'; ax.fillRect(0, 0, w, h); ax.drawImage(im, 0, 0);
    b.getContext('2d').drawImage(im, 0, 0);
    const png = await new Promise(res => b.toBlob(async bl => res(new Uint8Array(await bl.arrayBuffer())), 'image/png'));
    return { jpg: Uint8Array.from(atob(a.toDataURL('image/jpeg', 0.92).split(',')[1]), ch => ch.charCodeAt(0)), png, w, h };
  }
  async function exportAs(kind) {
    if (!hasItems()) return;
    const m = buildModel(doc);
    try {
      if (kind === 'pdf' && !EX.canPdf(m)) { toast('Your text has letters the direct PDF cannot draw (for example Hindi or Marathi). Opening Print: choose "Save as PDF".'); return setTimeout(printNow, 900); }
      const A = { ...(await assets()), stamp: await stampAsset() };
      const bytes = kind === 'pdf' ? EX.pdf(m, A) : EX.docx(m, A);
      const name = `${fileBase()}.${kind}`;
      download(new Blob([bytes], { type: kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), name);
      saveDoc(true); status(`${kind === 'pdf' ? 'PDF' : 'Word file'} made: ${name} (check your Downloads folder).`); toast(kind === 'pdf' ? 'PDF saved' : 'Word file saved');
    } catch (e) { console.error(e); status(`Could not make the ${kind === 'pdf' ? 'PDF' : 'Word file'}: ${e.message || e}. You can still press Print and choose "Save as PDF".`, true); }
  }
  function toBill() {
    if (!hasItems()) return;
    autosaveCurrent();
    const items = doc.items.filter(it => it.name.trim() || +it.price).map(it => ({ ...it }));       // same prices, quantities and discounts
    doc = { ...newDoc('bill'), to: JSON.parse(JSON.stringify(doc.to)), items: items.length ? items : [blankItem()], discount: discountOn(doc), cols: { ...colsOf(doc) }, tdisc: doc.tdisc, tdtype: doc.tdtype, ref: doc.no, subject: doc.subject, tax: doc.tax, split: doc.split, notes: doc.notes, watermark: doc.watermark, showPay: doc.showPay };
    store.set(K.draft, doc); app(); toast('Bill ready. Prices, discounts and columns are carried over.');
  }

  /* -------------------------------------------------------------------- events */
  function bind() {
    root.addEventListener('input', e => {
      const t = e.target, f = t.dataset.f; if (!f) return;
      const v = t.type === 'checkbox' ? t.checked : t.value;
      if (t.dataset.i != null) doc.items[+t.dataset.i][f] = v;
      else { const p = f.split('.'); if (p.length === 2) doc[p[0]][p[1]] = v; else doc[f] = v; }
      if (f === 'discount' || f.startsWith('cols.')) { renderCfgBox(); renderItems(); }
      if (f === 'payMethod') { const o = $('#dk-othwrap'), r = $('#dk-refwrap'); if (o) o.hidden = v !== 'other'; if (r) r.hidden = !v; }
      update();
    });
    root.addEventListener('change', e => { if (e.target.dataset.f === 'dtype') update(); });
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.type && b.dataset.type !== doc.type) {
        const old = doc.type, nw = b.dataset.type;
        if (String(doc.no).startsWith(PREFIX[old]) || (OLD_PREFIX[old] && String(doc.no).startsWith(OLD_PREFIX[old]))) doc.no = nextNo(nw);      // the number follows the type (a number you typed yourself is kept)
        if (doc.terms === termsFor(old)) doc.terms = termsFor(nw);
        doc.type = nw;
        if (!doc.items.some(i => +i.disc > 0) && !(+doc.tdisc > 0)) doc.discount = nw === 'quote' ? cfg.discount !== false : false;      // no discount typed yet: use the usual default for this type
        store.set(K.draft, doc); return app();
      }
      if (b.dataset.pay) {
        doc.payStatus = b.dataset.pay; if (b.dataset.pay !== 'part') doc.paid = '';
        $$('.dk-paystat button').forEach(x => { x.className = x === b ? 'on ' + x.dataset.pay : ''; });
        const w = $('#dk-paidwrap'); if (w) { w.hidden = b.dataset.pay !== 'part'; const i = $('input', w); if (i) { i.value = ''; if (!w.hidden) i.focus(); } }
        return update();
      }
      if (b.dataset.tab) { $$('.dk-tabs button').forEach(x => x.classList.toggle('on', x === b)); $('.dk-main').dataset.show = b.dataset.tab; setTimeout(fit, 30); return; }
      if (b.dataset.rm != null) { doc.items.splice(+b.dataset.rm, 1); if (!doc.items.length) doc.items.push(blankItem()); renderItems(); return update(); }
      const a = b.dataset.a; if (!a) return;
      if (a === 'add') { doc.items.push(blankItem()); renderItems(); update(); const last = $$('.dk-item').pop(); if (last) $('input', last).focus(); }
      else if (a === 'pdf' || a === 'docx') exportAs(a);
      else if (a === 'print') { if (hasItems()) printNow(); }
      else if (a === 'save') saveDoc();
      else if (a === 'new') { autosaveCurrent(); doc = newDoc(doc.type); store.set(K.draft, doc); app(); toast('New document'); }
      else if (a === 'tobill') toBill();
      else if (a === 'docs') docsModal();
      else if (a === 'settings') settingsModal();
      else if (a === 'lock') { try { sessionStorage.removeItem(K.ok); } catch { /* ignore */ } gate(); }
    });
    window.addEventListener('resize', fit);
  }

  let bound = false;
  function start() { if (!bound) { bind(); bound = true; } app(); }
  let unlocked = false; try { unlocked = sessionStorage.getItem(K.ok) === D.hash && !!D.hash; } catch { /* private mode */ }
  if (unlocked) start(); else gate();
})();
