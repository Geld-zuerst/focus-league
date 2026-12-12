const { UUID_RE, getPool, json, sweep } = require('../lib/db');

const IST = 'Asia/Kolkata';

function istDateStr(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const deviceId = String(url.searchParams.get('deviceId') || '');
  if (!UUID_RE.test(deviceId)) return json(res, 400, { error: 'bad_device' });

  try {
    const db = getPool();
    await sweep(db);

    const days = await db.query(
      `select to_char((started_at at time zone '${IST}')::date, 'YYYY-MM-DD') as d,
              sum(counted_seconds)::int as secs,
              count(*)::int as n
         from sessions
        where device_id = $1 and status = 'done'
          and started_at >= now() - interval '14 days'
        group by 1
        order by 1`,
      [deviceId]
    );

    const recent = await db.query(
      `select id, category, started_at, counted_seconds, status, auto_stopped
         from sessions
        where device_id = $1
        order by started_at desc
        limit 12`,
      [deviceId]
    );

    const today = istDateStr(new Date());
    const last7 = [];
    const base = new Date(today + 'T00:00:00Z');
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(base);
      d.setUTCDate(d.getUTCDate() - i);
      last7.push(d.toISOString().slice(0, 10));
    }

    return json(res, 200, {
      today,
      last7,
      days: days.rows.map((r) => ({ d: r.d, secs: r.secs, n: r.n })),
      sessions: recent.rows.map((r) => ({
        id: r.id,
        category: r.category,
        startedAt: r.started_at,
        countedSeconds: r.counted_seconds,
        status: r.status,
        autoStopped: r.auto_stopped,
      })),
    });
  } catch (err) {
    console.error('history failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
