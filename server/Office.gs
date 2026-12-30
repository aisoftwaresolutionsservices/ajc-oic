/*******************************************************************
 *  AJC OFFICE API v1.0   Office.gs   (second file, BELOW Code.gs)
 *  Auwal Jogana Communication · Powered by AHLIY IMAM Software Solutions
 *
 *  Serves the office web app (office/index.html): overview, products and
 *  stock, purchases (Stocks In), sales, orders and approvals, collections,
 *  debtors, statements, expenses, customers, suppliers and staff.
 *
 *  Needs Code.gs (OIC SYNC API v2.1 or later) in the SAME Apps Script project:
 *  it reuses readTable_, appendObjects_, authenticate_, hashPin_, readSettings_,
 *  inventoryMap_, approveOrder_, rejectOrder_, reverseOrder_, getApprovals_ ...
 *
 *  ONE LINE goes into Code.gs doPost, right after  var req = JSON.parse(...);
 *      if (/^(office|customer)\./.test(String(req.action))) return json_(officeRoute_(req));
 *
 *  It also serves the Customers app (customer/index.html): a customer signs in with
 *  their customer ID and an app PIN that the owner gives them in the office app.
 *
 *  Sign-in: staff name + PIN (same PIN as the phone app). The server gives a
 *  token that lasts 6 hours. No PIN is ever kept in the browser.
 *******************************************************************/

var OFFICE = {
  VERSION: '1.0',
  TOKEN_SEC: 21600,                 // 6 hours (the longest CacheService allows)
  SHEETS: { STOCKIN: 'Stocks In', STOCKINLOG: 'Stocks in Log', EXP: 'Expenses', EXPITEM: 'ExpenseItems', SUP: 'Suppliers',
            CACCESS: 'CustomerAccess', CREQ: 'CustomerRequests' },
  CUST_TOKEN_DAYS: 30, CUST_MAX_FAILS: 5, CUST_LOCK_MIN: 30, CUST_REP: 'Customers app',
  OWNER_ONLY: ['office.overview', 'office.sales', 'office.purchases', 'office.expenses', 'office.saveItem',
               'office.saveSupplier', 'office.stockIn', 'office.saveExpense', 'office.staff', 'office.saveStaff',
               'office.approvals', 'office.approve', 'office.reject', 'office.reverse',
               'office.custAccess', 'office.custPin', 'office.custRequests', 'office.custRequestDone']
};

/* =================== ROUTER =================== */
function officeRoute_(req) {
  try {
    var props = PropertiesService.getScriptProperties();
    if (!req.syncKey || req.syncKey !== props.getProperty('SYNC_KEY')) throw fail_('BAD_KEY');
    var a = String(req.action);
    if (a.indexOf('customer.') === 0) return customerRoute_(req, a);
    if (a === 'office.login') return officeLogin_(req);
    var staff = officeStaff_(req.token);
    if (a === 'office.logout') { CacheService.getScriptCache().remove('otok:' + req.token); return { ok: true }; }
    if (OFFICE.OWNER_ONLY.indexOf(a) >= 0) needOwner_(staff);
    if (a === 'office.saveStaff' || (a === 'office.custPin' && !req.status)) needSuper_(staff);
    var fn = {
      'office.boot': officeBoot_, 'office.overview': officeOverview_, 'office.orders': officeOrders_,
      'office.order': officeOrder_, 'office.payments': officePayments_, 'office.debtors': officeDebtors_,
      'office.statement': officeStatement_, 'office.sales': officeSales_, 'office.purchases': officePurchases_,
      'office.expenses': officeExpenses_, 'office.saveItem': officeSaveItem_, 'office.saveCustomer': officeSaveCustomer_,
      'office.saveSupplier': officeSaveSupplier_, 'office.stockIn': officeStockIn_, 'office.saveExpense': officeSaveExpense_,
      'office.staff': officeStaffList_, 'office.saveStaff': officeSaveStaff_,
      'office.approvals': function (r, s) { return getApprovals_(r, s); },
      'office.approve': function (r, s) { return approveOrder_(r, s); },
      'office.reject': function (r, s) { return rejectOrder_(r, s); },
      'office.reverse': function (r, s) { return reverseOrder_(r, s); },
      'office.custAccess': officeCustAccess_, 'office.custPin': officeCustPin_,
      'office.custRequests': officeCustRequests_, 'office.custRequestDone': officeCustRequestDone_
    }[a];
    if (!fn) throw fail_('UNKNOWN_ACTION');
    return fn(req, staff);
  } catch (err) {
    var known = err && err.code;
    if (!known) logError_(err);
    return { ok: false, error: known || 'SERVER_ERROR', message: known ? err.message : 'Unexpected server error' };
  }
}

function officeLogin_(req) {
  var staff = authenticate_(req);                    // name + PIN + device id, 5 wrong PINs = 10-minute lock
  // Super admin (AHLIY IMAM Software Solutions): StaffRole "Super Admin". Sees all the owner sees, and alone adds staff and gives PINs.
  staff.super = oIsSuper_(staff.name);
  if (staff.super) staff.role = 'Owner';
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('otok:' + token, JSON.stringify(staff), OFFICE.TOKEN_SEC);
  logAction_(staff.name, 'officeLogin', '');
  return { ok: true, token: token, name: staff.name, role: staff.role, super: !!staff.super, version: OFFICE.VERSION };
}
function oIsSuper_(name) {
  var t = oTable_(CFG.SHEETS.STAFF), key = String(name || '').trim().toLowerCase(), hit = false;
  if (t) t.values.forEach(function (r) { if (String(oGet_(t, r, 'Staff Name')).trim().toLowerCase() === key && /^super\s*admin$/i.test(String(oGet_(t, r, 'StaffRole')).trim())) hit = true; });
  return hit;
}
function needSuper_(staff) { if (!staff || !staff.super) throw fail_('SUPER_ONLY', 'Only the super admin adds staff and gives PINs.'); }
function officeStaff_(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) throw fail_('SIGNED_OUT', 'Please sign in again.');
  var raw = CacheService.getScriptCache().get('otok:' + token);
  if (!raw) throw fail_('SIGNED_OUT', 'Please sign in again.');
  return JSON.parse(raw);
}

/* =================== SMALL HELPERS =================== */
function oDay_(v) {                                  // any date cell or text -> 'yyyy-MM-dd' (Lagos)
  if (v instanceof Date) return Utilities.formatDate(v, CFG.TZ, 'yyyy-MM-dd');
  var s = String(v || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    if (s.indexOf('T') === 10) { var d = new Date(s); if (!isNaN(d)) return Utilities.formatDate(d, CFG.TZ, 'yyyy-MM-dd'); }
    return s.slice(0, 10);
  }
  var d2 = new Date(s); return isNaN(d2) ? '' : Utilities.formatDate(d2, CFG.TZ, 'yyyy-MM-dd');
}
function oStamp_(v) { return v instanceof Date ? fmt_(v) : String(v || ''); }
function oToday_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd'); }
function oRange_(req) {                              // from/to as yyyy-MM-dd, default today
  var t = oToday_(), f = String(req.from || t).slice(0, 10), to = String(req.to || f).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw fail_('BAD_DATE', 'Pick a valid date.');
  return { from: f, to: to };
}
function oIn_(day, r) { return day && day >= r.from && day <= r.to; }
function oClean_(s, max) { return String(s == null ? '' : s).trim().replace(/^[=+\-@\s]+/, '').slice(0, max || 120); }
function oNum_(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
function oGet_(t, r, h) { return t.idx[h] === undefined ? '' : r[t.idx[h]]; }
function oTable_(name) { try { return readTable_(name); } catch (e) { return null; } }
function oId_(prefix, id) {                          // ids made in the browser: SIN-..., EXP-..., CUS-..., SUP-...
  if (!new RegExp('^' + prefix + '-[A-Za-z0-9]{4,20}-\\d{10,14}-[A-Za-z0-9]{3,10}$').test(String(id || ''))) throw fail_('BAD_ID', 'Invalid ' + prefix + ' ID.');
  return String(id);
}
function oSetCells_(t, pos, obj) {                    // write named cells of one existing row
  Object.keys(obj).forEach(function (h) {
    if (t.idx[h] === undefined) return;
    t.sheet.getRange(pos + 2, t.idx[h] + 1).setValue(obj[h]);
  });
}
function oOrders_() {
  var ot = readTable_(CFG.SHEETS.ORDERS); need_(ot, ORDER_HEADERS.concat(APPROVAL_COLS));
  return ot.values.map(function (r) {
    var v = orderView_(r, ot.idx);
    v.serverTime = oStamp_(oGet_(ot, r, 'ServerTime')); v.day = oDay_(v.serverTime || v.dateTime);
    v.status = String(oGet_(ot, r, 'Status') || 'Active'); v.payStatus = String(oGet_(ot, r, 'PayStatus') || '');
    v.reason = String(oGet_(ot, r, 'RejectReason') || oGet_(ot, r, 'ReverseReason') || oGet_(ot, r, 'DeleteReason') || '');
    return v;
  });
}
function oPays_() {
  var pt = readTable_(CFG.SHEETS.PAY); need_(pt, PAY_HEADERS);
  return pt.values.filter(function (r) { return oGet_(pt, r, 'PaymentID'); }).map(function (r) {
    var st = oStamp_(oGet_(pt, r, 'ServerTime'));
    return { paymentId: String(oGet_(pt, r, 'PaymentID')), orderId: String(oGet_(pt, r, 'OrderID')),
             dateTime: String(oGet_(pt, r, 'DateTime')), serverTime: st, day: oDay_(st || oGet_(pt, r, 'DateTime')),
             rep: String(oGet_(pt, r, 'Rep')), customer: String(oGet_(pt, r, 'Customer')), method: String(oGet_(pt, r, 'Method')),
             amount: oNum_(oGet_(pt, r, 'Amount')), reference: String(oGet_(pt, r, 'Reference') || ''),
             type: String(oGet_(pt, r, 'Type')), reason: String(oGet_(pt, r, 'Reason') || '') };
  });
}
function oCounts_(o) { return o.status === 'Active' && o.approval !== 'Rejected' && o.approval !== 'Reversed'; }

/* =================== BOOT (lists every screen needs) =================== */
function officeBoot_(req, staff) {
  var S = {}; try { S = readSettings_(); } catch (e) { S = {}; }
  var inv = {}; try { inv = inventoryMap_(); } catch (e) { inv = {}; }
  var it = readTable_(CFG.SHEETS.ITEM), items = [];
  it.values.forEach(function (r, i) {
    var code = String(oGet_(it, r, 'Item Code')).trim(); if (!code) return;
    var h = inv[String(S.StoreCode || '1') + '|' + code] || {};
    items.push({ code: code, name: String(oGet_(it, r, 'Name')), category: String(oGet_(it, r, 'Category')).toUpperCase(),
      unit: String(oGet_(it, r, 'Unit') || 'Piece'), cost: oNum_(oGet_(it, r, 'Price')), price: oNum_(oGet_(it, r, 'Sales Price')),
      d50: oNum_(oGet_(it, r, 'Discount Price')), dN1: oNum_(oGet_(it, r, 'Discount N1')), reorder: oNum_(oGet_(it, r, 'Re-Order QTY')),
      sort: oNum_(oGet_(it, r, 'ProductNoSort')), active: String(oGet_(it, r, 'Active') || 'Yes'),
      stock: isNaN(h.avail) ? 0 : (h.avail || 0), avg: isNaN(h.avg) ? 0 : (h.avg || 0), inInventory: !!h.id });
  });
  var ct = readTable_(CFG.SHEETS.CUST), customers = [];
  ct.values.forEach(function (r) {
    var id = String(oGet_(ct, r, 'ID')).trim(), n = String(oGet_(ct, r, 'CustomerName')).trim(); if (!id || !n) return;
    customers.push({ id: id, name: n, gsm: String(oGet_(ct, r, 'GSM Number') || ''), address: String(oGet_(ct, r, 'Address') || ''),
                     gender: String(oGet_(ct, r, 'Gender') || ''), contact: String(oGet_(ct, r, 'Contact Person') || '') });
  });
  var sp = oTable_(OFFICE.SHEETS.SUP), suppliers = [];
  if (sp) sp.values.forEach(function (r) {
    var n = String(oGet_(sp, r, 'Supplier')).trim(); if (!n) return;
    suppliers.push({ id: String(oGet_(sp, r, 'ID')), name: n, gsm: String(oGet_(sp, r, 'GSM Number') || ''), address: String(oGet_(sp, r, 'Address') || '') });
  });
  var cats = {}, ei = oTable_(OFFICE.SHEETS.EXPITEM);
  if (ei) ei.values.forEach(function (r) { var c = String(oGet_(ei, r, 'Category')).trim(); if (c) cats[c] = 1; });
  return { ok: true, me: staff, version: OFFICE.VERSION, today: oToday_(),
           settings: { store: String(S.StoreCode || '1'), walkInId: String(S.GeneralSalesCustomerID || '') },
           items: items, customers: customers, suppliers: suppliers, expenseCategories: Object.keys(cats).sort() };
}

/* =================== OVERVIEW (Buz Overview / Today's Summary) =================== */
function officeOverview_(req, staff) {
  var r = oRange_(req), today = r.to;
  var orders = oOrders_(), pays = oPays_();
  var sales = 0, nSales = 0, discount = 0, awaiting = 0, owing = {}, owingSum = 0, depos = 0;
  var days = {}, back = new Date(today + 'T12:00:00');
  for (var i = 6; i >= 0; i--) { var d = new Date(back.getTime() - i * 86400000); days[Utilities.formatDate(d, CFG.TZ, 'yyyy-MM-dd')] = 0; }
  var byRep = {};
  orders.forEach(function (o) {
    if (!oCounts_(o)) return;
    if (o.approval === 'Awaiting approval') awaiting++;
    if (oIn_(o.day, r)) { sales += o.total; nSales++; discount += o.discount; byRep[o.rep] = (byRep[o.rep] || 0) + o.total; }
    if (days[o.day] !== undefined) days[o.day] += o.total;
    if (o.balance > 0.005) { owing[o.customer] = (owing[o.customer] || 0) + o.balance; owingSum += o.balance; }
    if (o.balance < -0.005) depos += -o.balance;
  });
  var col = { Cash: 0, Transfer: 0, POS: 0 };
  pays.forEach(function (p) { if (oIn_(p.day, r) && col[p.method] !== undefined) col[p.method] += p.amount; });
  var items = officeBoot_(req, staff).items, low = [], stockValue = 0;
  items.forEach(function (it) {
    if (String(it.active).toLowerCase() === 'no') return;
    stockValue += it.stock * (it.avg || it.cost);
    if (it.reorder > 0 && it.stock <= it.reorder) low.push({ code: it.code, name: it.name, stock: it.stock, reorder: it.reorder });
  });
  var exp = officeExpenses_({ from: r.from, to: r.to }, staff);
  var topOwing = Object.keys(owing).map(function (k) { return { customer: k, balance: round2_(owing[k]) }; })
    .sort(function (a, b) { return b.balance - a.balance; }).slice(0, 8);
  return { ok: true, range: r, sales: round2_(sales), salesCount: nSales, discount: round2_(discount),
    collected: { Cash: round2_(col.Cash), Transfer: round2_(col.Transfer), POS: round2_(col.POS), total: round2_(col.Cash + col.Transfer + col.POS) },
    owing: { customers: Object.keys(owing).length, total: round2_(owingSum), top: topOwing }, deposits: round2_(depos),
    awaiting: awaiting, lowStock: low, expenses: exp.total, stockValue: round2_(stockValue),
    last7: Object.keys(days).map(function (k) { return { day: k, total: round2_(days[k]) }; }),
    byRep: Object.keys(byRep).map(function (k) { return { rep: k, total: round2_(byRep[k]) }; }).sort(function (a, b) { return b.total - a.total; }) };
}

/* =================== ORDERS, ONE ORDER, COLLECTIONS =================== */
function officeOrders_(req, staff) {
  var r = oRange_(req), want = String(req.status || 'all');
  var list = oOrders_().filter(function (o) {
    if (staff.role !== 'Owner' && o.rep !== staff.name) return false;
    if (want === 'owing') return oCounts_(o) && o.balance > 0.005;            // owing: any date
    if (!oIn_(o.day, r)) return false;
    if (want === 'awaiting') return o.status === 'Active' && o.approval === 'Awaiting approval';
    return true;
  }).sort(function (a, b) { return String(b.serverTime).localeCompare(String(a.serverTime)); });
  return { ok: true, range: r, orders: list.slice(0, 500) };
}
function officeOrder_(req, staff) {
  var id = String(req.orderId || ''); checkId_(id, 'ORD');
  var o = oOrders_().filter(function (x) { return x.orderId === id; })[0];
  if (!o) throw fail_('ORDER_NOT_FOUND', 'Order not found.');
  if (staff.role !== 'Owner' && o.rep !== staff.name) throw fail_('OWNER_ONLY', 'This is another rep\'s order.');
  return { ok: true, order: o, payments: oPays_().filter(function (p) { return p.orderId === id; }) };
}
function officePayments_(req, staff) {
  var r = oRange_(req), tot = { Cash: 0, Transfer: 0, POS: 0 };
  var list = oPays_().filter(function (p) {
    if (staff.role !== 'Owner' && p.rep !== staff.name) return false;
    return oIn_(p.day, r);
  });
  list.forEach(function (p) { if (tot[p.method] !== undefined) tot[p.method] += p.amount; });
  list.sort(function (a, b) { return String(b.serverTime).localeCompare(String(a.serverTime)); });
  return { ok: true, range: r, payments: list, totals: { Cash: round2_(tot.Cash), Transfer: round2_(tot.Transfer), POS: round2_(tot.POS),
           total: round2_(tot.Cash + tot.Transfer + tot.POS) } };
}

/* =================== DEBTORS AND STATEMENT =================== */
function officeDebtors_(req, staff) {
  var g = {}, gsm = {};
  officeBoot_(req, staff).customers.forEach(function (c) { gsm[c.name.toLowerCase()] = c.gsm; });
  oOrders_().forEach(function (o) {
    if (!oCounts_(o) || Math.abs(o.balance) < 0.005) return;
    var k = o.customer;
    if (!g[k]) g[k] = { customer: k, gsm: o.gsm || gsm[k.toLowerCase()] || '', invoices: 0, balance: 0, oldest: o.day, last: o.day };
    g[k].invoices++; g[k].balance += o.balance;
    if (o.day < g[k].oldest) g[k].oldest = o.day; if (o.day > g[k].last) g[k].last = o.day;
  });
  var list = Object.keys(g).map(function (k) { g[k].balance = round2_(g[k].balance); return g[k]; });
  return { ok: true,
    debtors: list.filter(function (x) { return x.balance > 0; }).sort(function (a, b) { return b.balance - a.balance; }),
    prepaid: list.filter(function (x) { return x.balance < 0; }).sort(function (a, b) { return a.balance - b.balance; }) };
}
function officeStatement_(req, staff) {
  var name = String(req.customer || '').trim().toLowerCase();
  if (!name) throw fail_('CUSTOMER_REQUIRED', 'Pick a customer.');
  var rows = [], ids = {};
  oOrders_().forEach(function (o) {
    if (o.customer.trim().toLowerCase() !== name || o.status !== 'Active') return;
    ids[o.orderId] = true;
    rows.push({ time: o.serverTime || o.dateTime, day: o.day, kind: 'Invoice', ref: o.orderId, rep: o.rep, debit: o.total, credit: 0, note: o.approval });
    if (o.approval === 'Rejected' || o.approval === 'Reversed')
      rows.push({ time: o.serverTime || o.dateTime, day: o.day, kind: o.approval, ref: o.orderId, rep: o.rep, debit: 0, credit: o.total, note: o.reason });
  });
  oPays_().forEach(function (p) {
    if (!ids[p.orderId]) return;
    var amt = p.amount;
    rows.push({ time: p.serverTime || p.dateTime, day: p.day, kind: p.type === 'Reversal' ? 'Payment reversed' : 'Payment (' + p.method + ')',
                ref: p.paymentId, rep: p.rep, debit: amt < 0 ? -amt : 0, credit: amt > 0 ? amt : 0, note: p.reference || p.reason });
  });
  rows.sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); });
  var bal = 0; rows.forEach(function (x) { bal = round2_(bal + x.debit - x.credit); x.balance = bal; });
  return { ok: true, customer: req.customer, rows: rows, balance: bal };
}

/* =================== SALES REPORT (Stocks Out) =================== */
function officeSales_(req, staff) {
  var r = oRange_(req), so = oTable_(CFG.SHEETS.STOCKOUT), lg = oTable_(CFG.SHEETS.STOCKLOG), out = [], byItem = {};
  if (so) so.values.forEach(function (x) {
    var day = oDay_(oGet_(so, x, 'Date') || oGet_(so, x, 'DateTime')); if (!oIn_(day, r)) return;
    out.push({ id: String(oGet_(so, x, 'ID')), day: day, time: oStamp_(oGet_(so, x, 'DateTime')), customer: String(oGet_(so, x, 'Customer')),
      type: String(oGet_(so, x, 'Transaction Type')), amount: oNum_(oGet_(so, x, 'InvoiceAmount') || oGet_(so, x, 'Invoice Amount')),
      received: oNum_(oGet_(so, x, 'Receipt Amount')), level: String(oGet_(so, x, 'Payment Level') || ''),
      mode: String(oGet_(so, x, 'Payment Mode') || ''), note: String(oGet_(so, x, 'Naration') || ''), orderId: String(oGet_(so, x, 'SourceOrderID') || '') });
  });
  if (lg) lg.values.forEach(function (x) {
    var day = oDay_(oGet_(lg, x, 'Date') || oGet_(lg, x, 'DateTime')); if (!oIn_(day, r)) return;
    var c = String(oGet_(lg, x, 'Item Code')); if (!c) return;
    if (!byItem[c]) byItem[c] = { code: c, qty: 0, amount: 0, cost: 0 };
    var q = oNum_(oGet_(lg, x, 'QTY')); byItem[c].qty += q; byItem[c].amount += oNum_(oGet_(lg, x, 'Total Amount'));
    byItem[c].cost += q * oNum_(oGet_(lg, x, 'Cost Price'));
  });
  out.sort(function (a, b) { return b.time.localeCompare(a.time); });
  var items = Object.keys(byItem).map(function (k) { var b = byItem[k]; b.amount = round2_(b.amount); b.cost = round2_(b.cost); b.profit = round2_(b.amount - b.cost); return b; })
    .sort(function (a, b) { return b.amount - a.amount; });
  var total = 0; out.forEach(function (x) { total += x.amount; });
  return { ok: true, range: r, sales: out, byItem: items, total: round2_(total) };
}

/* =================== PURCHASES (Stocks In) =================== */
function officePurchases_(req, staff) {
  var r = oRange_(req), hd = oTable_(OFFICE.SHEETS.STOCKIN), lg = oTable_(OFFICE.SHEETS.STOCKINLOG), out = {}, list = [];
  if (hd) hd.values.forEach(function (x) {
    var id = String(oGet_(hd, x, 'ID')); if (!id) return;
    var day = oDay_(oGet_(hd, x, 'Date') || oGet_(hd, x, 'DateTime')); if (!oIn_(day, r)) return;
    out[id] = { id: id, day: day, time: oStamp_(oGet_(hd, x, 'DateTime')), user: String(oGet_(hd, x, 'User')), invoiceNo: String(oGet_(hd, x, 'Invoice No')),
      supplier: String(oGet_(hd, x, 'Supplier')), total: oNum_(oGet_(hd, x, 'Total Invoice')), status: String(oGet_(hd, x, 'Invoice Status')), lines: [] };
    list.push(out[id]);
  });
  if (lg) lg.values.forEach(function (x) {
    var id = String(oGet_(lg, x, 'ID')); if (!out[id]) return;
    out[id].lines.push({ code: String(oGet_(lg, x, 'Item Code')), qty: oNum_(oGet_(lg, x, 'QTY')), cost: oNum_(oGet_(lg, x, 'Unit Price')), total: oNum_(oGet_(lg, x, 'Total Amount')) });
  });
  list.sort(function (a, b) { return b.time.localeCompare(a.time); });
  var total = 0; list.forEach(function (x) { total += x.total; });
  return { ok: true, range: r, purchases: list, total: round2_(total) };
}

// New stock received. Adds a Stocks In row and one Stocks in Log line per item; Inventory's
// formulas then raise Available Stocks and AvgCost. The ledger gets Dr Inventory / Cr how it was paid.
function officeStockIn_(req, staff) {
  var id = oId_('SIN', req.id);
  var how = String(req.pay || 'Cash');
  if (['Cash', 'Transfer', 'POS', 'Credit', 'Opening'].indexOf(how) < 0) throw fail_('BAD_METHOD', 'Pick how the stock was paid for.');
  var lines = Array.isArray(req.lines) ? req.lines : [];
  if (!lines.length || lines.length > 60) throw fail_('ITEMS_REQUIRED', 'Add at least one item.');
  return withLock_(function () {
    var hd = readTable_(OFFICE.SHEETS.STOCKIN); need_(hd, ['ID', 'DateTime', 'Date', 'Store', 'Supplier', 'Total Invoice']);
    if (hd.values.some(function (x) { return String(oGet_(hd, x, 'ID')) === id; })) return { ok: true, already: true, id: id };
    var lg = readTable_(OFFICE.SHEETS.STOCKINLOG); need_(lg, ['ID', 'ItemID', 'QTY', 'Total Amount', 'Item Code']);
    var S = readSettings_(); accountsOk_(S);
    var inv = inventoryMap_(), now = new Date(), run = {}, total = 0, rows = [];
    var day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.date || '')) ? new Date(req.date + 'T12:00:00') : now;
    lines.forEach(function (l) {
      var code = String(l.code || '').trim(), q = Number(l.qty), c = Number(l.cost);
      if (!code || !(q > 0) || !(c >= 0)) throw fail_('BAD_LINE', 'Every line needs an item, a quantity and a cost price.');
      var key = S.StoreCode + '|' + code, h = inv[key];
      if (!h) throw fail_('ITEM_NOT_IN_INVENTORY', 'Item ' + code + ' has no Inventory row. Save the item again in Products.');
      var before = run[key] !== undefined ? run[key] : (isNaN(h.avail) ? 0 : h.avail); run[key] = before + q;
      var amt = round2_(q * c); total += amt;
      rows.push({ 'DateTime': now, 'Date': day, 'Store': S.StoreCode, 'Item Code': code, 'Unit': h.unit, 'Unit Price': c, 'QTY': q,
                  'Total Amount': amt, 'New Available Stocks': before + q, 'Available Stocks': before, 'ID': id, 'ItemID': h.id, 'SII': uid8_() });
    });
    total = round2_(total);
    var sup = oClean_(req.supplier, 80) || (how === 'Opening' ? 'Opening stock' : 'Not named');
    var head = { 'ID': id, 'DateTime': now, 'Date': day, 'User': staff.name, 'Store': S.StoreCode, 'Invoice No': oClean_(req.invoiceNo, 40),
                 'Supplier': sup, 'Total Invoice': total, 'Invoice Status': how === 'Credit' ? 'Owed to supplier' : (how === 'Opening' ? 'Opening stock' : 'Paid (' + how + ')') };
    // ledger: Dr Inventory, Cr Cash / Bank / Accounts Payable / Opening Balance Equity
    var tx = readTable_(CFG.SHEETS.TXN); need_(tx, TXN_HEADERS);
    var cr = how === 'Cash' ? S.CashAccount : (how === 'Credit' ? oAccount_('Payable', '2001') : (how === 'Opening' ? oAccount_('Opening Balance Equity', '3003') : S.BankAccount));
    var desc = (how === 'Opening' ? 'Opening stock ' : 'Stock received ') + id + ' (' + sup + ')';
    var t = [txnLine_(id, S.InventoryAccount, desc, total, 0, head['Invoice No'], '', 'Purchases', id, staff.name, now),
             txnLine_(id, cr, desc, 0, total, head['Invoice No'], '', 'Purchases', id, staff.name, now)];
    t.forEach(function (x) { x['SupplierID'] = sup; });
    balanced_(t);
    appendObjects_(lg, rows);
    appendObjects_(hd, [head]);
    if (total > 0) appendObjects_(tx, t);
    // the newest cost becomes the item's purchase price (Inventory Purchase Price and Item Price)
    oSetPurchasePrices_(lines, S.StoreCode);
    SpreadsheetApp.flush();
    logAction_(staff.name, 'stockIn', id + ' | ' + total);
    return { ok: true, id: id, total: total, stock: stockSnapshot_(oKeys_(lines, S.StoreCode)) };
  });
}
function oKeys_(lines, store) { var k = {}; lines.forEach(function (l) { k[store + '|' + l.code] = l.code; }); return k; }
function oAccount_(nameOrControl, fallback) {
  var t = oTable_(CFG.SHEETS.ACC), hit = '';
  if (t) t.values.forEach(function (r) {
    if (hit) return;
    if (String(oGet_(t, r, 'Control')).trim() === nameOrControl || String(oGet_(t, r, 'AccountName')).trim() === nameOrControl) hit = String(oGet_(t, r, 'AccountCode')).trim();
  });
  return hit || fallback;
}
function oSetPurchasePrices_(lines, store) {
  var last = {}; lines.forEach(function (l) { last[String(l.code).trim()] = Number(l.cost); });
  var iv = readTable_(CFG.SHEETS.INV);
  iv.values.forEach(function (r, i) {
    var c = String(oGet_(iv, r, 'Item Code')).trim();
    if (last[c] !== undefined && String(oGet_(iv, r, 'Store')).trim() === String(store)) oSetCells_(iv, i, { 'Purchase Price': last[c] });
  });
  var it = readTable_(CFG.SHEETS.ITEM), now = Date.now();
  it.values.forEach(function (r, i) {
    var c = String(oGet_(it, r, 'Item Code')).trim();
    if (last[c] !== undefined) oSetCells_(it, i, { 'Price': last[c], 'UpdatedAt': now });
  });
}

/* =================== PRODUCTS =================== */
function officeSaveItem_(req, staff) {
  var name = oClean_(req.name, 60), cat = oClean_(req.category, 20).toUpperCase();
  var price = round2_(Number(req.price)), d50 = round2_(Number(req.d50) || 0), dN1 = round2_(Number(req.dN1) || 0);
  if (!name || !cat || !(price > 0)) throw fail_('BAD_ITEM', 'Name, network and selling price are needed.');
  return withLock_(function () {
    var S = readSettings_(), it = readTable_(CFG.SHEETS.ITEM); need_(it, ['Item Code', 'Name', 'Category', 'Sales Price', 'UpdatedAt']);
    var code = String(req.code || '').trim(), pos = -1, now = Date.now(), maxSort = 0;
    it.values.forEach(function (r, i) { if (code && String(oGet_(it, r, 'Item Code')).trim() === code) pos = i; maxSort = Math.max(maxSort, oNum_(oGet_(it, r, 'ProductNoSort'))); });
    var obj = { 'Name': name, 'Category': cat, 'Price': round2_(Number(req.cost) || 0), 'Sales Price': price,
                'Discount Price': d50 > 0 ? d50 : '', 'Discount N1': dN1 > 0 ? dN1 : '', 'Re-Order QTY': Number(req.reorder) || 0,
                'Unit': oClean_(req.unit, 20) || 'Piece', 'Active': req.active === 'No' ? 'No' : 'Yes', 'UpdatedAt': now };
    if (pos >= 0) oSetCells_(it, pos, obj);
    else {
      code = 'ITEM-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
      obj['Item Code'] = code; obj['Status'] = 'Product'; obj['ProductNoSort'] = maxSort + 1;
      appendObjects_(it, [obj]);
    }
    oEnsureInventory_(S.StoreCode, code, obj['Unit'], price, obj['Price']);
    SpreadsheetApp.flush();
    logAction_(staff.name, pos >= 0 ? 'editItem' : 'addItem', code + ' | ' + name);
    return { ok: true, code: code, added: pos < 0 };
  });
}
// One Inventory row per store + item, with the same formulas as the root sheet.
function oEnsureInventory_(store, code, unit, price, cost) {
  var iv = readTable_(CFG.SHEETS.INV); need_(iv, ['ID', 'Store', 'Item Code', 'Available Stocks', 'AvgCost']);
  var id = store + '-' + code, pos = -1;
  iv.values.forEach(function (r, i) { if (String(oGet_(iv, r, 'ID')) === id) pos = i; });
  if (pos >= 0) { oSetCells_(iv, pos, { 'Unit': unit, 'Unit Price': price }); return; }
  var row = iv.sheet.getLastRow() + 1, out = iv.headers.map(function (h) {
    if (h === 'ID') return id; if (h === 'Store') return Number(store) || store; if (h === 'Item Code') return code;
    if (h === 'Unit') return unit; if (h === 'Unit Price') return price; if (h === 'Purchase Price') return cost || '';
    if (h === 'Available Stocks') return "=SUMIFS('Stocks in Log'!$G:$G,'Stocks in Log'!$L:$L,$A" + row + ")-SUMIFS('Stocks Out Log'!$H:$H,'Stocks Out Log'!$N:$N,$A" + row + ")";
    if (h === 'AvgCost') return "=IFERROR(SUMIFS('Stocks in Log'!$H:$H,'Stocks in Log'!$L:$L,$A" + row + ")/SUMIFS('Stocks in Log'!$G:$G,'Stocks in Log'!$L:$L,$A" + row + "),$H" + row + ")";
    return '';
  });
  iv.sheet.getRange(row, 1, 1, out.length).setValues([out]);
}

/* =================== CUSTOMERS AND SUPPLIERS =================== */
function officeSaveCustomer_(req, staff) {
  var name = oClean_(req.name, 60), gsm = String(req.gsm || '').replace(/[^\d+]/g, '').slice(0, 15);
  if (!name) throw fail_('CUSTOMER_REQUIRED', 'Type the customer\'s name.');
  return withLock_(function () {
    var t = readTable_(CFG.SHEETS.CUST); need_(t, ['ID', 'CustomerName', 'UpdatedAt']);
    var id = String(req.id || '').trim(), pos = -1, max = 0, dup = false;
    t.values.forEach(function (r, i) {
      var rid = String(oGet_(t, r, 'ID')).trim(); if (id && rid === id) pos = i;
      if (/^\d+$/.test(rid)) max = Math.max(max, Number(rid));
      if (String(oGet_(t, r, 'CustomerName')).trim().toLowerCase() === name.toLowerCase() && rid !== id) dup = true;
    });
    if (dup) throw fail_('DUPLICATE', 'A customer with this name already exists.');
    var obj = { 'CustomerName': name, 'GSM Number': gsm, 'Address': oClean_(req.address, 120), 'Gender': oClean_(req.gender, 10),
                'Contact Person': oClean_(req.contact, 60), 'UpdatedAt': Date.now() };
    if (pos >= 0) oSetCells_(t, pos, obj);
    else {
      id = String(max + 1); obj['ID'] = id; obj['DateTime'] = new Date(); obj['IdentificationNumber'] = 'CUST/' + id + (obj['Gender'] ? ' ' + obj['Gender'].charAt(0).toUpperCase() : '');
      obj['Customer Unit'] = 'PRODUCTS';
      appendObjects_(t, [obj]);
    }
    SpreadsheetApp.flush();
    logAction_(staff.name, pos >= 0 ? 'editCustomer' : 'addCustomer', id + ' | ' + name);
    return { ok: true, id: id, added: pos < 0 };
  });
}
function officeSaveSupplier_(req, staff) {
  var name = oClean_(req.name, 80); if (!name) throw fail_('BAD_SUPPLIER', 'Type the supplier\'s name.');
  return withLock_(function () {
    var t = readTable_(OFFICE.SHEETS.SUP); need_(t, ['ID', 'Supplier']);
    var id = String(req.id || '').trim(), pos = -1;
    t.values.forEach(function (r, i) { if (id && String(oGet_(t, r, 'ID')) === id) pos = i; });
    var obj = { 'Supplier': name, 'GSM Number': String(req.gsm || '').replace(/[^\d+]/g, '').slice(0, 15), 'Address': oClean_(req.address, 120) };
    if (pos >= 0) oSetCells_(t, pos, obj);
    else { id = 'SUP' + uid8_().toUpperCase(); obj['ID'] = id; obj['DateTime'] = new Date(); appendObjects_(t, [obj]); }
    SpreadsheetApp.flush();
    return { ok: true, id: id };
  });
}

/* =================== EXPENSES =================== */
function officeExpenses_(req, staff) {
  var r = oRange_(req), hd = oTable_(OFFICE.SHEETS.EXP), it = oTable_(OFFICE.SHEETS.EXPITEM), map = {}, list = [], byCat = {};
  if (hd) hd.values.forEach(function (x) {
    var id = String(oGet_(hd, x, 'ExpenseID')); if (!id) return;
    var day = oDay_(oGet_(hd, x, 'Date') || oGet_(hd, x, 'DateTime')); if (!oIn_(day, r)) return;
    map[id] = { id: id, day: day, payee: String(oGet_(hd, x, 'PayeeName')), gsm: String(oGet_(hd, x, 'GSM_Add') || ''), user: String(oGet_(hd, x, 'UEmail') || ''),
                status: String(oGet_(hd, x, 'Status') || ''), notes: String(oGet_(hd, x, 'Notes') || ''), lines: [], total: 0 };
    list.push(map[id]);
  });
  if (it) it.values.forEach(function (x) {
    var e = map[String(oGet_(it, x, 'ExpenseID'))]; if (!e) return;
    var amt = round2_(oNum_(oGet_(it, x, 'Rate')) * (oNum_(oGet_(it, x, 'Quantity')) || 1)), c = String(oGet_(it, x, 'Category') || 'Other');
    e.lines.push({ category: c, description: String(oGet_(it, x, 'Description') || ''), rate: oNum_(oGet_(it, x, 'Rate')), qty: oNum_(oGet_(it, x, 'Quantity')) || 1, amount: amt });
    e.total = round2_(e.total + amt); byCat[c] = round2_((byCat[c] || 0) + amt);
  });
  list.sort(function (a, b) { return b.day.localeCompare(a.day); });
  var total = 0; list.forEach(function (e) { total += e.total; });
  return { ok: true, range: r, expenses: list, total: round2_(total),
           byCategory: Object.keys(byCat).map(function (k) { return { category: k, total: byCat[k] }; }).sort(function (a, b) { return b.total - a.total; }) };
}
function officeSaveExpense_(req, staff) {
  var id = oId_('EXP', req.id), lines = Array.isArray(req.lines) ? req.lines : [];
  if (!lines.length || lines.length > 30) throw fail_('ITEMS_REQUIRED', 'Add at least one expense line.');
  return withLock_(function () {
    var hd = readTable_(OFFICE.SHEETS.EXP); need_(hd, ['ExpenseID', 'PayeeName', 'Date']);
    if (hd.values.some(function (x) { return String(oGet_(hd, x, 'ExpenseID')) === id; })) return { ok: true, already: true, id: id };
    var it = readTable_(OFFICE.SHEETS.EXPITEM); need_(it, ['ItemID', 'ExpenseID', 'Category', 'Rate', 'Quantity']);
    var now = new Date(), day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.date || '')) ? new Date(req.date + 'T12:00:00') : now, total = 0;
    var rows = lines.map(function (l) {
      var rate = round2_(Number(l.rate)), q = Number(l.qty) || 1;
      if (!(rate > 0) || !(q > 0)) throw fail_('BAD_LINE', 'Every line needs an amount.');
      total += rate * q;
      return { 'ItemID': uid8_(), 'ExpenseID': id, 'Category': oClean_(l.category, 40) || 'Other', 'Description': oClean_(l.description, 120), 'Rate': rate, 'Quantity': q };
    });
    appendObjects_(hd, [{ 'ExpenseID': id, 'PayeeName': oClean_(req.payee, 80) || 'Not named', 'GSM_Add': oClean_(req.gsm, 60), 'Date': day,
                          'DateTime': now, 'UEmail': staff.name, 'Status': oClean_(req.method, 20) || 'Cash', 'Notes': oClean_(req.notes, 200) }]);
    appendObjects_(it, rows);
    SpreadsheetApp.flush();
    logAction_(staff.name, 'expense', id + ' | ' + round2_(total));
    return { ok: true, id: id, total: round2_(total) };
  });
}

/* =================== STAFF (owner only; never returns PINs or hashes) =================== */
function officeStaffList_(req, staff) {
  var t = readTable_(CFG.SHEETS.STAFF), out = [];
  t.values.forEach(function (r) {
    var n = String(oGet_(t, r, 'Staff Name')).trim(); if (!n) return;
    out.push({ staffId: String(oGet_(t, r, 'StaffID')), idn: String(oGet_(t, r, 'Staff IDN') || ''), name: n,
               gsm: String(oGet_(t, r, 'WhatsApp GSM') || ''), role: String(oGet_(t, r, 'StaffRole') || ''), appRole: /^super\s*admin$/i.test(String(oGet_(t, r, 'StaffRole')).trim()) ? 'Super' : normalizeRole_(oGet_(t, r, 'StaffRole')),
               address: String(oGet_(t, r, 'Address') || ''), hasPin: !!oGet_(t, r, 'PinHash'),
               plainPassword: !!String(oGet_(t, r, 'Password') || '').trim() });     // only a warning flag, never the value
  });
  return { ok: true, staff: out };
}
function officeSaveStaff_(req, staff) {
  var name = oClean_(req.name, 60), role = oClean_(req.role, 30), pin = String(req.pin || '').trim();
  if (!name || !role) throw fail_('BAD_STAFF', 'Name and role are needed.');
  if (pin && !/^\d{4,8}$/.test(pin)) throw fail_('BAD_PIN', 'PIN must be 4 to 8 digits.');
  return withLock_(function () {
    var t = readTable_(CFG.SHEETS.STAFF); need_(t, ['StaffID', 'Staff Name', 'StaffRole', 'PinHash', 'UpdatedAt']);
    var sid = String(req.staffId || '').trim(), pos = -1, max = 0, dup = false;
    t.values.forEach(function (r, i) {
      var id = String(oGet_(t, r, 'StaffID')).trim(); if (sid && id === sid) pos = i;
      if (/^\d+$/.test(id)) max = Math.max(max, Number(id));
      if (String(oGet_(t, r, 'Staff Name')).trim().toLowerCase() === name.toLowerCase() && id !== sid) dup = true;
    });
    if (dup) throw fail_('DUPLICATE', 'A staff member with this name already exists.');
    var renamed = pos >= 0 && String(oGet_(t, t.values[pos], 'Staff Name')).trim() !== name;
    if ((pos < 0 || renamed) && !pin) throw fail_('PIN_REQUIRED', pos < 0 ? 'Give the new staff member a PIN.' : 'A new name needs a new PIN.');
    var obj = { 'Staff Name': name, 'StaffRole': role, 'WhatsApp GSM': String(req.gsm || '').replace(/[^\d+]/g, '').slice(0, 15),
                'Address': oClean_(req.address, 120), 'Email': oClean_(req.email, 80), 'UpdatedAt': Date.now() };
    if (pin) { obj['PinHash'] = hashPin_(name, pin); obj['PIN'] = '(set)'; }
    if (pos >= 0) oSetCells_(t, pos, obj);
    else {
      sid = String(max + 1); obj['StaffID'] = sid; obj['Staff IDN'] = 'STAFF/' + ('00' + sid).slice(-3); obj['DateTime'] = new Date();
      appendObjects_(t, [obj]);
    }
    SpreadsheetApp.flush();
    logAction_(staff.name, pos >= 0 ? 'editStaff' : 'addStaff', sid + ' | ' + name + (pin ? ' | PIN set' : ''));
    return { ok: true, staffId: sid, added: pos < 0 };
  });
}

/* =================== CUSTOMERS APP =================== */
// CustomerAccess and CustomerRequests are new tabs. They are made the first time they are needed.
var CACCESS_HEADERS = ['CustomerID', 'CustomerName', 'PinHash', 'Status', 'TokenHash', 'TokenUntil', 'LastSignIn', 'Fails', 'LockUntil', 'UpdatedAt'];
var CREQ_HEADERS = ['RequestID', 'Time', 'CustomerID', 'Customer', 'GSM', 'Kind', 'Text', 'Status', 'Reply', 'ClosedBy', 'ClosedAt'];
function oEnsureTab_(name, headers) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var t = readTable_(name); need_(t, headers); return t;
}
function oSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { var h = (b < 0 ? b + 256 : b).toString(16); return h.length === 1 ? '0' + h : h; }).join('');
}
function oCustomer_(idOrName) {
  var key = String(idOrName || '').trim().toLowerCase(), t = readTable_(CFG.SHEETS.CUST), hit = null;
  t.values.forEach(function (r) {
    var id = String(oGet_(t, r, 'ID')).trim(), n = String(oGet_(t, r, 'CustomerName')).trim();
    if (!hit && id && (id.toLowerCase() === key || n.toLowerCase() === key)) hit = { id: id, name: n, gsm: String(oGet_(t, r, 'GSM Number') || ''), address: String(oGet_(t, r, 'Address') || '') };
  });
  return hit;
}

function customerRoute_(req, a) {
  if (a === 'customer.login') return customerLogin_(req);
  var me = customerFromToken_(req.token);
  if (a === 'customer.boot') return customerBoot_(req, me);
  if (a === 'customer.order') return customerOrder_(req, me);
  if (a === 'customer.request') return customerRequest_(req, me);
  if (a === 'customer.statement') return officeStatement_({ customer: me.name }, { name: me.name, role: 'Owner' });
  if (a === 'customer.logout') { customerClearToken_(me.id); return { ok: true }; }
  throw fail_('UNKNOWN_ACTION');
}
function customerLogin_(req) {
  var id = String(req.customerId || '').trim(), pin = String(req.pin || '').trim();
  if (!id || !/^\d{4,8}$/.test(pin)) throw fail_('BAD_LOGIN', 'Wrong customer ID or PIN.');
  return withLock_(function () {
    var t = oEnsureTab_(OFFICE.SHEETS.CACCESS, CACCESS_HEADERS), pos = -1;
    t.values.forEach(function (r, i) { if (String(oGet_(t, r, 'CustomerID')).trim().toLowerCase() === id.toLowerCase()) pos = i; });
    if (pos < 0) throw fail_('BAD_LOGIN', 'Wrong customer ID or PIN.');
    var r = t.values[pos], now = Date.now();
    if (String(oGet_(t, r, 'Status')) !== 'Active') throw fail_('BLOCKED', 'This account is not active. Please call the shop.');
    if (Number(oGet_(t, r, 'LockUntil')) > now) throw fail_('LOCKED', 'Too many wrong PINs. Try again in 30 minutes.');
    var cid = String(oGet_(t, r, 'CustomerID')).trim();
    if (hashPin_('cust:' + cid, pin) !== String(oGet_(t, r, 'PinHash'))) {
      var f = (Number(oGet_(t, r, 'Fails')) || 0) + 1;
      oSetCells_(t, pos, { 'Fails': f >= OFFICE.CUST_MAX_FAILS ? 0 : f, 'LockUntil': f >= OFFICE.CUST_MAX_FAILS ? now + OFFICE.CUST_LOCK_MIN * 60000 : '' });
      throw fail_('BAD_LOGIN', 'Wrong customer ID or PIN.');
    }
    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    oSetCells_(t, pos, { 'TokenHash': oSha_(token), 'TokenUntil': now + OFFICE.CUST_TOKEN_DAYS * 86400000, 'LastSignIn': fmt_(new Date()), 'Fails': 0, 'LockUntil': '' });
    var c = oCustomer_(cid) || { id: cid, name: String(oGet_(t, r, 'CustomerName')) };
    return { ok: true, token: token, id: c.id, name: c.name };
  });
}
function customerFromToken_(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) throw fail_('SIGNED_OUT', 'Please sign in again.');
  var h = oSha_(token), t = oTable_(OFFICE.SHEETS.CACCESS), me = null, now = Date.now();
  if (t) t.values.forEach(function (r) {
    if (String(oGet_(t, r, 'TokenHash')) === h && Number(oGet_(t, r, 'TokenUntil')) > now && String(oGet_(t, r, 'Status')) === 'Active') me = String(oGet_(t, r, 'CustomerID')).trim();
  });
  if (!me) throw fail_('SIGNED_OUT', 'Please sign in again.');
  var c = oCustomer_(me); if (!c) throw fail_('SIGNED_OUT', 'Please sign in again.');
  return c;
}
function customerClearToken_(id) {
  withLock_(function () {
    var t = oEnsureTab_(OFFICE.SHEETS.CACCESS, CACCESS_HEADERS);
    t.values.forEach(function (r, i) { if (String(oGet_(t, r, 'CustomerID')).trim() === id) oSetCells_(t, i, { 'TokenHash': '', 'TokenUntil': '' }); });
  });
}
function customerBoot_(req, me) {
  var b = officeBoot_(req, { name: me.name, role: 'Rep' }), S = {}; try { S = readSettings_(); } catch (e) { S = {}; }
  var shop = { phone: '', whatsapp: '' }, st = oTable_(CFG.SHEETS.SET);
  if (st) st.values.forEach(function (r) { var k = String(oGet_(st, r, 'Setting')).trim(); if (k === 'ShopPhone') shop.phone = String(oGet_(st, r, 'Value')); if (k === 'ShopWhatsApp') shop.whatsapp = String(oGet_(st, r, 'Value')); });
  var prices = b.items.filter(function (i) { return String(i.active).toLowerCase() !== 'no' && i.price > 0; })
    .map(function (i) { return { code: i.code, name: i.name, category: i.category, price: i.price, sort: i.sort }; })
    .sort(function (x, y) { return (x.sort || 999) - (y.sort || 999); });
  var key = me.name.toLowerCase(), cut = Utilities.formatDate(new Date(Date.now() - 90 * 86400000), CFG.TZ, 'yyyy-MM-dd'), orders = [], bal = 0;
  oOrders_().forEach(function (o) {
    if (o.customer.trim().toLowerCase() !== key || o.status !== 'Active') return;
    if (oCounts_(o)) bal += o.balance;
    if (o.day >= cut) orders.push({ orderId: o.orderId, day: o.day, time: o.serverTime || o.dateTime, total: o.total, paid: o.paid, balance: o.balance,
      approval: o.approval, payStatus: o.payStatus, fromApp: o.rep === OFFICE.CUST_REP, items: o.items.map(function (i) { return { name: i.name, qty: i.qty, lineTotal: i.lineTotal }; }) });
  });
  orders.sort(function (x, y) { return String(y.time).localeCompare(String(x.time)); });
  var reqs = [], rq = oTable_(OFFICE.SHEETS.CREQ);
  if (rq) rq.values.forEach(function (r) {
    if (String(oGet_(rq, r, 'CustomerID')).trim() !== me.id) return;
    reqs.push({ id: String(oGet_(rq, r, 'RequestID')), time: oStamp_(oGet_(rq, r, 'Time')), kind: String(oGet_(rq, r, 'Kind')), text: String(oGet_(rq, r, 'Text')),
                status: String(oGet_(rq, r, 'Status')), reply: String(oGet_(rq, r, 'Reply') || '') });
  });
  reqs.sort(function (x, y) { return y.time.localeCompare(x.time); });
  // Bank-style account page: every order and payment with the running balance (newest 400 lines).
  var led = officeStatement_({ customer: me.name }, { name: me.name, role: 'Owner' });
  return { ok: true, me: me, prices: prices, orders: orders.slice(0, 60), balance: round2_(bal), requests: reqs.slice(0, 40), shop: shop, today: oToday_(),
           ledger: led.rows.slice(-400).map(function (x) { return { time: String(x.time), day: x.day || String(x.time).slice(0, 10), kind: x.kind, ref: x.ref, debit: x.debit, credit: x.credit, balance: x.balance, note: String(x.note || '') }; }) };
}
// An order from the Customers app: priced on the server at the Normal price, waits for the owner's approval.
function customerOrder_(req, me) {
  var id = String(req.id || ''); checkId_(id, 'ORD');
  var lines = Array.isArray(req.items) ? req.items : [];
  if (!lines.length || lines.length > 40) throw fail_('ITEMS_REQUIRED', 'Add at least one item.');
  return withLock_(function () {
    var ot = readTable_(CFG.SHEETS.ORDERS); need_(ot, ORDER_HEADERS.concat(APPROVAL_COLS));
    if (ot.values.some(function (r) { return String(oGet_(ot, r, 'OrderID')) === id; })) return { ok: true, already: true, orderId: id };
    var it = readTable_(CFG.SHEETS.ITEM), price = {};
    it.values.forEach(function (r) { var c = String(oGet_(it, r, 'Item Code')).trim(); if (c && String(oGet_(it, r, 'Active')).toLowerCase() !== 'no') price[c] = { p: oNum_(oGet_(it, r, 'Sales Price')), n: String(oGet_(it, r, 'Name')), c: String(oGet_(it, r, 'Category')).toUpperCase() }; });
    var items = [], total = 0;
    lines.forEach(function (l) {
      var c = String(l.code || '').trim(), q = Math.floor(Number(l.qty)), hit = price[c];
      if (!hit || !(hit.p > 0)) throw fail_('BAD_LINE', 'An item in your order is no longer on the price list. Please refresh.');
      if (!(q > 0) || q > 100000) throw fail_('BAD_LINE', 'Check the quantity.');
      var lt = round2_(q * hit.p); total += lt;
      items.push({ code: c, name: hit.n, category: hit.c, priceMode: 'normal', listPrice: hit.p, price: hit.p, qty: q, lineTotal: lt });
    });
    total = round2_(total);
    var now = fmt_(new Date());
    appendObjects_(ot, [{ 'OrderID': id, 'DateTime': new Date().toISOString(), 'ServerTime': now, 'Rep': OFFICE.CUST_REP, 'Customer': me.name,
      'Customer GSM': me.gsm, 'Items (JSON)': JSON.stringify(items), 'Total': total, 'DeviceID': 'CUSTAPP', 'SyncedAt': now, 'Status': 'Active',
      'DeleteReason': '', 'DeletedBy': '', 'Paid': 0, 'Balance': total, 'PayStatus': 'Unpaid', 'Discount': 0, 'ApprovalStatus': 'Awaiting approval', 'Posted': 'No' }]);
    SpreadsheetApp.flush();
    logAction_(me.name, 'customerOrder', id + ' | ' + total);
    return { ok: true, orderId: id, total: total };
  });
}
function customerRequest_(req, me) {
  var kind = oClean_(req.kind, 40) || 'Message', text = oClean_(req.text, 600);
  if (!text) throw fail_('TEXT_REQUIRED', 'Type your message.');
  return withLock_(function () {
    var t = oEnsureTab_(OFFICE.SHEETS.CREQ, CREQ_HEADERS), id = 'REQ' + uid8_().toUpperCase();
    appendObjects_(t, [{ 'RequestID': id, 'Time': fmt_(new Date()), 'CustomerID': me.id, 'Customer': me.name, 'GSM': me.gsm, 'Kind': kind, 'Text': text, 'Status': 'Open' }]);
    SpreadsheetApp.flush();
    return { ok: true, id: id };
  });
}
function officeCustAccess_(req, staff) {
  var t = oTable_(OFFICE.SHEETS.CACCESS), out = [];
  if (t) t.values.forEach(function (r) { var id = String(oGet_(t, r, 'CustomerID')).trim(); if (id) out.push({ id: id, name: String(oGet_(t, r, 'CustomerName')), status: String(oGet_(t, r, 'Status')), last: String(oGet_(t, r, 'LastSignIn') || '') }); });
  var cut = Utilities.formatDate(new Date(Date.now() - 30 * 86400000), CFG.TZ, 'yyyy-MM-dd'), n = 0;
  oOrders_().forEach(function (o) { if (o.rep === OFFICE.CUST_REP && o.day >= cut) n++; });
  return { ok: true, access: out, appOrders: n };
}
function officeCustPin_(req, staff) {
  return withLock_(function () {
    var t = oEnsureTab_(OFFICE.SHEETS.CACCESS, CACCESS_HEADERS);
    if (req.status) {                                         // block or allow again
      var done = false;
      t.values.forEach(function (r, i) { if (String(oGet_(t, r, 'CustomerID')).trim() === String(req.id)) { oSetCells_(t, i, { 'Status': req.status === 'Blocked' ? 'Blocked' : 'Active', 'TokenHash': '', 'TokenUntil': '', 'UpdatedAt': Date.now() }); done = true; } });
      if (!done) throw fail_('NOT_FOUND', 'Customer not found.');
      logAction_(staff.name, 'custAccess', req.id + ' | ' + req.status);
      return { ok: true };
    }
    var c = oCustomer_(req.customer), pin = String(req.pin || '').trim();
    if (!c) throw fail_('NOT_FOUND', 'Pick a customer from the list.');
    if (!/^\d{6}$/.test(pin)) throw fail_('BAD_PIN', 'The app PIN must be 6 digits.');
    var pos = -1; t.values.forEach(function (r, i) { if (String(oGet_(t, r, 'CustomerID')).trim() === c.id) pos = i; });
    var obj = { 'CustomerID': c.id, 'CustomerName': c.name, 'PinHash': hashPin_('cust:' + c.id, pin), 'Status': 'Active', 'TokenHash': '', 'TokenUntil': '', 'Fails': 0, 'LockUntil': '', 'UpdatedAt': Date.now() };
    if (pos >= 0) oSetCells_(t, pos, obj); else appendObjects_(t, [obj]);
    SpreadsheetApp.flush();
    logAction_(staff.name, 'custPin', c.id + ' | ' + c.name);
    return { ok: true, id: c.id, name: c.name };
  });
}
function officeCustRequests_(req, staff) {
  var t = oTable_(OFFICE.SHEETS.CREQ), out = [];
  if (t) t.values.forEach(function (r) {
    var id = String(oGet_(t, r, 'RequestID')); if (!id) return;
    out.push({ id: id, time: oStamp_(oGet_(t, r, 'Time')), customer: String(oGet_(t, r, 'Customer')), gsm: String(oGet_(t, r, 'GSM') || ''), kind: String(oGet_(t, r, 'Kind')),
               text: String(oGet_(t, r, 'Text')), status: String(oGet_(t, r, 'Status')), reply: String(oGet_(t, r, 'Reply') || '') });
  });
  out.sort(function (a, b) { return (a.status === 'Done' ? 1 : 0) - (b.status === 'Done' ? 1 : 0) || b.time.localeCompare(a.time); });
  return { ok: true, requests: out.slice(0, 200) };
}
function officeCustRequestDone_(req, staff) {
  return withLock_(function () {
    var t = oEnsureTab_(OFFICE.SHEETS.CREQ, CREQ_HEADERS), done = false;
    t.values.forEach(function (r, i) { if (String(oGet_(t, r, 'RequestID')) === String(req.id)) { oSetCells_(t, i, { 'Status': 'Done', 'Reply': oClean_(req.reply, 300), 'ClosedBy': staff.name, 'ClosedAt': fmt_(new Date()) }); done = true; } });
    if (!done) throw fail_('NOT_FOUND', 'Request not found.');
    return { ok: true };
  });
}
