const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const DB_URL = process.env.DATABASE_URL;
if (!process.env.SECRET) console.warn('DIQQAT: SECRET o\'zgaruvchisi yo\'q. Har qayta ishga tushganda hamma qaytadan kiradi.');
const pool = new Pool({
  connectionString: DB_URL,
  ssl: DB_URL && !DB_URL.includes('railway.internal') && !DB_URL.includes('localhost') ? { rejectUnauthorized: false } : false
});

/* ---------- Parol va token ---------- */
function hashPass(p) { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(p, s, 64).toString('hex'); }
function checkPass(p, h) {
  const [s, k] = String(h).split(':'); if (!s || !k) return false;
  const a = Buffer.from(k, 'hex'), b = crypto.scryptSync(p, s, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const mac = body => crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
function sign(uid) {
  const body = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return body + '.' + mac(body);
}
function verify(t) {
  try {
    const [body, sig] = String(t || '').split('.'); if (!body || !sig) return null;
    const ok = mac(body);
    if (sig.length !== ok.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(ok))) return null;
    const o = JSON.parse(Buffer.from(body, 'base64url').toString());
    return o.exp > Date.now() ? o : null;
  } catch (e) { return null; }
}

/* ---------- Yordamchilar ---------- */
const ROLES = ['boss', 'foreman', 'worker'];
const pub = u => ({ id: u.id, login: u.login, full_name: u.full_name, position: u.position, role: u.role, active: u.active });
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => { console.error(e); res.status(500).json({ error: 'Server xatosi' }); });
const need = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Ruxsat yo'q" });
const bad = (res, msg) => res.status(400).json({ error: msg });
const isMgr = u => u.role === 'boss' || u.role === 'foreman';

const tries = new Map();
function limited(ip) {
  const now = Date.now(), t = tries.get(ip) || { n: 0, at: now };
  if (now - t.at > 15 * 60e3) { t.n = 0; t.at = now; }
  tries.set(ip, t); return t.n >= 10;
}

async function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const o = verify(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!o) return res.status(401).json({ error: 'Qayta kiring' });
  const r = await pool.query('SELECT * FROM users WHERE id=$1 AND active', [o.uid]);
  if (!r.rows[0]) return res.status(401).json({ error: 'Qayta kiring' });
  req.user = r.rows[0]; next();
}

/* ---------- Baza ---------- */
async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users(
      id SERIAL PRIMARY KEY, login TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL,
      full_name TEXT NOT NULL, position TEXT DEFAULT '', role TEXT NOT NULL DEFAULT 'worker',
      active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE IF NOT EXISTS expenses(
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, qty TEXT DEFAULT '', sum BIGINT NOT NULL,
      date DATE NOT NULL, note TEXT DEFAULT '', photo TEXT,
      user_id INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE IF NOT EXISTS works(
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, note TEXT DEFAULT '', pct INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO settings(key,value) VALUES('firm','SHERA MAKS GROUP MCHJ') ON CONFLICT DO NOTHING;
  `);
  const n = await pool.query('SELECT count(*)::int AS n FROM users');
  const l = str(process.env.BOSS_LOGIN, 40).toLowerCase(), p = process.env.BOSS_PASSWORD;
  const okEnv = l && p && p.length >= 6;
  if (n.rows[0].n === 0) {
    if (okEnv) {
      await pool.query("INSERT INTO users(login,pass_hash,full_name,position,role) VALUES($1,$2,'Boshliq','Direktor','boss')", [l, hashPass(p)]);
      console.log('Boshliq akkaunti yaratildi:', l);
    } else console.warn('DIQQAT: BOSS_LOGIN va BOSS_PASSWORD (kamida 6 belgi) kiritilmagan, boshliq yaratilmadi.');
  } else if (process.env.BOSS_RESET === 'true') {
    if (!okEnv) console.warn('BOSS_RESET: BOSS_LOGIN va BOSS_PASSWORD (kamida 6 belgi) kerak.');
    else {
      const ex = await pool.query('SELECT id FROM users WHERE login=$1', [l]);
      if (ex.rows[0]) await pool.query("UPDATE users SET pass_hash=$1, role='boss', active=TRUE WHERE id=$2", [hashPass(p), ex.rows[0].id]);
      else await pool.query("INSERT INTO users(login,pass_hash,full_name,position,role) VALUES($1,$2,'Boshliq','Direktor','boss')", [l, hashPass(p)]);
      console.log("Boshliq paroli tiklandi. Login:", l, "| Endi Variables'dan BOSS_RESET ni o'chiring.");
    }
  }
}

/* ---------- API ---------- */
const app = express();
app.use(express.json({ limit: '3mb' }));
app.use('/.well-known', express.static(path.join(__dirname, 'public', '.well-known'), { dotfiles: 'allow' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', wrap(async (req, res) => {
  const ip = req.headers['x-forwarded-for'] || req.ip;
  if (limited(ip)) return res.status(429).json({ error: "Juda ko'p urinish. 15 daqiqadan keyin qayta urining" });
  const r = await pool.query('SELECT * FROM users WHERE login=$1 AND active', [str(req.body.login, 40).toLowerCase()]);
  const u = r.rows[0];
  if (!u || !checkPass(String(req.body.password || ''), u.pass_hash)) {
    tries.get(ip).n++; return res.status(401).json({ error: "Login yoki parol noto'g'ri" });
  }
  res.json({ token: sign(u.id), user: pub(u) });
}));

app.use('/api', wrap(auth));

const EXP_SQL = `SELECT e.id, e.name, e.qty, e.sum::float8 AS sum, to_char(e.date,'YYYY-MM-DD') AS date, e.note,
  (e.photo IS NOT NULL) AS has_photo, e.user_id, u.full_name AS by, u.position AS by_pos,
  extract(epoch from e.created_at)*1000 AS ts FROM expenses e LEFT JOIN users u ON u.id=e.user_id`;

app.get('/api/data', wrap(async (req, res) => {
  const me = req.user;
  const ex = isMgr(me)
    ? await pool.query(EXP_SQL + ' ORDER BY e.date DESC, e.id DESC LIMIT 1000')
    : await pool.query(EXP_SQL + ' WHERE e.user_id=$1 ORDER BY e.date DESC, e.id DESC LIMIT 1000', [me.id]);
  const w = await pool.query('SELECT id,name,note,pct FROM works ORDER BY id');
  const f = await pool.query("SELECT value FROM settings WHERE key='firm'");
  const out = { me: pub(me), firm: f.rows[0].value, expenses: ex.rows, works: w.rows, users: [] };
  if (me.role === 'boss') out.users = (await pool.query('SELECT id,login,full_name,position,role,active FROM users ORDER BY id')).rows.map(pub);
  res.json(out);
}));

app.get('/api/photo/:id', wrap(async (req, res) => {
  const r = await pool.query('SELECT photo,user_id FROM expenses WHERE id=$1', [Number(req.params.id) || 0]);
  const e = r.rows[0];
  if (!e || !e.photo || (!isMgr(req.user) && e.user_id !== req.user.id)) return res.status(404).end();
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(e.photo);
  if (!m) return res.status(404).end();
  res.set('Content-Type', m[1]).set('Cache-Control', 'private, max-age=86400').send(Buffer.from(m[2], 'base64'));
}));

function expBody(b) {
  const name = str(b.name, 80), sum = Math.round(Number(b.sum)), date = str(b.date, 10);
  if (!name) return { err: 'Nima olinganini yozing' };
  if (!(sum > 0) || sum > 1e13) return { err: "Summa noto'g'ri" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { err: "Sana noto'g'ri" };
  let photo;
  if (b.photo !== undefined) {
    if (b.photo === null) photo = null;
    else if (/^data:image\/(jpeg|png|webp);base64,/.test(b.photo) && b.photo.length < 2.5e6) photo = b.photo;
    else return { err: "Rasm noto'g'ri yoki juda katta" };
  }
  return { name, sum, date, qty: str(b.qty, 30), note: str(b.note, 300), photo };
}

app.post('/api/expenses', wrap(async (req, res) => {
  const b = expBody(req.body); if (b.err) return bad(res, b.err);
  const r = await pool.query('INSERT INTO expenses(name,qty,sum,date,note,photo,user_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [b.name, b.qty, b.sum, b.date, b.note, b.photo || null, req.user.id]);
  res.json({ id: r.rows[0].id });
}));

async function ownedExpense(req, res) {
  const r = await pool.query('SELECT id,user_id FROM expenses WHERE id=$1', [Number(req.params.id) || 0]);
  const e = r.rows[0];
  if (!e) { res.status(404).json({ error: 'Topilmadi' }); return null; }
  if (!isMgr(req.user) && e.user_id !== req.user.id) { res.status(403).json({ error: "Ruxsat yo'q" }); return null; }
  return e;
}
app.put('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  const b = expBody(req.body); if (b.err) return bad(res, b.err);
  await pool.query('UPDATE expenses SET name=$1,qty=$2,sum=$3,date=$4,note=$5' + (b.photo !== undefined ? ',photo=$7' : '') + ' WHERE id=$6',
    b.photo !== undefined ? [b.name, b.qty, b.sum, b.date, b.note, e.id, b.photo] : [b.name, b.qty, b.sum, b.date, b.note, e.id]);
  res.json({ ok: true });
}));
app.delete('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  await pool.query('DELETE FROM expenses WHERE id=$1', [e.id]); res.json({ ok: true });
}));

/* Ishlar: faqat boshliq va prorab */
function workBody(b) {
  const name = str(b.name, 80), pct = Math.round(Number(b.pct));
  if (!name) return { err: 'Ish nomini yozing' };
  if (!(pct >= 0 && pct <= 100)) return { err: "Foiz 0 dan 100 gacha bo'lsin" };
  return { name, pct, note: str(b.note, 300) };
}
app.post('/api/works', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = workBody(req.body); if (b.err) return bad(res, b.err);
  await pool.query('INSERT INTO works(name,note,pct) VALUES($1,$2,$3)', [b.name, b.note, b.pct]); res.json({ ok: true });
}));
app.put('/api/works/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = workBody(req.body); if (b.err) return bad(res, b.err);
  await pool.query('UPDATE works SET name=$1,note=$2,pct=$3 WHERE id=$4', [b.name, b.note, b.pct, Number(req.params.id) || 0]); res.json({ ok: true });
}));
app.delete('/api/works/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  await pool.query('DELETE FROM works WHERE id=$1', [Number(req.params.id) || 0]); res.json({ ok: true });
}));

/* Xodimlar: faqat boshliq */
app.post('/api/users', need('boss'), wrap(async (req, res) => {
  const b = req.body, login = str(b.login, 40).toLowerCase(), name = str(b.full_name, 80), pass = String(b.password || '');
  if (!/^[a-z0-9._-]{3,40}$/.test(login)) return bad(res, "Login 3-40 belgi: lotin harflari, raqam, nuqta yoki pastki chiziq");
  if (!name) return bad(res, 'Ism familiyani yozing');
  if (pass.length < 6) return bad(res, 'Parol kamida 6 belgi bo\'lsin');
  if (!ROLES.includes(b.role)) return bad(res, 'Darajani tanlang');
  try {
    await pool.query('INSERT INTO users(login,pass_hash,full_name,position,role) VALUES($1,$2,$3,$4,$5)', [login, hashPass(pass), name, str(b.position, 60), b.role]);
  } catch (e) { if (e.code === '23505') return bad(res, 'Bu login band'); throw e; }
  res.json({ ok: true });
}));
app.put('/api/users/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body, name = str(b.full_name, 80);
  if (!name) return bad(res, 'Ism familiyani yozing');
  if (!ROLES.includes(b.role)) return bad(res, 'Darajani tanlang');
  const active = b.active !== false;
  if (id === req.user.id && (b.role !== 'boss' || !active)) return bad(res, "O'zingizni boshliqlikdan olib tashlab bo'lmaydi");
  await pool.query('UPDATE users SET full_name=$1,position=$2,role=$3,active=$4 WHERE id=$5', [name, str(b.position, 60), b.role, active, id]);
  if (b.password) {
    if (String(b.password).length < 6) return bad(res, 'Parol kamida 6 belgi bo\'lsin');
    await pool.query('UPDATE users SET pass_hash=$1 WHERE id=$2', [hashPass(String(b.password)), id]);
  }
  res.json({ ok: true });
}));
app.delete('/api/users/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (id === req.user.id) return bad(res, "O'zingizni o'chirib bo'lmaydi");
  await pool.query('DELETE FROM users WHERE id=$1', [id]); res.json({ ok: true });
}));

app.post('/api/password', wrap(async (req, res) => {
  const np = String(req.body.new || '');
  if (!checkPass(String(req.body.old || ''), req.user.pass_hash)) return bad(res, "Eski parol noto'g'ri");
  if (np.length < 6) return bad(res, "Yangi parol kamida 6 belgi bo'lsin");
  await pool.query('UPDATE users SET pass_hash=$1 WHERE id=$2', [hashPass(np), req.user.id]); res.json({ ok: true });
}));
app.put('/api/firm', need('boss'), wrap(async (req, res) => {
  const f = str(req.body.firm, 60); if (!f) return bad(res, 'Nomni yozing');
  await pool.query("UPDATE settings SET value=$1 WHERE key='firm'", [f]); res.json({ ok: true });
}));

/* ---------- Telegram bot (ixtiyoriy) ---------- */
const BOT = process.env.BOT_TOKEN, WEBAPP = process.env.WEBAPP_URL;
async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return r.json();
}
async function startBot() {
  const me = await tg('getMe');
  if (!me.ok) { console.error("BOT XATOSI: BOT_TOKEN noto'g'ri yoki eskirgan.", me.description || ''); return; }
  console.log('Bot topildi: @' + me.result.username);
  await tg('deleteWebhook');
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: WEBAPP } } });
  await tg('setMyDescription', { description: "SHERA MAKS GROUP MCHJ hisob-kitob boti. Mini appga kirib ishni boshlash uchun START tugmasini bosing." });
  console.log('Telegram bot ishga tushdi');
  let offset = 0;
  for (;;) {
    try {
      const r = await tg('getUpdates', { offset, timeout: 30 });
      if (!r.ok) { console.error('Telegram xatosi:', r.description); await new Promise(x => setTimeout(x, 5000)); continue; }
      for (const u of r.result || []) {
        offset = u.update_id + 1;
        const m = u.message; if (!m || !m.text) continue;
        const start = m.text.startsWith('/start');
        await tg('sendMessage', {
          chat_id: m.chat.id,
          text: start
            ? "Assalomu alaykum! SHERA MAKS GROUP MCHJ hisob-kitob botiga xush kelibsiz.\n\nPastdagi tugmani bosib mini appga kiring va ishni boshlashingiz mumkin: xarajatlarni kiriting, rasm yuboring, ishlar holatini ko'ring.\n\nLogin va parolni boshliqdan oling."
            : "Ishni davom ettirish uchun tugmani bosing.",
          reply_markup: { inline_keyboard: [[{ text: 'Mini appni ochish', web_app: { url: WEBAPP } }]] }
        });
      }
    } catch (e) { await new Promise(r => setTimeout(r, 5000)); }
  }
}

init().then(() => {
  app.listen(PORT, () => console.log('Server ishlayapti, port', PORT));
  if (BOT && WEBAPP) startBot(); else console.log('Bot o\'chiq: BOT_TOKEN va WEBAPP_URL kiritilmagan');
}).catch(e => { console.error('Bazaga ulanib bo\'lmadi:', e.message); process.exit(1); });
