// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable and sortable table, and a per-protocol
// detail drawer that shows the model's own arithmetic and the protocol's farm plan.
// No network: every byte it shows is in data.js, and it fetches nothing.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var rows = DATA.rows || [];

  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(window.location.search);

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // The model, recomputed on the page from the row's own figures, so the number the
  // board carries and the number the page shows are visibly the same arithmetic.
  function impliedOf(r) {
    var f = r.factors;
    return Math.max(1, Math.round(r.tvl_usd * f.multiple * f.growth * f.age * f.chains));
  }

  // ---- Header, stats, methodology -------------------------------------------
  $('meta').innerHTML = 'Snapshot <b>' + esc(DATA.as_of) + '</b> &middot; floor <b>' + fmtUsd(DATA.floor_usd) + '</b>';
  $('src').textContent = 'DefiLlama protocols snapshot, ' + DATA.as_of + '.';
  $('method').textContent =
    DATA.model.name + ': ' + DATA.model.formula + '. ' +
    'Growth: ' + DATA.model.growth + '. Age: ' + DATA.model.age + '. ' +
    'Chains: ' + DATA.model.chains + '. Excluded from the board: ' + DATA.model.exclusion + '. ' +
    'A protocol whose token already trades is never on this board: every row records no token.';
  var c = DATA.counts;
  $('stats').innerHTML =
    stat(c.protocols, 'protocols in the snapshot') +
    stat(c.eligible, 'genuine launch candidates') +
    stat(c.watchlist, 'on the house watchlist') +
    stat(c.board_rows, 'rows on this board');
  function stat(n, label) {
    return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(label) + '</div></div>';
  }

  // ---- Filter controls --------------------------------------------------------
  var cats = {};
  var chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (ch) { chains[ch] = 1; });
  });
  fillSelect($('category'), Object.keys(cats).sort());
  fillSelect($('chain'), Object.keys(chains).sort());
  function fillSelect(sel, values) {
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v; o.textContent = v;
      sel.appendChild(o);
    });
  }

  var state = {
    q: params.get('q') || '',
    category: params.get('category') || 'all',
    chain: params.get('chain') || 'all',
    minTvl: Number(params.get('minTvl') || $('minTvl').value || 0),
    sort: params.get('sort') || 'rank',
    dir: params.get('dir') === 'desc' ? -1 : 1,
    watchlistOnly: params.get('watchlist') === '1',
    selected: null,
  };
  $('q').value = state.q;
  $('category').value = state.category;
  $('chain').value = state.chain;
  $('minTvl').value = String(state.minTvl);
  $('sort').value = state.sort;
  $('watchlistOnly').checked = state.watchlistOnly;

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watchlistOnly && !r.on_watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0)) return false;
      return true;
    });
    var key = state.sort;
    var dir = state.dir;
    list.sort(function (a, b) {
      var va = sortVal(a, key);
      var vb = sortVal(b, key);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.rank - b.rank;
    });
    return list;
  }
  function sortVal(r, key) {
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
    if (key === 'signal') return r.launch_signal;
    if (key === 'age') return r.age_days === null ? -1 : r.age_days;
    if (key === 'name') return r.name.toLowerCase();
    if (key === 'implied') return r.implied_value_usd;
    return r.rank;
  }

  function render() {
    var list = filtered();
    $('count').textContent = list.length + ' of ' + rows.length + ' rows shown' +
      (state.watchlistOnly ? ' (watchlist only)' : '') + '.';
    var html = '';
    list.forEach(function (r) {
      var chg = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var cls = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      html += '<tr data-slug="' + esc(r.slug) + '"' + (r.on_watchlist ? ' class="watch"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + (r.on_watchlist ? '<span class="wl">WATCHLIST</span>' : '') + '<br><span style="color:var(--muted);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + r.chains.slice(0, 3).map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('') + (r.chains.length > 3 ? '<span class="tag">+' + (r.chains.length - 3) + '</span>' : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + chg + '</td>' +
        '<td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b></td>' +
        '<td><span class="sig"><span class="sigbar"><i style="width:' + r.launch_signal + '%"></i></span>' + r.launch_signal + '</span></td>' +
        '<td><button type="button" data-detail="' + esc(r.slug) + '" style="background:var(--amber);border:none;border-radius:6px;padding:5px 10px;cursor:pointer;font-weight:700">Farm →</button></td>' +
        '</tr>';
    });
    $('rows').innerHTML = html || '<tr><td colspan="9">No rows match these filters.</td></tr>';
  }

  // ---- Detail drawer ----------------------------------------------------------
  function openDetail(slug) {
    var r = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].slug === slug) { r = rows[i]; break; }
    if (!r) return;
    state.selected = slug;
    var f = r.factors;
    var recomputed = impliedOf(r);
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detail').innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="slug">' + esc(r.slug) + ' &middot; rank #' + r.rank + ' of ' + rows.length + (r.on_watchlist ? ' &middot; <span class="wl">WATCHLIST</span>' : '') + '</div>' +
      '<h3>Implied launch value: ' + fmtUsd(r.implied_value_usd) + '</h3>' +
      '<p>The page recomputes the same number from the snapshot figures: <b>' + fmtUsd(recomputed) + '</b>. Launch signal <b>' + r.launch_signal + '/100</b>.</p>' +
      '<div class="kv">' +
      '<div><div class="k">TVL</div><div class="v">' + fmtUsd(r.tvl_usd) + '</div></div>' +
      '<div><div class="k">7-day change</div><div class="v">' + fmtPct(r.change_7d) + '</div></div>' +
      '<div><div class="k">Tracked for</div><div class="v">' + fmtAge(r.age_days) + '</div></div>' +
      '<div><div class="k">Chains</div><div class="v">' + r.chains.length + ' — ' + esc(r.chains[0] || '—') + '</div></div>' +
      '</div>' +
      '<h3>How the value is built</h3>' +
      '<table class="factors"><tbody>' +
      '<tr><td>TVL</td><td>' + fmtUsd(r.tvl_usd) + '</td></tr>' +
      '<tr><td>Category multiple (' + esc(r.category || 'none') + ')</td><td>× ' + f.multiple.toFixed(2) + '</td></tr>' +
      '<tr><td>Growth (' + fmtPct(r.change_7d) + ' in 7 days)</td><td>× ' + f.growth.toFixed(3) + '</td></tr>' +
      '<tr><td>Age (' + fmtAge(r.age_days) + ' tracked)</td><td>× ' + f.age.toFixed(3) + '</td></tr>' +
      '<tr><td>Chains (' + r.chains.length + ')</td><td>× ' + f.chains.toFixed(2) + '</td></tr>' +
      '<tr><td><b>Implied value</b></td><td><b>' + fmtUsd(recomputed) + '</b></td></tr>' +
      '</tbody></table>' +
      '<h3>Farm plan — what to do</h3>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<p style="color:var(--muted);font-size:13px">This protocol records no token in the snapshot. That is not proof it has none, and no step here promises one.</p>';
    $('drawer').classList.add('open');
    $('drawer').setAttribute('aria-hidden', 'false');
    $('scrim').classList.add('on');
  }
  function closeDetail() {
    state.selected = null;
    $('drawer').classList.remove('open');
    $('drawer').setAttribute('aria-hidden', 'true');
    $('scrim').classList.remove('on');
  }

  // ---- Events -----------------------------------------------------------------
  $('q').addEventListener('input', function () { state.q = this.value; render(); });
  $('category').addEventListener('change', function () { state.category = this.value; render(); });
  $('chain').addEventListener('change', function () { state.chain = this.value; render(); });
  $('minTvl').addEventListener('change', function () { state.minTvl = Number(this.value); render(); });
  $('sort').addEventListener('change', function () {
    state.sort = this.value;
    state.dir = (state.sort === 'rank' || state.sort === 'name') ? 1 : -1;
    render();
  });
  $('watchlistOnly').addEventListener('change', function () { state.watchlistOnly = this.checked; render(); });
  $('reset').addEventListener('click', function () {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0;
    state.sort = 'rank'; state.dir = -1; state.watchlistOnly = false;
    $('q').value = ''; $('category').value = 'all'; $('chain').value = 'all';
    $('minTvl').value = '0'; $('sort').value = 'rank'; $('watchlistOnly').checked = false;
    render();
  });
  document.querySelectorAll('#board thead th[data-k]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-k');
      var map = { rank: 'rank', name: 'name', category: 'category', chains: 'rank', tvl: 'tvl', growth: 'growth', implied: 'implied', signal: 'signal' };
      var s = map[k] || 'rank';
      if (state.sort === s) state.dir = -state.dir;
      else { state.sort = s; state.dir = (s === 'rank' || s === 'name' || s === 'category') ? 1 : -1; }
      $('sort').value = state.sort;
      render();
    });
  });
  $('rows').addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-detail]');
    if (btn) { openDetail(btn.getAttribute('data-detail')); return; }
    var tr = ev.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });
  $('closeDrawer').addEventListener('click', closeDetail);
  $('scrim').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDetail(); });

  render();
  var detailSlug = params.get('detail');
  if (detailSlug) openDetail(detailSlug);
})();
