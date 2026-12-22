const { UUID_RE, getPool, json, sweep } = require('../lib/db');

const IST = 'Asia/Kolkata';

function istDateStr(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

function shiftDays(dateStr, delta) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function weekStartStr(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const offset = (d.getUTCDay() + 6) % 7;
  return shiftDays(dateStr, -offset);
}

function weekDates(startStr) {
  const out = [];
  for (let i = 0; i < 7; i += 1) out.push(shiftDays(startStr, i));
  return out;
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
          and started_at >= (date_trunc('week', now() at time zone '${IST}') - interval '7 days') at time zone '${IST}'
        group by 1
        order by 1`,
      [deviceId]
    );

    const recent = await db.query(
      `select id, category, started_at, counted_seconds, status, auto_stopped
         from sessions
        where device_id = $1
        order by started_at desc
        limit 50`,
      [deviceId]
    );

    const today = istDateStr(new Date());
    const thisWeekStart = weekStartStr(today);
    const lastWeekStart = shiftDays(thisWeekStart, -7);
    const thisWeek = weekDates(thisWeekStart);
    const lastWeek = weekDates(lastWeekStart);

    const last7 = [];
    for (let i = 6; i >= 0; i -= 1) last7.push(shiftDays(today, -i));

    const byDay = new Map();
    for (const r of days.rows) byDay.set(String(r.d).slice(0, 10), r.secs);

    let thisWeekTotal = 0;
    for (const d of thisWeek) thisWeekTotal += byDay.get(d) || 0;
    let lastWeekTotal = 0;
    for (const d of lastWeek) lastWeekTotal += byDay.get(d) || 0;

    return json(res, 200, {
      today,
      last7,
      thisWeek,
      lastWeek,
      thisWeekTotal,
      lastWeekTotal,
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
