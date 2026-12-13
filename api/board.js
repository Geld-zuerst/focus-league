const { UUID_RE, getPool, json, leaderboard, sweep } = require('../lib/db');

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const period = url.searchParams.get('period') === 'week' ? 'week' : 'day';
  const deviceId = String(url.searchParams.get('deviceId') || '');

  try {
    const db = getPool();
    const started = Date.now();
    await sweep(db);
    const board = await leaderboard(db, period, UUID_RE.test(deviceId) ? deviceId : null);
    res.setHeader('server-timing', 'db;dur=' + (Date.now() - started));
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
