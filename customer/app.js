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
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 13a8 8 0 0116 0"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/></svg>'
  };
  var st = { token: null, me: null, data: null, tab: 'order', net: 'ALL', cart: LS.get('cart', {}) };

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
  function render() {
    if (!st.data) return;
    var d = st.data, q = outbox().length, tab = st.tab;
    var titles = { order: 'Order', orders: 'My orders', account: 'My account', help: 'Help' };
    var head = tab === 'order' ? '<div class="top home"><img src="' + IMG.logo + '" alt=""><b>' + BIZ + '</b><span>Welcome, ' + esc(d.me.name) + '</span></div>'
      : '<div class="top"><img src="' + IMG.logo + '" alt=""><div class="tt"><b>' + titles[tab] + '</b><span>' + esc(d.me.name) + ' · ID ' + esc(d.me.id) + '</span></div></div>';
    var bar = !online() ? '<div class="netbar">No signal. You see the last prices kept on this phone' + (q ? '. ' + q + ' order waiting to send.' : '.') + '</div>' : (q ? '<div class="netbar">Sending your waiting order…</div>' : '');
    var body = '', foot = '';
    if (tab === 'order') {
      var nets = ['ALL']; d.prices.forEach(function (p) { if (nets.indexOf(p.category) < 0) nets.push(p.category); });
      var list = d.prices.filter(function (p) { return st.net === 'ALL' || p.category === st.net; });
      body = '<div class="chips">' + nets.map(function (n) { return '<button data-a="net" data-n="' + esc(n) + '" class="' + (n === st.net ? 'on' : '') + '">' + (n === 'ALL' ? 'All' : esc(n)) + '</button>'; }).join('') + '</div>' +
        '<p class="hint" style="padding:4px 14px 6px;margin:0">Prices today. Type how many you want, then send your order.</p>' +
        list.map(function (p) {
          var v = st.cart[p.code] || '';
          return '<div class="prow"><div class="dot ' + netKey(p.category) + '">' + esc(p.category.slice(0, 4)) + '</div><div class="mid"><b>' + esc(p.name) + '</b><small>' + money(p.price) + ' each</small></div>' +
            '<div class="step"><button data-a="minus" data-c="' + esc(p.code) + '" aria-label="Less">\u2212</button><input inputmode="numeric" data-q="' + esc(p.code) + '" value="' + esc(v) + '" aria-label="Quantity of ' + esc(p.name) + '"><button data-a="plus" data-c="' + esc(p.code) + '" aria-label="More">+</button></div></div>';
        }).join('') + '<div class="pad"><div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div>';
      var c = cartInfo();
      foot = '<div class="cart"><div class="t"><b id="ctot">' + money(c.t) + '</b><small id="cnt">' + c.n + ' card' + (c.n === 1 ? '' : 's') + '</small></div><button class="btn" data-a="review"' + (c.n ? '' : ' disabled') + ' id="revbtn">Send order</button></div>';
    } else if (tab === 'orders') {
      body = d.orders.length ? d.orders.map(function (o) {
        return '<button class="ocard" data-a="oopen" data-o="' + esc(o.orderId) + '"><div class="r"><b>' + money(o.total) + '</b>' + apPill(o) + '</div><div class="r"><small>' + niceTime(o.time) + (o.fromApp ? ' · from this app' : '') + '</small><small>' + (o.balance > 0.005 ? 'Owes ' + money(o.balance) : (o.approval === 'Rejected' || o.approval === 'Reversed' ? '' : 'Paid')) + '</small></div></button>';
      }).join('') : '<div class="empty">No order in the last 90 days.</div>';
    } else if (tab === 'account') {
      body = '<div class="pad"><div class="box bal"><small>' + (d.balance > 0.005 ? 'You owe the shop' : d.balance < -0.005 ? 'Your credit with the shop' : 'Your balance') + '</small><div class="v">' + money(Math.abs(d.balance)) + '</div><small>Approved and waiting orders, less what you paid.</small></div>' +
        '<button class="btn ln full" data-a="stmt">See my full statement</button><div id="stmtbox"></div></div>';
    } else {
      var phone = d.shop.phone, wa = String(d.shop.whatsapp || d.shop.phone || '').replace(/[^\d]/g, '').replace(/^0/, '234');
      body = '<div class="pad"><div class="box"><b>Talk to the shop</b>' + (phone ? '<p class="hint">' + esc(phone) + '</p><div class="callrow"><a class="btn" href="tel:' + esc(phone.replace(/[^\d+]/g, '')) + '">Call</a>' + (wa ? '<a class="btn gold" href="https://wa.me/' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '</div>' : '<p class="hint">The shop\'s phone number will show here.</p>') + '</div>' +
        '<div class="box"><b>Send a message</b><label for="rk">About</label><select class="f" id="rk"><option>I have paid by transfer</option><option>Question about my order</option><option>Question about my balance</option><option>Complaint</option><option>Other</option></select>' +
        '<label for="rt">Message</label><textarea class="f" id="rt" placeholder="For example: I paid 50,000 by transfer today, from my GTBank account."></textarea><button class="btn full" data-a="send">Send to the shop</button><div class="err" id="rerr"></div></div>' +
        (d.requests.length ? '<b style="display:block;margin:4px 2px 8px">My messages</b>' + d.requests.map(function (r) { return '<div class="box"><div class="r" style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(r.kind) + '</b><span class="pill ' + (r.status === 'Done' ? 'ok' : 'warn') + '">' + (r.status === 'Done' ? 'Answered' : 'Sent') + '</span></div><p style="margin:6px 0">' + esc(r.text) + '</p>' + (r.reply ? '<p class="hint" style="margin:0"><b>Shop:</b> ' + esc(r.reply) + '</p>' : '') + '<small class="hint">' + niceTime(r.time) + '</small></div>'; }).join('') : '') +
        '<button class="btn ln full" data-a="out">Sign out</button><div class="pow"><img src="' + IMG.ais + '" alt="">Powered by <b>AHLIY IMAM Software Solutions</b></div></div>';
    }
    var waiting = d.orders.filter(function (o) { return o.approval === 'Awaiting approval'; }).length, unread = d.requests.filter(function (r) { return r.status === 'Done' && r.reply; }).length;
    function tb(id, ic, lb, n) { return '<button data-a="tab" data-t="' + id + '" class="' + (tab === id ? 'on' : '') + '">' + ic + lb + (n ? '<span class="bdg">' + n + '</span>' : '') + '</button>'; }
    $('scr').innerHTML = head + bar + '<div class="body" id="body">' + body + '</div>' + foot + '<nav class="tabs">' + tb('order', ICON.cart, 'Order', 0) + tb('orders', ICON.list, 'My orders', waiting) + tb('account', ICON.wallet, 'Account', 0) + tb('help', ICON.help, 'Help', 0) + '</nav>';
    if (tab === 'order') $('body').oninput = function (e) { var c = e.target.dataset.q; if (!c) return; var v = Math.max(0, Math.floor(Number(e.target.value) || 0)); if (v) st.cart[c] = v; else delete st.cart[c]; LS.set('cart', st.cart); paintCart(); };
  }
  function paintCart() { var c = cartInfo(); $('ctot').textContent = money(c.t); $('cnt').textContent = c.n + ' card' + (c.n === 1 ? '' : 's'); $('revbtn').disabled = !c.n; }

  function review() {
    var d = st.data, lines = d.prices.filter(function (p) { return Number(st.cart[p.code]) > 0; }), c = cartInfo();
    sheet('<h2>Your order</h2><div class="lines">' + lines.map(function (p) { return '<div><span>' + esc(p.name) + ' \u00d7 ' + st.cart[p.code] + '</span><b>' + money(st.cart[p.code] * p.price) + '</b></div>'; }).join('') + '</div>' +
      '<div class="lines" style="border-top:2px solid var(--line);margin-top:8px;padding-top:8px;font-size:17px"><div><b>Total</b><b>' + money(c.t) + '</b></div></div>' +
      '<p class="hint">The shop checks the order and stock, then approves it. You pay the rep or by transfer as usual.' + (online() ? '' : ' You have no signal: the order will wait on this phone and go when the signal returns.') + '</p>' +
      '<button class="btn full" data-a="sendorder" id="sobtn">Send order to the shop</button><button class="btn ln full" data-a="close">Change it</button><div class="err" id="soerr"></div>');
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
    if (a === 'net') { st.net = b.dataset.n; return render(); }
    if (a === 'plus' || a === 'minus') {
      var c = b.dataset.c, v = (Number(st.cart[c]) || 0) + (a === 'plus' ? 1 : -1); if (v > 0) st.cart[c] = v; else delete st.cart[c]; LS.set('cart', st.cart);
      var inp = document.querySelector('input[data-q="' + c + '"]'); if (inp) inp.value = v > 0 ? v : ''; return paintCart();
    }
    if (a === 'review') return review();
    if (a === 'sendorder') return sendOrder();
    if (a === 'close') return closeSheet();
    if (a === 'oopen') {
      var o = st.data.orders.filter(function (x) { return x.orderId === b.dataset.o; })[0]; if (!o) return;
      return sheet('<h2>' + money(o.total) + '</h2><p class="hint">' + niceTime(o.time) + '</p>' + apPill(o) + '<div class="lines" style="margin-top:10px">' + o.items.map(function (i) { return '<div><span>' + esc(i.name) + ' \u00d7 ' + i.qty + '</span><b>' + money(i.lineTotal) + '</b></div>'; }).join('') + '</div>' +
        '<div class="lines" style="border-top:2px solid var(--line);margin-top:8px;padding-top:8px"><div><span>Paid</span><b>' + money(o.paid) + '</b></div><div><span>Balance</span><b>' + money(o.balance) + '</b></div></div><button class="btn ln full" data-a="close">Close</button>');
    }
    if (a === 'stmt') {
      if (!online()) return toast('The statement needs a signal.');
      $('stmtbox').innerHTML = '<p class="hint">Loading…</p>';
      api('customer.statement', {}).then(function (s) {
        $('stmtbox').innerHTML = '<div style="margin:12px -14px 0">' + (s.rows.length ? s.rows.map(function (x) { return '<div class="srow"><div>' + esc(x.kind) + '<small>' + niceTime(x.time) + '</small></div><div style="text-align:right">' + (x.debit ? '+' + money(x.debit) : '\u2212' + money(x.credit)) + '<small>Balance ' + money(x.balance) + '</small></div></div>'; }).join('') : '<div class="empty">Nothing yet.</div>') + '</div>';
      }).catch(function (er) { $('stmtbox').innerHTML = '<p class="err">' + esc(er.message) + '</p>'; });
      return;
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
