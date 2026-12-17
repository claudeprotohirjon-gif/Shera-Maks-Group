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
const BOT = process.env.BOT_TOKEN, WEBAPP = process.env.WEBAPP_URL;
const TG_API = process.env.TG_API || 'https://api.telegram.org';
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
  codelen:   { uz: "Kod kamida 4 belgi bo'lsin", ru: 'Код не короче 4 символов', en: 'Code must be at least 4 characters' },
  objname:   { uz: 'Obyekt nomini yozing', ru: 'Укажите название объекта', en: 'Enter the site name' },
  objreq:    { uz: 'Obyektni tanlang', ru: 'Выберите объект', en: 'Choose a site' },
  objhasexp: { uz: "Bu obyektda xarajatlar bor, o'chirib bo'lmaydi", ru: 'На объекте есть расходы, удалить его нельзя', en: 'This site has expenses and cannot be deleted' },
  reqitem:   { uz: 'Nima kerakligini yozing', ru: 'Укажите, что нужно', en: 'Enter what is needed' },
  reqdone:   { uz: "Bu zayavka allaqachon ko'rib chiqilgan", ru: 'Эта заявка уже рассмотрена', en: 'This request has already been handled' },
  reqstate:  { uz: "Bu zayavka bo'yicha xarajat kiritib bo'lmaydi: ruxsat berilmagan", ru: 'По этой заявке нельзя внести расход: нет разрешения', en: 'No expense can be added for this request: not approved' },
  badact:    { uz: "Noto'g'ri amal", ru: 'Неверное действие', en: 'Invalid action' },
  buyshop:   { uz: 'Qayerdan olinganini yozing (do\'kon, bozor)', ru: 'Укажите, где куплено (магазин, рынок)', en: 'Enter where it was bought (shop, market)' },
  buyphoto:  { uz: "Rasm qo'shing (chek yoki olingan narsa)", ru: 'Добавьте фото (чек или купленный товар)', en: 'Add a photo (receipt or the item)' },
  buyloc:    { uz: "Joylashuvni qo'shing yoki manzilni yozing", ru: 'Добавьте местоположение или впишите адрес', en: 'Add the location or type the address' },
  badloc:    { uz: "Joylashuv noto'g'ri", ru: 'Неверное местоположение', en: 'Invalid location' },
  tgnolink:  { uz: "Avval Telegramni ulang", ru: 'Сначала подключите Telegram', en: 'Connect Telegram first' },
  tgnobot:   { uz: "Telegram bot hozir ishlamayapti", ru: 'Telegram-бот сейчас не работает', en: 'The Telegram bot is not running right now' },
  tgbad:     { uz: "Telegram ma'lumoti noto'g'ri", ru: 'Неверные данные Telegram', en: 'Invalid Telegram data' }
};
const langHdr = req => { const l = String(req.headers['x-lang'] || '').slice(0, 2).toLowerCase(); return LANGS.includes(l) ? l : ''; };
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
let BOT_USER = '';
const pub = u => ({ id: u.id, login: u.login, full_name: u.full_name, position: u.position, role: u.role, active: u.active, tg: !!u.tg_id });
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
    CREATE TABLE IF NOT EXISTS objects(
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, note TEXT DEFAULT '',
      created_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT now());
  `);
  // Eski bazalarni yangilash (xarajat va ishlar endi obyektga bog'lanadi)
  await pool.query('ALTER TABLE expenses ADD COLUMN IF NOT EXISTS object_id INT REFERENCES objects(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE works ADD COLUMN IF NOT EXISTS object_id INT REFERENCES objects(id) ON DELETE CASCADE');
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS lang TEXT DEFAULT 'uz'");
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_id BIGINT');
  await pool.query("ALTER TABLE expenses ADD COLUMN IF NOT EXISTS shop TEXT DEFAULT ''");
  await pool.query("ALTER TABLE expenses ADD COLUMN IF NOT EXISTS address TEXT DEFAULT ''");
  await pool.query('ALTER TABLE expenses ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION');
  await pool.query('ALTER TABLE expenses ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS requests(
      id SERIAL PRIMARY KEY, object_id INT NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      item TEXT NOT NULL, qty TEXT DEFAULT '', note TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending',
      user_id INT REFERENCES users(id) ON DELETE SET NULL, decided_by INT REFERENCES users(id) ON DELETE SET NULL,
      decided_at TIMESTAMPTZ, dec_note TEXT DEFAULT '', expense_id INT REFERENCES expenses(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE IF NOT EXISTS notifications(
      id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', seen BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT now());
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tg_codes(
      code TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT now());
  `);
  await pool.query("DELETE FROM tg_codes WHERE created_at < now() - interval '1 day'");
  await pool.query("DELETE FROM notifications WHERE created_at < now() - interval '60 days'");
  // Ro'yxatdan o'tish faqat boshliq bergan kod bilan. Birinchi marta tasodifiy 6 xonali kod beriladi; boshliq Profilda o'zgartiradi (bo'sh = yopiq)
  await pool.query("INSERT INTO settings(key,value) VALUES('reg_code','') ON CONFLICT DO NOTHING");
  if (!(await getSetting('reg_mig2'))) {
    if (!(await getSetting('reg_code'))) await setSetting('reg_code', String(crypto.randomInt(100000, 1000000)));
    await setSetting('reg_mig2', '1');
  }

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
  res.json({ firm: await getSetting('firm'), reg_open: !!(await getSetting('reg_code')) });
}));

// Xodim o'zi ro'yxatdan o'tadi: login va parolni o'zi tanlaydi, boshliq bergan kodni kiritadi. Doim "xodim" darajasi.
app.post('/api/register', wrap(async (req, res) => {
  const ip = clientIp(req);
  if (limited(ip)) return fail(req, res, 429, 'toomany');
  const b = req.body || {};
  const code = await getSetting('reg_code');
  if (!code) return fail(req, res, 403, 'regclosed');
  if (regLimited(ip)) return fail(req, res, 429, 'regmany');
  if (!safeEq(str(b.code, 30).toLowerCase(), code.toLowerCase())) { strike(ip); return bad(req, res, 'regcode'); }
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

const EXP_SQL = `SELECT e.id, e.name, e.qty, e.sum::float8 AS sum, to_char(e.date,'YYYY-MM-DD') AS date, e.note, e.object_id, e.shop, e.address, e.lat, e.lng,
  (e.photo IS NOT NULL) AS has_photo, e.user_id, u.full_name AS by, u.position AS by_pos,
  extract(epoch from e.created_at)*1000 AS ts FROM expenses e LEFT JOIN users u ON u.id=e.user_id`;
const REQ_SQL = `SELECT r.id, r.object_id, o.name AS object, r.item, r.qty, r.note, r.status, r.user_id, r.expense_id,
  u.full_name AS by, u.position AS by_pos, d.full_name AS dec_by, r.dec_note,
  extract(epoch from r.created_at)*1000 AS ts, extract(epoch from r.decided_at)*1000 AS dts
  FROM requests r JOIN objects o ON o.id=r.object_id LEFT JOIN users u ON u.id=r.user_id LEFT JOIN users d ON d.id=r.decided_by`;

/* ---------- Bildirishnomalar (ilova ichida + Telegram botga) ---------- */
const iq = d => d.item + (d.qty ? ' \u2014 ' + d.qty : '');
const NT = {
  req_new: {
    uz: d => `\u{1F195} Yangi zayavka\n${d.by} \u2022 ${d.object}\n${iq(d)}`,
    ru: d => `\u{1F195} Новая заявка\n${d.by} \u2022 ${d.object}\n${iq(d)}`,
    en: d => `\u{1F195} New request\n${d.by} \u2022 ${d.object}\n${iq(d)}`
  },
  req_approved: {
    uz: d => `\u2705 Direktor olishga ruxsat berdi\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : ''),
    ru: d => `\u2705 Директор разрешил купить\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : ''),
    en: d => `\u2705 The director approved buying\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : '')
  },
  req_rejected: {
    uz: d => `\u274C Direktor zayavkani rad etdi\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : ''),
    ru: d => `\u274C Директор отклонил заявку\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : ''),
    en: d => `\u274C The director rejected the request\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : '')
  },
  req_bought: {
    uz: d => `\u{1F6D2} ${d.by} sotib oldi\n${d.object}: ${d.item}\n${d.sum} so'm` + (d.shop ? `\n\u{1F4CD} ${d.shop}` : ''),
    ru: d => `\u{1F6D2} ${d.by} купил(а)\n${d.object}: ${d.item}\n${d.sum} сум` + (d.shop ? `\n\u{1F4CD} ${d.shop}` : ''),
    en: d => `\u{1F6D2} ${d.by} bought it\n${d.object}: ${d.item}\n${d.sum} UZS` + (d.shop ? `\n\u{1F4CD} ${d.shop}` : '')
  }
};
async function notify(uids, type, data) {
  uids = uids.filter(Boolean);
  const json = JSON.stringify(data);
  for (const uid of uids) await pool.query('INSERT INTO notifications(user_id,type,data) VALUES($1,$2,$3)', [uid, type, json]);
  if (BOT && uids.length) setImmediate(() => tgPush(uids, type, data).catch(e => console.error('tgPush:', e.message)));
}
async function tgPush(uids, type, data) {
  for (const uid of uids) {
    const u = (await pool.query('SELECT tg_id, lang FROM users WHERE id=$1', [uid])).rows[0];
    if (!u || !u.tg_id) continue;
    const l = LANGS.includes(u.lang) ? u.lang : 'uz';
    const body = { chat_id: Number(u.tg_id), text: NT[type][l](data) };
    if (WEBAPP) body.reply_markup = { inline_keyboard: [[{ text: BOT_TEXT[l].btn, web_app: { url: WEBAPP } }]] };
    const j = await tg('sendMessage', body);
    if (!j.ok) console.error("Telegramga yuborib bo'lmadi (xodim " + uid + '):', j.description);
  }
}
const bossIds = async (except) => (await pool.query("SELECT id FROM users WHERE role='boss' AND active")).rows.map(r => r.id).filter(id => id !== except);
async function notifList(uid) {
  const r = await pool.query('SELECT id,type,data,seen,extract(epoch from created_at)*1000 AS ts FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 40', [uid]);
  const c = await pool.query('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND NOT seen', [uid]);
  return { unread: c.rows[0].n, items: r.rows.map(x => { let d = {}; try { d = JSON.parse(x.data); } catch (e) {} return { id: x.id, type: x.type, data: d, seen: x.seen, ts: Number(x.ts) }; }) };
}

app.get('/api/data', wrap(async (req, res) => {
  const me = req.user, mgr = isMgr(me), L = langHdr(req);
  if (L && L !== me.lang) await pool.query('UPDATE users SET lang=$1 WHERE id=$2', [L, me.id]);
  const ex = mgr
    ? await pool.query(EXP_SQL + ' ORDER BY e.date DESC, e.id DESC LIMIT 3000')
    : await pool.query(EXP_SQL + ' WHERE e.user_id=$1 ORDER BY e.date DESC, e.id DESC LIMIT 3000', [me.id]);
  const ag = mgr
    ? await pool.query('SELECT object_id, SUM(sum)::float8 AS s, COUNT(*)::int AS n FROM expenses GROUP BY object_id')
    : await pool.query('SELECT object_id, SUM(sum)::float8 AS s, COUNT(*)::int AS n FROM expenses WHERE user_id=$1 GROUP BY object_id', [me.id]);
  const w = await pool.query('SELECT id,name,note,pct,object_id FROM works ORDER BY id');
  const rq = mgr
    ? await pool.query(REQ_SQL + ' ORDER BY r.id DESC LIMIT 500')
    : await pool.query(REQ_SQL + ' WHERE r.user_id=$1 ORDER BY r.id DESC LIMIT 500', [me.id]);
  const ob = await pool.query('SELECT id,name,note FROM objects ORDER BY id DESC');
  const sum = (oid) => { const a = ag.rows.find(x => (x.object_id == null ? null : Number(x.object_id)) === oid); return { spent: a ? a.s : 0, exp_n: a ? a.n : 0 }; };
  const jobs = (oid) => { const l = w.rows.filter(x => (x.object_id == null ? null : Number(x.object_id)) === oid); return { works_n: l.length, pct: l.length ? Math.round(l.reduce((a, x) => a + x.pct, 0) / l.length) : 0 }; };
  const objects = ob.rows.map(o => Object.assign({ id: o.id, name: o.name, note: o.note }, sum(o.id), jobs(o.id),
    { req_pending: rq.rows.filter(r => r.object_id === o.id && r.status === 'pending').length }));
  const orphan = Object.assign(sum(null), jobs(null));
  const out = { me: pub(me), firm: await getSetting('firm'), objects, orphan: (orphan.exp_n || orphan.works_n) ? orphan : null,
    expenses: ex.rows, works: w.rows, requests: rq.rows, users: [], notifs: await notifList(me.id), tg_bot: !!BOT, tg_user: BOT_USER };
  if (me.role === 'boss') {
    out.users = (await pool.query('SELECT id,login,full_name,position,role,active FROM users ORDER BY id')).rows.map(pub);
    out.reg_code = await getSetting('reg_code');
  }
  res.json(out);
}));

app.get('/api/notifs', wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await notifList(req.user.id)); }));
app.post('/api/notifs/read', wrap(async (req, res) => {
  await pool.query('UPDATE notifications SET seen=TRUE WHERE user_id=$1 AND NOT seen', [req.user.id]); res.json({ ok: true });
}));

// Telegram mini app ichidan ochilganda xodim Telegramga ulanadi (initData imzosi tekshiriladi), shunda bildirishnomalar botga ham keladi
function tgUserId(initData) {
  if (!BOT || typeof initData !== 'string' || initData.length > 4000) return 0;
  const p = new URLSearchParams(initData), hash = p.get('hash'); if (!hash) return 0; p.delete('hash');
  const dcs = [...p.entries()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map(([k, v]) => k + '=' + v).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(BOT).digest();
  const calc = Buffer.from(crypto.createHmac('sha256', key).update(dcs).digest('hex')), got = Buffer.from(hash);
  if (calc.length !== got.length || !crypto.timingSafeEqual(calc, got)) return 0;
  const ad = Number(p.get('auth_date')); if (!ad || Date.now() / 1000 - ad > 172800) return 0;
  try { const u = JSON.parse(p.get('user')); return Number.isSafeInteger(u.id) && u.id > 0 ? u.id : 0; } catch (e) { return 0; }
}
app.post('/api/tg/link', wrap(async (req, res) => {
  const id = tgUserId((req.body || {}).initData);
  if (!id) return bad(req, res, 'tgbad');
  await pool.query('UPDATE users SET tg_id=$1 WHERE id=$2', [id, req.user.id]); res.json({ ok: true });
}));

// Oddiy brauzer yoki o'rnatilgan ilovadan Telegramga ulash: bir martalik havola, botda /start bosiladi
app.post('/api/tg/code', wrap(async (req, res) => {
  if (!BOT || !BOT_USER) return bad(req, res, 'tgnobot');
  await pool.query('DELETE FROM tg_codes WHERE user_id=$1 OR created_at < now() - interval \'1 hour\'', [req.user.id]);
  const code = crypto.randomBytes(12).toString('hex');
  await pool.query('INSERT INTO tg_codes(code,user_id) VALUES($1,$2)', [code, req.user.id]);
  res.json({ url: 'https://t.me/' + BOT_USER + '?start=link_' + code });
}));
const TEST_TEXT = {
  uz: "\u{1F514} Sinov xabari\nTelegram orqali bildirishnomalar ishlayapti. Zayavka va xabarlar shu yerga keladi.",
  ru: "\u{1F514} Тестовое сообщение\nУведомления через Telegram работают. Заявки и сообщения будут приходить сюда.",
  en: "\u{1F514} Test message\nTelegram notifications are working. Requests and updates will arrive here."
};
app.post('/api/tg/test', wrap(async (req, res) => {
  if (!BOT) return bad(req, res, 'tgnobot');
  const u = (await pool.query('SELECT tg_id, lang FROM users WHERE id=$1', [req.user.id])).rows[0];
  if (!u || !u.tg_id) return bad(req, res, 'tgnolink');
  const l = LANGS.includes(u.lang) ? u.lang : 'uz';
  const j = await tg('sendMessage', { chat_id: Number(u.tg_id), text: TEST_TEXT[l] });
  if (!j.ok) { console.error('Sinov xabari yuborilmadi:', j.description); return bad(req, res, 'tgnolink'); }
  res.json({ ok: true });
}));

app.get('/api/photo/:id', wrap(async (req, res) => {
  const r = await pool.query('SELECT photo,user_id FROM expenses WHERE id=$1', [Number(req.params.id) || 0]);
  const e = r.rows[0];
  if (!e || !e.photo || (!isMgr(req.user) && e.user_id !== req.user.id)) return res.status(404).end();
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(e.photo);
  if (!m) return res.status(404).end();
  res.set('Content-Type', m[1]).set('Cache-Control', 'private, max-age=86400').send(Buffer.from(m[2], 'base64'));
}));

/* Obyektlar: qo'shadi va o'zgartiradi boshliq va prorab, o'chiradi faqat boshliq */
function objBody(b) {
  b = b || {};
  const name = str(b.name, 80); if (!name) return { err: 'objname' };
  return { name, note: str(b.note, 300) };
}
const objExists = async id => (await pool.query('SELECT id,name FROM objects WHERE id=$1', [Number(id) || 0])).rows[0];
app.post('/api/objects', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = objBody(req.body); if (b.err) return bad(req, res, b.err);
  const r = await pool.query('INSERT INTO objects(name,note,created_by) VALUES($1,$2,$3) RETURNING id', [b.name, b.note, req.user.id]);
  res.json({ id: r.rows[0].id });
}));
app.put('/api/objects/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = objBody(req.body); if (b.err) return bad(req, res, b.err);
  if (!(await objExists(req.params.id))) return fail(req, res, 404, 'notfound');
  await pool.query('UPDATE objects SET name=$1,note=$2 WHERE id=$3', [b.name, b.note, Number(req.params.id)]); res.json({ ok: true });
}));
app.delete('/api/objects/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await objExists(id))) return fail(req, res, 404, 'notfound');
  const c = await pool.query('SELECT count(*)::int AS n FROM expenses WHERE object_id=$1', [id]);
  if (c.rows[0].n > 0) return bad(req, res, 'objhasexp');
  await pool.query('DELETE FROM objects WHERE id=$1', [id]); res.json({ ok: true });
}));

/* Xarajatlar: har biri bitta obyektga tegishli */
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
  let lat = null, lng = null;
  if (b.lat !== undefined && b.lat !== null && b.lat !== '') {
    lat = Number(b.lat); lng = Number(b.lng);
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return { err: 'badloc' };
  }
  return { name, sum, date, qty: str(b.qty, 30), note: str(b.note, 300), photo, shop: str(b.shop, 100), address: str(b.address, 200), lat, lng };
}

app.post('/api/expenses', wrap(async (req, res) => {
  const b = expBody(req.body); if (b.err) return bad(req, res, b.err);
  let oid = Number((req.body || {}).object_id) || 0, rq = null;
  const rid = Number((req.body || {}).request_id) || 0;
  if (rid) {
    rq = (await pool.query('SELECT * FROM requests WHERE id=$1', [rid])).rows[0];
    if (!rq || rq.status !== 'approved' || (!isMgr(req.user) && rq.user_id !== req.user.id)) return bad(req, res, 'reqstate');
    oid = rq.object_id;
    // Zayavka bo'yicha sotib olishda isbot majburiy: qayerdan olingan, rasm va joylashuv (yoki manzil)
    if (!b.shop) return bad(req, res, 'buyshop');
    if (!b.photo) return bad(req, res, 'buyphoto');
    if (b.lat === null && !b.address) return bad(req, res, 'buyloc');
  }
  const ob = await objExists(oid); if (!ob) return bad(req, res, 'objreq');
  const r = await pool.query('INSERT INTO expenses(name,qty,sum,date,note,photo,user_id,object_id,shop,address,lat,lng) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id',
    [b.name, b.qty, b.sum, b.date, b.note, b.photo || null, req.user.id, oid, b.shop, b.address, b.lat, b.lng]);
  const id = r.rows[0].id;
  if (rq) {
    await pool.query("UPDATE requests SET status='bought', expense_id=$1 WHERE id=$2 AND status='approved'", [id, rq.id]);
    await notify(await bossIds(req.user.id), 'req_bought', { rid: rq.id, object: ob.name, item: rq.item, qty: rq.qty, by: req.user.full_name, shop: b.shop, sum: String(b.sum).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') });
  }
  res.json({ id });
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
  const ob = await objExists((req.body || {}).object_id); if (!ob) return bad(req, res, 'objreq');
  // Yuborilmagan maydonlar o'zgarmay qoladi (do'kon, manzil, joylashuv)
  const cur = (await pool.query('SELECT shop,address,lat,lng FROM expenses WHERE id=$1', [e.id])).rows[0] || {}, rb = req.body || {};
  const shop = rb.shop !== undefined ? b.shop : cur.shop, address = rb.address !== undefined ? b.address : cur.address;
  const lat = rb.lat !== undefined ? b.lat : cur.lat, lng = rb.lat !== undefined ? b.lng : cur.lng;
  const params = [b.name, b.qty, b.sum, b.date, b.note, e.id, ob.id, shop || '', address || '', lat == null ? null : lat, lng == null ? null : lng];
  if (b.photo !== undefined) params.push(b.photo);
  await pool.query('UPDATE expenses SET name=$1,qty=$2,sum=$3,date=$4,note=$5,object_id=$7,shop=$8,address=$9,lat=$10,lng=$11' + (b.photo !== undefined ? ',photo=$12' : '') + ' WHERE id=$6', params);
  res.json({ ok: true });
}));
app.delete('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  await pool.query('DELETE FROM expenses WHERE id=$1', [e.id]); res.json({ ok: true });
}));

/* Ishlar (har biri bitta obyektda): faqat boshliq va prorab o'zgartiradi */
async function workBody(b) {
  b = b || {};
  const name = str(b.name, 80), pct = Math.round(Number(b.pct));
  if (!name) return { err: 'workname' };
  if (!(pct >= 0 && pct <= 100)) return { err: 'workpct' };
  const ob = await objExists(b.object_id); if (!ob) return { err: 'objreq' };
  return { name, pct, note: str(b.note, 300), oid: ob.id };
}
app.post('/api/works', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = await workBody(req.body); if (b.err) return bad(req, res, b.err);
  await pool.query('INSERT INTO works(name,note,pct,object_id) VALUES($1,$2,$3,$4)', [b.name, b.note, b.pct, b.oid]); res.json({ ok: true });
}));
app.put('/api/works/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  const b = await workBody(req.body); if (b.err) return bad(req, res, b.err);
  await pool.query('UPDATE works SET name=$1,note=$2,pct=$3,object_id=$4 WHERE id=$5', [b.name, b.note, b.pct, b.oid, Number(req.params.id) || 0]); res.json({ ok: true });
}));
app.delete('/api/works/:id', need('boss', 'foreman'), wrap(async (req, res) => {
  await pool.query('DELETE FROM works WHERE id=$1', [Number(req.params.id) || 0]); res.json({ ok: true });
}));

/* Zayavkalar: prorab (va xodim) yuboradi, boshliq ruxsat beradi yoki rad etadi, yuboruvchiga bildirishnoma boradi */
app.post('/api/requests', need('foreman', 'worker'), wrap(async (req, res) => {
  const b = req.body || {}, item = str(b.item, 100), qty = str(b.qty, 30), note = str(b.note, 300);
  if (!item) return bad(req, res, 'reqitem');
  const ob = await objExists(b.object_id); if (!ob) return bad(req, res, 'objreq');
  const r = await pool.query('INSERT INTO requests(object_id,item,qty,note,user_id) VALUES($1,$2,$3,$4,$5) RETURNING id', [ob.id, item, qty, note, req.user.id]);
  await notify(await bossIds(), 'req_new', { rid: r.rows[0].id, object: ob.name, item, qty, by: req.user.full_name });
  res.json({ id: r.rows[0].id });
}));
app.put('/api/requests/:id/decide', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body || {};
  const st = b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : null;
  if (!st) return bad(req, res, 'badact');
  const r = (await pool.query(REQ_SQL + ' WHERE r.id=$1', [id])).rows[0];
  if (!r) return fail(req, res, 404, 'notfound');
  const note = str(b.note, 300);
  const u = await pool.query("UPDATE requests SET status=$1, decided_by=$2, decided_at=now(), dec_note=$3 WHERE id=$4 AND status='pending' RETURNING id", [st, req.user.id, note, id]);
  if (!u.rows[0]) return bad(req, res, 'reqdone');
  await notify([r.user_id], st === 'approved' ? 'req_approved' : 'req_rejected', { rid: id, object: r.object, item: r.item, qty: r.qty, by: req.user.full_name, note });
  res.json({ ok: true });
}));
app.delete('/api/requests/:id', wrap(async (req, res) => {
  const r = (await pool.query('SELECT id,user_id,status FROM requests WHERE id=$1', [Number(req.params.id) || 0])).rows[0];
  if (!r) return fail(req, res, 404, 'notfound');
  if (req.user.role !== 'boss' && !(r.user_id === req.user.id && r.status === 'pending')) return fail(req, res, 403, 'forbidden');
  await pool.query('DELETE FROM requests WHERE id=$1', [r.id]); res.json({ ok: true });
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
// Ro'yxatdan o'tish kodi (bo'sh = ro'yxatdan o'tish yopiq)
app.put('/api/regcode', need('boss'), wrap(async (req, res) => {
  const c = str((req.body || {}).code, 30).replace(/\s+/g, '');
  if (c && c.length < 4) return bad(req, res, 'codelen');
  await setSetting('reg_code', c); res.json({ ok: true });
}));

/* ---------- Telegram bot (ixtiyoriy) ---------- */
const BOT_TEXT = {
  uz: {
    start: "Assalomu alaykum! SHERA MAKS GROUP MCHJ hisob-kitob botiga xush kelibsiz.\n\nPastdagi tugmani bosib mini appga kiring va ishni boshlashingiz mumkin: obyektlar bo'yicha xarajatlarni kiriting, rasm yuboring, ishlar holatini ko'ring, zayavka yuboring.\n\nLogin va parolingiz bo'lmasa, ilovada \"Ro'yxatdan o'tish\" ni bosing va boshliqdan kod so'rang.",
    more: 'Ishni davom ettirish uchun tugmani bosing.', btn: 'Mini appni ochish',
    linkok: "\u2705 Telegram ulandi. Endi zayavkalar va xabarlar telefoningizga shu yerga, Telegram ovozi bilan keladi.",
    linkbad: "Havola eskirgan. Ilovada Profil bo'limidan \"Telegramga ulash\" tugmasini qaytadan bosing.",
    desc: "SHERA MAKS GROUP MCHJ hisob-kitob boti. Mini appga kirib ishni boshlash uchun START tugmasini bosing."
  },
  ru: {
    start: "Здравствуйте! Добро пожаловать в бот учёта SHERA MAKS GROUP MCHJ.\n\nНажмите кнопку ниже, откройте мини-приложение и начинайте работу: вносите расходы по объектам, прикрепляйте фото, смотрите состояние работ, отправляйте заявки.\n\nЕсли у вас ещё нет логина и пароля, нажмите в приложении «Регистрация» и спросите код у руководителя.",
    more: 'Нажмите кнопку, чтобы продолжить работу.', btn: 'Открыть мини-приложение',
    linkok: "\u2705 Telegram подключён. Теперь заявки и сообщения будут приходить на телефон сюда, со звуком Telegram.",
    linkbad: "Ссылка устарела. В приложении откройте «Профиль» и нажмите «Подключить Telegram» ещё раз.",
    desc: "Бот учёта SHERA MAKS GROUP MCHJ. Нажмите START, откройте мини-приложение и начинайте работу."
  },
  en: {
    start: "Hello! Welcome to the SHERA MAKS GROUP MCHJ accounting bot.\n\nTap the button below to open the mini app and get started: add expenses per site, attach photos, check job progress, send purchase requests.\n\nIf you do not have a login yet, tap \"Create an account\" in the app and ask your boss for the code.",
    more: 'Tap the button to continue.', btn: 'Open mini app',
    linkok: "\u2705 Telegram connected. Requests and updates will now arrive here on your phone, with the Telegram sound.",
    linkbad: "This link has expired. In the app, open Profile and tap \"Connect Telegram\" again.",
    desc: "SHERA MAKS GROUP MCHJ accounting bot. Tap START and open the mini app to begin."
  }
};
const botLang = m => { const c = String((m.from && m.from.language_code) || '').slice(0, 2).toLowerCase(); return c === 'ru' ? 'ru' : c === 'en' ? 'en' : 'uz'; };

async function tg(method, body) {
  const r = await fetch(`${TG_API}/bot${BOT}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return r.json();
}
// Xodim saytdagi "Telegramga ulash" tugmasini bosib, botda START bosganda: hisob shu Telegramga ulanadi
async function linkFromBot(m, code, B) {
  const r = await pool.query("SELECT c.user_id, u.lang FROM tg_codes c JOIN users u ON u.id=c.user_id WHERE c.code=$1 AND c.created_at > now() - interval '15 minutes' AND u.active", [code]);
  const row = r.rows[0];
  await pool.query('DELETE FROM tg_codes WHERE code=$1', [code]);
  const kb = { inline_keyboard: [[{ text: B.btn, web_app: { url: WEBAPP } }]] };
  if (!row) return tg('sendMessage', { chat_id: m.chat.id, text: B.linkbad, reply_markup: kb });
  await pool.query('UPDATE users SET tg_id=$1 WHERE id=$2', [m.chat.id, row.user_id]);
  const l = LANGS.includes(row.lang) ? row.lang : 'uz';
  return tg('sendMessage', { chat_id: m.chat.id, text: BOT_TEXT[l].linkok, reply_markup: { inline_keyboard: [[{ text: BOT_TEXT[l].btn, web_app: { url: WEBAPP } }]] } });
}
async function startBot() {
  const me = await tg('getMe');
  if (!me.ok) { console.error("BOT XATOSI: BOT_TOKEN noto'g'ri yoki eskirgan.", me.description || ''); return; }
  BOT_USER = me.result.username || '';
  console.log('Bot topildi: @' + BOT_USER);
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
        const lk = /^\/start link_([A-Za-z0-9]{8,64})\s*$/.exec(m.text);
        if (lk) { await linkFromBot(m, lk[1], B); continue; }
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
