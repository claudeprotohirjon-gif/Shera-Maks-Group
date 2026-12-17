const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const DB_URL = process.env.DATABASE_URL;
if (!process.env.SECRET) console.warn("DIQQAT: SECRET o'zgaruvchisi yo'q. Har qayta ishga tushganda hamma qaytadan kiradi.");
const pool = new Pool({
  connectionString: DB_URL,
  ssl: DB_URL && !DB_URL.includes('railway.internal') && !DB_URL.includes('localhost') ? { rejectUnauthorized: false } : false
});

/* ---------- Tillar: xato xabarlari ---------- */
const LANGS = ['uz', 'ru', 'en'];
const M = {
  server:    { uz: 'Server xatosi', ru: 'Ошибка сервера', en: 'Server error' },
  relogin:   { uz: 'Qayta kiring', ru: 'Войдите заново', en: 'Please sign in again' },
  forbidden: { uz: "Ruxsat yo'q", ru: 'Нет доступа', en: 'Access denied' },
  notfound:  { uz: 'Topilmadi', ru: 'Не найдено', en: 'Not found' },
  toomany:   { uz: "Juda ko'p urinish. 15 daqiqadan keyin qayta urining", ru: 'Слишком много попыток. Повторите через 15 минут', en: 'Too many attempts. Try again in 15 minutes' },
  badlogin:  { uz: "Login yoki parol noto'g'ri", ru: 'Неверный логин или пароль', en: 'Wrong login or password' },
  expname:   { uz: 'Nima olinganini yozing', ru: 'Укажите, что куплено', en: 'Enter what was bought' },
  expsum:    { uz: "Summa noto'g'ri", ru: 'Неверная сумма', en: 'Invalid amount' },
  expdate:   { uz: "Sana noto'g'ri", ru: 'Неверная дата', en: 'Invalid date' },
  photo:     { uz: "Rasm noto'g'ri yoki juda katta", ru: 'Фото неверное или слишком большое', en: 'Photo is invalid or too large' },
  workname:  { uz: 'Ish nomini yozing', ru: 'Укажите название работы', en: 'Enter the job name' },
  workpct:   { uz: "Foiz 0 dan 100 gacha bo'lsin", ru: 'Процент должен быть от 0 до 100', en: 'Percent must be from 0 to 100' },
  login:     { uz: "Login 3-40 belgi: lotin harflari, raqam, nuqta yoki pastki chiziq", ru: 'Логин 3-40 символов: латинские буквы, цифры, точка или нижнее подчёркивание', en: 'Login: 3-40 characters, Latin letters, digits, dot or underscore' },
  fullname:  { uz: 'Ism familiyani yozing', ru: 'Введите имя и фамилию', en: 'Enter full name' },
  passlen:   { uz: "Parol kamida 6 belgi bo'lsin", ru: 'Пароль не короче 6 символов', en: 'Password must be at least 6 characters' },
  role:      { uz: 'Darajani tanlang', ru: 'Выберите уровень доступа', en: 'Choose an access level' },
  taken:     { uz: 'Bu login band', ru: 'Этот логин уже занят', en: 'This login is already taken' },
  selfrole:  { uz: "O'zingizni boshliqlikdan olib tashlab bo'lmaydi", ru: 'Нельзя снять с себя роль руководителя', en: 'You cannot remove your own boss role' },
  selfdel:   { uz: "O'zingizni o'chirib bo'lmaydi", ru: 'Нельзя удалить самого себя', en: 'You cannot delete yourself' },
  oldpass:   { uz: "Eski parol noto'g'ri", ru: 'Старый пароль неверный', en: 'Old password is wrong' },
  firm:      { uz: 'Nomni yozing', ru: 'Укажите название', en: 'Enter a name' },
  regclosed: { uz: "Ro'yxatdan o'tish yopiq. Boshliqqa murojaat qiling", ru: 'Регистрация закрыта. Обратитесь к руководителю', en: 'Registration is closed. Ask your boss' },
  regmany:   { uz: "Juda ko'p ro'yxatdan o'tish urinishi. Keyinroq urinib ko'ring", ru: 'Слишком много регистраций. Попробуйте позже', en: 'Too many sign-ups. Try again later' },
  regcode:   { uz: "Kod noto'g'ri. Boshliqdan so'rang", ru: 'Неверный код. Спросите у руководителя', en: 'Wrong code. Ask your boss' },
  codelen:   { uz: "Kod kamida 4 belgi bo'lsin", ru: 'Код не короче 4 символов', en: 'Code must be at least 4 characters' }
};
const lang = req => { const l = String(req.headers['x-lang'] || '').slice(0, 2).toLowerCase(); return LANGS.includes(l) ? l : 'uz'; };
const msg = (req, k) => M[k][lang(req)];
const fail = (req, res, code, k) => res.status(code).json({ error: msg(req, k) });
const bad = (req, res, k) => fail(req, res, 400, k);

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
const safeEq = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());

/* ---------- Yordamchilar ---------- */
const ROLES = ['boss', 'foreman', 'worker'];
const LOGIN_RE = /^[a-z0-9._-]{3,40}$/;
const pub = u => ({ id: u.id, login: u.login, full_name: u.full_name, position: u.position, role: u.role, active: u.active });
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => { console.error(e); fail(req, res, 500, 'server'); });
const need = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : fail(req, res, 403, 'forbidden');
const isMgr = u => u.role === 'boss' || u.role === 'foreman';
const getSetting = async k => { const r = await pool.query('SELECT value FROM settings WHERE key=$1', [k]); return r.rows[0] ? r.rows[0].value : ''; };
const setSetting = (k, v) => pool.query('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, v]);

const tries = new Map();
const clientIp = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim() || 'x';
function limited(ip) {
  const now = Date.now(); let t = tries.get(ip);
  if (!t || now - t.at > 15 * 60e3) { t = { n: 0, at: now }; tries.set(ip, t); }
  return t.n >= 10;
}
const regs = new Map(); // bitta IP dan soatiga ko'pi bilan 15 ta ro'yxatdan o'tish (begona spamdan himoya)
function regLimited(ip) {
  const now = Date.now(); let t = regs.get(ip);
  if (!t || now - t.at > 3600e3) { t = { n: 0, at: now }; regs.set(ip, t); }
  return t.n >= 15;
}
const strike = ip => { const t = tries.get(ip); if (t) t.n++; };
setInterval(() => { const now = Date.now(); for (const [k, v] of tries) if (now - v.at > 15 * 60e3) tries.delete(k); }, 10 * 60e3).unref();

async function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const o = verify(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!o) return fail(req, res, 401, 'relogin');
  const r = await pool.query('SELECT * FROM users WHERE id=$1 AND active', [o.uid]);
  if (!r.rows[0]) return fail(req, res, 401, 'relogin');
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
  // Ro'yxatdan o'tish: standart holatda ochiq va kodsiz. Boshliq Profilda xohlasa kod qo'yadi yoki ro'yxatdan o'tishni yopadi
  await pool.query("INSERT INTO settings(key,value) VALUES('reg_on','1') ON CONFLICT DO NOTHING");
  await pool.query("INSERT INTO settings(key,value) VALUES('reg_code','') ON CONFLICT DO NOTHING");
  // Bir martalik tozalash: oldingi versiya bazaga tasodifiy kod yozib qo'ygan bo'lishi mumkin, endi standart holat kodsiz
  if (!(await getSetting('reg_mig'))) { await setSetting('reg_code', ''); await setSetting('reg_on', '1'); await setSetting('reg_mig', '1'); }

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
app.set('trust proxy', true);
app.use(express.json({ limit: '3mb' }));
app.use('/.well-known', express.static(path.join(__dirname, 'public', '.well-known'), { dotfiles: 'allow' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', wrap(async (req, res) => {
  const ip = clientIp(req);
  if (limited(ip)) return fail(req, res, 429, 'toomany');
  const b = req.body || {};
  const r = await pool.query('SELECT * FROM users WHERE login=$1 AND active', [str(b.login, 40).toLowerCase()]);
  const u = r.rows[0];
  if (!u || !checkPass(String(b.password || '').slice(0, 200), u.pass_hash)) { strike(ip); return fail(req, res, 401, 'badlogin'); }
  res.json({ token: sign(u.id), user: pub(u) });
}));

// Kirish oynasi uchun: firma nomi va ro'yxatdan o'tish ochiqmi
app.get('/api/public', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ firm: await getSetting('firm'), reg_open: (await getSetting('reg_on')) !== '0', need_code: !!(await getSetting('reg_code')) });
}));

// Xodim o'zi ro'yxatdan o'tadi: login va parolni o'zi tanlaydi (kod faqat boshliq qo'ygan bo'lsa so'raladi). Doim "xodim" darajasi.
app.post('/api/register', wrap(async (req, res) => {
  const ip = clientIp(req);
  if (limited(ip)) return fail(req, res, 429, 'toomany');
  const b = req.body || {};
  if ((await getSetting('reg_on')) === '0') return fail(req, res, 403, 'regclosed');
  if (regLimited(ip)) return fail(req, res, 429, 'regmany');
  const code = await getSetting('reg_code');
  if (code && !safeEq(str(b.code, 30).toLowerCase(), code.toLowerCase())) { strike(ip); return bad(req, res, 'regcode'); }
  const login = str(b.login, 40).toLowerCase(), name = str(b.full_name, 80), pass = String(b.password || '');
  if (!LOGIN_RE.test(login)) return bad(req, res, 'login');
  if (!name) return bad(req, res, 'fullname');
  if (pass.length < 6 || pass.length > 100) return bad(req, res, 'passlen');
  let u;
  try {
    const r = await pool.query("INSERT INTO users(login,pass_hash,full_name,position,role) VALUES($1,$2,$3,$4,'worker') RETURNING *",
      [login, hashPass(pass), name, str(b.position, 60)]);
    u = r.rows[0];
  } catch (e) { if (e.code === '23505') return bad(req, res, 'taken'); throw e; }
  regs.get(ip).n++;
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
  const out = { me: pub(me), firm: await getSetting('firm'), expenses: ex.rows, works: w.rows, users: [] };
  if (me.role === 'boss') {
    out.users = (await pool.query('SELECT id,login,full_name,position,role,active FROM users ORDER BY id')).rows.map(pub);
    out.reg_code = await getSetting('reg_code');
    out.reg_on = (await getSetting('reg_on')) !== '0';
  }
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
  b = b || {};
  const name = str(b.name, 80), sum = Math.round(Number(b.sum)), date = str(b.date, 10);
  if (!name) return { err: 'expname' };
  if (!(sum > 0) || sum > 1e13) return { err: 'expsum' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { err: 'expdate' };
  let photo;
  if (b.photo !== undefined) {
    if (b.photo === null) photo = null;
    else if (typeof b.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(b.photo) && b.photo.length < 2.5e6) photo = b.photo;
    else return { err: 'photo' };
  }
  return { name, sum, date, qty: str(b.qty, 30), note: str(b.note, 300), photo };
}

app.post('/api/expenses', wrap(async (req, res) => {
  const b = expBody(req.body); if (b.err) return bad(req, res, b.err);
  const r = await pool.query('INSERT INTO expenses(name,qty,sum,date,note,photo,user_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [b.name, b.qty, b.sum, b.date, b.note, b.photo || null, req.user.id]);
  res.json({ id: r.rows[0].id });
}));

async function ownedExpense(req, res) {
  const r = await pool.query('SELECT id,user_id FROM expenses WHERE id=$1', [Number(req.params.id) || 0]);
  const e = r.rows[0];
  if (!e) { fail(req, res, 404, 'notfound'); return null; }
  if (!isMgr(req.user) && e.user_id !== req.user.id) { fail(req, res, 403, 'forbidden'); return null; }
  return e;
}
app.put('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  const b = expBody(req.body); if (b.err) return bad(req, res, b.err);
  await pool.query('UPDATE expenses SET name=$1,qty=$2,sum=$3,date=$4,note=$5' + (b.photo !== undefined ? ',photo=$7' : '') + ' WHERE id=$6',
    b.photo !== undefined ? [b.name, b.qty, b.sum, b.date, b.note, e.id, b.photo] : [b.name, b.qty, b.sum, b.date, b.note, e.id]);
  res.json({ ok: true });
}));
app.delete('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  await pool.query('DELETE FROM expenses WHERE id=$1', [e.id]); res.json({ ok: true });
}));

/* Ishlar: faqat boshliq va prorab o'zgartiradi */
function workBody(b) {
  b = b || {};
  const name = str(b.name, 80), pct = Math.round(Number(b.pct));
  if (!name) return { err: 'workname' };
  if (!(pct >= 0 && pct <= 100)) return { err: 'workpct' };
  return { name, pct, note: str(b.note, 300) };
}
app.post('/api/works', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = workBody(req.body); if (b.err) return bad(req, res, b.err);
  await pool.query('INSERT INTO works(name,note,pct) VALUES($1,$2,$3)', [b.name, b.note, b.pct]); res.json({ ok: true });
}));
app.put('/api/works/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = workBody(req.body); if (b.err) return bad(req, res, b.err);
  await pool.query('UPDATE works SET name=$1,note=$2,pct=$3 WHERE id=$4', [b.name, b.note, b.pct, Number(req.params.id) || 0]); res.json({ ok: true });
}));
app.delete('/api/works/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  await pool.query('DELETE FROM works WHERE id=$1', [Number(req.params.id) || 0]); res.json({ ok: true });
}));

/* Xodimlar: faqat boshliq */
app.post('/api/users', need('boss'), wrap(async (req, res) => {
  const b = req.body || {}, login = str(b.login, 40).toLowerCase(), name = str(b.full_name, 80), pass = String(b.password || '');
  if (!LOGIN_RE.test(login)) return bad(req, res, 'login');
  if (!name) return bad(req, res, 'fullname');
  if (pass.length < 6 || pass.length > 100) return bad(req, res, 'passlen');
  if (!ROLES.includes(b.role)) return bad(req, res, 'role');
  try {
    await pool.query('INSERT INTO users(login,pass_hash,full_name,position,role) VALUES($1,$2,$3,$4,$5)', [login, hashPass(pass), name, str(b.position, 60), b.role]);
  } catch (e) { if (e.code === '23505') return bad(req, res, 'taken'); throw e; }
  res.json({ ok: true });
}));
app.put('/api/users/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body || {}, name = str(b.full_name, 80);
  if (!name) return bad(req, res, 'fullname');
  if (!ROLES.includes(b.role)) return bad(req, res, 'role');
  const active = b.active !== false;
  if (id === req.user.id && (b.role !== 'boss' || !active)) return bad(req, res, 'selfrole');
  if (b.password && (String(b.password).length < 6 || String(b.password).length > 100)) return bad(req, res, 'passlen');
  await pool.query('UPDATE users SET full_name=$1,position=$2,role=$3,active=$4 WHERE id=$5', [name, str(b.position, 60), b.role, active, id]);
  if (b.password) await pool.query('UPDATE users SET pass_hash=$1 WHERE id=$2', [hashPass(String(b.password)), id]);
  res.json({ ok: true });
}));
app.delete('/api/users/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (id === req.user.id) return bad(req, res, 'selfdel');
  await pool.query('DELETE FROM users WHERE id=$1', [id]); res.json({ ok: true });
}));

app.post('/api/password', wrap(async (req, res) => {
  const b = req.body || {}, np = String(b.new || '');
  if (!checkPass(String(b.old || '').slice(0, 200), req.user.pass_hash)) return bad(req, res, 'oldpass');
  if (np.length < 6 || np.length > 100) return bad(req, res, 'passlen');
  await pool.query('UPDATE users SET pass_hash=$1 WHERE id=$2', [hashPass(np), req.user.id]); res.json({ ok: true });
}));
app.put('/api/firm', need('boss'), wrap(async (req, res) => {
  const f = str((req.body || {}).firm, 60); if (!f) return bad(req, res, 'firm');
  await setSetting('firm', f); res.json({ ok: true });
}));
// Ro'yxatdan o'tish sozlamasi: code (bo'sh = kodsiz) va on (true/false = ochiq/yopiq)
app.put('/api/regcode', need('boss'), wrap(async (req, res) => {
  const b = req.body || {};
  const c = str(b.code, 30).replace(/\s+/g, '');
  if (c && c.length < 4) return bad(req, res, 'codelen');
  await setSetting('reg_code', c);
  if (typeof b.on === 'boolean') await setSetting('reg_on', b.on ? '1' : '0');
  res.json({ ok: true });
}));

/* ---------- Telegram bot (ixtiyoriy) ---------- */
const BOT = process.env.BOT_TOKEN, WEBAPP = process.env.WEBAPP_URL;
const BOT_TEXT = {
  uz: {
    start: "Assalomu alaykum! SHERA MAKS GROUP MCHJ hisob-kitob botiga xush kelibsiz.\n\nPastdagi tugmani bosib mini appga kiring va ishni boshlashingiz mumkin: xarajatlarni kiriting, rasm yuboring, ishlar holatini ko'ring.\n\nLogin va parolingiz bo'lmasa, ilovada \"Ro'yxatdan o'tish\" ni bosing va boshliqdan kod so'rang.",
    more: 'Ishni davom ettirish uchun tugmani bosing.', btn: 'Mini appni ochish',
    desc: "SHERA MAKS GROUP MCHJ hisob-kitob boti. Mini appga kirib ishni boshlash uchun START tugmasini bosing."
  },
  ru: {
    start: "Здравствуйте! Добро пожаловать в бот учёта SHERA MAKS GROUP MCHJ.\n\nНажмите кнопку ниже, откройте мини-приложение и начинайте работу: вносите расходы, прикрепляйте фото, смотрите состояние работ.\n\nЕсли у вас ещё нет логина и пароля, нажмите в приложении «Регистрация» и спросите код у руководителя.",
    more: 'Нажмите кнопку, чтобы продолжить работу.', btn: 'Открыть мини-приложение',
    desc: "Бот учёта SHERA MAKS GROUP MCHJ. Нажмите START, откройте мини-приложение и начинайте работу."
  },
  en: {
    start: "Hello! Welcome to the SHERA MAKS GROUP MCHJ accounting bot.\n\nTap the button below to open the mini app and get started: add expenses, attach photos, check job progress.\n\nIf you do not have a login yet, tap \"Create an account\" in the app and ask your boss for the code.",
    more: 'Tap the button to continue.', btn: 'Open mini app',
    desc: "SHERA MAKS GROUP MCHJ accounting bot. Tap START and open the mini app to begin."
  }
};
const botLang = m => { const c = String((m.from && m.from.language_code) || '').slice(0, 2).toLowerCase(); return c === 'ru' ? 'ru' : c === 'en' ? 'en' : 'uz'; };

async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return r.json();
}
async function startBot() {
  const me = await tg('getMe');
  if (!me.ok) { console.error("BOT XATOSI: BOT_TOKEN noto'g'ri yoki eskirgan.", me.description || ''); return; }
  console.log('Bot topildi: @' + me.result.username);
  await tg('deleteWebhook');
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'SHERA MAKS', web_app: { url: WEBAPP } } });
  await tg('setMyDescription', { description: BOT_TEXT.uz.desc });
  for (const l of LANGS) await tg('setMyDescription', { description: BOT_TEXT[l].desc, language_code: l });
  console.log('Telegram bot ishga tushdi');
  let offset = 0;
  for (;;) {
    try {
      const r = await tg('getUpdates', { offset, timeout: 30 });
      if (!r.ok) { console.error('Telegram xatosi:', r.description); await new Promise(x => setTimeout(x, 5000)); continue; }
      for (const u of r.result || []) {
        offset = u.update_id + 1;
        const m = u.message; if (!m || !m.text || m.chat.type !== 'private') continue;
        const B = BOT_TEXT[botLang(m)];
        await tg('sendMessage', {
          chat_id: m.chat.id,
          text: m.text.startsWith('/start') ? B.start : B.more,
          reply_markup: { inline_keyboard: [[{ text: B.btn, web_app: { url: WEBAPP } }]] }
        });
      }
    } catch (e) { await new Promise(x => setTimeout(x, 5000)); }
  }
}

init().then(() => {
  app.listen(PORT, () => console.log('Server ishlayapti, port', PORT));
  if (BOT && WEBAPP) startBot(); else console.log("Bot o'chiq: BOT_TOKEN va WEBAPP_URL kiritilmagan");
}).catch(e => { console.error("Bazaga ulanib bo'lmadi:", e.message); process.exit(1); });
