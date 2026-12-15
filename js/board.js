(function () {
  'use strict';

  var el = {
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    emptyText: document.getElementById('emptyText'),
    meta: document.getElementById('boardMeta'),
    count: document.getElementById('boardCount')
  };

  var params = new URLSearchParams(window.location.search);
  var period = params.get('period') === 'week' ? 'week' : 'day';

  /* The standings are anonymous and may come from the edge cache; the page asks a separate
     no-store endpoint which row is ours. Both land in state, and paint() rebuilds the list
     from whatever has arrived, so the rows show as soon as the cheap call is back and the
     'you' mark fills in a beat later. */
  var state = {
    day: { board: null, me: null, token: 0 },
    week: { board: null, me: null, token: 0 }
  };

  var SNAP = 'fl.board.';
  var SNAP_TTL = 120000;
  var prefetched = false;

  function snapshot(p) {
    try {
      var raw = sessionStorage.getItem(SNAP + p);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.entries || Date.now() - o.at > SNAP_TTL) return null;
      return o;
    } catch (e) { return null; }
  }

  /* Anonymous rows only. Nothing personal is ever written to the browser cache. */
  function saveSnapshot(p, data) {
    try {
      sessionStorage.setItem(SNAP + p, JSON.stringify({
        at: Date.now(),
        total: data.total || 0,
        entries: (data.entries || []).map(function (e) {
          return { rank: e.rank, label: e.label, secs: e.secs };
        })
      }));
    } catch (e) { /* private mode */ }
  }

  /* A session logged in the last couple of minutes means the edge copy is probably older than
     the user's own work, so skip it once. */
  function loggedRecently() {
    try {
      return Date.now() - Number(localStorage.getItem('fl.lastLog') || 0) < 120000;
    } catch (e) { return false; }
  }

  function setPeriod(next) {
    period = next;
    document.querySelectorAll('.seg-btn').forEach(function (b) {
      var on = b.dataset.period === next;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var url = new URL(window.location.href);
    if (next === 'week') url.searchParams.set('period', 'week');
    else url.searchParams.delete('period');
    window.history.replaceState({}, '', url);
    if (!state[next].board) el.rows.innerHTML = FL.skeleton(5);
    paint(next);
    load(next);
  }

  function load(p) {
    var s = state[p];
    var token = (s.token += 1);
    if (!s.board) s.board = snapshot(p);
    paint(p);

    FL.api('/api/board?period=' + p + (loggedRecently() ? '&fresh=1' : ''))
      .then(function (data) {
        if (token !== s.token) return;
        saveSnapshot(p, data);
        s.board = data;
        paint(p);
      })
      .catch(function () {
        if (token !== s.token) return;
        el.meta.textContent = 'Could not load the board. It will retry.';
      });

    FL.api('/api/whoami?deviceId=' + encodeURIComponent(FL.deviceId) + '&period=' + p)
      .then(function (data) {
        if (token !== s.token) return;
        s.me = data;
        paint(p);
      })
      .catch(function () { /* the board still paints, just without your row marked */ });
  }

  function row(entry, max, index, isYou) {
    var li = document.createElement('li');
    li.className = 'row' + (isYou ? ' is-you' : '') + (entry.rank <= 3 ? ' is-top' : '');
    li.style.animationDelay = Math.min(index * 24, 300) + 'ms';

    var rank = document.createElement('div');
    rank.className = 'row-rank';
    rank.textContent = '#' + entry.rank;

    var name = document.createElement('div');
    name.className = 'row-name';
    var label = document.createElement('span');
    label.textContent = 'Anon ' + entry.label;
    name.appendChild(label);
    if (isYou) {
      var pill = document.createElement('span');
      pill.className = 'you-pill';
      pill.textContent = 'you';
      name.appendChild(pill);
    }

    var time = document.createElement('div');
    time.className = 'row-time';
    time.textContent = FL.fmtShort(entry.secs);

    var bar = document.createElement('div');
    bar.className = 'row-bar';
    bar.style.width = Math.max(3, Math.round((entry.secs / Math.max(max, 1)) * 92)) + '%';

    li.appendChild(rank);
    li.appendChild(name);
    li.appendChild(time);
    li.appendChild(bar);
    return li;
  }

  function paint(p) {
    if (p !== period) return;
    var s = state[p];
    var data = s.board;
    if (!data) return;

    var me = s.me;
    var myRank = me && me.rank ? me.rank : 0;
    var entries = (data.entries || []).map(function (e) {
      return { rank: e.rank, label: e.label, secs: e.secs };
    });

    el.count.textContent = data.total ? data.total + (data.total === 1 ? ' person' : ' people') : '';

    if (!entries.length) {
      el.rows.innerHTML = '';
      el.empty.hidden = false;
      el.emptyText.textContent = p === 'day'
        ? 'Nothing logged today yet. Start the clock and take the first spot.'
        : 'No focus hours this week yet. The board is wide open.';
      el.meta.textContent = 'Everyone is anonymous here. Only your own row is marked.';
      return;
    }

    el.empty.hidden = true;

    /* Off the visible top of the board, so the server would have appended our row; do the same. */
    if (myRank && !entries.some(function (e) { return e.rank === myRank && e.label === me.label; })) {
      entries.push({ rank: myRank, label: me.label, secs: me.secs });
    }

    var max = entries[0].secs || 1;
    el.rows.innerHTML = '';
    entries.forEach(function (entry, index) {
      /* rank plus tag, not the tag alone: a four character tag can collide by chance and the
         wrong row must never be called yours */
      var isYou = !!(myRank && entry.rank === myRank && entry.label === me.label);
      el.rows.appendChild(row(entry, max, index, isYou));
    });

    if (!me) {
      el.meta.textContent = 'Everyone is anonymous here. Only your own row is marked.';
      return;
    }
    if (!myRank) {
      el.meta.textContent = 'You are not on the board yet. Log a session to join.';
      return;
    }
    if (myRank === 1) {
      el.meta.textContent = 'You are #1 ' + (p === 'day' ? 'today' : 'this week') + '. Hold it.';
      return;
    }
    var above = null;
    for (var i = 0; i < entries.length; i += 1) {
      if (entries[i].rank === myRank - 1) { above = entries[i]; break; }
    }
    el.meta.textContent = 'You are #' + myRank + (above
      ? ', ' + FL.fmtShort(Math.max(0, above.secs - me.secs)) + ' behind #' + above.rank + '.'
      : '.');
  }

  /* Warm the other tab once this one is on screen, so the switch is a paint and not a wait. */
  function prefetchOther() {
    if (prefetched) return;
    prefetched = true;
    var other = period === 'week' ? 'day' : 'week';
    var s = state[other];
    FL.api('/api/board?period=' + other)
      .then(function (data) { saveSnapshot(other, data); if (!s.board) s.board = data; if (other === period) paint(other); })
      .catch(function () { /* the switch will fetch it for real */ });
  }

  document.querySelectorAll('.seg-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.dataset.period !== period) setPeriod(btn.dataset.period);
    });
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load(period);
  });

  /* A session that just ended on the timer page changes our row. */
  document.addEventListener('fl:session-closed', function () {
    load(period);
  });

  setPeriod(period);
  setTimeout(prefetchOther, 1500);

  setInterval(function () {
    if (!document.hidden) load(period);
  }, 60000);
}());
