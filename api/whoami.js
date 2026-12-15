const { UUID_RE, getPool, json, leaderboard } = require('../lib/db');

/* Just enough for the leaderboard page to find its own row in the anonymous board:
   the device's tag and where it stands in the current period. Personal, so no-store.
   The page pairs this with the cached anonymous standings instead of asking the server
   for a marked copy of the whole board. */

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const deviceId = String(url.searchParams.get('deviceId') || '');
  const period = url.searchParams.get('period') === 'week' ? 'week' : 'day';
  if (!UUID_RE.test(deviceId)) return json(res, 400, { error: 'bad_device' });

  try {
    const db = getPool();
    const device = await db.query('select label from devices where id = $1', [deviceId]);
    const board = await leaderboard(db, period, deviceId);
    res.setHeader('cache-control', 'no-store');
    return json(res, 200, {
      period,
      label: device.rows.length ? device.rows[0].label : null,
      secs: board.you ? board.you.secs : 0,
      rank: board.you ? board.you.rank : null,
      total: board.total,
    });
  } catch (err) {
    console.error('whoami failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
