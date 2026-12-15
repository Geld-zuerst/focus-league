(function () {
  'use strict';

  var HOUR_MS = 3600 * 1000;
  var MAX_SESSION_MS = 4 * HOUR_MS;
  var MAX_HOURS = 4;

  var el = {
    hero: document.getElementById('heroCard'),
    stateText: document.getElementById('stateText'),
    hourChip: document.getElementById('hourChip'),
    digits: document.getElementById('digits'),
    heroSub: document.getElementById('heroSub'),
    railFill: document.getElementById('railFill'),
    railHead: document.getElementById('railHead'),
    cats: document.getElementById('cats'),
    btn: document.getElementById('mainBtn'),
    label: document.getElementById('ctaLabel'),
    icon: document.getElementById('ctaIcon'),
    hint: document.getElementById('hint'),
    today: document.getElementById('statToday'),
    week: document.getElementById('statWeek'),
    streak: document.getElementById('statStreak'),
    rank: document.getElementById('statRank'),
    miniRows: document.getElementById('miniRows'),
    miniNote: document.getElementById('miniNote')
  };

  var state = {
    session: null,
    startedAt: 0,
    category: null,
    busy: false,
    lastMilestone: 0,
    tick: null
  };

  function selectCategory(cat) {
    var known = Array.prototype.some.call(el.cats.children, function (btn) {
      return btn.dataset.cat === cat;
    });
    if (!known) cat = el.cats.children[0].dataset.cat;
    state.category = cat;
    try { localStorage.setItem('fl.category', cat); } catch (e) { /* ignore */ }
    Array.prototype.forEach.call(el.cats.children, function (btn) {
      btn.classList.toggle('is-on', btn.dataset.cat === cat);
    });
  }

  function setRunningUI(running) {
    el.hero.classList.toggle('is-running', running);
    el.btn.classList.toggle('is-stop', running);
    el.stateText.textContent = running ? 'Running' : 'Idle';
    el.label.textContent = running ? 'Stop and log it' : 'Start focus';
    el.icon.innerHTML = running
      ? '<rect x="7.5" y="7.5" width="9" height="9" rx="2" fill="currentColor"/>'
      : '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>';
    Array.prototype.forEach.call(el.cats.children, function (btn) { btn.disabled = running; });
    el.hint.textContent = running
      ? 'Keep this tab open. The clock runs on the server, so you can switch pages safely.'
      : 'Only work that moves your goals. No assignments, no busy work.';
  }

  function paint() {
    if (!state.session) {
      el.digits.textContent = '00:00:00';
      el.heroSub.textContent = 'ready when you are';
      el.hourChip.textContent = 'hour 1 / ' + MAX_HOURS;
      el.railFill.style.width = '0%';
      el.railHead.style.left = '0%';
      return;
    }

    var elapsed = Math.max(0, Date.now() - state.startedAt);
    el.digits.textContent = FL.fmtClock(elapsed);

    var hourIndex = Math.min(MAX_HOURS, Math.floor(elapsed / HOUR_MS) + 1);
    var ratio = Math.min(1, (elapsed % HOUR_MS) / HOUR_MS);
    el.railFill.style.width = (ratio * 100).toFixed(2) + '%';
    el.railHead.style.left = (ratio * 100).toFixed(2) + '%';
    el.hourChip.textContent = 'hour ' + hourIndex + ' / ' + MAX_HOURS;
    el.heroSub.textContent = (FL.CATS[state.session.category] || 'Focus') + ' session';

    var milestone = Math.floor(elapsed / (30 * 60 * 1000));
    if (milestone > state.lastMilestone && milestone > 0) {
      state.lastMilestone = milestone;
      FL.toast(FL.fmtShort(Math.floor(elapsed / 1000)) + ' in this session. Still going.');
    }
    if (elapsed >= MAX_SESSION_MS) stop(true);
  }

  function startTicker() {
    clearInterval(state.tick);
    state.tick = setInterval(paint, 500);
    paint();
  }

  function begin(session) {
    state.session = { id: session.id, category: session.category };
    FL.running(session.id);
    state.startedAt = new Date(session.startedAt).getTime();
    state.lastMilestone = Math.floor((Date.now() - state.startedAt) / (30 * 60 * 1000));
    setRunningUI(true);
    startTicker();
  }

  function endUI() {
    FL.finished();
    state.session = null;
    state.startedAt = 0;
    clearInterval(state.tick);
    state.tick = null;
    setRunningUI(false);
    paint();
  }

  function startSession() {
    if (state.busy) return;
    state.busy = true;
    el.btn.disabled = true;
    FL.api('/api/start', { method: 'POST', body: { deviceId: FL.deviceId, category: state.category } })
      .then(function (data) {
        begin(data.session);
        FL.toast(data.resumed ? 'Picked your running session back up.' : 'Clock started. Go do the work.');
        return refresh();
      })
      .catch(function (err) { FL.toast(err.message || 'Could not start the timer.'); })
      .then(function () { state.busy = false; el.btn.disabled = false; });
  }

  /* The board may be served from the edge cache, so tell it that our row just changed. */
  function markLogged() {
    try { localStorage.setItem('fl.lastLog', String(Date.now())); } catch (e) { /* private mode */ }
  }

  function stop(auto) {
    if (state.busy || !state.session) return;
    state.busy = true;
    el.btn.disabled = true;
    var id = state.session.id;
    FL.api('/api/stop', { method: 'POST', body: { deviceId: FL.deviceId, sessionId: id } })
      .then(function (data) {
        endUI();
        markLogged();
        if (data.discarded) FL.toast('Under a minute, so it was not counted.');
        else if (data.capped) FL.toast('Session capped at 4 hours and logged.');
        else FL.toast('Logged ' + FL.fmtShort(data.countedSeconds) + (auto ? ' (auto-stopped at 4h).' : '. Nice.'));
        return Promise.all([refresh(), refreshMini(true)]);
      })
      .catch(function (err) { FL.toast(err.message || 'Could not stop the timer.'); })
      .then(function () { state.busy = false; el.btn.disabled = false; });
  }

  function refresh() {
    return FL.api('/api/me?deviceId=' + encodeURIComponent(FL.deviceId))
      .then(function (me) {
        el.today.textContent = FL.fmtShort(me.today);
        el.week.textContent = FL.fmtShort(me.week);
        el.streak.textContent = me.streak ? me.streak + 'd' : '0d';
        el.rank.textContent = me.rankToday ? '#' + me.rankToday : '\u2013';
        if (me.running && !state.session) begin(me.running);
        else if (!me.running && state.session) endUI();
        else if (me.running) FL.running(me.running.id);
        else FL.finished();
      })
      .catch(function () { /* keep last values */ });
  }

  function boardRow(entry, max, index) {
    var li = document.createElement('li');
    li.className = 'row' + (entry.you ? ' is-you' : '') + (entry.rank <= 3 ? ' is-top' : '');
    li.style.animationDelay = Math.min(index * 30, 240) + 'ms';

    var rank = document.createElement('div');
    rank.className = 'row-rank';
    rank.textContent = '#' + entry.rank;

    var name = document.createElement('div');
    name.className = 'row-name';
    var label = document.createElement('span');
    label.textContent = 'Anon ' + entry.label;
    name.appendChild(label);
    if (entry.you) {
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

  function refreshMini(fresh) {
    return FL.api('/api/board?period=day&deviceId=' + encodeURIComponent(FL.deviceId) + (fresh ? '&fresh=1' : ''))
      .then(function (data) {
        var entries = data.entries || [];
        var top = entries.slice(0, 3);
        var you = data.you;
        if (you && !top.some(function (e) { return e.you; })) top.push(you);
        el.miniRows.innerHTML = '';
        if (!entries.length) {
          el.miniNote.textContent = 'Nothing logged today yet. Start the clock and take the first spot.';
          return;
        }
        var max = entries[0].secs || 1;
        top.forEach(function (entry, i) { el.miniRows.appendChild(boardRow(entry, max, i)); });
        el.miniNote.textContent = data.total + (data.total === 1 ? ' person' : ' people') + ' on the board today.';
      })
      .catch(function () { el.miniNote.textContent = 'Could not load the board right now.'; });
  }

  el.cats.addEventListener('click', function (event) {
    var btn = event.target.closest('.cat');
    if (!btn || btn.disabled) return;
    selectCategory(btn.dataset.cat);
  });

  el.btn.addEventListener('click', function () {
    if (state.session) stop(false);
    else startSession();
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { refresh(); refreshMini(); }
  });

  /* The server closed the session because the beats stopped. */
  document.addEventListener('fl:session-closed', function () {
    markLogged();
    Promise.all([refresh(), refreshMini(true)]);
  });

  selectCategory((function () {
    try { return localStorage.getItem('fl.category') || 'dsa'; } catch (e) { return 'dsa'; }
  })());
  setRunningUI(false);
  paint();
  el.miniRows.innerHTML = FL.skeleton(3);
  Promise.all([refresh(), refreshMini()]);

  setInterval(function () {
    if (!document.hidden) { refresh(); refreshMini(); }
  }, 60000);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () { /* ignore */ });
    });
  }
}());
