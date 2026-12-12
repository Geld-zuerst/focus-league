const { UUID_RE, getPool, json, sweep } = require('../lib/db');

// The browser pings this every 25s while a session is running. The ping carries no
// duration: the server stamps the time, so a heartbeat only proves the app was alive.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = req.body || {};
  const deviceId = String(body.deviceId || '');
  const sessionId = String(body.sessionId || '');
  if (!UUID_RE.test(deviceId) || !UUID_RE.test(sessionId)) {
    return json(res, 400, { error: 'bad_request' });
  }

  try {
    const db = getPool();
    await sweep(db);

    const updated = await db.query(
      `update sessions
          set last_beat_at = now()
        where id = $1 and device_id = $2 and status = 'running'
        returning started_at`,
      [sessionId, deviceId]
    );
    if (!updated.rows.length) return json(res, 200, { closed: true });

    await db.query('update devices set last_seen = now() where id = $1', [deviceId]);
    const elapsed = await db.query(
      "select greatest(0, floor(extract(epoch from (now() - $1::timestamptz))))::int as secs",
      [updated.rows[0].started_at]
    );
    return json(res, 200, { closed: false, elapsed: elapsed.rows[0].secs });
  } catch (err) {
    console.error('beat failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
