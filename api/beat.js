const { UUID_RE, getPool, json, sweep, closeStaleSession } = require('../lib/db');

// The page pings this every 25s while a session runs. A ping carries no duration: the server
// stamps the time, so a beat only proves the app was alive at that moment.
//
// mode:
//   tick   - still here
//   hide   - the tab went to the background; keep the session open while it is silent
//   show   - the tab came back, so the device was alive the whole time it was hidden
//   resume - this is a fresh page load, not a live tab; it may not credit a gap
const RESUME_TOLERANCE_SECONDS = 60;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = req.body || {};
  const deviceId = String(body.deviceId || '');
  const sessionId = String(body.sessionId || '');
  const rawMode = String(body.mode || 'tick');
  const mode = ['tick', 'hide', 'show', 'resume'].indexOf(rawMode) >= 0 ? rawMode : 'tick';

  if (!UUID_RE.test(deviceId) || !UUID_RE.test(sessionId)) {
    return json(res, 400, { error: 'bad_request' });
  }

  try {
    const db = getPool();
    await sweep(db);

    const found = await db.query(
      `select id, device_id, started_at, last_beat_at, hidden_at, status
         from sessions
        where id = $1 and device_id = $2`,
      [sessionId, deviceId]
    );
    if (!found.rows.length) return json(res, 404, { error: 'not_found' });
    const session = found.rows[0];
    if (session.status !== 'running') return json(res, 200, { closed: true });

    // A reloaded page cannot vouch for the gap: close at the last beat instead of crediting it.
    const gap = (Date.now() - new Date(session.last_beat_at).getTime()) / 1000;
    if (mode === 'resume' && gap > RESUME_TOLERANCE_SECONDS) {
      await closeStaleSession(db, session);
      return json(res, 200, { closed: true, reason: 'stale_resume' });
    }

    const updated = await db.query(
      `update sessions
          set last_beat_at = now(),
              hidden_at = case
                when $3 = 'hide' then now()
                when $3 in ('show', 'resume') then null
                else hidden_at
              end
        where id = $1 and device_id = $2 and status = 'running'
        returning greatest(0, floor(extract(epoch from (now() - started_at))))::int as elapsed`,
      [sessionId, deviceId, mode]
    );
    if (!updated.rows.length) return json(res, 200, { closed: true });

    return json(res, 200, { closed: false, mode, elapsed: updated.rows[0].elapsed });
  } catch (err) {
    console.error('beat failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
