const { UUID_RE, getPool, json, leaderboard, sweep } = require('../lib/db');

/* Two shapes, and the difference decides the caching.
   - With a device id: the response marks which row is the caller's, so it is personal and
     never cached anywhere.
   - Without one: anonymous standings only. No identifier in the URL and none in the body, so
     this one may sit in the shared edge cache and paint a repeat open instantly.
   fresh=1 forces a read that skips the edge copy, for a client that just logged a session. */

const ANON_CACHE = 'public, max-age=0, s-maxage=15, stale-while-revalidate=15';

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const period = url.searchParams.get('period') === 'week' ? 'week' : 'day';
  const rawId = String(url.searchParams.get('deviceId') || '');
  const deviceId = UUID_RE.test(rawId) ? rawId : null;
  const fresh = url.searchParams.get('fresh') === '1';

  try {
    const db = getPool();
    const started = Date.now();
    await sweep(db);
    const board = await leaderboard(db, period, deviceId);
    const dbMs = Date.now() - started;
    res.setHeader('server-timing', 'db;dur=' + dbMs);
    if (dbMs > 500) console.log('slow board read', JSON.stringify({ period, dbMs }));

    if (deviceId) {
      res.setHeader('cache-control', 'no-store');
      return json(res, 200, {
        period,
        entries: board.entries,
        you: board.you,
        total: board.total,
        serverTime: new Date().toISOString(),
      });
    }

    res.setHeader('cache-control', fresh ? 'no-store' : ANON_CACHE);
    return json(res, 200, {
      period,
      entries: board.entries,
      you: null,
      total: board.total,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('board failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
