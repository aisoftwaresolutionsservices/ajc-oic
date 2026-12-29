/* AJC Office web app v1.0 — Auwal Jogana Communication
   One page per AppSheet menu button: open office/#overview, #items, #purchases, #sales, #orders,
   #collections, #debtors, #statement, #customers, #expenses, #reprint, #staff, #custapp.
   Talks to Office.gs (same Apps Script web app as the phone app, settings in ../settings.js).
   80% offline: every list is kept on this device; new customers, stock in, expenses and suppliers
   wait in an outbox when there is no signal and are sent when the signal returns.
   Powered by AHLIY IMAM Software Solutions. */
(function () {
  'use strict';
  var CFG = window.OIC_SETTINGS || {};
  var IMG = window.AJC_IMG || { logo: '../logo.jpg', ais: '../ais.jpg' };
  var BIZ = 'Auwal Jogana Communication';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return '\u20a6' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(n) { return Number(n || 0).toLocaleString('en-NG'); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return dayStr(new Date()); }
  function addDays(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return dayStr(d); }
  function niceDay(s) { if (!s) return ''; var d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function niceTime(s) { s = String(s || ''); var d = new Date(s.length === 19 ? s.replace(' ', 'T') : s); return isNaN(d) ? s : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function rand(n) { var c = 'abcdefghijklmnopqrstuvwxyz0123456789', a = new Uint8Array(n), s = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += c[a[i] % c.length]; return s; }
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('ajcOffice:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('ajcOffice:' + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } },
    del: function (k) { try { localStorage.removeItem('ajcOffice:' + k); } catch (e) { /* ignore */ } }
  };
  var DEV = LS.get('dev') || ('W' + rand(7)); LS.set('dev', DEV);
  function newId(p) { return p + '-' + DEV + '-' + Date.now() + '-' + rand(5); }

  /* ---------------- talking to the server ---------------- */
  function online() { return navigator.onLine !== false; }
  function rawCall(body) {
    if (window.AJC_DEMO_SERVER) return window.AJC_DEMO_SERVER(body);       // the click-through demo answers in the page
    return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) { return r.json(); });
  }
  function api(action, body) {
    var b = Object.assign({ action: action, syncKey: CFG.SYNC_KEY, deviceId: DEV, token: st.token }, body || {});
    busy(1);
    return rawCall(b).then(function (res) {
      busy(-1);
      if (!res || !res.ok) {
        var e = new Error((res && res.message) || (res && res.error) || 'Server error'); e.code = res && res.error;
        if (e.code === 'SIGNED_OUT') { signOut(true); }
        throw e;
      }
      return res;
    }, function (err) { busy(-1); var e = new Error('No signal'); e.net = true; throw e; });
  }
  // Read: answer from the server, and keep a copy. With no signal, show the kept copy.
  function read(action, body) {
    var key = action + '|' + JSON.stringify(body || {});
    if (!online()) { var c = LS.get('c:' + key); if (c) { c.data._offline = c.at; return Promise.resolve(c.data); } return Promise.reject(new Error('No signal and no copy kept on this device yet.')); }
    return api(action, body).then(function (res) { LS.set('c:' + key, { at: Date.now(), data: res }); return res; }, function (e) {
      if (e.net) { var c = LS.get('c:' + key); if (c) { c.data._offline = c.at; return c.data; } }
      throw e;
    });
  }
  // Write that may wait: when there is no signal it goes into the outbox.
  var QUEUEABLE = { 'office.saveCustomer': 1, 'office.stockIn': 1, 'office.saveExpense': 1, 'office.saveSupplier': 1 };
  function write(action, body) {
    if (QUEUEABLE[action] && !online()) { queue(action, body); return Promise.resolve({ ok: true, queued: true }); }
    return api(action, body).catch(function (e) {
      if (e.net && QUEUEABLE[action]) { queue(action, body); return { ok: true, queued: true }; }
      throw e;
    });
  }
  function queue(action, body) { var q = LS.get('outbox', []); q.push({ action: action, body: body, at: Date.now() }); LS.set('outbox', q); paintNet(); }
  var flushing = false;
  function flush() {
    if (flushing || !online() || !st.token) return Promise.resolve();
    var q = LS.get('outbox', []); if (!q.length) return Promise.resolve();
    flushing = true;
    var left = [], sent = 0;
    return q.reduce(function (p, job) {
      return p.then(function () {
        return api(job.action, job.body).then(function () { sent++; }, function (e) { if (e.net) left.push(job); else { job.error = e.message; left.push(job); } });
      });
    }, Promise.resolve()).then(function () {
      LS.set('outbox', left); flushing = false; paintNet();
      if (sent) { toast(sent + ' saved record' + (sent > 1 ? 's' : '') + ' sent to the office sheet.'); loadBoot(true); }
    });
  }
  window.addEventListener('online', function () { paintNet(); flush(); });
  window.addEventListener('offline', paintNet);

  var busyN = 0;
  function busy(d) { busyN = Math.max(0, busyN + d); document.body.classList.toggle('busy', busyN > 0); }
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { t.style.display = 'none'; }, 3800); }
  function friendly(e) {
    var m = String(e && e.message || e || '');
    if (/BAD_LOGIN/.test(m) || /Wrong staff name or PIN/.test(m)) return 'Wrong staff name or PIN.';
    if (/BAD_KEY/.test(m)) return 'This app is not linked to the office sheet yet (sync key).';
    if (/LOCKED|Too many/.test(m)) return 'Too many wrong PINs. Wait 10 minutes.';
    if (/OWNER_ONLY/.test(m)) return 'Only the owner can do this.';
    return m.replace(/^[A-Z_]+:\s*/, '');
  }

  /* ---------------- state and pages ---------------- */
  var st = { token: null, me: null, boot: null, page: 'overview', range: {}, filter: {}, data: {} };
  var PAGES = [
    { id: 'overview', tab: 'Overview', title: 'Business overview', owner: 1 },
    { id: 'items', tab: 'Products & stock', title: 'Products and stock' },
    { id: 'purchases', tab: 'Stock in', title: 'Stock in (purchases)', owner: 1 },
    { id: 'sales', tab: 'Sales report', title: 'Sales report', owner: 1 },
    { id: 'orders', tab: 'Current orders', title: 'Current orders' },
    { id: 'collections', tab: 'Collections', title: 'Daily collections' },
    { id: 'debtors', tab: 'Debtors', title: 'Debtors and prepaid list' },
    { id: 'statement', tab: 'Statement', title: 'Statement of account' },
    { id: 'customers', tab: 'Customers', title: 'Customers' },
    { id: 'expenses', tab: 'Expenses', title: 'Daily expenses', owner: 1 },
    { id: 'reprint', tab: 'Reprint', title: 'Reprint invoice or receipt' },
    { id: 'staff', tab: 'Staff', title: 'Authorized staff', owner: 1 },
    { id: 'custapp', tab: 'Customers app', title: 'Customers app', owner: 1 }
  ];
  function isOwner() { return st.me && st.me.role === 'Owner'; }
  function isSuper() { return !!(st.me && st.me.super); }        // Imam, the system's super admin: above the owner
  function roleLabel() { return isSuper() ? 'Super admin' : isOwner() ? 'Owner' : 'Sales rep'; }
  // A pick-list (dropdown). opts: strings or [value, label]. With other: adds "Other (type it)" and a box under it.
  function sel(id, opts, val, first, other, attrs) {
    var have = false, h = (first ? '<option value="">' + esc(first) + '</option>' : '') + opts.map(function (o) {
      var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; if (String(v) === String(val)) have = true;
      return '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(l) + '</option>';
    }).join('');
    if (val && !have) h += '<option value="' + esc(val) + '" selected>' + esc(val) + '</option>';
    if (other) h += '<option value="__new">' + esc(other) + '</option>';
    return '<select id="' + id + '"' + (attrs || '') + (other ? ' data-other="' + id + 'New"' : '') + '>' + h + '</select>' + (other ? '<input id="' + id + 'New" hidden placeholder="Type it here" style="margin-top:6px">' : '');
  }
  function pick(id) { var e = $(id); if (!e) return ''; if (e.value === '__new') { var n = $(id + 'New'); return n ? n.value.trim() : ''; } return e.value; }
  document.addEventListener('change', function (e) { var o = e.target.dataset && e.target.dataset.other; if (o && $(o)) { $(o).hidden = e.target.value !== '__new'; if (!$(o).hidden) $(o).focus(); } });
  function custNames() { return (st.boot.customers || []).filter(function (c) { return c.id !== st.boot.settings.walkInId; }).map(function (c) { return c.name; }).sort(); }
  function allowed(p) { return !p.owner || isOwner(); }
  function pageOf(id) { return PAGES.filter(function (p) { return p.id === id; })[0]; }
  function rng(id) { if (!st.range[id]) st.range[id] = { from: today(), to: today() }; return st.range[id]; }

  /* ---------------- sign-in ---------------- */
  function loginView(msg) {
    var last = LS.get('lastName', '');
    $('app').innerHTML = '<div class="login-wrap"><div class="login-card"><div class="login-top"><img src="' + IMG.logo + '" alt="' + BIZ + ' logo"><h1>' + BIZ + '</h1><p>Office · Orders Intelligent Calculator</p></div>' +
      '<form class="login-body" id="lf"><label for="lname">Staff name</label><input id="lname" autocomplete="username" value="' + esc(last) + '" placeholder="As written in the staff list">' +
      '<label for="lpin">PIN</label><input id="lpin" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" placeholder="Your PIN">' +
      '<button class="btn full" id="lbtn">Sign in</button><div class="err" id="lerr">' + esc(msg || '') + '</div>' +
      '<p class="hint" style="margin:4px 0 0">Use the same name and PIN as the OIC phone app. You stay signed in for 6 hours on this device.</p></form>' +
      '<div class="powered"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div>' + (window.AJC_DEMO_LOGINS || '') + '</div>';
    $('lf').onsubmit = function (e) {
      e.preventDefault();
      var name = $('lname').value.trim(), pin = $('lpin').value.trim();
      if (!name || !pin) return;
      $('lbtn').disabled = true; $('lerr').textContent = '';
      if (!online()) { $('lerr').textContent = 'Signing in needs a signal.'; $('lbtn').disabled = false; return; }
      api('office.login', { staff: name, pin: pin }).then(function (res) {
        if (res.role !== 'Owner') return repHandoff(res, name, pin);         // reps work on the OIC phone app (the calculator)
        st.token = res.token; st.me = { name: res.name, role: res.role, super: !!res.super };
        if (window.AJC_REP_HANDOFF) st.demoPin = pin;                       // demo page only: lets "+ New order" open the calculator signed in
        LS.set('session', { token: res.token, me: st.me, at: Date.now() }); LS.set('lastName', res.name);
        start();
      }).catch(function (err) { $('lbtn').disabled = false; $('lpin').value = ''; $('lerr').textContent = friendly(err); });
    };
  }
  // A sales rep signs in here: send them to the OIC calculator, where they take orders and payments.
  function repHandoff(res, name, pin) {
    LS.set('lastName', res.name);
    rawCall({ action: 'office.logout', syncKey: CFG.SYNC_KEY, deviceId: DEV, token: res.token }).catch(function () {});
    if (window.AJC_REP_HANDOFF) { $('lbtn').disabled = false; $('lpin').value = ''; return window.AJC_REP_HANDOFF(name, pin); }
    location.href = '../';
  }
  function signOut(expired) {
    if (st.token && !expired) api('office.logout', {}).catch(function () {});
    st.token = null; st.me = null; LS.del('session');
    loginView(expired ? 'You were signed out. Please sign in again.' : '');
  }

  /* ---------------- shell ---------------- */
  function shell() {
    var tabs = PAGES.filter(allowed).map(function (p) {
      var n = p.id === 'orders' && st.awaiting ? '<span class="n">' + st.awaiting + '</span>' : '';
      return '<button class="tab' + (p.id === st.page ? ' on' : '') + '" data-a="go" data-p="' + p.id + '">' + p.tab + n + '</button>';
    }).join('');
    $('app').innerHTML = '<div class="banner"><div class="banner-in"><img src="' + IMG.logo + '" alt="' + BIZ + ' logo"><div><h1>' + BIZ + '</h1><p>Office · Orders Intelligent Calculator</p></div>' +
      '<div class="bactions"><span class="hchip">' + esc(st.me.name) + ' · ' + roleLabel() + '</span><span class="hchip" id="netchip">Online</span>' +
      '<button class="btn gold" data-a="neworder" title="Take an order for a customer on the OIC calculator">+ New order</button><button class="btn ghost" data-a="refresh">Refresh</button><button class="btn ghost" data-a="signout">Sign out</button></div></div></div>' +
      '<div id="offbar"></div><div class="centre-bar" id="ctitle"></div><nav class="tabs"><div class="tabs-in">' + tabs + '</div></nav><main id="main"></main>' +
      '<footer><div class="powered"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></footer>';
    paintNet();
  }
  function paintNet() {
    var c = $('netchip'); if (!c) return;
    var q = LS.get('outbox', []).length, on = online();
    c.textContent = on ? (q ? 'Sending ' + q + '…' : 'Online') : 'Offline' + (q ? ' · ' + q + ' waiting' : '');
    c.className = 'hchip' + (on ? '' : ' off');
    var ob = $('offbar'); if (ob) ob.innerHTML = on ? '' : '<div class="offline">No signal. You are seeing the last copy kept on this device. New customers, stock in and expenses are kept here and sent when the signal returns.</div>';
  }
  function go(id) {
    var p = pageOf(id) || PAGES[0];
    if (!allowed(p)) p = pageOf('orders');
    st.page = p.id;
    if (location.hash !== '#' + p.id) history.replaceState(null, '', '#' + p.id);
    shell(); $('ctitle').textContent = p.title;
    var m = $('main'); m.innerHTML = '<div class="empty">Loading…</div>';
    var f = VIEWS[p.id];
    Promise.resolve().then(function () { return f(m); }).catch(function (e) { m.innerHTML = '<div class="empty">' + esc(friendly(e)) + '</div>'; });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { var h = location.hash.slice(1); if (st.me && h && h !== st.page) go(h); });

  function loadBoot(force) {
    if (st.boot && !force) return Promise.resolve(st.boot);
    return read('office.boot', {}).then(function (b) { st.boot = b; return b; });
  }
  function itemBy(code) { return (st.boot.items || []).filter(function (i) { return i.code === code; })[0]; }
  function offNote(res) { return res && res._offline ? '<p class="hint">Offline copy from ' + niceTime(new Date(res._offline).toISOString()) + '.</p>' : ''; }

  /* ---------------- shared bits ---------------- */
  function rangeBar(id) {
    var r = rng(id);
    return '<div class="toolbar"><div><label for="rf">From</label><input type="date" id="rf" value="' + r.from + '"></div><div><label for="rt">To</label><input type="date" id="rt" value="' + r.to + '"></div>' +
      '<div style="flex:2 1 260px"><label>&nbsp;</label><div class="seg"><button data-a="rq" data-q="0">Today</button><button data-a="rq" data-q="1">Yesterday</button><button data-a="rq" data-q="7">7 days</button><button data-a="rq" data-q="30">30 days</button><button data-a="rq" data-q="m">This month</button></div></div></div>';
  }
  function bindRange(id) {
    var r = rng(id);
    $('rf').onchange = function () { r.from = this.value || today(); if (r.to < r.from) r.to = r.from; go(id); };
    $('rt').onchange = function () { r.to = this.value || today(); if (r.from > r.to) r.from = r.to; go(id); };
  }
  function kpi(l, v, s, cls, act) { return '<div class="card kpi ' + (cls || '') + (act ? ' click" data-a="go" data-p="' + act : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + (s || '') + '</div></div>'; }
  function netTag(c) { c = String(c || 'OTHER').toUpperCase(); var k = /^9/.test(c) ? 'N9MOBILE' : (['MTN', 'AIRTEL', 'GLO'].indexOf(c) >= 0 ? c : 'OTHER'); return '<span class="net ' + k + '">' + esc(c) + '</span>'; }
  function apPill(a) { var k = a === 'Approved' ? 'ok' : a === 'Rejected' || a === 'Reversed' ? 'bad' : a ? 'warn' : 'mut'; return '<span class="pill ' + k + '">' + esc(a || 'Older order') + '</span>'; }
  function payPill(p) { var k = p === 'Paid' ? 'ok' : p === 'Partial' ? 'warn' : p === 'Unpaid' ? 'bad' : 'mut'; return '<span class="pill ' + k + '">' + esc(p || '-') + '</span>'; }
  function bars(rows, lab, val, cls) {
    var max = 0; rows.forEach(function (r) { max = Math.max(max, Math.abs(r[val])); });
    return rows.map(function (r) { return '<div class="bar"><div class="t"><span>' + esc(r[lab]) + '</span><b>' + money(r[val]) + '</b></div><div class="trk"><i class="' + (cls || '') + '" style="width:' + (max ? Math.max(2, Math.round(Math.abs(r[val]) / max * 100)) : 0) + '%"></i></div></div>'; }).join('');
  }
  function tel(g) { g = String(g || ''); return g ? '<a class="call" href="tel:' + esc(g.replace(/[^\d+]/g, '')) + '">' + esc(g) + '</a>' : ''; }
  function openModal(html) { $('sheet').innerHTML = html; $('modal').classList.add('open'); }
  function closeModal() { $('modal').classList.remove('open'); }
  $('modal').onclick = function (e) { if (e.target === this) closeModal(); };
  function itemOptions(sel) {
    return '<option value="">Pick item…</option>' + (st.boot.items || []).filter(function (i) { return String(i.active).toLowerCase() !== 'no'; })
      .map(function (i) { return '<option value="' + esc(i.code) + '"' + (i.code === sel ? ' selected' : '') + '>' + esc(i.name) + ' (' + esc(i.category) + ')</option>'; }).join('');
  }
  function custDatalist() { return '<datalist id="custlist">' + (st.boot.customers || []).map(function (c) { return '<option value="' + esc(c.name) + '">'; }).join('') + '</datalist>'; }

  /* ---------------- views ---------------- */
  var VIEWS = {};

  VIEWS.overview = function (m) {
    var r = rng('overview');
    return read('office.overview', r).then(function (d) {
      st.awaiting = d.awaiting;
      var label = r.from === r.to ? (r.to === today() ? 'today' : niceDay(r.to)) : niceDay(r.from) + ' to ' + niceDay(r.to);
      var maxD = 0; d.last7.forEach(function (x) { maxD = Math.max(maxD, x.total); });
      m.innerHTML = rangeBar('overview') + offNote(d) +
        '<div class="grid g4">' + kpi('Sales ' + esc(label), money(d.sales), d.salesCount + ' invoice' + (d.salesCount === 1 ? '' : 's') + (d.discount ? ' · discount ' + money(d.discount) : ''), '', 'sales') +
        kpi('Collected ' + esc(label), money(d.collected.total), 'Cash ' + money(d.collected.Cash) + ' · Transfer ' + money(d.collected.Transfer) + ' · POS ' + money(d.collected.POS), 'good', 'collections') +
        kpi('Customers owing', money(d.owing.total), d.owing.customers + ' customer' + (d.owing.customers === 1 ? '' : 's') + (d.deposits ? ' · prepaid ' + money(d.deposits) : ''), d.owing.total > 0 ? 'bad' : '', 'debtors') +
        kpi('Awaiting your approval', num(d.awaiting), 'orders from reps', d.awaiting ? 'warn' : '', 'orders') +
        kpi('Expenses ' + esc(label), money(d.expenses), '', '', 'expenses') +
        kpi('Stock value', money(d.stockValue), 'at average cost', '', 'items') +
        kpi('Low in stock', num(d.lowStock.length), 'at or below re-order level', d.lowStock.length ? 'bad' : 'good', 'items') +
        kpi('Products', num((st.boot.items || []).length), 'on the price list', '', 'items') + '</div>' +
        '<div class="grid g2" style="margin-top:12px"><div class="card"><h3>Sales, last 7 days</h3><div class="cols">' + d.last7.map(function (x) {
          return '<div class="col' + (x.day === r.to ? ' today' : '') + '"><div class="nv">' + (x.total ? '\u20a6' + (x.total >= 1e6 ? (x.total / 1e6).toFixed(1) + 'm' : x.total >= 1e3 ? Math.round(x.total / 1e3) + 'k' : x.total) : '') + '</div><div class="b" style="height:' + (maxD ? Math.max(2, Math.round(x.total / maxD * 100)) : 2) + '%"></div><div class="lb">' + new Date(x.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' }) + '</div></div>';
        }).join('') + '</div></div>' +
        '<div class="card"><h3>Sales by rep, ' + esc(label) + '</h3>' + (d.byRep.length ? bars(d.byRep, 'rep', 'total') : '<div class="empty">No sales in this period.</div>') + '</div>' +
        '<div class="card"><h3>Who owes the most</h3>' + (d.owing.top.length ? bars(d.owing.top, 'customer', 'balance', 'bad') : '<div class="empty">Nobody owes. Well done.</div>') + '</div>' +
        '<div class="card"><h3>Low in stock</h3>' + (d.lowStock.length ? '<table class="tbl"><thead><tr><th>Item</th><th class="r">In stock</th><th class="r">Re-order at</th></tr></thead><tbody>' + d.lowStock.map(function (x) {
          return '<tr><td>' + esc(x.name) + '</td><td class="r stockbad">' + num(x.stock) + '</td><td class="r">' + num(x.reorder) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">Every item is above its re-order level.</div>') + '</div></div>';
      bindRange('overview');
    });
  };

  VIEWS.items = function (m) {
    return loadBoot(true).then(function (b) {
      var f = st.filter.items || (st.filter.items = { q: '', net: 'ALL' });
      var nets = ['ALL'].concat(b.items.map(function (i) { return i.category; }).filter(function (c, i, a) { return a.indexOf(c) === i; }));
      var list = b.items.filter(function (i) {
        return (f.net === 'ALL' || i.category === f.net) && (!f.q || (i.name + ' ' + i.code).toLowerCase().indexOf(f.q.toLowerCase()) >= 0);
      }).sort(function (a, c) { return (a.sort || 999) - (c.sort || 999) || a.name.localeCompare(c.name); });
      var value = 0; list.forEach(function (i) { value += i.stock * (i.avg || i.cost); });
      m.innerHTML = offNote(b) + '<div class="toolbar"><div style="flex:2 1 220px"><label for="iq">Search</label><input id="iq" value="' + esc(f.q) + '" placeholder="Item name"></div>' +
        '<div style="flex:3 1 300px"><label>Network</label><div class="seg">' + nets.map(function (n) { return '<button class="' + (n === f.net ? 'on' : '') + '" data-a="inet" data-n="' + esc(n) + '">' + esc(n === 'ALL' ? 'All' : n) + '</button>'; }).join('') + '</div></div>' +
        (isOwner() ? '<div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" data-a="item" data-c="">Add product</button></div>' : '') + '</div>' +
        '<div class="card scroll"><table class="tbl"><thead><tr><th>Item</th><th>Network</th><th class="r">Selling</th><th class="r">Disc. 0.50k</th><th class="r">Disc. N1</th>' + (isOwner() ? '<th class="r">Avg cost</th>' : '') + '<th class="r">In stock</th><th class="r">Re-order</th></tr></thead><tbody>' +
        (list.length ? list.map(function (i) {
          var low = i.reorder > 0 && i.stock <= i.reorder;
          return '<tr class="' + (isOwner() ? 'row' : '') + '" data-a="' + (isOwner() ? 'item' : '') + '" data-c="' + esc(i.code) + '"><td><b>' + esc(i.name) + '</b>' + (String(i.active).toLowerCase() === 'no' ? ' <span class="pill mut">Hidden</span>' : '') + '</td><td>' + netTag(i.category) + '</td>' +
            '<td class="r">' + money(i.price) + '</td><td class="r">' + (i.d50 ? money(i.d50) : '-') + '</td><td class="r">' + (i.dN1 ? money(i.dN1) : '-') + '</td>' +
            (isOwner() ? '<td class="r">' + money(i.avg || i.cost) + '</td>' : '') + '<td class="r' + (low ? ' stockbad' : '') + '">' + num(i.stock) + '</td><td class="r">' + num(i.reorder) + '</td></tr>';
        }).join('') : '<tr><td colspan="8"><div class="empty">No item matches.</div></td></tr>') + '</tbody>' +
        (isOwner() ? '<tfoot><tr><td colspan="6">Stock value of the items shown</td><td class="r" colspan="2">' + money(value) + '</td></tr></tfoot>' : '') + '</table></div>' +
        (isOwner() ? '<p class="hint" style="margin-top:10px">Stock goes up only through Stock in, and down only when you approve an order. Tap an item to change its prices.</p>' : '');
      $('iq').oninput = function () { f.q = this.value; clearTimeout(VIEWS.items.t); VIEWS.items.t = setTimeout(function () { go('items'); setTimeout(function () { var q = $('iq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 0); }, 350); };
    });
  };
  function itemForm(code) {
    var i = code ? itemBy(code) : { code: '', name: '', category: 'MTN', price: '', d50: '', dN1: '', cost: '', reorder: '', unit: 'Piece', active: 'Yes' };
    var cats = ['MTN', 'AIRTEL', 'GLO', '9MOBILE'];
    (st.boot.items || []).forEach(function (x) { if (cats.indexOf(x.category) < 0) cats.push(x.category); });
    openModal('<h2>' + (code ? 'Change ' + esc(i.name) : 'Add a product') + '</h2><form id="itf">' +
      '<label for="in">Name</label><input id="in" value="' + esc(i.name) + '" placeholder="For example MTN 100">' +
      '<div class="grid g2"><div><label for="ic">Network</label>' + sel('ic', cats, i.category, '', 'Other network (type it)') + '</div>' +
      '<div><label for="iu">Unit</label>' + sel('iu', ['Piece', 'Pack', 'Box', 'Carton'], i.unit || 'Piece') + '</div>' +
      '<div><label for="ip">Selling price (Normal)</label><input id="ip" type="number" step="any" min="0" inputmode="decimal" value="' + esc(i.price) + '"></div>' +
      '<div><label for="ico">Cost price</label><input id="ico" type="number" step="any" min="0" inputmode="decimal" value="' + esc(i.cost) + '"></div>' +
      '<div><label for="id5">Discount 0.50k price</label><input id="id5" type="number" step="any" min="0" inputmode="decimal" value="' + esc(i.d50 || '') + '"></div>' +
      '<div><label for="idn">Discount N1 price</label><input id="idn" type="number" step="any" min="0" inputmode="decimal" value="' + esc(i.dN1 || '') + '"></div>' +
      '<div><label for="ir">Re-order when stock reaches</label><input id="ir" type="number" min="0" inputmode="numeric" value="' + esc(i.reorder || '') + '"></div>' +
      '<div><label for="ia">Show on phones</label><select id="ia"><option value="Yes">Yes</option><option value="No"' + (String(i.active).toLowerCase() === 'no' ? ' selected' : '') + '>No, hide it</option></select></div></div>' +
      '<div class="err" id="ierr"></div><div class="acts"><button type="button" class="btn line" data-a="close">Cancel</button><button class="btn" id="isave">Save product</button></div></form>');
    $('itf').onsubmit = function (e) {
      e.preventDefault();
      var body = { code: i.code, name: $('in').value, category: pick('ic'), unit: $('iu').value, price: $('ip').value, cost: $('ico').value,
                   d50: $('id5').value, dN1: $('idn').value, reorder: $('ir').value, active: $('ia').value };
      if (!body.name.trim() || !(Number(body.price) > 0)) { $('ierr').textContent = 'Name and selling price are needed.'; return; }
      $('isave').disabled = true;
      write('office.saveItem', body).then(function (r) { closeModal(); toast(r.added ? 'Product added. Phones get it on their next sync.' : 'Product saved. Phones get the new prices on their next sync.'); go('items'); })
        .catch(function (err) { $('isave').disabled = false; $('ierr').textContent = friendly(err); });
    };
  }

  VIEWS.purchases = function (m) {
    return loadBoot().then(function (b) {
      var r = rng('purchases');
      var form = st.data.sin || (st.data.sin = { lines: [{ code: '', qty: '', cost: '' }], pay: 'Cash', supplier: '', invoiceNo: '', date: today() });
      var pays = [['Cash', 'Paid cash'], ['Transfer', 'Paid by transfer'], ['POS', 'Paid by POS'], ['Credit', 'Owed to supplier'], ['Opening', 'Opening stock']];
      m.innerHTML = '<div class="card"><h3>Receive new stock</h3><p class="hint">Use this when cards or airtime arrive from your supplier, and once for the stock you already have (Opening stock).</p>' +
        '<div class="grid g3"><div><label for="sd">Date received</label><input id="sd" type="date" value="' + esc(form.date) + '"></div>' +
        '<div><label for="ss">Supplier</label>' + sel('ss', b.suppliers.map(function (s) { return s.name; }), form.supplier, 'Pick supplier…', 'New supplier (type it)') + '</div>' +
        '<div><label for="si">Supplier invoice no.</label><input id="si" value="' + esc(form.invoiceNo) + '"></div></div>' +
        '<label>How was it paid?</label><div class="seg" id="spay">' + pays.map(function (p) { return '<button type="button" data-a="spay" data-v="' + p[0] + '" class="' + (form.pay === p[0] ? 'on' : '') + '">' + p[1] + '</button>'; }).join('') + '</div>' +
        '<div class="sec">Items received</div><div class="lines" id="slines">' + form.lines.map(function (l, i) {
          return '<div class="ln"><div><label>Item</label><select data-f="code" data-i="' + i + '">' + itemOptions(l.code) + '</select></div><div><label>Quantity</label><input data-f="qty" data-i="' + i + '" type="number" min="0" inputmode="numeric" value="' + esc(l.qty) + '"></div>' +
            '<div><label>Cost price each</label><input data-f="cost" data-i="' + i + '" type="number" step="any" min="0" inputmode="decimal" value="' + esc(l.cost) + '"></div><button type="button" class="x" data-a="sdel" data-i="' + i + '" aria-label="Remove line">\u00d7</button></div>';
        }).join('') + '</div><button type="button" class="btn line sm" data-a="sadd">Add another item</button>' +
        '<div class="totrow"><span>Total</span><span id="stot">' + money(sinTotal(form)) + '</span></div><div class="err" id="serr"></div>' +
        '<div class="acts"><button class="btn" data-a="ssave" id="ssave">Save stock in</button></div></div>' +
        '<div class="sec">Stock received</div>' + rangeBar('purchases') + '<div id="plist"><div class="empty">Loading…</div></div>';
      bindRange('purchases');
      $('sd').onchange = function () { form.date = this.value; }; $('ss').onchange = function () { form.supplier = this.value === '__new' ? '' : this.value; }; $('ssNew').oninput = function () { form.supplier = this.value; }; $('si').oninput = function () { form.invoiceNo = this.value; };
      $('slines').oninput = $('slines').onchange = function (e) {
        var t = e.target, i = Number(t.dataset.i), f = t.dataset.f; if (!f) return;
        form.lines[i][f] = t.value;
        if (f === 'code' && e.type === 'change') { var it = itemBy(t.value); if (it && !form.lines[i].cost) { form.lines[i].cost = it.cost || ''; var c = document.querySelector('#slines input[data-f=cost][data-i="' + i + '"]'); if (c) c.value = form.lines[i].cost; } }
        $('stot').textContent = money(sinTotal(form));
      };
      return read('office.purchases', r).then(function (d) {
        $('plist').innerHTML = offNote(d) + (d.purchases.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Date</th><th>Supplier</th><th>Invoice</th><th>Items</th><th>Paid</th><th class="r">Total</th></tr></thead><tbody>' +
          d.purchases.map(function (p) { return '<tr><td>' + niceDay(p.day) + '<div class="mono">' + esc(p.user) + '</div></td><td>' + esc(p.supplier) + '</td><td>' + esc(p.invoiceNo || '-') + '</td><td>' + p.lines.map(function (l) { var it = itemBy(l.code); return esc(it ? it.name : l.code) + ' \u00d7 ' + num(l.qty); }).join('<br>') + '</td><td><span class="pill' + (/Owed/.test(p.status) ? ' bad' : ' ok') + '">' + esc(p.status) + '</span></td><td class="r">' + money(p.total) + '</td></tr>'; }).join('') +
          '</tbody><tfoot><tr><td colspan="5">Total</td><td class="r">' + money(d.total) + '</td></tr></tfoot></table></div>' : '<div class="empty">No stock received in this period.</div>');
      });
    });
  };
  function sinTotal(f) { var t = 0; f.lines.forEach(function (l) { t += (Number(l.qty) || 0) * (Number(l.cost) || 0); }); return r2(t); }
  function saveStockIn() {
    var f = st.data.sin, lines = f.lines.filter(function (l) { return l.code || l.qty; });
    if (!lines.length || lines.some(function (l) { return !l.code || !(Number(l.qty) > 0) || !(Number(l.cost) >= 0) || l.cost === ''; })) { $('serr').textContent = 'Every line needs an item, a quantity and a cost price.'; return; }
    var body = { id: newId('SIN'), date: f.date, supplier: f.supplier, invoiceNo: f.invoiceNo, pay: f.pay, lines: lines.map(function (l) { return { code: l.code, qty: Number(l.qty), cost: Number(l.cost) }; }) };
    var total = sinTotal(f);
    $('ssave').disabled = true;
    var newSup = f.supplier.trim() && !st.boot.suppliers.some(function (s) { return s.name.toLowerCase() === f.supplier.trim().toLowerCase(); });
    (newSup ? write('office.saveSupplier', { name: f.supplier.trim() }) : Promise.resolve()).then(function () { return write('office.stockIn', body); }).then(function (r) {
      st.data.sin = null; toast(r.queued ? 'Kept on this device. It will be sent when the signal returns.' : 'Stock in saved: ' + money(total) + '. Stock levels went up.');
      loadBoot(true).then(function () { go('purchases'); });
    }).catch(function (err) { $('ssave').disabled = false; $('serr').textContent = friendly(err); });
  }

  VIEWS.sales = function (m) {
    var r = rng('sales');
    return Promise.all([loadBoot(), read('office.sales', r)]).then(function (x) {
      var d = x[1], prof = 0, cost = 0; d.byItem.forEach(function (i) { prof += i.profit; cost += i.cost; });
      m.innerHTML = rangeBar('sales') + offNote(d) + '<div class="grid g3">' + kpi('Approved sales', money(d.total), d.sales.length + ' invoice' + (d.sales.length === 1 ? '' : 's')) + kpi('Cost of what was sold', money(cost), 'at average cost') + kpi('Gross profit', money(prof), d.total ? Math.round(prof / d.total * 1000) / 10 + '% of sales' : '', prof >= 0 ? 'good' : 'bad') + '</div>' +
        '<div class="sec">By item</div>' + (d.byItem.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Item</th><th class="r">Quantity</th><th class="r">Sales</th><th class="r">Cost</th><th class="r">Profit</th></tr></thead><tbody>' +
          d.byItem.map(function (i) { var it = itemBy(i.code); return '<tr><td>' + esc(it ? it.name : i.code) + '</td><td class="r">' + num(i.qty) + '</td><td class="r">' + money(i.amount) + '</td><td class="r">' + money(i.cost) + '</td><td class="r">' + money(i.profit) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">No approved sales in this period. Sales count here once you approve the order.</div>') +
        '<div class="sec">Invoices</div>' + (d.sales.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Time</th><th>Customer</th><th>Type</th><th>Payment</th><th class="r">Amount</th></tr></thead><tbody>' +
          d.sales.map(function (s) { return '<tr' + (s.orderId ? ' class="row" data-a="order" data-o="' + esc(s.orderId) + '"' : '') + '><td>' + niceTime(s.time) + '</td><td>' + esc(s.customer) + '</td><td>' + esc(s.type) + '</td><td>' + esc(s.level || '') + (s.mode ? ' · ' + esc(s.mode) : '') + '</td><td class="r">' + money(s.amount) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '');
      bindRange('sales');
    });
  };

  VIEWS.orders = function (m) {
    var r = rng('orders'), f = st.filter.orders || (st.filter.orders = { s: isOwner() ? 'awaiting' : 'all' });
    return Promise.all([loadBoot(), read('office.orders', { from: r.from, to: r.to, status: f.s })]).then(function (x) {
      var d = x[1], tot = 0, bal = 0; d.orders.forEach(function (o) { if (o.status === 'Active' && o.approval !== 'Rejected' && o.approval !== 'Reversed') { tot += o.total; bal += o.balance; } });
      if (f.s === 'awaiting') st.awaiting = d.orders.length;
      m.innerHTML = '<div class="seg" style="margin-bottom:10px"><button data-a="ofilt" data-s="awaiting" class="' + (f.s === 'awaiting' ? 'on' : '') + '">Awaiting approval</button><button data-a="ofilt" data-s="all" class="' + (f.s === 'all' ? 'on' : '') + '">All orders</button><button data-a="ofilt" data-s="owing" class="' + (f.s === 'owing' ? 'on' : '') + '">Still owing (any date)</button></div>' +
        (f.s === 'owing' ? '' : rangeBar('orders')) + offNote(d) +
        (d.orders.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Time</th><th>Rep</th><th>Customer</th><th>Approval</th><th>Payment</th><th class="r">Total</th><th class="r">Balance</th></tr></thead><tbody>' +
          d.orders.map(function (o) { return '<tr class="row" data-a="order" data-o="' + esc(o.orderId) + '"><td>' + niceTime(o.serverTime || o.dateTime) + (o.status === 'Deleted' ? ' <span class="pill mut">Deleted</span>' : '') + '</td><td>' + esc(o.rep) + '</td><td>' + esc(o.customer) + '</td><td>' + apPill(o.approval) + '</td><td>' + payPill(o.payStatus) + '</td><td class="r">' + money(o.total) + '</td><td class="r">' + money(o.balance) + '</td></tr>'; }).join('') +
          '</tbody><tfoot><tr><td colspan="5">Total</td><td class="r">' + money(tot) + '</td><td class="r">' + money(bal) + '</td></tr></tfoot></table></div>' : '<div class="empty">' + (f.s === 'awaiting' ? 'Nothing is waiting for approval in this period.' : 'No orders in this period.') + '</div>') +
        '<p class="hint" style="margin-top:10px">Reps take orders and collect payments on the OIC phone app, even with no signal. ' + (isOwner() ? 'Approving an order takes the stock out and posts the sale.' : 'The owner approves them.') + '</p>';
      if (f.s !== 'owing') bindRange('orders');
    });
  };
  function orderModal(id) {
    api('office.order', { orderId: id }).then(function (d) {
      var o = d.order, waiting = o.status === 'Active' && o.approval === 'Awaiting approval', canRev = o.status === 'Active' && o.approval === 'Approved' && Math.abs(o.paid) < 0.005;
      st.data.cur = d;
      openModal('<h2>' + esc(o.customer) + '</h2><p class="hint">' + niceTime(o.serverTime || o.dateTime) + ' · Rep ' + esc(o.rep) + (o.gsm ? ' · ' + tel(o.gsm) : '') + '<br><span class="mono">' + esc(o.orderId) + '</span></p>' +
        '<div>' + apPill(o.approval) + ' ' + payPill(o.payStatus) + (o.reason ? ' <span class="hint">' + esc(o.reason) + '</span>' : '') + '</div>' +
        '<div class="sec">Items</div><div class="lines-ro">' + o.items.map(function (it) { return '<div><span>' + esc(it.name || it.code) + ' \u00d7 ' + num(it.qty) + (it.priceMode && it.priceMode !== 'normal' ? ' (' + (it.priceMode === 'discount50k' ? 'Discount 0.50k' : 'Discount N1') + ')' : '') + '</span><b>' + money(it.lineTotal != null ? it.lineTotal : it.qty * it.price) + '</b></div>'; }).join('') + '</div>' +
        '<div class="totrow"><span>Total</span><span>' + money(o.total) + '</span></div>' + (o.discount ? '<div class="hint">Discount given: ' + money(o.discount) + '</div>' : '') +
        '<div class="sec">Payments</div>' + (d.payments.length ? '<div class="lines-ro">' + d.payments.map(function (p) { return '<div><span>' + niceTime(p.serverTime || p.dateTime) + ' · ' + esc(p.type === 'Reversal' ? 'Reversed' : p.method) + (p.reference ? ' · ' + esc(p.reference) : '') + ' · ' + esc(p.rep) + '</span><b>' + money(p.amount) + '</b></div>'; }).join('') + '</div>' : '<p class="hint">No payment yet.</p>') +
        '<div class="totrow"><span>Balance</span><span>' + money(o.balance) + '</span></div>' +
        '<div id="oreason" hidden><label for="orsn">Reason</label><input id="orsn" placeholder="Why?"></div><div class="err" id="oerr"></div>' +
        '<div class="acts"><button class="btn line" data-a="close">Close</button><button class="btn line" data-a="printo">Print receipt</button>' +
        (isOwner() && waiting ? '<button class="btn red" data-a="oact" data-k="reject" data-o="' + esc(o.orderId) + '">Reject</button><button class="btn" data-a="oact" data-k="approve" data-o="' + esc(o.orderId) + '">Approve</button>' : '') +
        (isOwner() && canRev ? '<button class="btn red" data-a="oact" data-k="reverse" data-o="' + esc(o.orderId) + '">Reverse order</button>' : '') + '</div>' +
        (isOwner() && o.approval === 'Approved' && !canRev && o.status === 'Active' ? '<p class="hint">To reverse this order, first reverse its payments on the phone app (Order Report, Payments).</p>' : ''));
    }).catch(function (e) { toast(friendly(e)); });
  }
  function orderAction(btn) {
    var k = btn.dataset.k, id = btn.dataset.o, rs = $('oreason');
    if (k !== 'approve' && rs.hidden) { rs.hidden = false; $('orsn').focus(); $('oerr').textContent = 'Type the reason, then press ' + (k === 'reject' ? 'Reject' : 'Reverse order') + ' again.'; return; }
    var reason = $('orsn').value.trim();
    if (k !== 'approve' && !reason) { $('oerr').textContent = 'Type the reason first.'; return; }
    if (k === 'approve' && btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Press again to approve'; $('oerr').textContent = 'Approving takes the stock out and posts the sale.'; return; }
    btn.disabled = true;
    api('office.' + k, { orderId: id, reason: reason }).then(function (r) {
      closeModal(); toast(k === 'approve' ? (r.already ? 'Already approved.' : 'Approved. Stock taken out and the sale posted.') : k === 'reject' ? 'Order rejected. Nothing was posted.' : 'Order reversed. The stock went back.');
      loadBoot(true).then(function () { go(st.page); });
    }).catch(function (e) { btn.disabled = false; $('oerr').textContent = friendly(e); });
  }

  VIEWS.collections = function (m) {
    var r = rng('collections');
    return read('office.payments', r).then(function (d) {
      m.innerHTML = rangeBar('collections') + offNote(d) + '<div class="grid g4">' + kpi('Total collected', money(d.totals.total), d.payments.length + ' payment' + (d.payments.length === 1 ? '' : 's'), 'good') + kpi('Cash', money(d.totals.Cash)) + kpi('Transfer', money(d.totals.Transfer)) + kpi('POS', money(d.totals.POS)) + '</div>' +
        '<div class="sec">Payments</div>' + (d.payments.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Time</th><th>Customer</th><th>Rep</th><th>Method</th><th>Reference</th><th class="r">Amount</th></tr></thead><tbody>' +
          d.payments.map(function (p) { return '<tr class="row" data-a="order" data-o="' + esc(p.orderId) + '"><td>' + niceTime(p.serverTime || p.dateTime) + '</td><td>' + esc(p.customer) + '</td><td>' + esc(p.rep) + '</td><td>' + (p.type === 'Reversal' ? '<span class="pill bad">Reversed</span> ' : '') + esc(p.method) + '</td><td>' + esc(p.reference || p.reason || '') + '</td><td class="r">' + money(p.amount) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' : '<div class="empty">No payments in this period.</div>');
      bindRange('collections');
    });
  };

  VIEWS.debtors = function (m) {
    return read('office.debtors', {}).then(function (d) {
      var tot = 0; d.debtors.forEach(function (x) { tot += x.balance; });
      m.innerHTML = offNote(d) + '<div class="grid g3">' + kpi('Customers owing', num(d.debtors.length), '', d.debtors.length ? 'bad' : 'good') + kpi('Total owed to you', money(tot), '', tot ? 'bad' : '') + kpi('Prepaid (you owe them)', num(d.prepaid.length), d.prepaid.length ? money(-d.prepaid.reduce(function (s, x) { return s + x.balance; }, 0)) : '') + '</div>' +
        '<div class="sec">Debtors</div>' + (d.debtors.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Customer</th><th>Phone</th><th class="r">Invoices</th><th>Oldest</th><th class="r">Owes</th></tr></thead><tbody>' +
          d.debtors.map(function (x) { return '<tr class="row" data-a="stmt" data-c="' + esc(x.customer) + '"><td><b>' + esc(x.customer) + '</b></td><td>' + tel(x.gsm) + '</td><td class="r">' + x.invoices + '</td><td>' + niceDay(x.oldest) + '</td><td class="r stockbad">' + money(x.balance) + '</td></tr>'; }).join('') +
          '</tbody><tfoot><tr><td colspan="4">Total</td><td class="r">' + money(tot) + '</td></tr></tfoot></table></div>' : '<div class="empty">Nobody owes you.</div>') +
        (d.prepaid.length ? '<div class="sec">Prepaid</div><div class="card scroll"><table class="tbl"><thead><tr><th>Customer</th><th>Phone</th><th class="r">Credit</th></tr></thead><tbody>' + d.prepaid.map(function (x) { return '<tr class="row" data-a="stmt" data-c="' + esc(x.customer) + '"><td>' + esc(x.customer) + '</td><td>' + tel(x.gsm) + '</td><td class="r">' + money(-x.balance) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        '<p class="hint" style="margin-top:10px">Tap a customer to see their statement. Tap a phone number to call.</p>';
    });
  };

  VIEWS.statement = function (m) {
    return loadBoot().then(function () {
      var c = st.filter.stmt || '';
      m.innerHTML = '<div class="toolbar"><div style="flex:3 1 260px"><label for="sc">Customer</label>' + sel('sc', custNames(), c, 'Pick a customer…') + '</div><div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" data-a="stmtgo">Show statement</button></div></div><div id="sbody">' + (c ? '<div class="empty">Loading…</div>' : '<div class="empty">Pick a customer to see every invoice and payment with the running balance.</div>') + '</div>';
      $('sc').onchange = function () { st.filter.stmt = this.value; go('statement'); };
      if (!c) return;
      return read('office.statement', { customer: c }).then(function (d) {
        st.data.stmt = d;
        $('sbody').innerHTML = offNote(d) + '<div class="grid g3">' + kpi('Balance', money(d.balance), d.balance > 0 ? 'owes you' : d.balance < 0 ? 'prepaid' : 'settled', d.balance > 0 ? 'bad' : 'good') + '</div>' +
          (d.rows.length ? '<div class="card scroll" style="margin-top:12px"><table class="tbl"><thead><tr><th>Date</th><th>What</th><th>Rep</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr></thead><tbody>' +
            d.rows.map(function (x) { return '<tr><td>' + niceTime(x.time) + '</td><td>' + esc(x.kind) + (x.note ? '<div class="mono">' + esc(x.note) + '</div>' : '') + '</td><td>' + esc(x.rep) + '</td><td class="r">' + (x.debit ? money(x.debit) : '') + '</td><td class="r">' + (x.credit ? money(x.credit) : '') + '</td><td class="r">' + money(x.balance) + '</td></tr>'; }).join('') +
            '</tbody></table></div><div class="acts"><button class="btn line" data-a="printstmt">Print statement</button></div>' : '<div class="empty">No invoice for this customer yet.</div>');
      });
    });
  };

  VIEWS.customers = function (m) {
    return loadBoot(true).then(function (b) {
      var q = st.filter.cq || '', list = b.customers.filter(function (c) { return !q || (c.name + ' ' + c.gsm + ' ' + c.id).toLowerCase().indexOf(q.toLowerCase()) >= 0; });
      m.innerHTML = offNote(b) + '<div class="toolbar"><div style="flex:3 1 260px"><label for="cq">Search</label><input id="cq" value="' + esc(q) + '" placeholder="Name, phone or ID"></div><div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" data-a="cust" data-c="">Add customer</button></div></div>' +
        '<div class="card scroll"><table class="tbl"><thead><tr><th>ID</th><th>Customer</th><th>Phone</th><th>Address</th></tr></thead><tbody>' + (list.length ? list.map(function (c) {
          return '<tr class="row" data-a="cust" data-c="' + esc(c.id) + '"><td class="mono">' + esc(c.id) + '</td><td><b>' + esc(c.name) + '</b>' + (c.id === b.settings.walkInId ? ' <span class="pill">Walk-in sales</span>' : '') + '</td><td>' + tel(c.gsm) + '</td><td>' + esc(c.address) + '</td></tr>'; }).join('') : '<tr><td colspan="4"><div class="empty">No customer matches.</div></td></tr>') + '</tbody></table></div>' +
        '<p class="hint" style="margin-top:10px">' + num(b.customers.length) + ' customers. Customers added here reach the phones on their next sync.</p>';
      $('cq').oninput = function () { st.filter.cq = this.value; clearTimeout(VIEWS.customers.t); VIEWS.customers.t = setTimeout(function () { go('customers'); setTimeout(function () { var x = $('cq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); }, 350); };
    });
  };
  function custForm(id) {
    var c = id ? st.boot.customers.filter(function (x) { return x.id === id; })[0] : { id: '', name: '', gsm: '', address: '', gender: '', contact: '' };
    openModal('<h2>' + (id ? esc(c.name) : 'Add a customer') + '</h2>' + (id ? '<p class="hint">Customer ID ' + esc(c.id) + '</p>' : '') + '<form id="cf">' +
      '<label for="cn">Name</label><input id="cn" value="' + esc(c.name) + '"><div class="grid g2"><div><label for="cg">Phone (GSM)</label><input id="cg" type="tel" inputmode="tel" value="' + esc(c.gsm) + '"></div>' +
      '<div><label for="cs">Gender</label><select id="cs"><option value="">-</option><option' + (c.gender === 'Male' ? ' selected' : '') + '>Male</option><option' + (c.gender === 'Female' ? ' selected' : '') + '>Female</option></select></div></div>' +
      '<label for="ca">Address</label><input id="ca" value="' + esc(c.address) + '"><label for="cc">Contact person</label><input id="cc" value="' + esc(c.contact) + '">' +
      '<div class="err" id="cerr"></div><div class="acts"><button type="button" class="btn line" data-a="close">Cancel</button>' + (id ? '<button type="button" class="btn line" data-a="stmt" data-c="' + esc(c.name) + '">Statement</button>' : '') + '<button class="btn" id="csave">Save customer</button></div></form>');
    $('cf').onsubmit = function (e) {
      e.preventDefault();
      var body = { id: c.id, name: $('cn').value, gsm: $('cg').value, gender: $('cs').value, address: $('ca').value, contact: $('cc').value };
      if (!body.name.trim()) { $('cerr').textContent = 'Type the customer\'s name.'; return; }
      $('csave').disabled = true;
      write('office.saveCustomer', body).then(function (r) { closeModal(); toast(r.queued ? 'Kept on this device. It will be sent when the signal returns.' : 'Customer saved.'); go('customers'); })
        .catch(function (err) { $('csave').disabled = false; $('cerr').textContent = friendly(err); });
    };
  }

  VIEWS.expenses = function (m) {
    return loadBoot().then(function (b) {
      var r = rng('expenses');
      var f = st.data.exp || (st.data.exp = { date: today(), payee: '', gsm: '', method: 'Cash', notes: '', lines: [{ category: '', description: '', rate: '', qty: '1' }] });
      var cats = b.expenseCategories.concat(['Transport', 'Fuel', 'Food', 'Rent', 'Electricity', 'Salary', 'Phone and data', 'Repairs', 'Other']).filter(function (c, i, a) { return a.indexOf(c) === i; });
      m.innerHTML = '<div class="card"><h3>Record an expense</h3><div class="grid g3"><div><label for="ed">Date</label><input id="ed" type="date" value="' + esc(f.date) + '"></div><div><label for="ep">Paid to</label><input id="ep" value="' + esc(f.payee) + '"></div><div><label for="eg">Their phone or address</label><input id="eg" value="' + esc(f.gsm) + '"></div></div>' +
        '<label>Paid by</label><div class="seg">' + ['Cash', 'Transfer', 'POS'].map(function (x) { return '<button type="button" data-a="emeth" data-v="' + x + '" class="' + (f.method === x ? 'on' : '') + '">' + x + '</button>'; }).join('') + '</div>' +
        '<div class="sec">What was paid for</div><div class="lines" id="elines">' + f.lines.map(function (l, i) {
          return '<div class="ln e"><div><label>Category</label>' + sel('ec' + i, cats, l.category, 'Pick…', '', ' data-f="category" data-i="' + i + '"') + '</div><div><label>Description</label><input data-f="description" data-i="' + i + '" value="' + esc(l.description) + '"></div>' +
            '<div><label>Amount</label><input data-f="rate" data-i="' + i + '" type="number" step="any" min="0" inputmode="decimal" value="' + esc(l.rate) + '"></div><div><label>Qty</label><input data-f="qty" data-i="' + i + '" type="number" min="1" inputmode="numeric" value="' + esc(l.qty) + '"></div><button type="button" class="x" data-a="edel" data-i="' + i + '" aria-label="Remove line">\u00d7</button></div>'; }).join('') +
        '</div><button type="button" class="btn line sm" data-a="eadd">Add another line</button><label for="en">Notes</label><input id="en" value="' + esc(f.notes) + '">' +
        '<div class="totrow"><span>Total</span><span id="etot">' + money(expTotal(f)) + '</span></div><div class="err" id="eerr"></div><div class="acts"><button class="btn" data-a="esave" id="esave">Save expense</button></div></div>' +
        '<div class="sec">Expenses</div>' + rangeBar('expenses') + '<div id="elist"><div class="empty">Loading…</div></div>';
      bindRange('expenses');
      ['ed', 'ep', 'eg', 'en'].forEach(function (k) { $(k).oninput = $(k).onchange = function () { f[{ ed: 'date', ep: 'payee', eg: 'gsm', en: 'notes' }[k]] = this.value; }; });
      $('elines').onchange = $('elines').oninput = function (e) { var t = e.target; if (!t.dataset.f) return; f.lines[Number(t.dataset.i)][t.dataset.f] = t.value; $('etot').textContent = money(expTotal(f)); };
      return read('office.expenses', r).then(function (d) {
        $('elist').innerHTML = offNote(d) + (d.expenses.length ? '<div class="grid g2"><div class="card scroll"><table class="tbl"><thead><tr><th>Date</th><th>Paid to</th><th>For</th><th class="r">Amount</th></tr></thead><tbody>' +
          d.expenses.map(function (e) { return '<tr><td>' + niceDay(e.day) + '</td><td>' + esc(e.payee) + '<div class="mono">' + esc(e.status) + ' · ' + esc(e.user) + '</div></td><td>' + e.lines.map(function (l) { return esc(l.category) + (l.description ? ': ' + esc(l.description) : ''); }).join('<br>') + '</td><td class="r">' + money(e.total) + '</td></tr>'; }).join('') +
          '</tbody><tfoot><tr><td colspan="3">Total</td><td class="r">' + money(d.total) + '</td></tr></tfoot></table></div><div class="card"><h3>By category</h3>' + bars(d.byCategory, 'category', 'total', 'gold') + '</div></div>' : '<div class="empty">No expenses in this period.</div>');
      });
    });
  };
  function expTotal(f) { var t = 0; f.lines.forEach(function (l) { t += (Number(l.rate) || 0) * (Number(l.qty) || 1); }); return r2(t); }
  function saveExpense() {
    var f = st.data.exp, lines = f.lines.filter(function (l) { return l.rate || l.description || l.category; });
    if (!lines.length || lines.some(function (l) { return !(Number(l.rate) > 0); })) { $('eerr').textContent = 'Every line needs an amount.'; return; }
    $('esave').disabled = true;
    write('office.saveExpense', { id: newId('EXP'), date: f.date, payee: f.payee, gsm: f.gsm, method: f.method, notes: f.notes, lines: lines.map(function (l) { return { category: l.category || 'Other', description: l.description, rate: Number(l.rate), qty: Number(l.qty) || 1 }; }) })
      .then(function (r) { var t = expTotal(f); st.data.exp = null; toast(r.queued ? 'Kept on this device. It will be sent when the signal returns.' : 'Expense saved: ' + money(t) + '.'); go('expenses'); })
      .catch(function (err) { $('esave').disabled = false; $('eerr').textContent = friendly(err); });
  }

  VIEWS.reprint = function (m) {
    var r = st.range.reprint || (st.range.reprint = { from: addDays(today(), -30), to: today() });
    return read('office.orders', { from: r.from, to: r.to, status: 'all' }).then(function (d) {
      var q = st.filter.rq || '', list = d.orders.filter(function (o) { return !q || (o.customer + ' ' + o.orderId + ' ' + o.rep).toLowerCase().indexOf(q.toLowerCase()) >= 0; });
      m.innerHTML = rangeBar('reprint') + '<div class="toolbar"><div><label for="rq">Find</label><input id="rq" value="' + esc(q) + '" placeholder="Customer, rep or order number"></div></div>' + offNote(d) +
        (list.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Time</th><th>Customer</th><th>Rep</th><th class="r">Total</th><th></th></tr></thead><tbody>' + list.map(function (o) {
          return '<tr><td>' + niceTime(o.serverTime || o.dateTime) + '</td><td>' + esc(o.customer) + '</td><td>' + esc(o.rep) + '</td><td class="r">' + money(o.total) + '</td><td class="r"><button class="btn sm" data-a="rprint" data-o="' + esc(o.orderId) + '">Print</button> <button class="btn line sm" data-a="order" data-o="' + esc(o.orderId) + '">Open</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">No order matches.</div>') +
        '<p class="hint" style="margin-top:10px">Prints on the 58 mm mini printer. Pick the printer in the print box.</p>';
      bindRange('reprint');
      $('rq').onkeydown = function (e) { if (e.key === 'Enter') { st.filter.rq = this.value; go('reprint'); } };
      $('rq').onchange = function () { st.filter.rq = this.value; go('reprint'); };
    });
  };
  function receipt(d) {
    var o = d.order, rows = o.items.map(function (it) { return '<div class="r"><span>' + esc(it.name || it.code) + ' x' + it.qty + '</span><span>' + money(it.lineTotal != null ? it.lineTotal : it.qty * it.price) + '</span></div>'; }).join('');
    var pays = d.payments.map(function (p) { return '<div class="r"><span>' + esc(p.type === 'Reversal' ? 'Reversed' : p.method) + '</span><span>' + money(p.amount) + '</span></div>'; }).join('');
    $('print').innerHTML = '<div class="c"><img src="' + IMG.logo + '" alt=""><div class="t">' + BIZ + '</div><div>INVOICE / RECEIPT (copy)</div></div><div class="h"></div>' +
      '<div>' + niceTime(o.serverTime || o.dateTime) + '</div><div>Customer: ' + esc(o.customer) + '</div><div>Rep: ' + esc(o.rep) + '</div><div class="s">' + esc(o.orderId) + '</div><div class="h"></div>' + rows +
      '<div class="h"></div><div class="r t"><span>TOTAL</span><span>' + money(o.total) + '</span></div>' + (pays ? '<div class="h"></div>' + pays : '') + '<div class="r t"><span>BALANCE</span><span>' + money(o.balance) + '</span></div><div class="h"></div>' +
      '<div class="c s">Thank you for your patronage<br>Powered by AHLIY IMAM Software Solutions</div>';
    printNow();
  }
  function printNow() { if (window.AJC_DEMO_PRINT) return window.AJC_DEMO_PRINT($('print').innerHTML); setTimeout(function () { window.print(); }, 150); }
  function printStatement() {
    var d = st.data.stmt; if (!d) return;
    $('print').innerHTML = '<div class="c"><img src="' + IMG.logo + '" alt=""><div class="t">' + BIZ + '</div><div>STATEMENT OF ACCOUNT</div></div><div class="h"></div><div>Customer: ' + esc(d.customer) + '</div><div>Printed: ' + new Date().toLocaleString('en-GB') + '</div><div class="h"></div>' +
      d.rows.map(function (x) { return '<div class="s">' + niceTime(x.time) + ' ' + esc(x.kind) + '</div><div class="r"><span>' + (x.debit ? '+' + money(x.debit) : '-' + money(x.credit)) + '</span><span>' + money(x.balance) + '</span></div>'; }).join('') +
      '<div class="h"></div><div class="r t"><span>BALANCE</span><span>' + money(d.balance) + '</span></div><div class="h"></div><div class="c s">Powered by AHLIY IMAM Software Solutions</div>';
    printNow();
  }

  VIEWS.staff = function (m) {
    return read('office.staff', {}).then(function (d) {
      st.data.staff = d.staff;
      var plain = d.staff.filter(function (s) { return s.plainPassword; }).length;
      m.innerHTML = offNote(d) + (plain ? '<div class="card kpi warn" style="margin-bottom:12px"><div class="l">Please check</div><div class="s" style="font-size:13.5px;color:var(--ink)">' + plain + ' staff row' + (plain > 1 ? 's still have' : ' still has') + ' a password written in plain text in the Password column of the staff sheet. The apps use the PIN only. Clear that column in the sheet when you can.</div></div>' : '') +
        (isSuper() ? '<div class="toolbar"><div style="flex:0 0 auto"><button class="btn" data-a="staffe" data-s="">Add staff</button></div></div>' : '<p class="hint">Only the super admin adds staff and gives PINs. Call AHLIY IMAM Software Solutions for a new staff member or a new PIN.</p>') +
        '<div class="card scroll"><table class="tbl"><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Phone</th><th>PIN</th></tr></thead><tbody>' + d.staff.map(function (s) {
          return '<tr' + (isSuper() ? ' class="row" data-a="staffe" data-s="' + esc(s.staffId) + '"' : '') + '><td class="mono">' + esc(s.idn || s.staffId) + '</td><td><b>' + esc(s.name) + '</b></td><td>' + esc(s.role) + ' <span class="pill ' + (s.appRole === 'Rep' ? 'mut' : 'ok') + '">' + (s.appRole === 'Super' ? 'Super admin' : s.appRole === 'Owner' ? 'Owner' : 'Sales rep') + '</span></td><td>' + tel(s.gsm) + '</td><td>' + (s.hasPin ? '<span class="pill ok">Set</span>' : '<span class="pill bad">Not set</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="hint" style="margin-top:10px">The owner (CEO) sees everything and approves orders. Sales reps work on the OIC phone app and see only their own orders. The super admin also adds staff and gives every PIN.</p>';
    });
  };
  function staffForm(id) {
    var s = id ? st.data.staff.filter(function (x) { return x.staffId === id; })[0] : { staffId: '', name: '', role: 'Sales Reps', gsm: '', address: '' };
    openModal('<h2>' + (id ? esc(s.name) : 'Add a staff member') + '</h2><form id="sf"><label for="sn">Staff name (used to sign in)</label><input id="sn" value="' + esc(s.name) + '">' +
      '<div class="grid g2"><div><label for="sr">Role</label>' + sel('sr', ['CEO', 'Manager', 'Sales Reps', 'Super Admin'], s.role) + '</div>' +
      '<div><label for="sg">WhatsApp phone</label><input id="sg" type="tel" value="' + esc(s.gsm) + '"></div></div><label for="sa">Address</label><input id="sa" value="' + esc(s.address) + '">' +
      '<label for="sp">' + (id ? 'New PIN (leave empty to keep the old one)' : 'PIN (4 to 8 digits)') + '</label><input id="sp" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password">' +
      '<p class="hint">The PIN is kept only as a scrambled code. Tell the staff member their PIN in person.</p><div class="err" id="serr2"></div><div class="acts"><button type="button" class="btn line" data-a="close">Cancel</button><button class="btn" id="stsave">Save staff</button></div></form>');
    $('sf').onsubmit = function (e) {
      e.preventDefault();
      var body = { staffId: s.staffId, name: $('sn').value, role: $('sr').value, gsm: $('sg').value, address: $('sa').value, pin: $('sp').value };
      $('stsave').disabled = true;
      api('office.saveStaff', body).then(function () { closeModal(); toast('Staff saved. Phones get it on their next sync.'); go('staff'); })
        .catch(function (err) { $('stsave').disabled = false; $('serr2').textContent = friendly(err); });
    };
  }

  VIEWS.custapp = function (m) {
    return Promise.all([loadBoot(), read('office.custRequests', {}), read('office.custAccess', {})]).then(function (x) {
      var rq = x[1].requests, ac = x[2].access, open = rq.filter(function (r) { return r.status !== 'Done'; });
      var link = String(location.href).replace(/office\/.*$/, 'customer/');
      m.innerHTML = '<div class="grid g3">' + kpi('Open requests', num(open.length), 'from the Customers app', open.length ? 'warn' : 'good') + kpi('Customers with the app', num(ac.filter(function (a) { return a.status === 'Active'; }).length), 'can sign in') + kpi('Orders from the app', num(x[2].appOrders || 0), 'last 30 days') + '</div>' +
        '<div class="card" style="margin-top:12px"><h3>Customers app link</h3><p class="hint">Customers open this link on their phone and sign in with their customer ID and the PIN you give them. Orders they send wait for your approval in Current orders.</p><div class="mono">' + esc(link) + '</div></div>' +
        '<div class="sec">Requests and messages</div>' + (rq.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>Time</th><th>Customer</th><th>Request</th><th>Status</th><th></th></tr></thead><tbody>' + rq.map(function (r) {
          return '<tr><td>' + niceTime(r.time) + '</td><td>' + esc(r.customer) + '<div>' + tel(r.gsm) + '</div></td><td><b>' + esc(r.kind) + '</b><div>' + esc(r.text) + '</div>' + (r.reply ? '<div class="mono">Reply: ' + esc(r.reply) + '</div>' : '') + '</td><td><span class="pill ' + (r.status === 'Done' ? 'ok' : 'warn') + '">' + esc(r.status) + '</span></td><td class="r">' + (r.status === 'Done' ? '' : '<button class="btn sm" data-a="rqdone" data-r="' + esc(r.id) + '">Reply and close</button>') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">No request yet.</div>') +
        '<div class="sec">Who can sign in</div>' + (isSuper() ? '' : '<p class="hint">Only the super admin gives customers an app PIN. You can block or allow a customer here.</p>') + '<div class="toolbar"' + (isSuper() ? '' : ' hidden') + '><div style="flex:3 1 260px"><label for="apc">Customer</label>' + sel('apc', custNames(), '', 'Pick a customer…') + '</div><div><label for="app">New app PIN (6 digits)</label><input id="app" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div><div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" data-a="apset">Give app access</button></div></div><div class="err" id="aperr"></div>' +
        (ac.length ? '<div class="card scroll"><table class="tbl"><thead><tr><th>ID</th><th>Customer</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>' + ac.map(function (a) {
          return '<tr><td class="mono">' + esc(a.id) + '</td><td>' + esc(a.name) + '</td><td><span class="pill ' + (a.status === 'Active' ? 'ok' : 'bad') + '">' + esc(a.status) + '</span></td><td>' + (a.last ? niceTime(a.last) : '-') + '</td><td class="r"><button class="btn line sm" data-a="apblock" data-c="' + esc(a.id) + '" data-v="' + (a.status === 'Active' ? 'Blocked' : 'Active') + '">' + (a.status === 'Active' ? 'Block' : 'Allow again') + '</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">No customer has app access yet.</div>');
    });
  };

  /* ---------------- clicks ---------------- */
  document.addEventListener('click', function (e) {
    if (window.AJC_OIC_ON) return;                                        // demo page: the OIC calculator is on screen
    var b = e.target.closest('[data-a]'); if (!b || !b.dataset.a) return;
    var a = b.dataset.a;
    if (a === 'go') return go(b.dataset.p);
    // Staff who look after customers take the customer's call and enter the order on the OIC calculator.
    // The order waits in Current orders until the owner approves it; stock leaves only then.
    if (a === 'neworder') { if (window.AJC_REP_HANDOFF) return window.AJC_REP_HANDOFF(st.me.name, st.demoPin, true); location.href = '../'; return; }
    if (a === 'close') return closeModal();
    if (a === 'signout') return signOut(false);
    if (a === 'refresh') { flush(); loadBoot(true).then(function () { go(st.page); }); return; }
    if (a === 'rq') {
      var r = rng(st.page), q = b.dataset.q, t = today();
      if (q === '0') { r.from = t; r.to = t; } else if (q === '1') { r.from = r.to = addDays(t, -1); } else if (q === 'm') { r.from = t.slice(0, 8) + '01'; r.to = t; } else { r.from = addDays(t, -(Number(q) - 1)); r.to = t; }
      return go(st.page);
    }
    if (a === 'inet') { st.filter.items.net = b.dataset.n; return go('items'); }
    if (a === 'item') return itemForm(b.dataset.c);
    if (a === 'spay') { st.data.sin.pay = b.dataset.v; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.classList.toggle('on', x === b); }); return; }
    if (a === 'sadd') { st.data.sin.lines.push({ code: '', qty: '', cost: '' }); return go('purchases'); }
    if (a === 'sdel') { st.data.sin.lines.splice(Number(b.dataset.i), 1); if (!st.data.sin.lines.length) st.data.sin.lines.push({ code: '', qty: '', cost: '' }); return go('purchases'); }
    if (a === 'ssave') return saveStockIn();
    if (a === 'emeth') { st.data.exp.method = b.dataset.v; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.classList.toggle('on', x === b); }); return; }
    if (a === 'eadd') { st.data.exp.lines.push({ category: '', description: '', rate: '', qty: '1' }); return go('expenses'); }
    if (a === 'edel') { st.data.exp.lines.splice(Number(b.dataset.i), 1); if (!st.data.exp.lines.length) st.data.exp.lines.push({ category: '', description: '', rate: '', qty: '1' }); return go('expenses'); }
    if (a === 'esave') return saveExpense();
    if (a === 'ofilt') { st.filter.orders.s = b.dataset.s; return go('orders'); }
    if (a === 'order') return orderModal(b.dataset.o);
    if (a === 'oact') return orderAction(b);
    if (a === 'printo') { if (st.data.cur) receipt(st.data.cur); return; }
    if (a === 'rprint') { api('office.order', { orderId: b.dataset.o }).then(receipt).catch(function (er) { toast(friendly(er)); }); return; }
    if (a === 'stmt') { closeModal(); st.filter.stmt = b.dataset.c; return go('statement'); }
    if (a === 'stmtgo') { st.filter.stmt = $('sc').value.trim(); return go('statement'); }
    if (a === 'printstmt') return printStatement();
    if (a === 'cust') return custForm(b.dataset.c);
    if (a === 'staffe') return staffForm(b.dataset.s);
    if (a === 'rqdone') {
      var reply = window.AJC_DEMO_SERVER ? 'Done, thank you.' : (window.prompt ? (prompt('Your reply to the customer (they see it in the app):') || '') : '');
      api('office.custRequestDone', { id: b.dataset.r, reply: reply }).then(function () { toast('Request closed.'); go('custapp'); }).catch(function (er) { toast(friendly(er)); });
      return;
    }
    if (a === 'apset' || a === 'apblock') {
      var body = a === 'apset' ? { customer: $('apc').value.trim(), pin: $('app').value.trim() } : { id: b.dataset.c, status: b.dataset.v };
      if (a === 'apset' && (!body.customer || !/^\d{6}$/.test(body.pin))) { $('aperr').textContent = 'Pick the customer and type a 6-digit PIN.'; return; }
      api('office.custPin', body).then(function () { toast(a === 'apset' ? 'App access given. Tell the customer their ID and PIN in person.' : 'Saved.'); go('custapp'); }).catch(function (er) { var x = $('aperr'); if (x) x.textContent = friendly(er); else toast(friendly(er)); });
    }
  });

  /* ---------------- start ---------------- */
  function start() {
    loadBoot(true).then(function () {
      var h = location.hash.slice(1);
      go(h && pageOf(h) ? h : (isOwner() ? 'overview' : 'orders'));
      flush();
    }).catch(function (e) { if (st.me) { shell(); $('main').innerHTML = '<div class="empty">' + esc(friendly(e)) + '</div>'; } });
  }
  var saved = LS.get('session');
  if (saved && saved.token && saved.me && saved.me.role === 'Owner' && Date.now() - saved.at < 6 * 3600 * 1000) { st.token = saved.token; st.me = saved.me; start(); }
  else loginView('');
  window.AJC_OFFICE = { go: go, state: function () { return st; } };
  if ('serviceWorker' in navigator && !window.AJC_DEMO_SERVER) navigator.serviceWorker.register('../sw.js').catch(function () {});   // offline copy of this page
})();
