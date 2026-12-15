const crypto = require('crypto');
const { Pool } = require('pg');

let pool = null;

function getPool() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const local = url.includes('localhost') || url.includes('127.0.0.1');
  pool = new Pool({
    connectionString: url,
    max: 2,
    idleTimeoutMillis: 60000,
    connectionTimeoutMillis: 9000,
    ssl: local ? false : { rejectUnauthorized: false },
  });
  pool.on('error', (err) => {
    console.error('pg pool error', err.message);
  });
  return pool;
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  if (!res.getHeader('cache-control')) res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

const IST = 'Asia/Kolkata';

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : 'unknown';
}

function ipHash(req) {
  const salt = process.env.IP_SALT || 'focus-league';
  return crypto.createHash('sha256').update(salt + '|' + clientIp(req)).digest('hex').slice(0, 32);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 'speaking' is no longer offered in the UI but stays accepted so a page cached from
// before the change can still start a session, and old sessions keep rendering.
const CATEGORIES = ['dsa', 'opensource', 'aiml', 'others', 'speaking'];

const LABEL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomLabel() {
  const bytes = crypto.randomBytes(4);
  let out = '';
  for (let i = 0; i < 4; i += 1) out += LABEL_ALPHABET[bytes[i] % LABEL_ALPHABET.length];
  return out;
}

// A session nobody stopped is dropped, so leaving the tab open cannot farm hours.
// A running session sends a heartbeat every 25s. If the beats stop, the tab was closed,
// the browser was force-stopped or the phone died: credit the session up to the last
// heartbeat instead of throwing the time away. The gap after that is unknowable, so it is
// not counted. Two constants below match api/stop.js.
const MAX_SESSION_SECONDS = 4 * 3600;
const MIN_COUNTED_SECONDS = 60;
const DAILY_SECONDS_CAP = 12 * 3600;
const BEAT_GRACE_SECONDS = 180;      // a visible tab that goes quiet is closed after this
const HIDDEN_LIMIT_HOURS = 4;        // a hidden tab is kept open up to the session cap

async function closeStaleSession(db, row) {
  const raw = Math.max(0, Math.floor((new Date(row.last_beat_at) - new Date(row.started_at)) / 1000));
  const seconds = Math.min(raw, MAX_SESSION_SECONDS);
  const day = await db.query(
    `select coalesce(sum(counted_seconds), 0)::int as secs
       from sessions
      where device_id = $1
        and status = 'done'
        and (started_at at time zone 'Asia/Kolkata')::date = ($2::timestamptz at time zone 'Asia/Kolkata')::date`,
    [row.device_id, row.started_at]
  );
  const remaining = Math.max(0, DAILY_SECONDS_CAP - day.rows[0].secs);
  const counted = seconds < MIN_COUNTED_SECONDS ? 0 : Math.min(seconds, remaining);
  await db.query(
    `update sessions
        set status = 'done',
            ended_at = $2,
            auto_stopped = true,
            seconds = $3,
            counted_seconds = $4,
            capped = $5
      where id = $1 and status = 'running'`,
    [row.id, row.last_beat_at, seconds, counted, seconds >= MAX_SESSION_SECONDS]
  );
}

async function sweep(db) {
  // Silence means different things depending on what the tab last told us. A visible tab that
  // stops beating was killed; a hidden tab that stops beating was probably just frozen by the
  // browser, so it keeps its session until the session cap.
  const stale = await db.query(
    `select id, device_id, started_at, last_beat_at
       from sessions
      where status = 'running'
        and (
          (hidden_at is null and last_beat_at < now() - ($1 || ' seconds')::interval)
          or
          (hidden_at is not null and hidden_at < now() - interval '4 hours')
        )`,
    [String(BEAT_GRACE_SECONDS)]
  );
  for (const row of stale.rows) await closeStaleSession(db, row);

  // A session still beating past the four hour cap is closed at the cap.
  await db.query(
    `update sessions
        set status = 'done',
            ended_at = started_at + interval '4 hours',
            auto_stopped = true,
            seconds = $1,
            counted_seconds = $1,
            capped = true
      where status = 'running'
        and started_at < now() - interval '4 hours'`,
    [MAX_SESSION_SECONDS]
  );
}

const PERIOD_SQL = `(case when $1 = 'week'
        then date_trunc('week', now() at time zone '${IST}') at time zone '${IST}'
        else date_trunc('day', now() at time zone '${IST}') at time zone '${IST}'
   end)`;

async function leaderboard(db, period, deviceId) {
  const { rows } = await db.query(
    `with agg as (
        select d.id, d.label, sum(s.counted_seconds)::int as secs
          from sessions s
          join devices d on d.id = s.device_id
         where s.status = 'done'
           and s.counted_seconds > 0
           and s.started_at >= ${PERIOD_SQL}
         group by d.id, d.label
     ), ranked as (
        select id, label, secs,
               rank() over (order by secs desc) as rank,
               count(*) over () as total
          from agg
     )
     select id, label, secs, rank::int, total::int
       from ranked
      where rank <= 50 or id = $2
      order by secs desc, label asc`,
    [period, deviceId]
  );

  const entries = [];
  let you = null;
  let total = 0;
  for (const r of rows) {
    total = r.total;
    const isYou = r.id === deviceId;
    entries.push({ rank: r.rank, label: r.label, secs: r.secs, you: isYou });
    if (isYou) you = { rank: r.rank, label: r.label, secs: r.secs };
  }
  // Keep only the visible top of the board plus your own row.
  const top = entries.filter((e) => e.rank <= 50);
  if (you && !top.some((e) => e.you)) top.push(you);
  return { entries: top, you, total };
}

module.exports = {
  IST,
  CATEGORIES,
  closeStaleSession,
  UUID_RE,
  getPool,
  json,
  ipHash,
  randomLabel,
  sweep,
  leaderboard,
};
