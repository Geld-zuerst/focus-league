(function () {
  'use strict';

  var el = {
    tag: document.getElementById('myTag'),
    today: document.getElementById('statToday'),
    week: document.getElementById('statWeek'),
    streak: document.getElementById('statStreak'),
    best: document.getElementById('statBest'),
    chart: document.getElementById('chart'),
    weekNote: document.getElementById('weekNote'),
    sessions: document.getElementById('sessions'),
    sessionCount: document.getElementById('sessionCount'),
    empty: document.getElementById('empty')
  };

  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var HEADROOM = 0.88;

  function dayName(dateStr) {
    return DAY_NAMES[new Date(dateStr + 'T00:00:00Z').getUTCDay()];
  }

  /* Round the axis top to a readable step so bars never touch the ceiling. */
  function niceCeil(secs) {
    if (secs <= 0) return 3600;
    var steps = [1800, 3600, 5400, 7200, 10800, 14400, 21600, 28800, 43200];
    for (var i = 0; i < steps.length; i += 1) {
      if (secs <= steps[i]) return steps[i];
    }
    return Math.ceil(secs / 43200) * 43200;
  }

  function load() {
    return Promise.all([
      FL.api('/api/me?deviceId=' + encodeURIComponent(FL.deviceId)),
      FL.api('/api/history?deviceId=' + encodeURIComponent(FL.deviceId))
    ]).then(function (res) {
      renderMe(res[0]);
      renderHistory(res[1]);
    }).catch(function () {
      el.weekNote.textContent = 'could not load right now';
    });
  }

  function renderMe(me) {
    el.tag.textContent = me.label ? 'Anon ' + me.label : 'anonymous';
    el.today.textContent = FL.fmtShort(me.today);
    el.week.textContent = FL.fmtShort(me.week);
    el.streak.textContent = me.streak ? me.streak + 'd' : '0d';
    el.best.textContent = FL.fmtShort(me.best);
  }

  function renderHistory(data) {
    var byDay = {};
    (data.days || []).forEach(function (d) { byDay[d.d] = d.secs; });

    var days = data.last7 || [];
    var total = 0;
    var max = 0;
    days.forEach(function (d) {
      var secs = byDay[d] || 0;
      total += secs;
      if (secs > max) max = secs;
    });

    var scaleMax = niceCeil(max);
    el.weekNote.textContent = total ? FL.fmtShort(total) + ' in 7 days' : 'nothing logged yet';

    el.chart.innerHTML = '';

    var axis = document.createElement('div');
    axis.className = 'chart-axis';
    [[scaleMax, '0%'], [scaleMax / 2, '50%'], [0, '100%']].forEach(function (pair) {
      var s = document.createElement('span');
      s.textContent = FL.fmtCompact(pair[0]);
      s.style.top = pair[1];
      axis.appendChild(s);
    });

    var plot = document.createElement('div');
    plot.className = 'chart-plot';

    var labelParts = [];
    days.forEach(function (date) {
      var secs = byDay[date] || 0;
      var pct = (secs / scaleMax) * HEADROOM * 100;

      var col = document.createElement('div');
      col.className = 'bar-col'
        + (date === data.today ? ' is-today' : '')
        + (secs ? '' : ' is-empty');

      var bar = document.createElement('div');
      bar.className = 'bar';
      bar.style.height = secs ? Math.max(3, pct) + '%' : '3px';

      if (secs) {
        var val = document.createElement('span');
        val.className = 'bar-val';
        val.textContent = FL.fmtCompact(secs);
        val.style.bottom = 'calc(' + Math.max(3, pct) + '% + 5px)';
        col.appendChild(val);
      }

      col.appendChild(bar);
      plot.appendChild(col);
      labelParts.push(dayName(date) + ' ' + (secs ? FL.fmtShort(secs) : 'nothing'));
    });

    var dayRow = document.createElement('div');
    dayRow.className = 'chart-days';
    days.forEach(function (date) {
      var s = document.createElement('span');
      s.textContent = dayName(date);
      if (date === data.today) s.className = 'is-today';
      dayRow.appendChild(s);
    });

    el.chart.appendChild(axis);
    el.chart.appendChild(plot);
    el.chart.appendChild(dayRow);
    el.chart.setAttribute('aria-label', 'Focus time for the last seven days: ' + labelParts.join(', ') + '.');

    renderSessions(data.sessions || []);
  }

  function renderSessions(sessions) {
    el.sessions.innerHTML = '';
    el.sessionCount.textContent = sessions.length ? 'last ' + sessions.length : '';
    if (!sessions.length) {
      el.empty.hidden = false;
      return;
    }
    el.empty.hidden = true;
    sessions.forEach(function (s) {
      var li = document.createElement('li');
      li.className = 'session'
        + (s.countedSeconds ? '' : ' is-dropped')
        + (s.status === 'running' ? ' is-running' : '');

      var icon = document.createElement('span');
      icon.className = 'session-icon';
      icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (FL.CAT_ICONS[s.category] || '') + '</svg>';

      var main = document.createElement('div');
      main.className = 'session-main';
      var cat = document.createElement('span');
      cat.className = 'session-cat';
      cat.textContent = FL.CATS[s.category] || 'Focus';
      var when = document.createElement('span');
      when.className = 'session-when';
      when.textContent = s.status === 'running'
        ? 'running now'
        : FL.timeAgo(s.startedAt) + (s.autoStopped ? ' \u00b7 ended by itself' : '');
      main.appendChild(cat);
      main.appendChild(when);

      var time = document.createElement('span');
      time.className = 'session-time';
      time.textContent = s.status === 'running' ? 'live' : (s.countedSeconds ? FL.fmtShort(s.countedSeconds) : 'dropped');

      li.appendChild(icon);
      li.appendChild(main);
      li.appendChild(time);
      el.sessions.appendChild(li);
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load();
  });

  load();
}());
