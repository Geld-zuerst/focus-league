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

  var IST = 'Asia/Kolkata';
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var HEADROOM = 0.88;

  var groupMode = 'day';
  var lastHistory = null;

  var istDateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  var istTimeFmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true
  });

  function istDateStr(iso) {
    return istDateFmt.format(new Date(iso));
  }

  function fmtIstTime(iso) {
    return istTimeFmt.format(new Date(iso));
  }

  function shiftDays(dateStr, delta) {
    var d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  function weekStartStr(dateStr) {
    var d = new Date(dateStr + 'T00:00:00Z');
    var offset = (d.getUTCDay() + 6) % 7;
    return shiftDays(dateStr, -offset);
  }

  function dayName(dateStr) {
    return DAY_NAMES[new Date(dateStr + 'T00:00:00Z').getUTCDay()];
  }

  function fmtShortDate(dateStr, includeYear) {
    var d = new Date(dateStr + 'T00:00:00Z');
    var out = d.getUTCDate() + ' ' + MONTH_NAMES[d.getUTCMonth()];
    if (includeYear) out += ' ' + d.getUTCFullYear();
    return out;
  }

  function fmtWeekRange(startStr, currentYear) {
    var endStr = shiftDays(startStr, 6);
    var s = new Date(startStr + 'T00:00:00Z');
    var e = new Date(endStr + 'T00:00:00Z');
    var showYear = s.getUTCFullYear() !== currentYear || e.getUTCFullYear() !== currentYear;
    if (s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear()) {
      return s.getUTCDate() + '\u2013' + e.getUTCDate() + ' ' + MONTH_NAMES[e.getUTCMonth()]
        + (showYear ? ' ' + e.getUTCFullYear() : '');
    }
    return fmtShortDate(startStr, s.getUTCFullYear() !== e.getUTCFullYear() || showYear)
      + ' \u2013 ' + fmtShortDate(endStr, showYear);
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

  function buildWeekStat(label, secs, isCurrent) {
    var span = document.createElement('span');
    span.className = 'week-stat' + (isCurrent ? ' is-current' : '');
    span.appendChild(document.createTextNode(label + ' '));
    var strong = document.createElement('strong');
    strong.textContent = FL.fmtShort(secs || 0);
    span.appendChild(strong);
    return span;
  }

  function renderHistory(data) {
    lastHistory = data;
    var byDay = {};
    (data.days || []).forEach(function (d) { byDay[d.d] = d.secs; });

    var today = data.today || istDateStr(new Date());
    var days = data.thisWeek && data.thisWeek.length === 7 ? data.thisWeek : [];
    if (!days.length) {
      var wStart = weekStartStr(today);
      for (var i = 0; i < 7; i += 1) days.push(shiftDays(wStart, i));
    }

    var thisWeekTotal = 0;
    var max = 0;
    days.forEach(function (d) {
      var secs = byDay[d] || 0;
      thisWeekTotal += secs;
      if (secs > max) max = secs;
    });
    if (typeof data.thisWeekTotal === 'number') thisWeekTotal = data.thisWeekTotal;

    var lastWeekTotal = 0;
    if (typeof data.lastWeekTotal === 'number') {
      lastWeekTotal = data.lastWeekTotal;
    } else {
      var prevStart = shiftDays(weekStartStr(today), -7);
      for (var j = 0; j < 7; j += 1) lastWeekTotal += byDay[shiftDays(prevStart, j)] || 0;
    }

    var scaleMax = niceCeil(max);
    el.weekNote.innerHTML = '';
    el.weekNote.appendChild(buildWeekStat('Last week', lastWeekTotal, false));
    el.weekNote.appendChild(buildWeekStat('This week', thisWeekTotal, true));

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
      var isFuture = date > today;

      var col = document.createElement('div');
      col.className = 'bar-col'
        + (date === today ? ' is-today' : '')
        + (secs ? '' : ' is-empty')
        + (isFuture ? ' is-future' : '');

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
      if (date === today) s.className = 'is-today';
      else if (date > today) s.className = 'is-future';
      dayRow.appendChild(s);
    });

    el.chart.appendChild(axis);
    el.chart.appendChild(plot);
    el.chart.appendChild(dayRow);
    el.chart.setAttribute(
      'aria-label',
      'Focus time Monday to Sunday: ' + labelParts.join(', ')
      + '. Last week ' + FL.fmtShort(lastWeekTotal)
      + ', this week ' + FL.fmtShort(thisWeekTotal) + '.'
    );

    renderSessions(data.sessions || [], today);
  }

  function groupSessions(sessions, mode, today) {
    var groups = [];
    var byKey = {};
    var yesterday = shiftDays(today, -1);
    var currentYear = Number(today.slice(0, 4));
    var currentWeekStart = weekStartStr(today);
    var lastWeekStart = shiftDays(currentWeekStart, -7);

    sessions.forEach(function (s) {
      var dateStr = istDateStr(s.startedAt);
      var key = mode === 'week' ? weekStartStr(dateStr) : dateStr;
      var group = byKey[key];
      if (!group) {
        var title;
        var meta = '';
        if (mode === 'week') {
          var range = fmtWeekRange(key, currentYear);
          if (key === currentWeekStart) { title = 'This week'; meta = range; }
          else if (key === lastWeekStart) { title = 'Last week'; meta = range; }
          else { title = range; }
        } else {
          var showYear = Number(key.slice(0, 4)) !== currentYear;
          if (key === today) { title = 'Today'; meta = fmtShortDate(key, false); }
          else if (key === yesterday) { title = 'Yesterday'; meta = fmtShortDate(key, false); }
          else { title = dayName(key) + ', ' + fmtShortDate(key, showYear); }
        }
        group = { key: key, title: title, meta: meta, items: [], totalSecs: 0, hasRunning: false };
        byKey[key] = group;
        groups.push(group);
      }
      group.items.push({ session: s, dateStr: dateStr });
      if (s.status === 'running') group.hasRunning = true;
      else if (s.countedSeconds) group.totalSecs += s.countedSeconds;
    });

    return groups;
  }

  function buildSessionItem(item, mode, today) {
    var s = item.session;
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
    if (s.status === 'running') {
      when.textContent = 'running now';
    } else {
      var timeText = fmtIstTime(s.startedAt);
      if (mode === 'week') {
        var currentYear = Number(today.slice(0, 4));
        var showYear = Number(item.dateStr.slice(0, 4)) !== currentYear;
        timeText = dayName(item.dateStr) + ', ' + fmtShortDate(item.dateStr, showYear) + ' \u00b7 ' + timeText;
      }
      when.textContent = timeText + (s.autoStopped ? ' \u00b7 ended by itself' : '');
    }
    main.appendChild(cat);
    main.appendChild(when);

    var time = document.createElement('span');
    time.className = 'session-time';
    time.textContent = s.status === 'running' ? 'live' : (s.countedSeconds ? FL.fmtShort(s.countedSeconds) : 'dropped');

    li.appendChild(icon);
    li.appendChild(main);
    li.appendChild(time);
    return li;
  }

  function renderSessions(sessions, today) {
    el.sessions.innerHTML = '';
    el.sessionCount.textContent = sessions.length ? 'last ' + sessions.length : '';
    if (!sessions.length) {
      el.empty.hidden = false;
      return;
    }
    el.empty.hidden = true;

    var groups = groupSessions(sessions, groupMode, today);
    groups.forEach(function (group) {
      var wrap = document.createElement('div');
      wrap.className = 'session-group';

      var head = document.createElement('div');
      head.className = 'session-group-head';

      var label = document.createElement('div');
      label.className = 'session-group-label';
      var title = document.createElement('span');
      title.className = 'session-group-title';
      title.textContent = group.title;
      label.appendChild(title);

      var countText = group.items.length + (group.items.length === 1 ? ' session' : ' sessions');
      var meta = document.createElement('span');
      meta.className = 'session-group-meta';
      meta.textContent = group.meta ? group.meta + ' \u00b7 ' + countText : countText;
      label.appendChild(meta);

      var total = document.createElement('span');
      total.className = 'session-group-total' + (group.totalSecs || group.hasRunning ? '' : ' is-zero');
      if (group.totalSecs) total.textContent = FL.fmtShort(group.totalSecs);
      else if (group.hasRunning) total.textContent = 'live';
      else total.textContent = '0m';

      head.appendChild(label);
      head.appendChild(total);

      var ul = document.createElement('ul');
      ul.className = 'sessions';
      group.items.forEach(function (item) {
        ul.appendChild(buildSessionItem(item, groupMode, today));
      });

      wrap.appendChild(head);
      wrap.appendChild(ul);
      el.sessions.appendChild(wrap);
    });
  }

  function setGroupMode(next) {
    groupMode = next === 'week' ? 'week' : 'day';
    document.querySelectorAll('.sessions-head .seg-btn').forEach(function (b) {
      var on = b.dataset.group === groupMode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (lastHistory) {
      renderSessions(lastHistory.sessions || [], lastHistory.today || istDateStr(new Date()));
    }
  }

  document.querySelectorAll('.sessions-head .seg-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.dataset.group !== groupMode) setGroupMode(btn.dataset.group);
    });
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load();
  });

  load();
}());
