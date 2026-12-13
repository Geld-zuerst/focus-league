/* Shared helpers for every page. */
(function () {
  'use strict';

  var CATS = {
    dsa: 'DSA / CP',
    opensource: 'Open source',
    aiml: 'AI / ML',
    others: 'Others',
    speaking: 'Speaking'
  };

  var CAT_ICONS = {
    dsa: '<path d="M8 6 3 12l5 6M16 6l5 6-5 6M13.5 4.5l-3 15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    opensource: '<circle cx="12" cy="6" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="6" cy="18" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="18" cy="18" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 8.6v3.2M10.6 12.4 7.4 15.6M13.4 12.4l3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    aiml: '<rect x="7" y="7" width="10" height="10" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    others: '<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8.3" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="15.7" cy="12" r="1.2" fill="currentColor"/>',
    speaking: '<rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'
  };

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = [];
    for (var i = 0; i < 16; i += 1) h.push((b[i] + 0x100).toString(16).slice(1));
    return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
  }

  function deviceId() {
    var id = null;
    try { id = localStorage.getItem('fl.device'); } catch (e) { id = null; }
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      id = uuid();
      try { localStorage.setItem('fl.device', id); } catch (e) { /* private mode */ }
    }
    return id;
  }

  function api(path, opts) {
    var options = opts || {};
    return fetch(path, {
      method: options.method || 'GET',
      headers: { 'content-type': 'application/json' },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.message || data.error || 'Request failed');
          err.code = data.error;
          throw err;
        }
        return data;
      });
    });
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function fmtClock(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(total / 3600)) + ':' + pad(Math.floor((total % 3600) / 60)) + ':' + pad(total % 60);
  }

  function fmtShort(secs) {
    if (!secs) return '0m';
    /* Round to whole minutes first, then split, so 3599s reads 1h and not 60m. */
    var totalMin = Math.round(secs / 60);
    if (totalMin < 1) return Math.round(secs) + 's';
    var h = Math.floor(totalMin / 60);
    var m = totalMin % 60;
    if (h && m) return h + 'h ' + m + 'm';
    if (h) return h + 'h';
    return m + 'm';
  }

  /* Compact form for chart axes: 2h, 2.5h, 45m, 0. */
  function fmtCompact(secs) {
    if (!secs) return '0';
    if (secs < 60) return Math.round(secs) + 's';
    if (secs >= 3600) {
      var h = secs / 3600;
      return (Math.abs(h - Math.round(h)) < 0.05 ? Math.round(h) : Math.round(h * 10) / 10) + 'h';
    }
    return Math.round(secs / 60) + 'm';
  }

  function timeAgo(iso) {
    var diff = Date.now() - new Date(iso).getTime();
    var mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h ago';
    var days = Math.floor(hours / 24);
    return days === 1 ? 'yesterday' : days + 'd ago';
  }

  /* Placeholder rows while a board is loading. */
  function skeleton(count) {
    var out = '';
    for (var i = 0; i < count; i += 1) {
      out += '<li class="row sk">' +
        '<span class="row-rank"><span class="sk-line"></span></span>' +
        '<span class="row-name"><span class="sk-line"></span></span>' +
        '<span class="row-time"><span class="sk-line"></span></span>' +
        '</li>';
    }
    return out;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 3400);
  }

  /* ---------------- keepalive ----------------
     While a session runs the page pings /api/beat every 25s, and the server credits a session
     only up to its last beat, so nothing is counted while the app was not alive.

     Hidden tabs are the special case. Browsers throttle a hidden tab's timers and phones freeze
     them entirely, so silence there does not mean the device died. The page reports 'hide' when
     it goes away and 'show' when it comes back: while hidden the server keeps the session open
     and does not close it for silence, and the 'show' proves the device was alive the whole
     time, so the hidden stretch counts. A device that actually dies never sends 'show'; its
     session closes at the last beat, and a fresh page load ('resume') is not allowed to credit
     the gap either. */
  var SESSION_KEY = 'fl.session';
  var beatTimer = null;
  var hiddenAt = 0;

  function storedSession() {
    try { return localStorage.getItem(SESSION_KEY); } catch (e) { return null; }
  }

  function setSession(id) {
    try {
      if (id) localStorage.setItem(SESSION_KEY, id);
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* private mode */ }
  }

  var lastBeatAt = 0;

  function beat(mode, extra) {
    var sid = storedSession();
    if (!sid) return Promise.resolve(null);
    /* a page that loads with a session sends 'resume' and then starts the interval: skip the
       duplicate tick so one page load costs one request, not two */
    if (mode === 'tick' && Date.now() - lastBeatAt < 5000) return Promise.resolve(null);
    lastBeatAt = Date.now();
    var body = { deviceId: deviceId(), sessionId: sid, mode: mode || 'tick' };
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) body[k] = extra[k];
      }
    }
    return api('/api/beat', { method: 'POST', body: body })
      .then(function (data) {
        if (!data || data.closed) {
          setSession(null);
          stopBeats();
          document.dispatchEvent(new CustomEvent('fl:session-closed'));
        }
        return data;
      })
      .catch(function () { /* offline: the server closes it at the last beat */ });
  }

  function startBeats() {
    var id = storedSession();
    if (!id || beatTimer) return;
    beat('tick');
    beatTimer = setInterval(function () {
      if (!storedSession()) { stopBeats(); return; }
      beat('tick');
    }, 25000);
  }

  function stopBeats() {
    if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
  }

  function markRunning(sessionId) {
    setSession(sessionId);
    beat('tick');
    startBeats();
  }

  function markFinished() {
    setSession(null);
    stopBeats();
  }

  function sendBeacon(mode) {
    var sid = storedSession();
    if (!sid || !navigator.sendBeacon) return;
    try {
      var blob = new Blob([JSON.stringify({ deviceId: deviceId(), sessionId: sid, mode: mode })], { type: 'application/json' });
      navigator.sendBeacon('/api/beat', blob);
    } catch (e) { /* ignore */ }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      hiddenAt = Date.now();
      sendBeacon('hide');
      return;
    }
    var wasHidden = hiddenAt;
    hiddenAt = 0;
    if (!storedSession()) return;
    beat('show', wasHidden ? { hiddenMs: Date.now() - wasHidden } : null);
    startBeats();
  });

  window.addEventListener('pagehide', function () {
    hiddenAt = Date.now();
    sendBeacon('hide');
  });

  /* Loading a page with a session in localStorage is a reload, not a live tab: 'resume' lets the
     server refuse to credit a gap it cannot vouch for. */
  if (storedSession()) beat('resume');

  window.FL = {
    CATS: CATS,
    running: markRunning,
    finished: markFinished,
    CAT_ICONS: CAT_ICONS,
    deviceId: deviceId(),
    api: api,
    fmtClock: fmtClock,
    fmtShort: fmtShort,
    fmtCompact: fmtCompact,
    timeAgo: timeAgo,
    skeleton: skeleton,
    toast: toast
  };

  startBeats();
}());
