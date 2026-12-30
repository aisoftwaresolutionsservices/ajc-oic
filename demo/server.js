/* AJC demo server: answers the office app and the Customers app inside the page, with made-up sample data.
   Nothing here talks to Google. Same answers as Office.gs, so what you click is what the real app does. */
(function () {
  'use strict';
  function r2(n) { return Math.round(n * 100) / 100; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function day(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function stamp(d) { return day(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function ago(days, h, m) { var d = new Date(); d.setDate(d.getDate() - days); d.setHours(h || 10, m || 0, 0, 0); return d; }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function fail(code, msg) { return { ok: false, error: code, message: msg || code }; }

  // Products: the price list copied into Auwal's sheet. Stock figures are sample figures.
  var ITEMS = [
    ['ITEM-FD32DF48', 'MTN 100', 'MTN', 96.6, 97.5, 97, 97.5, 2000, 1], ['ITEM-FD32DF50', 'MTN 200', 'MTN', 193.2, 195, 195, 195, 2000, 2],
    ['ITEM-FD32DF51', 'MTN 500', 'MTN', 483, 487.5, 487.5, 487.5, 2000, 3], ['ITEM-FD32DF52', 'MTN 1000', 'MTN', 974, 975, 975, 975, 2000, 4],
    ['ITEM-FD32DF49', 'Airtel 100', 'AIRTEL', 96, 97, 96.5, 96, 1000, 6], ['ITEM-FD32DF53', 'Airtel 200', 'AIRTEL', 192, 194, 194, 194, 500, 7],
    ['ITEM-FD32DF54', 'Airtel 500', 'AIRTEL', 480, 485, 485, 485, 500, 8], ['ITEM-FD32DF55', 'Airtel 1000', 'AIRTEL', 960, 970, 970, 970, 50, 9],
    ['ITEM-FD32DF56', 'Glo 100', 'GLO', 96.5, 97.5, 97, 97.5, 200, 10], ['ITEM-FD32DF57', 'Glo 200', 'GLO', 193, 195, 195, 195, 200, 11],
    ['ITEM-FD32DF60', 'Glo 500', 'GLO', 482.5, 487.5, 487.5, 487.5, 100, 12], ['ITEM-FD32DF61', 'Glo 1000', 'GLO', 965, 975, 975, 975, 200, 13],
    ['ITEM-FD32DF59', 'T2 100', '9MOBILE', 94, 97, 96.5, 97, 200, 14], ['ITEM-FD32DF62', 'T2 200', '9MOBILE', 188, 194, 194, 194, 100, 15],
    ['ITEM-FD32DF58', 'T2 500', '9MOBILE', 470, 485, 485, 485, 200, 16]
  ].map(function (a) { return { code: a[0], name: a[1], category: a[2], unit: 'Piece', cost: a[3], price: a[4], d50: a[5], dN1: a[6], reorder: a[7], sort: a[8], active: 'Yes', stock: 0, avg: a[3], inInventory: true }; });
  var OPEN = { 'ITEM-FD32DF48': 9000, 'ITEM-FD32DF50': 7000, 'ITEM-FD32DF51': 5200, 'ITEM-FD32DF52': 3600, 'ITEM-FD32DF49': 4000, 'ITEM-FD32DF53': 2500,
               'ITEM-FD32DF54': 1600, 'ITEM-FD32DF55': 60, 'ITEM-FD32DF56': 1500, 'ITEM-FD32DF57': 900, 'ITEM-FD32DF60': 400, 'ITEM-FD32DF61': 300,
               'ITEM-FD32DF59': 700, 'ITEM-FD32DF62': 380, 'ITEM-FD32DF58': 260 };
  var CUSTOMERS = [
    { id: '230180', name: 'General Sales', gsm: '', address: '', gender: '', contact: '' },
    { id: '230301', name: 'Bala Garba Store', gsm: '08000000101', address: 'Kofar Ruwa, Kano', gender: 'Male', contact: '' },
    { id: '230302', name: 'Musa Ibrahim', gsm: '08000000102', address: 'Sabon Gari, Kano', gender: 'Male', contact: '' },
    { id: '230303', name: 'Halima Sani Ventures', gsm: '08000000103', address: 'Gyadi-Gyadi, Kano', gender: 'Female', contact: '' },
    { id: '230304', name: 'Usman Yakubu Phones', gsm: '08000000104', address: 'Farm Centre, Kano', gender: 'Male', contact: '' },
    { id: '230305', name: 'Fatima Aliyu', gsm: '08000000105', address: 'Tarauni, Kano', gender: 'Female', contact: '' }
  ];
  var STAFF = [
    { staffId: '0', idn: 'STAFF/000', name: 'Imam Lawal Abubakar', role: 'Super Admin', gsm: '08000000009', address: 'Kano', pin: '9999' },
    { staffId: '1', idn: 'STAFF/001', name: 'Auwal Jogana', role: 'CEO', gsm: '08000000001', address: 'Kano', pin: '1111' },
    { staffId: '2', idn: 'STAFF/002', name: 'Rep Musa', role: 'Sales Reps', gsm: '08000000002', address: 'Kano', pin: '2222' },
    { staffId: '3', idn: 'STAFF/003', name: 'Rep Aisha', role: 'Sales Reps', gsm: '08000000003', address: 'Kano', pin: '3333' }
  ];
  var SUPPLIERS = [{ id: 'SUP1', name: 'MTN trade partner (sample)', gsm: '', address: '' }, { id: 'SUP2', name: 'Airtel distributor (sample)', gsm: '', address: '' }];
  var ORDERS = [], PAYS = [], SIN = [], EXP = [], STOCKOUT = [], REQS = [], ACCESS = [{ id: '230301', name: 'Bala Garba Store', pin: '123456', status: 'Active', last: '' }];
  var TOKENS = {}, CTOKENS = {};

  function item(c) { return ITEMS.filter(function (i) { return i.code === c; })[0]; }
  function line(code, qty, mode) { var i = item(code), p = mode === 'discount50k' ? i.d50 : mode === 'discountN1' ? i.dN1 : i.price; return { code: code, name: i.name, category: i.category, priceMode: mode || 'normal', listPrice: i.price, price: p, qty: qty, lineTotal: r2(p * qty) }; }
  function addOrder(t, rep, cust, lines, approval) {
    var c = CUSTOMERS.filter(function (x) { return x.name === cust; })[0] || {};
    var total = 0, disc = 0; lines.forEach(function (l) { total += l.lineTotal; disc += (l.listPrice - l.price) * l.qty; });
    var o = { orderId: 'ORD-Ddemo01-' + t.getTime() + '-' + uid().slice(0, 5), dateTime: t.toISOString(), serverTime: stamp(t), day: day(t), rep: rep, customer: cust, gsm: c.gsm || '',
              total: r2(total), paid: 0, balance: r2(total), discount: r2(disc), items: lines, approval: 'Awaiting approval', approvedAt: '', status: 'Active', payStatus: 'Unpaid', reason: '' };
    ORDERS.push(o); if (approval === 'Approved') approve(o, 'Auwal Jogana', t); return o;
  }
  function pay(o, t, method, amount, rep, ref) {
    PAYS.push({ paymentId: 'PAY-Ddemo01-' + t.getTime() + '-' + uid().slice(0, 5), orderId: o.orderId, dateTime: t.toISOString(), serverTime: stamp(t), day: day(t), rep: rep || o.rep, customer: o.customer, method: method, amount: amount, reference: ref || '', type: 'Payment', reason: '' });
    o.paid = r2(o.paid + amount); o.balance = r2(o.total - o.paid); o.payStatus = o.balance < -0.005 ? 'Overpaid' : o.balance <= 0.005 ? 'Paid' : 'Partial';
  }
  function approve(o, who, t) {
    t = t || new Date();
    var need = {}; o.items.forEach(function (l) { need[l.code] = (need[l.code] || 0) + l.qty; });
    for (var c in need) { var it = item(c); if (it.stock < need[c]) return fail('INSUFFICIENT_STOCK', 'Only ' + it.stock + ' of ' + c + ' in stock. The order needs ' + need[c] + '.'); }
    var cost = 0;
    o.items.forEach(function (l) { var it = item(l.code); it.stock -= l.qty; cost += l.qty * it.avg; });
    o.approval = 'Approved'; o.approvedAt = stamp(t);
    STOCKOUT.push({ id: uid(), day: day(t), time: stamp(t), customer: o.customer, type: 'INVOICE', amount: o.total, received: o.paid, level: o.paid >= o.total - 0.005 ? 'Full Payment' : o.paid > 0 ? 'Part Payment' : 'Credit', mode: '', note: 'OIC sale', orderId: o.orderId, lines: o.items.map(function (l) { return { code: l.code, qty: l.qty, amount: l.lineTotal, cost: r2(l.qty * item(l.code).avg) }; }) });
    return { ok: true, orderId: o.orderId, approvalStatus: 'Approved' };
  }
  function stockIn(t, sup, pay, lines, who) {
    var total = 0;
    lines.forEach(function (l) { var it = item(l.code); var oldV = it.stock * it.avg; it.stock += l.qty; it.avg = it.stock ? r2((oldV + l.qty * l.cost) / it.stock * 10000) / 10000 : l.cost; it.cost = l.cost; total += l.qty * l.cost; });
    SIN.push({ id: 'SIN-Wdemo-' + t.getTime() + '-' + uid().slice(0, 5), day: day(t), time: stamp(t), user: who, invoiceNo: '', supplier: sup, total: r2(total), status: pay === 'Credit' ? 'Owed to supplier' : pay === 'Opening' ? 'Opening stock' : 'Paid (' + pay + ')', lines: lines.map(function (l) { return { code: l.code, qty: l.qty, cost: l.cost, total: r2(l.qty * l.cost) }; }) });
  }
  // ---- sample history ----
  stockIn(ago(9, 8), 'Opening stock', 'Opening', Object.keys(OPEN).map(function (c) { return { code: c, qty: OPEN[c], cost: item(c).cost }; }), 'Auwal Jogana');
  var o1 = addOrder(ago(6, 10, 15), 'Rep Musa', 'Musa Ibrahim', [line('ITEM-FD32DF52', 200), line('ITEM-FD32DF51', 100, 'discount50k')], 'Approved'); pay(o1, ago(6, 10, 20), 'Transfer', o1.total, 'Rep Musa', 'TRF-56120');
  var o2 = addOrder(ago(4, 11, 40), 'Rep Aisha', 'Halima Sani Ventures', [line('ITEM-FD32DF54', 150), line('ITEM-FD32DF53', 300)], 'Approved'); pay(o2, ago(4, 11, 45), 'Cash', 50000, 'Rep Aisha');
  var o3 = addOrder(ago(3, 15, 5), 'Rep Musa', 'Usman Yakubu Phones', [line('ITEM-FD32DF48', 1500), line('ITEM-FD32DF50', 800)], 'Approved');
  stockIn(ago(2, 9), 'MTN trade partner (sample)', 'Transfer', [{ code: 'ITEM-FD32DF52', qty: 1000, cost: 974 }, { code: 'ITEM-FD32DF51', qty: 600, cost: 483 }], 'Auwal Jogana');
  var o4 = addOrder(ago(1, 13, 30), 'Rep Aisha', 'Bala Garba Store', [line('ITEM-FD32DF52', 300, 'discountN1')], 'Approved'); pay(o4, ago(1, 13, 35), 'POS', 150000, 'Rep Aisha', 'POS-0091');
  var o5 = addOrder(ago(0, 9, 10), 'Rep Musa', 'Fatima Aliyu', [line('ITEM-FD32DF56', 200), line('ITEM-FD32DF49', 300)], 'Approved'); pay(o5, ago(0, 9, 12), 'Cash', o5.total, 'Rep Musa');
  addOrder(ago(0, 10, 25), 'Rep Aisha', 'Musa Ibrahim', [line('ITEM-FD32DF51', 400), line('ITEM-FD32DF55', 80)]);
  addOrder(ago(0, 11, 2), 'Customers app', 'Bala Garba Store', [line('ITEM-FD32DF50', 500), line('ITEM-FD32DF48', 1000)]);
  EXP.push({ id: 'EXP-1', day: day(ago(1)), payee: 'Keke driver', gsm: '', user: 'Auwal Jogana', status: 'Cash', notes: '', lines: [{ category: 'Transport', description: 'Delivery to Kofar Ruwa', rate: 1500, qty: 1, amount: 1500 }], total: 1500 });
  EXP.push({ id: 'EXP-2', day: day(ago(0)), payee: 'NEPA / KEDCO', gsm: '', user: 'Auwal Jogana', status: 'Transfer', notes: '', lines: [{ category: 'Electricity', description: 'Shop token', rate: 5000, qty: 1, amount: 5000 }, { category: 'Phone and data', description: 'Data for the office', rate: 1000, qty: 2, amount: 2000 }], total: 7000 });
  REQS.push({ id: 'REQ1', time: stamp(ago(0, 8, 40)), customerId: '230301', customer: 'Bala Garba Store', gsm: '08000000101', kind: 'I have paid by transfer', text: 'I sent 150,000 for yesterday\'s order from my Opay account.', status: 'Open', reply: '' });

  // ---- answers ----
  function counts(o) { return o.status === 'Active' && o.approval !== 'Rejected' && o.approval !== 'Reversed'; }
  function inR(d, r) { return d && d >= r.from && d <= r.to; }
  function rng(b) { var t = day(new Date()); return { from: b.from || t, to: b.to || b.from || t }; }
  function staffOf(tok) { return TOKENS[tok]; }
  function boot(me) {
    return { ok: true, me: me, version: 'demo', today: day(new Date()), settings: { store: '1', walkInId: '230180' }, items: JSON.parse(JSON.stringify(ITEMS)),
             customers: CUSTOMERS.slice(), suppliers: SUPPLIERS.slice(), expenseCategories: ['Electricity', 'Phone and data', 'Transport'] };
  }
  function statement(name) {
    var rows = [], ids = {}; name = name.toLowerCase();
    ORDERS.forEach(function (o) { if (o.customer.toLowerCase() !== name || o.status !== 'Active') return; ids[o.orderId] = 1; rows.push({ time: o.serverTime, kind: 'Invoice', ref: o.orderId, rep: o.rep, debit: o.total, credit: 0, note: o.approval }); if (o.approval === 'Rejected' || o.approval === 'Reversed') rows.push({ time: o.serverTime, kind: o.approval, ref: o.orderId, rep: o.rep, debit: 0, credit: o.total, note: o.reason }); });
    PAYS.forEach(function (p) { if (!ids[p.orderId]) return; rows.push({ time: p.serverTime, kind: p.type === 'Reversal' ? 'Payment reversed' : 'Payment (' + p.method + ')', ref: p.paymentId, rep: p.rep, debit: p.amount < 0 ? -p.amount : 0, credit: p.amount > 0 ? p.amount : 0, note: p.reference }); });
    rows.sort(function (a, b) { return a.time.localeCompare(b.time); }); var bal = 0; rows.forEach(function (x) { bal = r2(bal + x.debit - x.credit); x.balance = bal; });
    return { ok: true, customer: name, rows: rows, balance: bal };
  }
  var H = {
    'office.boot': function (b, me) { return boot(me); },
    'office.overview': function (b) {
      var r = rng(b), sales = 0, n = 0, disc = 0, aw = 0, ow = {}, owS = 0, dep = 0, rep = {}, days = {};
      for (var i = 6; i >= 0; i--) { var d = new Date(r.to + 'T12:00:00'); d.setDate(d.getDate() - i); days[day(d)] = 0; }
      ORDERS.forEach(function (o) { if (!counts(o)) return; if (o.approval === 'Awaiting approval') aw++; if (inR(o.day, r)) { sales += o.total; n++; disc += o.discount; rep[o.rep] = (rep[o.rep] || 0) + o.total; } if (days[o.day] !== undefined) days[o.day] += o.total; if (o.balance > 0.005) { ow[o.customer] = (ow[o.customer] || 0) + o.balance; owS += o.balance; } if (o.balance < -0.005) dep -= o.balance; });
      var col = { Cash: 0, Transfer: 0, POS: 0 }; PAYS.forEach(function (p) { if (inR(p.day, r)) col[p.method] += p.amount; });
      var low = [], val = 0; ITEMS.forEach(function (i) { val += i.stock * i.avg; if (i.reorder > 0 && i.stock <= i.reorder) low.push({ code: i.code, name: i.name, stock: i.stock, reorder: i.reorder }); });
      var ex = 0; EXP.forEach(function (e) { if (inR(e.day, r)) ex += e.total; });
      return { ok: true, range: r, sales: r2(sales), salesCount: n, discount: r2(disc), collected: { Cash: col.Cash, Transfer: col.Transfer, POS: col.POS, total: r2(col.Cash + col.Transfer + col.POS) },
        owing: { customers: Object.keys(ow).length, total: r2(owS), top: Object.keys(ow).map(function (k) { return { customer: k, balance: r2(ow[k]) }; }).sort(function (a, b) { return b.balance - a.balance; }) }, deposits: r2(dep),
        awaiting: aw, lowStock: low, expenses: ex, stockValue: r2(val), last7: Object.keys(days).map(function (k) { return { day: k, total: r2(days[k]) }; }),
        byRep: Object.keys(rep).map(function (k) { return { rep: k, total: r2(rep[k]) }; }).sort(function (a, b) { return b.total - a.total; }) };
    },
    'office.orders': function (b, me) {
      var r = rng(b), s = b.status || 'all';
      return { ok: true, range: r, orders: ORDERS.filter(function (o) { if (me.role !== 'Owner' && o.rep !== me.name) return false; if (s === 'owing') return counts(o) && o.balance > 0.005; if (!inR(o.day, r)) return false; if (s === 'awaiting') return o.status === 'Active' && o.approval === 'Awaiting approval'; return true; })
        .slice().sort(function (a, c) { return c.serverTime.localeCompare(a.serverTime); }) };
    },
    'office.order': function (b, me) { var o = ORDERS.filter(function (x) { return x.orderId === b.orderId; })[0]; if (!o) return fail('ORDER_NOT_FOUND', 'Order not found.'); if (me.role !== 'Owner' && o.rep !== me.name) return fail('OWNER_ONLY', 'This is another rep\'s order.'); return { ok: true, order: o, payments: PAYS.filter(function (p) { return p.orderId === o.orderId; }) }; },
    'office.payments': function (b, me) { var r = rng(b), t = { Cash: 0, Transfer: 0, POS: 0 }, l = PAYS.filter(function (p) { return (me.role === 'Owner' || p.rep === me.name) && inR(p.day, r); }); l.forEach(function (p) { t[p.method] += p.amount; }); t.total = r2(t.Cash + t.Transfer + t.POS); return { ok: true, range: r, payments: l.slice().reverse(), totals: t }; },
    'office.debtors': function () {
      var g = {}; ORDERS.forEach(function (o) { if (!counts(o) || Math.abs(o.balance) < 0.005) return; var k = o.customer; if (!g[k]) g[k] = { customer: k, gsm: o.gsm, invoices: 0, balance: 0, oldest: o.day, last: o.day }; g[k].invoices++; g[k].balance = r2(g[k].balance + o.balance); if (o.day < g[k].oldest) g[k].oldest = o.day; });
      var l = Object.keys(g).map(function (k) { return g[k]; }); return { ok: true, debtors: l.filter(function (x) { return x.balance > 0; }).sort(function (a, b) { return b.balance - a.balance; }), prepaid: l.filter(function (x) { return x.balance < 0; }) };
    },
    'office.statement': function (b) { var s = statement(String(b.customer || '')); s.customer = b.customer; return s; },
    'office.sales': function (b) {
      var r = rng(b), out = [], by = {}, tot = 0;
      STOCKOUT.forEach(function (s) { if (!inR(s.day, r)) return; out.push(s); tot += s.amount; s.lines.forEach(function (l) { if (!by[l.code]) by[l.code] = { code: l.code, qty: 0, amount: 0, cost: 0 }; by[l.code].qty += l.qty; by[l.code].amount = r2(by[l.code].amount + l.amount); by[l.code].cost = r2(by[l.code].cost + l.cost); }); });
      return { ok: true, range: r, total: r2(tot), sales: out.slice().reverse(), byItem: Object.keys(by).map(function (k) { by[k].profit = r2(by[k].amount - by[k].cost); return by[k]; }).sort(function (a, b) { return b.amount - a.amount; }) };
    },
    'office.purchases': function (b) { var r = rng(b), l = SIN.filter(function (s) { return inR(s.day, r); }).slice().reverse(), t = 0; l.forEach(function (s) { t += s.total; }); return { ok: true, range: r, purchases: l, total: r2(t) }; },
    'office.expenses': function (b) { var r = rng(b), l = EXP.filter(function (e) { return inR(e.day, r); }).slice().reverse(), t = 0, c = {}; l.forEach(function (e) { t += e.total; e.lines.forEach(function (x) { c[x.category] = (c[x.category] || 0) + x.amount; }); }); return { ok: true, range: r, expenses: l, total: r2(t), byCategory: Object.keys(c).map(function (k) { return { category: k, total: c[k] }; }) }; },
    'office.saveItem': function (b) {
      var i = b.code ? item(b.code) : null;
      if (!i) { i = { code: 'ITEM-' + uid().toUpperCase().slice(0, 8), stock: 0, avg: Number(b.cost) || 0, inInventory: true, sort: ITEMS.length + 1 }; ITEMS.push(i); }
      i.name = b.name; i.category = String(b.category).toUpperCase(); i.unit = b.unit || 'Piece'; i.price = Number(b.price); i.cost = Number(b.cost) || 0; i.d50 = Number(b.d50) || 0; i.dN1 = Number(b.dN1) || 0; i.reorder = Number(b.reorder) || 0; i.active = b.active;
      return { ok: true, code: i.code, added: !b.code };
    },
    'office.saveCustomer': function (b) {
      var c = b.id ? CUSTOMERS.filter(function (x) { return x.id === b.id; })[0] : null;
      if (CUSTOMERS.some(function (x) { return x.name.toLowerCase() === String(b.name).trim().toLowerCase() && x !== c; })) return fail('DUPLICATE', 'A customer with this name already exists.');
      if (!c) { c = { id: String(230300 + CUSTOMERS.length) }; CUSTOMERS.push(c); }
      c.name = String(b.name).trim(); c.gsm = b.gsm || ''; c.address = b.address || ''; c.gender = b.gender || ''; c.contact = b.contact || '';
      return { ok: true, id: c.id, added: !b.id };
    },
    'office.saveSupplier': function (b) { SUPPLIERS.push({ id: 'SUP' + uid(), name: b.name, gsm: '', address: '' }); return { ok: true }; },
    'office.stockIn': function (b, me) {
      if (!b.lines || !b.lines.length) return fail('ITEMS_REQUIRED', 'Add at least one item.');
      stockIn(b.date ? new Date(b.date + 'T' + stamp(new Date()).slice(11)) : new Date(), b.supplier || (b.pay === 'Opening' ? 'Opening stock' : 'Not named'), b.pay, b.lines, me.name);
      SIN[SIN.length - 1].invoiceNo = b.invoiceNo || ''; return { ok: true, id: b.id, total: SIN[SIN.length - 1].total };
    },
    'office.saveExpense': function (b, me) {
      var t = 0, lines = b.lines.map(function (l) { var a = r2(l.rate * (l.qty || 1)); t += a; return { category: l.category, description: l.description, rate: l.rate, qty: l.qty, amount: a }; });
      EXP.push({ id: b.id, day: b.date || day(new Date()), payee: b.payee || 'Not named', gsm: b.gsm, user: me.name, status: b.method, notes: b.notes, lines: lines, total: r2(t) }); return { ok: true, id: b.id, total: r2(t) };
    },
    'office.staff': function () { return { ok: true, staff: STAFF.map(function (s) { return { staffId: s.staffId, idn: s.idn, name: s.name, gsm: s.gsm, role: s.role, appRole: appRole(s.role), address: s.address, hasPin: !!s.pin, plainPassword: false }; }) }; },
    'office.saveStaff': function (b, me) {
      if (!me.super) return fail('SUPER_ONLY', 'Only the super admin adds staff and gives PINs.');
      var s = b.staffId ? STAFF.filter(function (x) { return x.staffId === b.staffId; })[0] : null;
      if (!s && !b.pin) return fail('PIN_REQUIRED', 'Give the new staff member a PIN.');
      if (b.pin && !/^\d{4,8}$/.test(b.pin)) return fail('BAD_PIN', 'PIN must be 4 to 8 digits.');
      if (!s) { s = { staffId: String(STAFF.length + 1), idn: 'STAFF/00' + (STAFF.length + 1) }; STAFF.push(s); }
      s.name = b.name; s.role = b.role; s.gsm = b.gsm; s.address = b.address; if (b.pin) s.pin = b.pin; return { ok: true, staffId: s.staffId };
    },
    'office.approve': function (b) { var o = ORDERS.filter(function (x) { return x.orderId === b.orderId; })[0]; if (!o || o.approval !== 'Awaiting approval') return fail('NOT_AWAITING', 'This order is not awaiting approval.'); return approve(o, 'Auwal Jogana'); },
    'office.reject': function (b) { var o = ORDERS.filter(function (x) { return x.orderId === b.orderId; })[0]; if (!b.reason) return fail('REASON_REQUIRED', 'Give a reason.'); if (o.paid) return fail('HAS_PAYMENTS', 'Reverse its payments first.'); o.approval = 'Rejected'; o.reason = b.reason; o.balance = 0; o.payStatus = 'Void'; return { ok: true }; },
    'office.reverse': function (b) {
      var o = ORDERS.filter(function (x) { return x.orderId === b.orderId; })[0]; if (!b.reason) return fail('REASON_REQUIRED', 'Give a reason.'); if (o.paid) return fail('HAS_PAYMENTS', 'Reverse its payments first.');
      o.items.forEach(function (l) { item(l.code).stock += l.qty; }); o.approval = 'Reversed'; o.reason = b.reason; o.balance = 0; o.payStatus = 'Void';
      STOCKOUT.push({ id: uid(), day: day(new Date()), time: stamp(new Date()), customer: o.customer, type: 'REVERSAL', amount: -o.total, received: 0, level: '', mode: '', note: 'Reversal: ' + b.reason, orderId: o.orderId, lines: o.items.map(function (l) { return { code: l.code, qty: -l.qty, amount: -l.lineTotal, cost: -r2(l.qty * item(l.code).avg) }; }) });
      return { ok: true };
    },
    'office.custRequests': function () { return { ok: true, requests: REQS.slice().sort(function (a, b) { return (a.status === 'Done' ? 1 : 0) - (b.status === 'Done' ? 1 : 0) || b.time.localeCompare(a.time); }) }; },
    'office.custRequestDone': function (b, me) { var r = REQS.filter(function (x) { return x.id === b.id; })[0]; r.status = 'Done'; r.reply = b.reply || ''; return { ok: true }; },
    'office.custAccess': function () { return { ok: true, access: ACCESS.map(function (a) { return { id: a.id, name: a.name, status: a.status, last: a.last }; }), appOrders: ORDERS.filter(function (o) { return o.rep === 'Customers app'; }).length }; },
    'office.custPin': function (b, me) {
      if (!b.status && !me.super) return fail('SUPER_ONLY', 'Only the super admin gives customers an app PIN.');
      if (b.status) { ACCESS.forEach(function (a) { if (a.id === b.id) a.status = b.status; }); return { ok: true }; }
      var c = CUSTOMERS.filter(function (x) { return x.name.toLowerCase() === String(b.customer).toLowerCase() || x.id === b.customer; })[0]; if (!c) return fail('NOT_FOUND', 'Pick a customer from the list.');
      var a = ACCESS.filter(function (x) { return x.id === c.id; })[0]; if (!a) { a = { id: c.id, name: c.name }; ACCESS.push(a); } a.pin = b.pin; a.status = 'Active'; return { ok: true, id: c.id, name: c.name };
    }
  };
  var OWNER = ['office.overview', 'office.sales', 'office.purchases', 'office.expenses', 'office.saveItem', 'office.saveSupplier', 'office.stockIn', 'office.saveExpense', 'office.staff', 'office.saveStaff', 'office.approve', 'office.reject', 'office.reverse', 'office.custAccess', 'office.custPin', 'office.custRequests', 'office.custRequestDone'];
  var C = {
    'customer.boot': function (b, me) {
      var bal = 0, orders = [];
      ORDERS.forEach(function (o) { if (o.customer !== me.name || o.status !== 'Active') return; if (counts(o)) bal += o.balance; orders.push({ orderId: o.orderId, day: o.day, time: o.serverTime, total: o.total, paid: o.paid, balance: o.balance, approval: o.approval, payStatus: o.payStatus, fromApp: o.rep === 'Customers app', items: o.items }); });
      orders.sort(function (a, b) { return b.time.localeCompare(a.time); });
      return { ok: true, me: me, balance: r2(bal), orders: orders, prices: ITEMS.filter(function (i) { return i.active !== 'No'; }).map(function (i) { return { code: i.code, name: i.name, category: i.category, price: i.price }; }),
        requests: REQS.filter(function (r) { return r.customerId === me.id; }).slice().reverse(), shop: { phone: '08000000001', whatsapp: '' }, today: day(new Date()),
        ledger: statement(me.name).rows.map(function (x) { return Object.assign({ day: String(x.time).slice(0, 10) }, x); }) };
    },
    'customer.order': function (b, me) { var lines = b.items.map(function (l) { return line(l.code, l.qty); }); var o = addOrder(new Date(), 'Customers app', me.name, lines); return { ok: true, orderId: o.orderId, total: o.total }; },
    'customer.request': function (b, me) { REQS.push({ id: 'REQ' + uid(), time: stamp(new Date()), customerId: me.id, customer: me.name, gsm: me.gsm, kind: b.kind, text: b.text, status: 'Open', reply: '' }); return { ok: true }; },
    'customer.statement': function (b, me) { return statement(me.name); },
    'customer.logout': function () { return { ok: true }; }
  };
  // ---- the OIC phone app's sync API (same answers as Code.gs v2.1) ----
  // A small SHA-256, so PIN checks work even where the browser's crypto.subtle is not available.
  function sha256(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var mp = Math.pow, mw = mp(2, 32), i, j, res = '', words = [], blen = ascii.length * 8, hash = sha256.h = sha256.h || [], k = sha256.k = sha256.k || [], pl = k.length, isC = {};
    for (var c = 2; pl < 64; c++) { if (!isC[c]) { for (i = 0; i < 313; i += c) isC[i] = c; hash[pl] = (mp(c, .5) * mw) | 0; k[pl++] = (mp(c, 1 / 3) * mw) | 0; } }
    ascii += '\x80'; while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) { j = ascii.charCodeAt(i); if (j >> 8) return ''; words[i >> 2] |= j << ((3 - i) % 4) * 8; }
    words[words.length] = ((blen / mw) | 0); words[words.length] = blen;
    hash = hash.slice(0, 8);
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oh = hash; hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash); hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oh[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; res += ((b < 16) ? 0 : '') + b.toString(16); }
    return res;
  }
  function utf8(s) { return unescape(encodeURIComponent(s)); }
  function appRole(r) { return r === 'Super Admin' ? 'Super' : (r === 'CEO' ? 'Owner' : 'Rep'); }
  var SALT = 'demo-salt';
  function pinHash(name, pin) { return sha256(utf8(SALT + '|' + String(name).trim().toLowerCase() + '|' + String(pin).trim())); }
  window.AJC_SHA256 = function (s) { return sha256(utf8(s)); };
  function oicAuth(b) {
    var s = STAFF.filter(function (x) { return x.name.toLowerCase() === String(b.staff || '').trim().toLowerCase() && x.pin === String(b.pin || '').trim(); })[0];
    return s ? { name: s.name, role: s.role === 'CEO' || s.role === 'Super Admin' ? 'Owner' : 'Rep' } : null;
  }
  function recalc(o) {
    var paid = 0; PAYS.forEach(function (p) { if (p.orderId === o.orderId) paid += p.amount; });
    o.paid = r2(paid);
    if (o.status === 'Deleted' || o.approval === 'Rejected' || o.approval === 'Reversed') { o.balance = 0; o.payStatus = 'Void'; return; }
    o.balance = r2(o.total - o.paid); o.payStatus = o.balance < -0.005 ? 'Overpaid' : o.balance <= 0.005 ? 'Paid' : o.paid > 0.005 ? 'Partial' : 'Unpaid';
  }
  var OIC = {
    getUpdates: function (b, me) {
      return { ok: true, serverTime: Date.now(), salt: SALT,
        items: ITEMS.map(function (i) { return { 'Item Code': i.code, 'Name': i.name, 'Category': i.category, 'Status': 'Product', 'Price': i.cost, 'Sales Price': i.price, 'Discount Price': i.d50, 'Discount N1': i.dN1, 'Re-Order QTY': i.reorder, 'Unit': i.unit, 'ProductNoSort': i.sort, 'UpdatedAt': Date.now(), 'Active': i.active }; }),
        customers: CUSTOMERS.filter(function (c) { return c.id !== '230180'; }).map(function (c) { return { 'ID': c.id, 'CustomerName': c.name, 'GSM Number': c.gsm, 'Address': c.address, 'UpdatedAt': Date.now() }; }),
        staff: STAFF.filter(function (s) { return me.role === 'Owner' || s.name === me.name; }).map(function (s) { return { name: s.name, role: s.role === 'CEO' || s.role === 'Super Admin' ? 'Owner' : 'Rep', pinHash: pinHash(s.name, s.pin) }; }),
        openInvoices: ORDERS.filter(function (o) { return o.status === 'Active' && o.balance > 0.005; }).map(function (o) { return { orderId: o.orderId, dateTime: o.dateTime, rep: o.rep, customer: o.customer, gsm: o.gsm, total: o.total, paid: o.paid, balance: o.balance, approval: o.approval }; }),
        orderStatus: ORDERS.filter(function (o) { return o.rep === me.name && o.approval; }).map(function (o) { return { orderId: o.orderId, approval: o.approval, reason: o.reason || '' }; }),
        stock: ITEMS.map(function (i) { return { code: i.code, available: i.stock }; }) };
    },
    syncAll: function (b, me) {
      var res = { ok: true, serverTime: Date.now(), acceptedOrders: [], rejectedOrders: [], acceptedPayments: [], rejectedPayments: [], balances: {}, warnings: [] }, touched = {};
      function find(id) { return ORDERS.filter(function (o) { return o.orderId === id; })[0]; }
      (b.orders || []).forEach(function (o) {
        var have = find(o.orderId);
        if (have) {
          if (o.status === 'Deleted' && have.status !== 'Deleted') {
            if (me.role !== 'Owner') return res.rejectedOrders.push({ id: o.orderId, error: 'OWNER_ONLY', message: 'Only the owner can delete a synced order.' });
            if (/^(Approved|Reversed)$/.test(have.approval)) return res.rejectedOrders.push({ id: o.orderId, error: 'ORDER_APPROVED', message: 'Approved orders cannot be deleted. Ask the owner to reverse the order.' });
            if (Math.abs(have.paid) > 0.005) return res.rejectedOrders.push({ id: o.orderId, error: 'HAS_PAYMENTS', message: 'Reverse its payments first.' });
            have.status = 'Deleted'; have.reason = o.reason || ''; recalc(have);
          }
          return res.acceptedOrders.push(o.orderId);
        }
        if (me.role !== 'Owner' && o.rep !== me.name) return res.rejectedOrders.push({ id: o.orderId, error: 'REP_MISMATCH', message: 'Log in as ' + o.rep + ' to sync this order.' });
        var t = new Date(o.dateTime || Date.now()), disc = 0, c = CUSTOMERS.filter(function (x) { return x.name === o.customer; })[0];
        (o.items || []).forEach(function (l) { if (l.listPrice > l.price) disc += (l.listPrice - l.price) * l.qty; });
        var n = { orderId: o.orderId, dateTime: t.toISOString(), serverTime: stamp(new Date()), day: day(new Date()), rep: o.rep, customer: o.customer, gsm: o.gsm || (c ? c.gsm : ''),
                  total: r2(o.total), paid: 0, balance: r2(o.total), discount: r2(disc), items: o.items, approval: o.status === 'Deleted' ? '' : 'Awaiting approval', approvedAt: '',
                  status: o.status === 'Deleted' ? 'Deleted' : 'Active', payStatus: 'Unpaid', reason: o.reason || '' };
        ORDERS.push(n); recalc(n); touched[n.orderId] = 1; res.acceptedOrders.push(o.orderId);
      });
      (b.payments || []).forEach(function (p) {
        if (PAYS.some(function (x) { return x.paymentId === p.paymentId; })) return res.acceptedPayments.push(p.paymentId);
        var o = find(p.orderId);
        if (!o) return res.rejectedPayments.push({ id: p.paymentId, error: 'ORDER_NOT_FOUND', message: 'Order not on server yet. Keep pending.' });
        if (o.status !== 'Active') return res.rejectedPayments.push({ id: p.paymentId, error: 'ORDER_DELETED', message: 'Order is deleted.' });
        if (o.approval === 'Rejected' || o.approval === 'Reversed') return res.rejectedPayments.push({ id: p.paymentId, error: 'ORDER_REJECTED', message: 'Order was ' + o.approval.toLowerCase() + ' by the owner.' });
        var amt, t = new Date(p.dateTime || Date.now());
        if (p.type === 'Reversal') {
          var orig = PAYS.filter(function (x) { return x.paymentId === p.reversalOf; })[0];
          if (!orig) return res.rejectedPayments.push({ id: p.paymentId, error: 'ORIGINAL_NOT_FOUND', message: 'Original payment not on server yet. Keep pending.' });
          if (PAYS.some(function (x) { return x.reversalOf === p.reversalOf; })) return res.rejectedPayments.push({ id: p.paymentId, error: 'ALREADY_REVERSED', message: 'Already reversed.' });
          if (me.role !== 'Owner' && !(orig.rep === me.name && orig.day === day(t))) return res.rejectedPayments.push({ id: p.paymentId, error: 'REVERSAL_NOT_ALLOWED', message: 'Reps may reverse their own payment on the same day only. Ask the owner.' });
          amt = -orig.amount;
        } else {
          if (['Cash', 'Transfer', 'POS'].indexOf(p.method) < 0 || !(Number(p.amount) > 0)) return res.rejectedPayments.push({ id: p.paymentId, error: 'BAD_AMOUNT', message: 'Check the amount and method.' });
          if (p.method !== 'Cash' && !String(p.reference || '').trim()) return res.rejectedPayments.push({ id: p.paymentId, error: 'REFERENCE_REQUIRED', message: 'Transfer and POS need a reference.' });
          amt = r2(Number(p.amount));
        }
        PAYS.push({ paymentId: p.paymentId, orderId: o.orderId, dateTime: t.toISOString(), serverTime: stamp(new Date()), day: day(new Date()), rep: p.rep, customer: o.customer, method: p.method, amount: amt,
                    reference: p.reference || '', type: p.type === 'Reversal' ? 'Reversal' : 'Payment', reversalOf: p.reversalOf || '', reason: p.reason || '' });
        recalc(o); touched[o.orderId] = 1; res.acceptedPayments.push(p.paymentId);
      });
      Object.keys(touched).forEach(function (id) {
        var o = find(id); res.balances[id] = { paid: o.paid, balance: o.balance, status: o.payStatus };
        if (o.customer.toLowerCase() === 'walk-in' && o.status === 'Active' && o.approval === 'Awaiting approval' && o.payStatus === 'Paid') {
          var a = approve(o, 'AUTO'); if (!a.ok) res.warnings.push({ orderId: id, warning: 'AUTO_APPROVE_FAILED', message: a.message });
        }
      });
      return res;
    },
    getPayments: function (b, me) {
      var rev = {}; PAYS.forEach(function (p) { if (p.type === 'Reversal') rev[p.reversalOf] = 1; });
      return { ok: true, orderId: b.orderId, payments: PAYS.filter(function (p) { return p.orderId === b.orderId && (me.role === 'Owner' || p.rep === me.name); })
        .map(function (p) { return { paymentId: p.paymentId, orderId: p.orderId, dateTime: p.dateTime, rep: p.rep, method: p.method, amount: p.amount, reference: p.reference, type: p.type, reversalOf: p.reversalOf || '', reversed: !!rev[p.paymentId] }; }) };
    },
    getApprovals: function () {
      var aw = [], ap = [];
      ORDERS.forEach(function (o) {
        if (o.status !== 'Active') return;
        if (o.approval === 'Awaiting approval') {
          var need = {}, short = []; o.items.forEach(function (l) { need[l.code] = (need[l.code] || 0) + l.qty; });
          Object.keys(need).forEach(function (c) { var it = item(c); if (it && it.stock < need[c]) short.push(c + ': needs ' + need[c] + ', has ' + it.stock); });
          aw.push(Object.assign({}, o, { short: short }));
        } else if (o.approval === 'Approved') ap.push(o);
      });
      return { ok: true, awaiting: aw, approved: ap.slice().reverse() };
    }
  };
  OIC.approveOrder = function (b) { var o = ORDERS.filter(function (x) { return x.orderId === b.orderId; })[0]; if (!o || o.approval !== 'Awaiting approval') return fail('NOT_AWAITING', 'This order is not awaiting approval.'); return approve(o, 'Auwal Jogana'); };
  OIC.rejectOrder = function (b) { return H['office.reject'](b); };
  OIC.reverseOrder = function (b) { return H['office.reverse'](b); };
  var OIC_OWNER = { getApprovals: 1, approveOrder: 1, rejectOrder: 1, reverseOrder: 1 };

  window.AJC_DEMO_SERVER = function (body) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        var a = String(body.action), res;
        try {
          if (OIC[a]) {
            var who = oicAuth(body);
            if (!who) res = fail('BAD_LOGIN', 'Wrong staff name or PIN.');
            else if (OIC_OWNER[a] && who.role !== 'Owner') res = fail('OWNER_ONLY', 'Only the owner can do this.');
            else res = OIC[a](body, who);
          } else if (a === 'office.login') {
            var s = STAFF.filter(function (x) { return x.name.toLowerCase() === String(body.staff).trim().toLowerCase(); })[0];
            if (!s || s.pin !== String(body.pin)) res = fail('BAD_LOGIN', 'Wrong staff name or PIN.');
            else { var t = uid() + uid() + uid() + uid() + uid() + uid() + uid() + uid(); TOKENS[t] = { name: s.name, role: s.role === 'CEO' || s.role === 'Super Admin' ? 'Owner' : 'Rep', super: s.role === 'Super Admin' }; res = { ok: true, token: t, name: s.name, role: TOKENS[t].role, super: TOKENS[t].super }; }
          } else if (a === 'customer.login') {
            var c = ACCESS.filter(function (x) { return x.id === String(body.customerId).trim(); })[0];
            if (!c || c.pin !== String(body.pin)) res = fail('BAD_LOGIN', 'Wrong customer ID or PIN.');
            else if (c.status !== 'Active') res = fail('BLOCKED', 'This account is not active. Please call the shop.');
            else { var ct = uid() + uid() + uid() + uid(); c.last = stamp(new Date()); var cc = CUSTOMERS.filter(function (x) { return x.id === c.id; })[0]; CTOKENS[ct] = { id: cc.id, name: cc.name, gsm: cc.gsm }; res = { ok: true, token: ct, id: cc.id, name: cc.name }; }
          } else if (a.indexOf('customer.') === 0) {
            var me = CTOKENS[body.token]; res = me ? C[a](body, me) : fail('SIGNED_OUT', 'Please sign in again.');
          } else {
            var st = staffOf(body.token);
            if (!st) res = fail('SIGNED_OUT', 'Please sign in again.');
            else if (OWNER.indexOf(a) >= 0 && st.role !== 'Owner') res = fail('OWNER_ONLY', 'Only the owner can do this.');
            else if (a === 'office.logout') res = { ok: true };
            else res = H[a] ? H[a](body, st) : fail('UNKNOWN_ACTION');
          }
        } catch (e) { res = fail('SERVER_ERROR', String(e.message)); }
        resolve(JSON.parse(JSON.stringify(res)));
      }, 260);
    });
  };
  window.AJC_DEMO_DATA = { ITEMS: ITEMS, ORDERS: ORDERS, ACCESS: ACCESS };
})();
