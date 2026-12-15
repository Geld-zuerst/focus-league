const { UUID_RE, getPool, json, leaderboard, sweep } = require('../lib/db');

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const period = url.searchParams.get('period') === 'week' ? 'week' : 'day';
  const deviceId = String(url.searchParams.get('deviceId') || '');
  // The board page is opened again and again through the day. Let the edge answer those in
  // milliseconds; the client asks for fresh=1 right after it logs a session.
  const fresh = url.searchParams.get('fresh') === '1';

  try {
    const db = getPool();
    const started = Date.now();
    await sweep(db);
    const board = await leaderboard(db, period, UUID_RE.test(deviceId) ? deviceId : null);
    const dbMs = Date.now() - started;
    res.setHeader('server-timing', 'db;dur=' + dbMs);
    if (dbMs > 500) console.log('slow board read', JSON.stringify({ period, dbMs }));
    res.setHeader('cache-control', fresh
      ? 'no-store'
      : 'public, s-maxage=15, stale-while-revalidate=45');
    return json(res, 200, {
      period,
      entries: board.entries,
      you: board.you,
      total: board.total,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('board failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
