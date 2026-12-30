/* AJC Customers app v1.0 — for customers of Auwal Jogana Communication.
   Sign in with customer ID + app PIN (given by the shop). See prices, send orders (the shop approves them),
   see your orders, what you owe and your statement, and send the shop a message.
   Works offline: the last prices and orders stay on the phone; an order made with no signal waits and is
   sent when the signal returns. Powered by AHLIY IMAM Software Solutions. */
(function () {
  'use strict';
  var CFG = window.OIC_SETTINGS || {};
  var IMG = window.AJC_IMG || { logo: '../logo.jpg', ais: '../ais.jpg' };
  var BIZ = 'Auwal Jogana Communication';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return '\u20a6' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function niceTime(s) { s = String(s || ''); var d = new Date(s.length === 19 ? s.replace(' ', 'T') : s); return isNaN(d) ? s : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function rand(n) { var c = 'abcdefghijklmnopqrstuvwxyz0123456789', a = new Uint8Array(n), s = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += c[a[i] % c.length]; return s; }
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('ajcCust:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('ajcCust:' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del: function (k) { try { localStorage.removeItem('ajcCust:' + k); } catch (e) { /* ignore */ } }
  };
  var DEV = LS.get('dev') || ('C' + rand(7)); LS.set('dev', DEV);
  var ICON = {
    cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M3 4h2l2.4 11h11.2L21 7H6.2"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h3M3 9h18"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 13a8 8 0 0116 0"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/></svg>'
  };
  var st = { token: null, me: null, data: null, tab: 'home', net: 'ALL', cart: LS.get('cart', {}) };

  function online() { return navigator.onLine !== false; }
  function rawCall(body) {
    if (window.AJC_DEMO_SERVER) return window.AJC_DEMO_SERVER(body);
    return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' }).then(function (r) { return r.json(); });
  }
  function api(action, body) {
    return rawCall(Object.assign({ action: action, syncKey: CFG.SYNC_KEY, deviceId: DEV, token: st.token }, body || {})).then(function (res) {
      if (!res || !res.ok) { var e = new Error((res && res.message) || 'Server error'); e.code = res && res.error; if (e.code === 'SIGNED_OUT') signOut(true); throw e; }
      return res;
    }, function () { var e = new Error('No signal'); e.net = true; throw e; });
  }
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { t.style.display = 'none'; }, 3500); }
  function sheet(h) { $('sheet').innerHTML = h; $('modal').classList.add('open'); }
  function closeSheet() { $('modal').classList.remove('open'); }
  $('modal').onclick = function (e) { if (e.target === this) closeSheet(); };

  /* ---------- sign-in ---------- */
  function joinView(msg) {
    $('scr').innerHTML = '<div class="body"><div class="join"><form class="jcard" id="jf"><img class="lg" src="' + IMG.logo + '" alt="' + BIZ + ' logo"><h3>' + BIZ + '</h3><p class="s">Customers app · order recharge cards from your phone</p>' +
      '<label for="cid">Customer ID</label><input class="f" id="cid" inputmode="numeric" autocomplete="username" value="' + esc(LS.get('lastId', '')) + '" placeholder="On your receipt, or ask the shop">' +
      '<label for="cpin">App PIN</label><input class="f" id="cpin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="6 digits from the shop">' +
      '<button class="btn full" id="jbtn">Sign in</button><div class="err" id="jerr">' + esc(msg || '') + '</div><p class="hint" style="text-align:center;margin:0">No PIN yet? Ask Auwal Jogana Communication to give you app access.</p></form>' +
      '<div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div>' + (window.AJC_DEMO_LOGINS || '') + '</div></div>';
    $('jf').onsubmit = function (e) {
      e.preventDefault();
      var id = $('cid').value.trim(), pin = $('cpin').value.trim();
      if (!id || !pin) return;
      if (!online()) { $('jerr').textContent = 'Signing in needs a signal.'; return; }
      $('jbtn').disabled = true;
      api('customer.login', { customerId: id, pin: pin }).then(function (r) {
        st.token = r.token; st.me = { id: r.id, name: r.name }; LS.set('session', { token: r.token, me: st.me }); LS.set('lastId', r.id); load();
      }).catch(function (err) { $('jbtn').disabled = false; $('cpin').value = ''; $('jerr').textContent = err.net ? 'No signal.' : err.message; });
    };
  }
  function signOut(expired) {
    if (st.token && !expired) api('customer.logout', {}).catch(function () {});
    st.token = null; st.me = null; st.data = null; LS.del('session'); LS.del('data');
    joinView(expired ? 'Please sign in again.' : '');
  }

  /* ---------- data ---------- */
  function load() {
    st.data = st.data || LS.get('data', null);
    if (st.data) render();
    if (!online()) { if (!st.data) $('scr').innerHTML = '<div class="empty">No signal, and nothing kept on this phone yet.</div>'; return Promise.resolve(); }
    return flush().then(function () { return api('customer.boot', {}); }).then(function (d) { st.data = d; LS.set('data', d); render(); })
      .catch(function (e) { if (!st.data) $('scr').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  function outbox() { return LS.get('outbox', []); }
  function flush() {
    var q = outbox(); if (!q.length || !online()) return Promise.resolve();
    var left = [];
    return q.reduce(function (p, job) { return p.then(function () { return api(job.action, job.body).catch(function (e) { if (e.net) left.push(job); else toast('An order could not be sent: ' + e.message); }); }); }, Promise.resolve())
      .then(function () { LS.set('outbox', left); if (q.length > left.length) toast('Your waiting order was sent to the shop.'); });
  }
  window.addEventListener('online', function () { load(); });
  window.addEventListener('offline', function () { if (st.data) render(); });

  /* ---------- screens ---------- */
  function netKey(c) { c = String(c || ''); return /^9/.test(c) ? 'N9' : (['MTN', 'AIRTEL', 'GLO'].indexOf(c) >= 0 ? c : 'OTHER'); }
  function cartInfo() {
    var n = 0, t = 0; (st.data.prices || []).forEach(function (p) { var q = Number(st.cart[p.code]) || 0; if (q > 0) { n += q; t += q * p.price; } });
    return { n: n, t: Math.round(t * 100) / 100 };
  }
  function apPill(o) {
    if (o.approval === 'Approved') return '<span class="pill ok">Approved</span>';
    if (o.approval === 'Rejected') return '<span class="pill bad">Not accepted</span>';
    if (o.approval === 'Reversed') return '<span class="pill bad">Cancelled</span>';
    if (o.approval === 'Awaiting approval') return '<span class="pill warn">Waiting for the shop</span>';
    return '<span class="pill">Recorded</span>';
  }
  /* ---------- look shared with the OIC calculator ---------- */
  var BRAND = { MTN: { main: '#FFCC00', text: '#241238' }, AIRTEL: { main: '#ED1C24', text: '#FFFFFF' }, GLO: { main: '#39A935', text: '#FFFFFF' }, '9MOBILE': { main: '#00A99D', text: '#FFFFFF' } };
  function brandFor(c) { return BRAND[String(c || '').toUpperCase()] || { main: '#8B3FE0', text: '#FFFFFF' }; }
  function initials(n) { return String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase() || 'C'; }
  function niceDay(s) { s = String(s || '').slice(0, 10); var d = new Date(s + 'T12:00:00'); return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function ledger() { return (st.data && st.data.ledger) || []; }
  function rowKind(x) {
    var k = String(x.kind || '');
    if (k === 'Invoice') return { t: 'Order', ic: '\ud83e\uddfe', cls: 'debit', badge: 'ORDER INVOICE', doc: 'Invoice' };
    if (k === 'Rejected' || k === 'Reversed') return { t: k === 'Rejected' ? 'Order not accepted' : 'Order cancelled', ic: '\u21a9\ufe0f', cls: 'credit', badge: 'ORDER CANCELLED', doc: 'Note' };
    if (k === 'Payment reversed') return { t: 'Payment reversed', ic: '\u26a0\ufe0f', cls: 'debit', badge: 'PAYMENT REVERSED', doc: 'Note' };
    return { t: k.replace(/^Payment \((.*)\)$/, 'Payment \u00b7 $1'), ic: '\u2705', cls: 'credit', badge: 'PAYMENT RECEIPT', doc: 'Receipt' };
  }
  function txHtml(x) {
    var k = rowKind(x), amt = x.debit ? x.debit : x.credit, i = ledger().indexOf(x);
    return '<button class="bk-item" data-a="doc" data-i="' + i + '"><div class="bk-ic ' + (k.cls === 'credit' ? 'g' : 'r') + '">' + k.ic + '</div>' +
      '<div class="bk-mid"><b>' + esc(k.t) + '</b><small>' + esc(niceTime(x.time)) + ' \u00b7 #' + esc(String(x.ref).slice(-10)) + '</small></div>' +
      '<div class="bk-r"><b class="' + k.cls + '">' + (x.debit ? '+' : '\u2212') + money(amt) + '</b><small>Bal ' + money(x.balance) + '</small></div></button>';
  }
  function balText(v) { return LS.get('hideBal', false) ? '\u20a6 \u2022\u2022\u2022\u2022' : money(Math.abs(v)); }

  function render() {
    if (!st.data) return;
    var d = st.data, q = outbox().length, tab = st.tab;
    var waiting = d.orders.filter(function (o) { return o.approval === 'Awaiting approval'; }), unread = d.requests.filter(function (r) { return r.status === 'Done' && r.reply; }).length;
    var bar = !online() ? '<div class="netbar">No signal. You see the last copy kept on this phone' + (q ? '. ' + q + ' order waiting to send.' : '.') + '</div>' : (q ? '<div class="netbar">Sending your waiting order\u2026</div>' : '');
    var head = '', body = '', foot = '';
    var titles = { stmt: ['Account statement', 'Every order and payment, with your balance'], orders: ['My orders', 'Last 90 days'], help: ['Help', 'Talk to the shop'] };
    if (tab !== 'home' && tab !== 'order') head = '<div class="bk-ph"><b>' + titles[tab][0] + '</b><span>' + titles[tab][1] + '</span></div>';

    if (tab === 'home') {
      var L = ledger(), owes = d.balance > 0.005, lastPay = L.filter(function (x) { return x.credit && /^Payment/.test(x.kind); }).slice(-1)[0];
      head = '<div class="bk-top"><div class="bk-av">' + esc(initials(d.me.name)) + '</div><div class="tt"><b>' + esc(d.me.name) + '</b><span>Customer \u00b7 ID ' + esc(d.me.id) + '</span></div>' +
        '<img src="' + IMG.logo + '" alt="' + BIZ + '"><button class="bk-bell" data-a="tab" data-t="help" aria-label="Messages">\ud83d\udd14' + (unread ? '<i>' + unread + '</i>' : '') + '</button></div>';
      body = '<div class="bk-alert ' + (owes ? '' : 'ok') + '">' + (owes ? '\u26a0\ufe0f <span><b>You owe the shop ' + money(d.balance) + '.</b> <a data-a="tab" data-t="stmt">See statement</a></span>' : '\u2705 <span><b>Your account is clear.</b> Thank you!</span>') + '</div>' +
        '<div class="bk-hero"><div class="acct">Account ' + esc(d.me.id) + ' \u00b7 ' + esc(d.me.name) + '</div>' +
        '<div class="bal"><span id="balv">' + balText(d.balance) + '</span><button class="eye" data-a="eye" aria-label="Show or hide balance">\ud83d\udc41</button></div>' +
        '<div class="lbl">' + (owes ? 'What you owe now' : d.balance < -0.005 ? 'Your credit with the shop' : 'Balance') + ' \u00b7 ' + esc(niceDay(d.today)) + '</div>' +
        '<div class="btns"><button data-a="tab" data-t="stmt">\ud83d\udcc4 Statement</button><button data-a="tab" data-t="order">\ud83d\uded2 Order now</button></div></div>' +
        '<div class="bk-split"><button data-a="tab" data-t="orders"><small>Waiting for approval</small><b class="' + (waiting.length ? 'due' : 'clr') + '">' + (waiting.length ? waiting.length + ' \u00b7 ' + money(waiting.reduce(function (a, o) { return a + o.total; }, 0)) : 'None') + '</b></button>' +
        '<button data-a="tab" data-t="stmt"><small>Last payment</small><b class="clr">' + (lastPay ? money(lastPay.credit) : '\u2014') + '</b>' + (lastPay ? '<em>' + esc(niceDay(lastPay.day || lastPay.time)) + '</em>' : '') + '</button></div>' +
        '<div class="bk-sec"><span>Services</span></div><div class="bk-svc">' +
        '<button data-a="tab" data-t="order"><i class="c1">\ud83d\uded2</i>Order</button><button data-a="tab" data-t="stmt"><i class="c2">\ud83d\udcb0</i>Statement</button>' +
        '<button data-a="tab" data-t="orders"><i class="c3">\ud83d\udccb</i>My orders</button><button data-a="tab" data-t="help"><i class="c4">\ud83d\udcde</i>Help</button></div>' +
        '<div class="bk-sec"><span>Recent transactions</span><a data-a="tab" data-t="stmt">View all</a></div><div class="bk-list">' +
        (L.length ? L.slice(-4).reverse().map(txHtml).join('') : '<div class="empty">No transactions yet.</div>') + '</div>' +
        '<div class="pad"><div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div>';
    } else if (tab === 'order') {
      head = '<div class="oic-head"><div class="hrow"><img src="' + IMG.logo + '" alt=""><div><b>Orders Intelligent Calculator (OIC)</b><span>' + BIZ + '</span></div></div>' +
        '<div class="meta"><div><label>Customer</label><div class="badge">' + esc(d.me.name) + '</div></div><div><label>Price</label><div class="badge">Normal price</div></div></div></div>';
      var cats = []; d.prices.forEach(function (p) { if (cats.indexOf(p.category) < 0) cats.push(p.category); });
      body = '<div class="otabs" id="otabs"></div><div class="osearch"><input id="osq" type="search" placeholder="Search this category\u2026" value="' + esc(st.q || '') + '" aria-label="Search"></div><div id="olist" class="olist"></div>' +
        '<div class="pad"><div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div>';
      foot = '<div class="obar"><div><div class="cnt" id="cnt"></div><div class="tot" id="ctot"></div></div><button class="ogen" data-a="review" id="revbtn">Generate invoice</button></div>';
      st.cats = cats;
    } else if (tab === 'stmt') {
      var all = ledger(), from = st.from || '', to = st.to || '', sk = st.sk || 'all';
      var inR = all.filter(function (x) { var dd = String(x.day || x.time).slice(0, 10); return (!from || dd >= from) && (!to || dd <= to); });
      var shown = inR.filter(function (x) { return sk === 'all' || (sk === 'buy' ? x.debit > 0 : x.credit > 0); });
      var ord = inR.reduce(function (a, x) { return a + (x.debit || 0); }, 0), paid = inR.reduce(function (a, x) { return a + (x.credit || 0); }, 0);
      var close = inR.length ? inR[inR.length - 1].balance : (all.filter(function (x) { return to && String(x.day || x.time).slice(0, 10) <= to; }).slice(-1)[0] || { balance: 0 }).balance;
      body = '<div class="bk-seg">' + [['all', 'All'], ['buy', 'Orders'], ['pay', 'Payments']].map(function (s) { return '<button data-a="sk" data-k="' + s[0] + '" class="' + (sk === s[0] ? 'on' : '') + '">' + s[1] + '</button>'; }).join('') + '</div>' +
        '<div class="bk-dates"><label>From<input type="date" id="sfrom" value="' + esc(from) + '"></label><label>To<input type="date" id="sto" value="' + esc(to) + '"></label>' + (from || to ? '<button data-a="sclear">All dates</button>' : '') + '</div>' +
        '<div class="bk-sum"><div><small>Ordered</small><b>' + money(ord) + '</b></div><div><small>Paid</small><b class="g">' + money(paid) + '</b></div><div><small>' + (close < -0.005 ? 'Credit' : 'You owe') + '</small><b class="' + (close > 0.005 ? 'r' : 'g') + '">' + money(Math.abs(close)) + '</b></div></div>' +
        '<div class="bk-list" style="margin-top:12px">' + (shown.length ? shown.slice().reverse().map(txHtml).join('') : '<div class="empty">Nothing for these dates.</div>') + '</div>' +
        '<p class="hint" style="padding:0 16px">Tap a line to see its receipt or invoice.</p>';
    } else if (tab === 'orders') {
      body = d.orders.length ? d.orders.map(function (o) {
        return '<button class="ocard" data-a="oopen" data-o="' + esc(o.orderId) + '"><div class="r"><b>' + money(o.total) + '</b>' + apPill(o) + '</div><div class="r"><small>' + niceTime(o.time) + (o.fromApp ? ' \u00b7 from this app' : '') + '</small><small>' + (o.balance > 0.005 ? 'Owes ' + money(o.balance) : (o.approval === 'Rejected' || o.approval === 'Reversed' ? '' : 'Paid')) + '</small></div></button>';
      }).join('') : '<div class="empty">No order in the last 90 days.</div>';
    } else {
      var phone = d.shop.phone, wa = String(d.shop.whatsapp || d.shop.phone || '').replace(/[^\d]/g, '').replace(/^0/, '234');
      body = '<div class="pad"><div class="box"><b>Talk to the shop</b>' + (phone ? '<p class="hint">' + esc(phone) + '</p><div class="callrow"><a class="btn" href="tel:' + esc(phone.replace(/[^\d+]/g, '')) + '">Call</a>' + (wa ? '<a class="btn gold" href="https://wa.me/' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '</div>' : '<p class="hint">The shop\'s phone number will show here.</p>') + '</div>' +
        '<div class="box"><b>Send a message</b><label for="rk">About</label><select class="f" id="rk"><option>I have paid by transfer</option><option>Question about my order</option><option>Question about my balance</option><option>Complaint</option><option>Other</option></select>' +
        '<label for="rt">Message</label><textarea class="f" id="rt" placeholder="For example: I paid 50,000 by transfer today, from my GTBank account."></textarea><button class="btn full" data-a="send">Send to the shop</button><div class="err" id="rerr"></div></div>' +
        (d.requests.length ? '<b style="display:block;margin:4px 2px 8px">My messages</b>' + d.requests.map(function (r) { return '<div class="box"><div class="r" style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(r.kind) + '</b><span class="pill ' + (r.status === 'Done' ? 'ok' : 'warn') + '">' + (r.status === 'Done' ? 'Answered' : 'Sent') + '</span></div><p style="margin:6px 0">' + esc(r.text) + '</p>' + (r.reply ? '<p class="hint" style="margin:0"><b>Shop:</b> ' + esc(r.reply) + '</p>' : '') + '<small class="hint">' + niceTime(r.time) + '</small></div>'; }).join('') : '') +
        '<button class="btn ln full" data-a="out">Sign out</button><div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div>';
    }
    function tb(id, ic, lb, n) { return '<button data-a="tab" data-t="' + id + '" class="' + (tab === id ? 'on' : '') + '">' + ic + lb + (n ? '<span class="bdg">' + n + '</span>' : '') + '</button>'; }
    $('scr').innerHTML = head + bar + '<div class="body" id="body">' + body + '</div>' + foot + '<nav class="tabs">' + tb('home', ICON.home, 'Home', 0) + tb('order', ICON.cart, 'Order', 0) + tb('stmt', ICON.wallet, 'Statement', 0) + tb('orders', ICON.list, 'My orders', waiting.length) + tb('help', ICON.help, 'Help', unread) + '</nav>';
    if (tab === 'order') {
      paintTabs(); paintList(); paintCart();
      $('osq').oninput = function () { st.q = this.value; paintList(); };
      $('olist').oninput = function (e) { var c = e.target.dataset.q; if (!c) return; var v = Math.max(0, Math.floor(Number(e.target.value) || 0)); if (v) st.cart[c] = v; else delete st.cart[c]; LS.set('cart', st.cart); paintCart(); paintTabs(); paintLine(c); };
    }
    if (tab === 'stmt') {
      $('sfrom').onchange = function () { st.from = this.value; render(); };
      $('sto').onchange = function () { st.to = this.value; render(); };
    }
  }
  function curCat() { if (!st.cat || (st.cat !== 'ALL' && st.cats.indexOf(st.cat) < 0)) st.cat = 'ALL'; return st.cat; }
  function paintTabs() {
    var cat = curCat();
    $('otabs').innerHTML = ['ALL'].concat(st.cats).map(function (c) {
      var b = brandFor(c), n = st.data.prices.filter(function (p) { return (c === 'ALL' || p.category === c); }).reduce(function (a, p) { return a + (Number(st.cart[p.code]) || 0); }, 0);
      var on = c === cat, sty = on ? 'background:' + b.main + ';color:' + b.text + ';border-color:' + b.main : 'border-color:' + b.main + '55';
      return '<button class="tab-btn" data-a="cat" data-c="' + esc(c) + '" style="' + sty + '">' + (c === 'ALL' ? 'All' : esc(c)) + (n ? '<span class="tab-count">(' + n + ')</span>' : '') + '</button>';
    }).join('');
  }
  function paintList() {
    var cat = curCat(), term = String(st.q || '').trim().toLowerCase();
    var items = st.data.prices.filter(function (p) { return (cat === 'ALL' || p.category === cat) && (p.name + ' ' + p.category).toLowerCase().indexOf(term) >= 0; });
    $('olist').innerHTML = items.length ? items.map(function (p) {
      var b = brandFor(p.category), q = Number(st.cart[p.code]) || 0;
      return '<div class="product-row' + (q ? ' active' : '') + '" id="pr-' + esc(p.code) + '" style="border-left-color:' + b.main + '"><div class="pn"><div class="product-name">' + esc(p.name) + '</div><div class="product-price">' + money(p.price) + ' / unit</div></div>' +
        '<div class="qty-control"><button class="qty-btn" data-a="minus" data-c="' + esc(p.code) + '" aria-label="Less">\u2013</button><input class="qty-input" type="number" min="0" inputmode="numeric" data-q="' + esc(p.code) + '" value="' + q + '" aria-label="Quantity of ' + esc(p.name) + '">' +
        '<button class="qty-btn plus" style="background:' + b.main + ';color:' + b.text + '" data-a="plus" data-c="' + esc(p.code) + '" aria-label="More">+</button></div><div class="line-total">' + (q ? money(q * p.price) : '') + '</div></div>';
    }).join('') : '<div class="empty">No products match your search.</div>';
  }
  function paintLine(c) {
    var r = $('pr-' + c), p = st.data.prices.filter(function (x) { return x.code === c; })[0]; if (!r || !p) return;
    var q = Number(st.cart[c]) || 0; r.classList.toggle('active', q > 0); r.querySelector('.line-total').textContent = q ? money(q * p.price) : '';
    var inp = r.querySelector('.qty-input'); if (document.activeElement !== inp) inp.value = q;
  }
  function paintCart() { var c = cartInfo(); $('ctot').textContent = money(c.t); $('cnt').textContent = c.n + (c.n === 1 ? ' item' : ' items'); $('revbtn').disabled = !c.n; }

  function review() {
    var d = st.data, lines = d.prices.filter(function (p) { return Number(st.cart[p.code]) > 0; }), c = cartInfo();
    sheet('<h2 class="oh2">Invoice summary</h2><div class="hint">Customer: <b>' + esc(d.me.name) + '</b> (ID ' + esc(d.me.id) + ')<br>' + esc(niceDay(d.today)) + ' \u00b7 Normal price</div>' +
      '<div style="margin-top:10px">' + lines.map(function (p) { var q = st.cart[p.code]; return '<div class="inv-line"><span>' + esc(p.name) + '<small>' + q + ' \u00d7 ' + money(p.price) + '</small></span><b>' + money(q * p.price) + '</b></div>'; }).join('') + '</div>' +
      '<div class="inv-tot"><span>Total</span><span>' + money(c.t) + '</span></div>' +
      '<p class="hint">Your order goes to the shop and waits for approval. The cards are released, and the stock is taken, only when the shop approves it. You pay the rep or by transfer as usual.' + (online() ? '' : ' You have no signal: the order will wait on this phone and go when the signal returns.') + '</p>' +
      '<div class="oact"><button class="btn ln" data-a="close">Edit order</button><button class="btn" data-a="sendorder" id="sobtn">Send order</button></div><div class="err" id="soerr"></div>');
  }
  function openDoc(i) {
    var x = ledger()[i]; if (!x) return;
    var d = st.data, k = rowKind(x), amt = x.debit || x.credit, o = d.orders.filter(function (y) { return y.orderId === x.ref; })[0];
    function row(l, v) { return v ? '<div class="rs-row"><span>' + l + '</span><b>' + esc(v) + '</b></div>' : ''; }
    var lines = k.doc === 'Invoice' && o ? '<div class="rs-lines">' + o.items.map(function (it) { return '<div><span>' + esc(it.name) + ' \u00d7 ' + it.qty + '</span><b>' + money(it.lineTotal) + '</b></div>'; }).join('') + '</div>' : '';
    var share = BIZ + '\n' + k.badge.charAt(0) + k.badge.slice(1).toLowerCase() + ' #' + x.ref + '\n' + d.me.name + ' (ID ' + d.me.id + ')\n' + niceTime(x.time) + '\n' +
      (o && k.doc === 'Invoice' ? o.items.map(function (it) { return it.qty + ' x ' + it.name + ': ' + money(it.lineTotal); }).join('\n') + '\n' : '') +
      'Amount: ' + money(amt) + '\nBalance after: ' + money(x.balance);
    sheet('<div class="rs"><div class="rs-head"><img src="' + IMG.logo + '" alt=""><b>' + BIZ + '</b></div>' +
      '<div class="rs-amt"><span class="rs-badge ' + k.cls + '">' + k.badge + '</span><div>' + money(amt) + '</div></div>' +
      row(k.doc === 'Receipt' ? 'Receipt number' : 'Reference', x.ref) + row('Date and time', niceTime(x.time)) + row('Customer', d.me.name) + row('Customer ID', d.me.id) +
      (o && k.doc === 'Invoice' ? row('Status', { 'Awaiting approval': 'Waiting for the shop', Approved: 'Approved', Rejected: 'Not accepted', Reversed: 'Cancelled' }[o.approval] || o.approval) : '') +
      row('Balance after this', money(x.balance)) + (x.note && k.doc !== 'Invoice' ? row('Note', x.note) : '') + lines +
      '<div class="rs-foot">From the records of ' + BIZ + '. Check with the shop using the number above.<div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div></div>' +
      '<div class="oact"><a class="btn gold" href="https://wa.me/?text=' + encodeURIComponent(share) + '" target="_blank" rel="noopener">Share</a><button class="btn ln" data-a="close">Close</button></div>');
  }
  function sendOrder() {
    var d = st.data, items = d.prices.filter(function (p) { return Number(st.cart[p.code]) > 0; }).map(function (p) { return { code: p.code, qty: Number(st.cart[p.code]) }; });
    var body = { id: 'ORD-' + DEV + '-' + Date.now() + '-' + rand(5), items: items };
    $('sobtn').disabled = true;
    function done(queued) { st.cart = {}; LS.set('cart', {}); closeSheet(); st.tab = 'orders'; toast(queued ? 'No signal. Your order is kept and will be sent.' : 'Order sent. The shop will approve it.'); load(); }
    if (!online()) { var q = outbox(); q.push({ action: 'customer.order', body: body }); LS.set('outbox', q); return done(true); }
    api('customer.order', body).then(function () { done(false); }).catch(function (e) {
      if (e.net) { var q = outbox(); q.push({ action: 'customer.order', body: body }); LS.set('outbox', q); return done(true); }
      $('sobtn').disabled = false; $('soerr').textContent = e.message;
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.dataset.a;
    if (a === 'tab') { st.tab = b.dataset.t; render(); if (online() && b.dataset.t !== 'order') load(); return; }
    if (a === 'cat') { st.cat = b.dataset.c; st.q = ''; $('osq').value = ''; paintTabs(); return paintList(); }
    if (a === 'plus' || a === 'minus') {
      var c = b.dataset.c, v = (Number(st.cart[c]) || 0) + (a === 'plus' ? 1 : -1); if (v > 0) st.cart[c] = v; else delete st.cart[c]; LS.set('cart', st.cart);
      paintLine(c); paintTabs(); return paintCart();
    }
    if (a === 'eye') { LS.set('hideBal', !LS.get('hideBal', false)); $('balv').textContent = balText(st.data.balance); return; }
    if (a === 'sk') { st.sk = b.dataset.k; return render(); }
    if (a === 'sclear') { st.from = ''; st.to = ''; return render(); }
    if (a === 'doc') return openDoc(Number(b.dataset.i));
    if (a === 'review') return review();
    if (a === 'sendorder') return sendOrder();
    if (a === 'close') return closeSheet();
    if (a === 'oopen') {
      var o = st.data.orders.filter(function (x) { return x.orderId === b.dataset.o; })[0]; if (!o) return;
      return sheet('<h2>' + money(o.total) + '</h2><p class="hint">' + niceTime(o.time) + '</p>' + apPill(o) + '<div class="lines" style="margin-top:10px">' + o.items.map(function (i) { return '<div><span>' + esc(i.name) + ' \u00d7 ' + i.qty + '</span><b>' + money(i.lineTotal) + '</b></div>'; }).join('') + '</div>' +
        '<div class="lines" style="border-top:2px solid var(--line);margin-top:8px;padding-top:8px"><div><span>Paid</span><b>' + money(o.paid) + '</b></div><div><span>Balance</span><b>' + money(o.balance) + '</b></div></div><button class="btn ln full" data-a="close">Close</button>');
    }
    if (a === 'send') {
      var t = $('rt').value.trim(); if (!t) { $('rerr').textContent = 'Type your message.'; return; }
      if (!online()) { $('rerr').textContent = 'Sending a message needs a signal.'; return; }
      b.disabled = true;
      api('customer.request', { kind: $('rk').value, text: t }).then(function () { toast('Message sent to the shop.'); load(); }).catch(function (er) { b.disabled = false; $('rerr').textContent = er.message; });
      return;
    }
    if (a === 'out') return signOut(false);
  });

  var s = LS.get('session');
  if (s && s.token) { st.token = s.token; st.me = s.me; load(); } else joinView('');
  if ('serviceWorker' in navigator && !window.AJC_DEMO_SERVER) navigator.serviceWorker.register('../sw.js').catch(function () {});   // offline copy of this page
})();
