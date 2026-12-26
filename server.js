const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');

/* Hisobot kutubxonalari (Excel va PDF). O'rnatilmagan bo'lsa ham sayt ishlayveradi, faqat hisobotlar o'chiq bo'ladi */
let ExcelJS = null, PDFDoc = null, FONT_R = null, FONT_B = null;
try { ExcelJS = require('exceljs'); } catch (e) { console.warn("DIQQAT: exceljs topilmadi, Excel hisobot ishlamaydi (package.json yangilanganmi?)"); }
try {
  PDFDoc = require('pdfkit');
  const fdir = path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf');
  FONT_R = path.join(fdir, 'DejaVuSans.ttf'); FONT_B = path.join(fdir, 'DejaVuSans-Bold.ttf');
} catch (e) { console.warn("DIQQAT: pdfkit yoki shrift topilmadi, PDF hisobot ishlamaydi (package.json yangilanganmi?)"); PDFDoc = null; }

const PORT = process.env.PORT || 3000;
/* Ilova nomi. Eski o'rnatishda muhitga "Obyekt Hisob" yozilgan bo'lishi mumkin: uni yangi nom bilan almashtiramiz */
const APP_NAMES_DEF = { uz: 'Стройграм', ru: 'Стройграм' };
const APP_NAME_ENV = String(process.env.APP_NAME || '').trim().slice(0, 40);
/* Muhitga boshqa nom yozilgan bo'lsa (masalan, boshqa firma uchun), u har ikki tilda ham shu nom bo'ladi */
const APP_CUSTOM = !!APP_NAME_ENV && !['Obyekt Hisob', 'Poydevor', 'Фундамент', 'Stroygram', 'Стройграм'].includes(APP_NAME_ENV);
const APP_NAMES = APP_CUSTOM ? { uz: APP_NAME_ENV, ru: APP_NAME_ENV } : APP_NAMES_DEF;
const APP_NAME = APP_NAMES.uz;
const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const DB_URL = process.env.DATABASE_URL;
if (!process.env.SECRET) console.warn("DIQQAT: SECRET o'zgaruvchisi yo'q. Har qayta ishga tushganda hamma qaytadan kiradi.");
const pool = new Pool({
  connectionString: DB_URL,
  ssl: DB_URL && !DB_URL.includes('railway.internal') && !DB_URL.includes('localhost') ? { rejectUnauthorized: false } : false
});

/* ---------- Tillar: xato xabarlari ---------- */
const LANGS = ['uz', 'ru'];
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
  login:     { uz: "Login 3-40 belgi: faqat lotin yoki faqat kirill harflari, raqam, nuqta yoki pastki chiziq", ru: 'Логин 3-40 символов: только латиница или только кириллица, цифры, точка или нижнее подчёркивание', en: 'Login: 3-40 characters, only Latin or only Cyrillic letters, digits, dot or underscore' },
  badvoice:  { uz: "Ovoz yozuvi yaroqsiz yoki juda uzun", ru: 'Запись повреждена или слишком длинная', en: 'Bad or too long recording' },
  sttkey:    { uz: "Kalit noto'g'ri. Uni kabinetdan qayta nusxalang", ru: 'Неверный ключ. Скопируйте его из кабинета ещё раз', en: 'Wrong key' },
  sttpay:    { uz: "Xizmat hisobida pul yo'q", ru: 'На счёте сервиса нет средств', en: 'No funds' },
  sttnet:    { uz: "Ovoz xizmati javob bermadi. Keyinroq urinib ko'ring", ru: 'Сервис распознавания не ответил. Попробуйте позже', en: 'Speech service did not answer' },
  msgempty:  { uz: 'Xabar yozing', ru: 'Напишите сообщение', en: 'Write a message' },
  objnot:    { uz: 'Boshliq sizni bu obyektga biriktirmagan', ru: 'Руководитель не прикрепил вас к этому объекту', en: 'You are not assigned to this object' },
  regprof:   { uz: 'Kasbingizni yozing', ru: 'Укажите вашу профессию', en: 'Enter your profession' },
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
  reqpart:   { uz: "Obyektning qayeri uchun ekanini yozing", ru: 'Укажите, для какой части объекта', en: 'Enter which part of the site' },
  requse:    { uz: 'Nimaga ishlatilishini yozing', ru: 'Укажите, для чего это нужно', en: 'Enter what it will be used for' },
  regrole:   { uz: 'Prorab, brigadir yoki boshqa kasbni tanlang', ru: 'Выберите: прораб, бригадир или другая профессия', en: 'Choose foreman, crew lead or other' },
  buyer:     { uz: 'Sotib oluvchini tanlang', ru: 'Выберите, кто будет покупать', en: 'Choose who will buy it' },
  buygoods:  { uz: "Olingan narsaning rasmini qo'shing", ru: 'Добавьте фото купленного товара', en: 'Add a photo of the item' },
  buyrcpt:   { uz: "Chek rasmini qo'shing yoki «Chek berilmadi»ni belgilang", ru: 'Добавьте фото чека или отметьте «Чек не выдали»', en: 'Add a receipt photo or tick "No receipt"' },
  parts:     { uz: "Pod-obyektlar ro'yxati noto'g'ri", ru: 'Неверный список подобъектов', en: 'Invalid list of parts' },
  reqdone:   { uz: "Bu zayavka allaqachon ko'rib chiqilgan", ru: 'Эта заявка уже рассмотрена', en: 'This request has already been handled' },
  reqstate:  { uz: "Bu zayavka bo'yicha xarajat kiritib bo'lmaydi: ruxsat berilmagan", ru: 'По этой заявке нельзя внести расход: нет разрешения', en: 'No expense can be added for this request: not approved' },
  badact:    { uz: "Noto'g'ri amal", ru: 'Неверное действие', en: 'Invalid action' },
  buyshop:   { uz: 'Qayerdan olinganini yozing (do\'kon, bozor)', ru: 'Укажите, где куплено (магазин, рынок)', en: 'Enter where it was bought (shop, market)' },
  buyphoto:  { uz: "Rasm qo'shing (chek yoki olingan narsa)", ru: 'Добавьте фото (чек или купленный товар)', en: 'Add a photo (receipt or the item)' },
  buyloc:    { uz: "Joylashuvni qo'shing yoki manzilni yozing", ru: 'Добавьте местоположение или впишите адрес', en: 'Add the location or type the address' },
  badloc:    { uz: "Joylashuv noto'g'ri", ru: 'Неверное местоположение', en: 'Invalid location' },
  tgnolink:  { uz: "Avval Telegramni ulang", ru: 'Сначала подключите Telegram', en: 'Connect Telegram first' },
  tgnobot:   { uz: "Telegram bot hozir ishlamayapti", ru: 'Telegram-бот сейчас не работает', en: 'The Telegram bot is not running right now' },
  tgbad:     { uz: "Telegram ma'lumoti noto'g'ri", ru: 'Неверные данные Telegram', en: 'Invalid Telegram data' },
  crewname:  { uz: 'Ishchi ismini yozing', ru: 'Укажите имя рабочего', en: "Enter the worker's name" },
  crewrate:  { uz: "Kunlik haq noto'g'ri", ru: 'Неверная ставка за день', en: 'Invalid daily rate' },
  crewunits: { uz: "Kun qiymati noto'g'ri", ru: 'Неверное значение дня', en: 'Invalid day value' },
  crewday:   { uz: "Bu ishchi shu kuni boshqa obyektda ham belgilangan. Bir kunda jami 1 dan oshmasin", ru: 'В этот день рабочий уже отмечен на другом объекте. За день не больше 1 в сумме', en: 'This worker is already marked on another site that day. The day total cannot exceed 1' },
  crewdate:  { uz: "Bu sanani o'zgartirib bo'lmaydi", ru: 'Эту дату изменить нельзя', en: 'This date cannot be changed' },
  crewinact: { uz: 'Bu ishchi faol emas', ru: 'Этот рабочий неактивен', en: 'This worker is inactive' },
  crewhas:   { uz: "Ishchining davomat yoki to'lov yozuvlari bor, o'chirib bo'lmaydi. \"Faol emas\" qilib qo'ying", ru: 'У рабочего есть записи табеля или выплат, удалить нельзя. Сделайте его неактивным', en: 'This worker has attendance or payment records and cannot be deleted. Mark them inactive instead' },
  codetaken: { uz: 'Bu kod boshqa firmada ishlatilgan. Boshqa kod yozing', ru: 'Этот код уже используется в другой фирме. Введите другой', en: 'This code is already used by another firm. Enter a different one' },
  firmhas:   { uz: "Bu firmada obyekt, xarajat, ishchi yoki xodimlar bor, o'chirib bo'lmaydi", ru: 'В этой фирме есть объекты, расходы, рабочие или сотрудники, удалить её нельзя', en: 'This firm has sites, expenses, workers or staff and cannot be deleted' },
  firmlast:  { uz: "Oxirgi firmani o'chirib bo'lmaydi", ru: 'Нельзя удалить последнюю фирму', en: 'The last firm cannot be deleted' },
  payamt:    { uz: "To'lov summasi noto'g'ri", ru: 'Неверная сумма выплаты', en: 'Invalid payment amount' },
  objhaspay: { uz: "Bu obyektda ish to'lovlari bor, o'chirib bo'lmaydi", ru: 'На объекте есть оплаты работ, удалить его нельзя', en: 'This site has job payments and cannot be deleted' },
  wptitle:   { uz: 'Qaysi ish uchun ekanini yozing', ru: 'Укажите, за какую работу', en: 'Enter what the job was' },
  wpwho:     { uz: 'Kimga berilganini yozing', ru: 'Укажите, кому выплачено', en: 'Enter who was paid' },
  objhascrew:{ uz: "Bu obyektda ishchilar davomati bor, o'chirib bo'lmaydi", ru: 'На объекте есть записи табеля, удалить его нельзя', en: 'This site has attendance records and cannot be deleted' },
  repbad:    { uz: "Hisobot parametrlari noto'g'ri", ru: 'Неверные параметры отчёта', en: 'Invalid report settings' },
  repnolib:  { uz: "Hisobot moduli o'rnatilmagan. Serverni yangi package.json bilan qayta ishga tushiring", ru: 'Модуль отчётов не установлен. Перезапустите сервер с новым package.json', en: 'The report module is not installed. Restart the server with the new package.json' },
  dlbad:     { uz: 'Havola eskirgan. Hisobotni qaytadan so\'rang', ru: 'Ссылка устарела. Запросите отчёт заново', en: 'This link has expired. Request the report again' }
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
const DUMMY = hashPass(crypto.randomBytes(8).toString('hex')), TOK_MS = 30 * 864e5;
const tokId = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const mac = body => crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
function sign(uid) {
  const body = Buffer.from(JSON.stringify({ uid, exp: Date.now() + TOK_MS })).toString('base64url');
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
const ROLES = ['boss', 'foreman', 'worker', 'supply'];
/* Login: faqat lotin yoki faqat kirill harflari (aralash emas, chunki lotin "a" bilan kirill "а" bir xil ko'rinib adashtiradi), raqam, nuqta, chiziq */
const LOGIN_RE = /^[\p{Script=Latin}\p{Script=Cyrillic}0-9._-]{3,40}$/u;
const normLogin = v => String(v == null ? '' : v).trim().normalize('NFKC').toLowerCase().slice(0, 40);
const loginOk = l => LOGIN_RE.test(l) && !(/\p{Script=Latin}/u.test(l) && /\p{Script=Cyrillic}/u.test(l));
let BOT_USER = '';
const pub = u => ({ id: u.id, login: u.login, full_name: u.full_name, position: u.position, profession: u.profession || '', role: u.role, active: u.active, tg: !!u.tg_id });
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => { console.error(e); fail(req, res, 500, 'server'); });
const need = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : fail(req, res, 403, 'forbidden');
/* Faqat boshliq hamma narsani ko'radi. Prorab va brigadir faqat zayavka yuboradi va o'zlariga topshirilgan xaridni bajaradi */
const isMgr = u => u.role === 'boss';
/* Rasm maydoni: undefined = yuborilmagan, null = olib tashlash, matn = yangi rasm, false = noto'g'ri */
const readPhoto = v => v === undefined ? undefined : v === null ? null : (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v) && v.length < 2.5e6) ? v : false;
/* Pod-obyektlar: har biri yangi qatordan yoki vergul bilan yoziladi */
function cleanParts(v) {
  const arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[\n,;]+/);
  const out = [], seen = new Set();
  for (const x of arr) { const p = str(x, 60), k = p.toLowerCase(); if (p && !seen.has(k)) { seen.add(k); out.push(p); } if (out.length >= 40) break; }
  return out;
}
const mapUnion = (defs, used) => {
  const out = defs.slice(), seen = new Set(defs.map(x => x.toLowerCase()));
  used.forEach(p => { const k = p.toLowerCase(); if (!seen.has(k) && out.length < 60) { seen.add(k); out.push(p); } });
  return out;
};
const getSetting = async k => { const r = await pool.query('SELECT value FROM settings WHERE key=$1', [k]); return r.rows[0] ? r.rows[0].value : ''; };
const setSetting = (k, v) => pool.query('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, v]);

/* ---------- Ishchilar, davomat va oylik: yordamchilar ---------- */
const isoDay = d => d.toISOString().slice(0, 10);
const todayUTC = () => isoDay(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); };
const validDate = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !isNaN(d.getTime()) && isoDay(d) === s; };
const validMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const nextMonth = m => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); };
const daysInMonth = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
const num = n => Number(n) || 0;
const rnd = n => Math.round(num(n));
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

/* Bir oylik hisob: har bir ishchi uchun kunlar, hisoblangan haq, to'langan va qoldiq. Pul ma'lumotlari faqat boshliqqa */
async function crewStatement(month, boss, fid) {
  const ms = month + '-01', me = nextMonth(month) + '-01';
  const q = (s, p) => pool.query(s, p).then(r => r.rows);
  const ws = await q('SELECT id,name,trade,phone,rate,active FROM crew WHERE firm_id=$1 ORDER BY name', [fid]);
  const att = await q("SELECT a.id,a.worker_id,a.object_id,to_char(a.date,'YYYY-MM-DD') AS date,a.units,a.rate FROM crew_att a JOIN crew c ON c.id=a.worker_id WHERE c.firm_id=$3 AND a.date >= $1 AND a.date < $2 ORDER BY a.date, a.id", [ms, me, fid]);
  const pays = boss ? await q("SELECT p.id,p.worker_id,to_char(p.date,'YYYY-MM-DD') AS date,p.amount,p.kind,p.note FROM crew_pay p JOIN crew c ON c.id=p.worker_id WHERE c.firm_id=$3 AND p.date >= $1 AND p.date < $2 ORDER BY p.date, p.id", [ms, me, fid]) : [];
  const bAtt = boss ? await q('SELECT a.worker_id, a.rate, SUM(a.units) AS u FROM crew_att a JOIN crew c ON c.id=a.worker_id WHERE c.firm_id=$2 AND a.date < $1 GROUP BY a.worker_id, a.rate', [ms, fid]) : [];
  const bPay = boss ? await q('SELECT p.worker_id, SUM(p.amount) AS s FROM crew_pay p JOIN crew c ON c.id=p.worker_id WHERE c.firm_id=$2 AND p.date < $1 GROUP BY p.worker_id', [ms, fid]) : [];
  const workers = ws.map(w => {
    const mine = att.filter(a => sameId(a.worker_id, w.id)), byObj = {};
    mine.forEach(x => {
      const k = x.object_id == null ? 'none' : String(x.object_id);
      const o = byObj[k] || (byObj[k] = { object_id: x.object_id == null ? null : Number(x.object_id), days: 0, accrued: 0 });
      o.days += num(x.units); o.accrued += num(x.units) * num(x.rate);
    });
    const r = { id: Number(w.id), name: w.name, trade: w.trade || '', phone: w.phone || '', active: !!w.active,
      days: mine.reduce((a, x) => a + num(x.units), 0),
      objs: Object.keys(byObj).map(k => boss ? { object_id: byObj[k].object_id, days: byObj[k].days, accrued: rnd(byObj[k].accrued) } : { object_id: byObj[k].object_id, days: byObj[k].days }) };
    if (boss) {
      r.rate = num(w.rate);
      r.accrued = rnd(mine.reduce((a, x) => a + num(x.units) * num(x.rate), 0));
      r.paid = rnd(pays.filter(p => sameId(p.worker_id, w.id)).reduce((a, p) => a + num(p.amount), 0));
      const prevAcc = bAtt.filter(x => sameId(x.worker_id, w.id)).reduce((a, x) => a + num(x.u) * num(x.rate), 0);
      const prevPaid = bPay.filter(x => sameId(x.worker_id, w.id)).reduce((a, x) => a + num(x.s), 0);
      r.prev = rnd(prevAcc) - rnd(prevPaid);
      r.due = r.prev + r.accrued - r.paid;
    }
    return r;
  });
  return {
    month, workers,
    att: att.map(a => ({ id: Number(a.id), worker_id: Number(a.worker_id), object_id: a.object_id == null ? null : Number(a.object_id), date: a.date, units: num(a.units) })),
    pays: pays.map(p => ({ id: Number(p.id), worker_id: Number(p.worker_id), date: p.date, amount: num(p.amount), kind: p.kind, note: p.note || '' }))
  };
}

/* ---------- Hisobotlar: matnlar (uz / ru / en) ---------- */
const RL = {
  uz: {
    objRep: 'Obyekt hisoboti', payRep: 'Ishchilar oylik hisobi', period: 'Davr', made: 'Tuzilgan sana', object: 'Obyekt',
    summary: 'Xulosa', exps: 'Xarajatlar', works: 'Bajarilgan ishlar', crew: 'Ishchilar', date: 'Sana', name: 'Nomi', qty: 'Miqdor',
    shop: 'Qayerdan olingan', by: 'Kiritgan', sum: "Summa, so'm", work: 'Ish', pct: 'Bajarildi', note: 'Izoh',
    wp: "Ish to'lovlari", who: 'Kimga', wpTotal: "Ish to'lovlari jami", expTotal: 'Xarajatlar jami', crewTotal: 'Ishchi haqi (hisoblangan)', objTotal: "Shu obyekt bo'yicha jami", progress: 'Umumiy bajarilish',
    worker: 'Ishchi', trade: 'Kasbi', days: 'Kun', accrued: 'Hisoblandi', rate: 'Kunlik haq', paid: "To'landi", prev: 'Oldingi qoldiq',
    due: "To'lash kerak", total: 'Jami', att: 'Davomat', byObj: "Obyektlar bo'yicha kunlar", pays: "To'lovlar", kind: 'Turi',
    advance: 'Avans', salary: 'Oylik', none: "Ma'lumot yo'q", page: 'bet', daysTotal: 'Jami kun', months: ['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentabr','Oktabr','Noyabr','Dekabr']
  },
  ru: {
    objRep: 'Отчёт по объекту', payRep: 'Расчёт зарплаты рабочих', period: 'Период', made: 'Дата составления', object: 'Объект',
    summary: 'Итоги', exps: 'Расходы', works: 'Выполненные работы', crew: 'Рабочие', date: 'Дата', name: 'Название', qty: 'Количество',
    shop: 'Где куплено', by: 'Внёс', sum: 'Сумма, сум', work: 'Работа', pct: 'Выполнено', note: 'Примечание',
    wp: 'Оплата работ', who: 'Кому', wpTotal: 'Оплата работ, итого', expTotal: 'Всего расходов', crewTotal: 'Оплата рабочих (начислено)', objTotal: 'Итого по этому объекту', progress: 'Общее выполнение',
    worker: 'Рабочий', trade: 'Специальность', days: 'Дней', accrued: 'Начислено', rate: 'Ставка за день', paid: 'Выплачено', prev: 'Остаток с прошлых месяцев',
    due: 'К выплате', total: 'Итого', att: 'Табель', byObj: 'Дни по объектам', pays: 'Выплаты', kind: 'Вид',
    advance: 'Аванс', salary: 'Зарплата', none: 'Нет данных', page: 'стр.', daysTotal: 'Всего дней', months: ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
  },
  en: {
    objRep: 'Site report', payRep: 'Workers payroll', period: 'Period', made: 'Created on', object: 'Site',
    summary: 'Summary', exps: 'Expenses', works: 'Completed work', crew: 'Workers', date: 'Date', name: 'Item', qty: 'Quantity',
    shop: 'Bought at', by: 'Entered by', sum: 'Amount, UZS', work: 'Job', pct: 'Done', note: 'Note',
    wp: 'Job payments', who: 'Paid to', wpTotal: 'Job payments total', expTotal: 'Total expenses', crewTotal: 'Labor cost (accrued)', objTotal: 'Total for this site', progress: 'Overall progress',
    worker: 'Worker', trade: 'Trade', days: 'Days', accrued: 'Accrued', rate: 'Daily rate', paid: 'Paid', prev: 'Balance carried over',
    due: 'To pay', total: 'Total', att: 'Attendance', byObj: 'Days by site', pays: 'Payments', kind: 'Type',
    advance: 'Advance', salary: 'Salary', none: 'No data', page: 'p.', daysTotal: 'Total days', months: ['January','February','March','April','May','June','July','August','September','October','November','December']
  }
};
const fmtD = s => s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '';
const fmtN = n => String(rnd(n)).replace(/-/g, '\u2212').replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
const fmtU = n => { n = num(n); return n === Math.floor(n) ? String(n) : n.toFixed(1); };
const monthTitle = (m, L) => L.months[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);

/* ---------- Hisobotlar: ma'lumotlarni yig'ish ---------- */
async function repObjectData(p, L, fid) {
  const q = (s, a) => pool.query(s, a).then(r => r.rows);
  const ob = (await q('SELECT id,name,note FROM objects WHERE id=$1 AND firm_id=$2', [p.object_id, fid]))[0];
  if (!ob) return null;
  const works = await q('SELECT name,note,pct,part FROM works WHERE object_id=$1 ORDER BY id', [ob.id]);
  const exps = (await q("SELECT e.name, e.qty, e.sum, to_char(e.date,'YYYY-MM-DD') AS date, e.shop, u.full_name AS by FROM expenses e LEFT JOIN users u ON u.id=e.user_id WHERE e.object_id=$1 AND e.date >= $2 AND e.date <= $3 ORDER BY e.date, e.id", [ob.id, p.from, p.to]))
    .map(e => ({ date: e.date, name: e.name, qty: e.qty || '', shop: e.shop || '', by: e.by || '', sum: num(e.sum) }));
  const ca = await q('SELECT worker_id, rate, SUM(units) AS u FROM crew_att WHERE object_id=$1 AND date >= $2 AND date <= $3 GROUP BY worker_id, rate', [ob.id, p.from, p.to]);
  const cw = await q('SELECT id,name,trade FROM crew WHERE firm_id=$1', [fid]);
  const byW = {};
  ca.forEach(r => { const o = byW[r.worker_id] || (byW[r.worker_id] = { days: 0, sum: 0 }); o.days += num(r.u); o.sum += num(r.u) * num(r.rate); });
  const crew = Object.keys(byW).map(id => { const w = cw.find(x => String(x.id) === id) || {}; return { name: w.name || '?', trade: w.trade || '', days: byW[id].days, sum: rnd(byW[id].sum) }; })
    .sort((a, b) => a.name.localeCompare(b.name));
  const wps = (await q("SELECT title, who, amount, to_char(date,'YYYY-MM-DD') AS date, note FROM work_pay WHERE object_id=$1 AND date >= $2 AND date <= $3 ORDER BY date, id", [ob.id, p.from, p.to]))
    .map(x => ({ date: x.date, title: x.title, who: x.who, note: x.note || '', sum: num(x.amount) }));
  const pct = works.length ? Math.round(works.reduce((a, w) => a + num(w.pct), 0) / works.length) : 0;
  const expTotal = exps.reduce((a, e) => a + e.sum, 0), crewTotal = crew.reduce((a, c) => a + c.sum, 0), wpTotal = wps.reduce((a, x) => a + x.sum, 0);
  return { kind: 'object', title: L.objRep, sub: ob.name + '  |  ' + L.period + ': ' + fmtD(p.from) + ' \u2013 ' + fmtD(p.to),
    object: ob, from: p.from, to: p.to, works: works.map(w => ({ name: w.name + (w.part ? ' (' + w.part + ')' : ''), pct: num(w.pct), note: w.note || '' })), pct, exps, expTotal, crew, crewTotal, wps, wpTotal,
    crewDays: crew.reduce((a, c) => a + c.days, 0), file: 'hisobot-obyekt-' + p.from + '_' + p.to };
}
async function repPayrollData(month, L, fid) {
  const st = await crewStatement(month, true, fid);
  const objs = await pool.query('SELECT id,name FROM objects WHERE firm_id=$1 ORDER BY id', [fid]).then(r => r.rows);
  const nd = daysInMonth(month);
  const used = st.workers.filter(w => w.days > 0 || w.paid > 0 || w.prev !== 0 || w.accrued > 0);
  const grid = used.map(w => { const g = new Array(nd).fill(0); st.att.filter(a => a.worker_id === w.id).forEach(a => { g[Number(a.date.slice(8, 10)) - 1] += a.units; }); return g; });
  const objIds = []; used.forEach(w => w.objs.forEach(o => { if (!objIds.some(x => x === o.object_id)) objIds.push(o.object_id); }));
  const objCols = objIds.map(id => ({ id, name: id == null ? '-' : ((objs.find(o => sameId(o.id, id)) || {}).name || '-') }));
  const pays = st.pays.map(p => ({ date: p.date, worker: (st.workers.find(w => w.id === p.worker_id) || {}).name || '?', kind: p.kind, amount: p.amount, note: p.note }));
  return { kind: 'payroll', title: L.payRep, sub: monthTitle(month, L), month, nd, workers: used, grid, objCols, pays,
    tot: { days: used.reduce((a, w) => a + w.days, 0), accrued: used.reduce((a, w) => a + w.accrued, 0), paid: used.reduce((a, w) => a + w.paid, 0), prev: used.reduce((a, w) => a + w.prev, 0), due: used.reduce((a, w) => a + w.due, 0) },
    file: 'oylik-' + month };
}

/* ---------- Hisobotlar: Excel ---------- */
async function buildXlsx(d, L, firm) {
  const wb = new ExcelJS.Workbook(); wb.creator = firm; wb.created = new Date();
  const GREY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } };
  const sheet = (name, cols, rows, totals) => {
    const ws = wb.addWorksheet(name.slice(0, 31));
    ws.getCell('A1').value = firm; ws.getCell('A1').font = { bold: true, size: 14 };
    ws.getCell('A2').value = d.title; ws.getCell('A2').font = { bold: true, size: 12 };
    ws.getCell('A3').value = d.sub + '   |   ' + L.made + ': ' + fmtD(todayUTC()); ws.getCell('A3').font = { color: { argb: 'FF666666' } };
    const h = ws.getRow(5); h.values = cols.map(c => c.h); h.height = 30;
    h.eachCell(c => { c.font = { bold: true }; c.fill = GREY; c.border = { bottom: { style: 'thin' } }; c.alignment = { vertical: 'middle', wrapText: true, horizontal: 'left' }; });
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.w; });
    rows.forEach(r => ws.addRow(r));
    if (totals) { const t = ws.addRow(totals); t.eachCell(c => { c.font = { bold: true }; c.border = { top: { style: 'thin' } }; }); }
    cols.forEach((c, i) => { if (c.fmt) { for (let r = 6; r <= ws.rowCount; r++) ws.getCell(r, i + 1).numFmt = c.fmt; } if (c.right) { for (let r = 5; r <= ws.rowCount; r++) ws.getCell(r, i + 1).alignment = { horizontal: 'right', vertical: 'middle', wrapText: r === 5 }; } });
    ws.views = [{ state: 'frozen', ySplit: 5 }];
    return ws;
  };
  const M = '#,##0';
  if (d.kind === 'object') {
    const ws = sheet(L.summary, [{ h: '', w: 34 }, { h: '', w: 26, right: true }], [
      [L.object, d.object.name], [L.period, fmtD(d.from) + ' \u2013 ' + fmtD(d.to)], [L.progress, d.pct + '%']]);
    [[L.expTotal, d.expTotal], [L.crewTotal, d.crewTotal], [L.wpTotal, d.wpTotal], [L.objTotal, d.expTotal + d.crewTotal + d.wpTotal]].forEach((r, i) => {
      const row = ws.addRow(r); row.getCell(2).numFmt = M; row.getCell(2).alignment = { horizontal: 'right' }; if (i === 3) row.eachCell(c => { c.font = { bold: true }; c.border = { top: { style: 'thin' } }; });
    });
    ws.getRow(5).hidden = true;
    sheet(L.exps, [{ h: L.date, w: 12 }, { h: L.name, w: 34 }, { h: L.qty, w: 14 }, { h: L.shop, w: 26 }, { h: L.by, w: 22 }, { h: L.sum, w: 16, fmt: M, right: true }],
      d.exps.map(e => [fmtD(e.date), e.name, e.qty, e.shop, e.by, e.sum]), ['', L.total, '', '', '', d.expTotal]);
    sheet(L.works, [{ h: L.work, w: 36 }, { h: L.pct, w: 12, right: true }, { h: L.note, w: 44 }], d.works.map(w => [w.name, w.pct + '%', w.note]));
    sheet(L.crew, [{ h: L.worker, w: 30 }, { h: L.trade, w: 22 }, { h: L.days, w: 10, right: true }, { h: L.accrued, w: 18, fmt: M, right: true }],
      d.crew.map(c => [c.name, c.trade, c.days, c.sum]), [L.total, '', d.crewDays, d.crewTotal]);
    sheet(L.wp, [{ h: L.date, w: 12 }, { h: L.work, w: 32 }, { h: L.who, w: 26 }, { h: L.note, w: 30 }, { h: L.sum, w: 16, fmt: M, right: true }],
      d.wps.map(x => [fmtD(x.date), x.title, x.who, x.note, x.sum]), ['', L.total, '', '', d.wpTotal]);
  } else {
    sheet(L.payRep, [{ h: L.worker, w: 28 }, { h: L.trade, w: 20 }, { h: L.rate, w: 14, fmt: M, right: true }, { h: L.days, w: 9, right: true }, { h: L.accrued, w: 15, fmt: M, right: true },
      { h: L.prev, w: 16, fmt: M, right: true }, { h: L.paid, w: 15, fmt: M, right: true }, { h: L.due, w: 16, fmt: M, right: true }],
      d.workers.map(w => [w.name, w.trade, w.rate, w.days, w.accrued, w.prev, w.paid, w.due]), [L.total, '', '', d.tot.days, d.tot.accrued, d.tot.prev, d.tot.paid, d.tot.due]);
    const gc = [{ h: L.worker, w: 28 }]; for (let i = 1; i <= d.nd; i++) gc.push({ h: String(i), w: 4.5, right: true }); gc.push({ h: L.daysTotal, w: 10, right: true });
    sheet(L.att, gc, d.workers.map((w, i) => [w.name].concat(d.grid[i].map(u => u || ''), [w.days])));
    const oc = [{ h: L.worker, w: 28 }].concat(d.objCols.map(o => ({ h: o.name, w: 18, right: true }))).concat([{ h: L.daysTotal, w: 10, right: true }]);
    sheet(L.byObj, oc, d.workers.map(w => [w.name].concat(d.objCols.map(o => { const x = w.objs.find(z => sameId(z.object_id, o.id) || (z.object_id == null && o.id == null)); return x ? x.days : ''; }), [w.days])));
    sheet(L.pays, [{ h: L.date, w: 12 }, { h: L.worker, w: 28 }, { h: L.kind, w: 12 }, { h: L.sum, w: 16, fmt: M, right: true }, { h: L.note, w: 36 }],
      d.pays.map(p => [fmtD(p.date), p.worker, L[p.kind] || p.kind, p.amount, p.note]), [L.total, '', '', d.pays.reduce((a, p) => a + p.amount, 0), '']);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------- Hisobotlar: PDF ---------- */
function buildPdf(d, L, firm) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDoc({ size: 'A4', margin: 36, bufferPages: true, info: { Title: d.title, Author: firm } });
    let layout = 'portrait'; const newPage = () => doc.addPage({ size: 'A4', layout, margin: 36 });
    const chunks = []; doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.registerFont('R', FONT_R); doc.registerFont('B', FONT_B);
    const ink = '#111111', mute = '#666666', line = '#d4d4d8', zebra = '#f6f6f7', head = '#ececee';
    const left = () => doc.page.margins.left, width = () => doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const limit = () => doc.page.height - doc.page.margins.bottom - 24;
    const title = () => {
      doc.font('B').fontSize(16).fillColor(ink).text(firm, left(), doc.page.margins.top, { width: width() });
      doc.font('B').fontSize(12).text(d.title, { width: width() });
      doc.font('R').fontSize(9.5).fillColor(mute).text(d.sub + '   |   ' + L.made + ': ' + fmtD(todayUTC()), { width: width() });
      doc.moveDown(0.6); doc.fillColor(ink);
    };
    const h2 = (txt) => { if (doc.y + 60 > limit()) newPage(); doc.moveDown(0.5); doc.font('B').fontSize(11.5).fillColor(ink).text(txt, left(), doc.y, { width: width() }); doc.moveDown(0.3); };
    const kv = (k, v, bold) => {
      const y = doc.y; doc.font(bold ? 'B' : 'R').fontSize(10).fillColor(ink).text(k, left(), y, { width: width() * 0.6 });
      doc.font('B').text(v, left() + width() * 0.6, y, { width: width() * 0.4, align: 'right' }); doc.y = Math.max(doc.y, y + 15);
    };
    /* cols: [{h, w, a}], rows: massiv massivlar, totals: oxirgi qator (qalin) */
    const table = (cols, rows, totals, fs) => {
      fs = fs || 8.5; const pad = 4, W = width(), tw = cols.reduce((a, c) => a + c.w, 0), ws = cols.map(c => c.w / tw * W);
      const cell = (txt, i, y, h, bold) => doc.font(bold ? 'B' : 'R').fontSize(fs).fillColor(ink).text(String(txt == null ? '' : txt), left() + ws.slice(0, i).reduce((a, b) => a + b, 0) + pad, y + 3, { width: ws[i] - pad * 2, align: cols[i].a || 'left', height: h - 4 });
      const hgt = (r, bold) => Math.max(14, Math.max.apply(null, r.map((t, i) => { doc.font(bold ? 'B' : 'R').fontSize(fs); return doc.heightOfString(String(t == null ? '' : t), { width: ws[i] - pad * 2 }) + 6; })));
      const header = () => { const h = hgt(cols.map(c => c.h), true), y = doc.y; doc.rect(left(), y, W, h).fill(head); cols.forEach((c, i) => cell(c.h, i, y, h, true)); doc.y = y + h; };
      if (doc.y + 40 > limit()) newPage();
      header();
      const all = rows.map(r => ({ r, b: false })).concat(totals ? [{ r: totals, b: true }] : []);
      all.forEach((x, n) => {
        const h = hgt(x.r, x.b); if (doc.y + h > limit()) { newPage(); header(); }
        const y = doc.y; if (!x.b && n % 2 === 1) doc.rect(left(), y, W, h).fill(zebra);
        if (x.b) doc.moveTo(left(), y).lineTo(left() + W, y).lineWidth(0.8).strokeColor(ink).stroke();
        x.r.forEach((t, i) => cell(t, i, y, h, x.b)); doc.y = y + h;
        if (!x.b) doc.moveTo(left(), y + h).lineTo(left() + W, y + h).lineWidth(0.3).strokeColor(line).stroke();
      });
      if (!all.length) doc.font('R').fontSize(10).fillColor(mute).text(L.none, left(), doc.y + 4);
      doc.fillColor(ink); doc.moveDown(0.4);
    };
    title();
    if (d.kind === 'object') {
      h2(L.summary);
      kv(L.object, d.object.name); kv(L.period, fmtD(d.from) + ' \u2013 ' + fmtD(d.to)); kv(L.progress, d.pct + '%');
      kv(L.expTotal, fmtN(d.expTotal)); kv(L.crewTotal, fmtN(d.crewTotal)); kv(L.wpTotal, fmtN(d.wpTotal)); kv(L.objTotal, fmtN(d.expTotal + d.crewTotal + d.wpTotal), true);
      h2(L.works);
      table([{ h: L.work, w: 4 }, { h: L.pct, w: 1.3, a: 'right' }, { h: L.note, w: 4 }], d.works.map(w => [w.name, w.pct + '%', w.note]));
      h2(L.exps + ' (' + d.exps.length + ')');
      table([{ h: L.date, w: 2 }, { h: L.name, w: 3.8 }, { h: L.qty, w: 1.8 }, { h: L.shop, w: 2.8 }, { h: L.by, w: 2.3 }, { h: L.sum, w: 2.4, a: 'right' }],
        d.exps.map(e => [fmtD(e.date), e.name, e.qty, e.shop, e.by, fmtN(e.sum)]), d.exps.length ? ['', L.total, '', '', '', fmtN(d.expTotal)] : null);
      h2(L.crew);
      table([{ h: L.worker, w: 4 }, { h: L.trade, w: 3 }, { h: L.days, w: 1.2, a: 'right' }, { h: L.accrued, w: 2.4, a: 'right' }],
        d.crew.map(c => [c.name, c.trade, fmtU(c.days), fmtN(c.sum)]), d.crew.length ? [L.total, '', fmtU(d.crewDays), fmtN(d.crewTotal)] : null);
      h2(L.wp + ' (' + d.wps.length + ')');
      table([{ h: L.date, w: 2 }, { h: L.work, w: 3.4 }, { h: L.who, w: 3 }, { h: L.note, w: 2.8 }, { h: L.sum, w: 2.4, a: 'right' }],
        d.wps.map(x => [fmtD(x.date), x.title, x.who, x.note, fmtN(x.sum)]), d.wps.length ? ['', L.total, '', '', fmtN(d.wpTotal)] : null);
    } else {
      h2(L.payRep);
      table([{ h: L.worker, w: 3.6 }, { h: L.rate, w: 1.7, a: 'right' }, { h: L.days, w: 1, a: 'right' }, { h: L.accrued, w: 2, a: 'right' }, { h: L.prev, w: 2, a: 'right' }, { h: L.paid, w: 2, a: 'right' }, { h: L.due, w: 2.1, a: 'right' }],
        d.workers.map(w => [w.name + (w.trade ? ' (' + w.trade + ')' : ''), fmtN(w.rate), fmtU(w.days), fmtN(w.accrued), fmtN(w.prev), fmtN(w.paid), fmtN(w.due)]),
        d.workers.length ? [L.total, '', fmtU(d.tot.days), fmtN(d.tot.accrued), fmtN(d.tot.prev), fmtN(d.tot.paid), fmtN(d.tot.due)] : null, 8);
      h2(L.byObj);
      if (d.objCols.length) table([{ h: L.worker, w: 3.6 }].concat(d.objCols.map(o => ({ h: o.name, w: 2, a: 'right' }))).concat([{ h: L.daysTotal, w: 1.4, a: 'right' }]),
        d.workers.map(w => [w.name].concat(d.objCols.map(o => { const x = w.objs.find(z => sameId(z.object_id, o.id) || (z.object_id == null && o.id == null)); return x ? fmtU(x.days) : ''; }), [fmtU(w.days)])), null, 8);
      else table([{ h: L.worker, w: 1 }], []);
      h2(L.pays);
      table([{ h: L.date, w: 2 }, { h: L.worker, w: 3.4 }, { h: L.kind, w: 1.6 }, { h: L.sum, w: 2.4, a: 'right' }, { h: L.note, w: 2.8 }],
        d.pays.map(p => [fmtD(p.date), p.worker, L[p.kind] || p.kind, fmtN(p.amount), p.note]), d.pays.length ? [L.total, '', '', fmtN(d.pays.reduce((a, p) => a + p.amount, 0)), ''] : null);
      /* Davomat jadvali: alohida yotiq sahifada */
      layout = 'landscape'; newPage();
      doc.font('B').fontSize(13).fillColor(ink).text(L.att + ': ' + d.sub, left(), doc.page.margins.top, { width: width() }); doc.moveDown(0.5);
      const gc = [{ h: L.worker, w: 5 }]; for (let i = 1; i <= d.nd; i++) gc.push({ h: String(i), w: 0.9, a: 'center' }); gc.push({ h: L.daysTotal, w: 1.6, a: 'right' });
      table(gc, d.workers.map((w, i) => [w.name].concat(d.grid[i].map(u => u === 0 ? '' : (u === 1 ? '1' : '\u00BD')), [fmtU(w.days)])), null, 7);
    }
    /* Bet raqamlari */
    const rg = doc.bufferedPageRange();
    for (let i = rg.start; i < rg.start + rg.count; i++) {
      doc.switchToPage(i); const m = doc.page.margins.bottom; doc.page.margins.bottom = 0;
      doc.font('R').fontSize(8).fillColor(mute).text(firm + '   \u2022   ' + L.page + ' ' + (i + 1) + '/' + rg.count, doc.page.margins.left, doc.page.height - 26, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right, align: 'center', lineBreak: false });
      doc.page.margins.bottom = m;
    }
    doc.end();
  });
}

/* Yuklab olish havolasi: imzolangan, 10 daqiqa amal qiladi (brauzer yoki Telegram uni to'g'ridan-to'g'ri ocha oladi) */
const macDl = body => crypto.createHmac('sha256', SECRET).update('dl.' + body).digest('base64url');
function signDl(o) { const body = Buffer.from(JSON.stringify(o)).toString('base64url'); return body + '.' + macDl(body); }
function verifyDl(t) {
  try {
    const [body, sig] = String(t || '').split('.'); if (!body || !sig) return null;
    const ok = macDl(body); if (sig.length !== ok.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(ok))) return null;
    const o = JSON.parse(Buffer.from(body, 'base64url').toString()); return o.e > Date.now() ? o : null;
  } catch (e) { return null; }
}

const tries = new Map();
/* Haqiqiy manzil: nginx uni ro'yxat OXIRIGA qo'shadi. Boshidagilarni so'rov yuborgan odam o'zi yozishi mumkin, ularga ishonilmaydi */
const clientIp = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',').pop().trim() || 'x';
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
  const tk = h.startsWith('Bearer ') ? h.slice(7) : '', o = verify(tk);
  if (!o) return fail(req, res, 401, 'relogin');
  const r = await pool.query('SELECT * FROM users WHERE id=$1 AND active', [o.uid]);
  if (!r.rows[0]) return fail(req, res, 401, 'relogin');
  /* Parol almashgach eski kirishlar yopiladi. Faqat parolni almashtirgan qurilma ichkarida qoladi */
  if (o.exp - TOK_MS < Number(r.rows[0].tok_from) && tokId(tk) !== r.rows[0].tok_keep) return fail(req, res, 401, 'relogin');
  req.user = r.rows[0]; req.tk = tk;
  /* Boshliq barcha firmalarni ko'radi: qaysi biri ochiq ekani X-Firm sarlavhasida keladi. Prorab va xodim faqat o'z firmasida */
  let f = null;
  if (req.user.role === 'boss') {
    const want = Number(req.headers['x-firm']) || 0;
    if (want) f = (await pool.query('SELECT id,name,reg_code FROM firms WHERE id=$1', [want])).rows[0];
    if (!f) f = (await pool.query('SELECT id,name,reg_code FROM firms ORDER BY id LIMIT 1')).rows[0];
  } else if (req.user.firm_id) {
    f = (await pool.query('SELECT id,name,reg_code FROM firms WHERE id=$1', [req.user.firm_id])).rows[0];
  }
  if (!f) return fail(req, res, 403, 'forbidden');
  req.firm = f; req.fid = f.id; next();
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
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS profession TEXT DEFAULT ''");
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_id BIGINT');
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS tok_from BIGINT NOT NULL DEFAULT 0');
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS tok_keep TEXT NOT NULL DEFAULT ''");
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
  await pool.query(`
    CREATE TABLE IF NOT EXISTS crew(
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, trade TEXT DEFAULT '', phone TEXT DEFAULT '',
      rate BIGINT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE IF NOT EXISTS crew_att(
      id SERIAL PRIMARY KEY, worker_id INT NOT NULL REFERENCES crew(id) ON DELETE CASCADE,
      object_id INT REFERENCES objects(id) ON DELETE SET NULL, date DATE NOT NULL,
      units DOUBLE PRECISION NOT NULL, rate BIGINT NOT NULL DEFAULT 0,
      by_user INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE IF NOT EXISTS crew_pay(
      id SERIAL PRIMARY KEY, worker_id INT NOT NULL REFERENCES crew(id) ON DELETE CASCADE,
      date DATE NOT NULL, amount BIGINT NOT NULL, kind TEXT NOT NULL DEFAULT 'advance', note TEXT DEFAULT '',
      by_user INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT now());
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS crew_att_date_idx ON crew_att(date)').catch(() => {});
  await pool.query(`
    CREATE TABLE IF NOT EXISTS firms(
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, reg_code TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ DEFAULT now());
  `);
  for (const t of ['users', 'objects', 'expenses', 'works', 'crew']) await pool.query('ALTER TABLE ' + t + ' ADD COLUMN IF NOT EXISTS firm_id INT REFERENCES firms(id)');
  /* Ish to'lovlari: obyekt ichida, qaysi ish uchun kimga qancha pul berilgani */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS work_pay(
      id SERIAL PRIMARY KEY, object_id INT NOT NULL REFERENCES objects(id), work_id INT REFERENCES works(id) ON DELETE SET NULL,
      firm_id INT REFERENCES firms(id), title TEXT NOT NULL, who TEXT NOT NULL, amount BIGINT NOT NULL, date DATE NOT NULL, note TEXT DEFAULT '',
      by_user INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT now());
  `);
  /* Har bir zayavkaning o'z chati */
  await pool.query('CREATE TABLE IF NOT EXISTS req_msgs(id SERIAL PRIMARY KEY, request_id INT NOT NULL REFERENCES requests(id) ON DELETE CASCADE, user_id INT REFERENCES users(id) ON DELETE SET NULL, text TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())');
  await pool.query('CREATE INDEX IF NOT EXISTS req_msgs_idx ON req_msgs(request_id, id)');
  /* Prorab/brigadir qaysi obyektlarda ishlashini boshliq biriktiradi */
  await pool.query('CREATE TABLE IF NOT EXISTS user_objects(user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, object_id INT NOT NULL REFERENCES objects(id) ON DELETE CASCADE, PRIMARY KEY(user_id, object_id))');
  await pool.query('CREATE INDEX IF NOT EXISTS work_pay_obj_idx ON work_pay(object_id)').catch(() => {});
  await pool.query('CREATE INDEX IF NOT EXISTS work_pay_firm_idx ON work_pay(firm_id)').catch(() => {});
  /* Pod-obyekt (obyektning qayeri), obyekt joylashuvi, xaridor, chek va tovar rasmi alohida */
  for (const s of [
    'ALTER TABLE objects ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION',
    'ALTER TABLE objects ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION',
    "ALTER TABLE objects ADD COLUMN IF NOT EXISTS address TEXT DEFAULT ''",
    "ALTER TABLE objects ADD COLUMN IF NOT EXISTS parts TEXT DEFAULT ''",
    "ALTER TABLE works ADD COLUMN IF NOT EXISTS part TEXT DEFAULT ''",
    "ALTER TABLE requests ADD COLUMN IF NOT EXISTS part TEXT DEFAULT ''",
    "ALTER TABLE requests ADD COLUMN IF NOT EXISTS buy_from TEXT DEFAULT ''",
    'ALTER TABLE requests ADD COLUMN IF NOT EXISTS buyer_id INT REFERENCES users(id) ON DELETE SET NULL',
    "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS part TEXT DEFAULT ''",
    'ALTER TABLE expenses ADD COLUMN IF NOT EXISTS receipt TEXT',
    'ALTER TABLE requests ADD COLUMN IF NOT EXISTS voice TEXT',
    'CREATE TABLE IF NOT EXISTS app_settings(k TEXT PRIMARY KEY, v TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS user_places(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, object_id INT NOT NULL REFERENCES objects(id) ON DELETE CASCADE, part TEXT NOT NULL)',
    'ALTER TABLE expenses ADD COLUMN IF NOT EXISTS no_receipt BOOLEAN NOT NULL DEFAULT FALSE'
  ]) await pool.query(s);
  /* Eski tartibda ruxsat berilgan zayavkani yuboruvchining o'zi sotib olardi: xaridor o'sha bo'lib qoladi */
  await pool.query("UPDATE requests SET buyer_id=user_id WHERE status='approved' AND buyer_id IS NULL AND user_id IS NOT NULL");
  await pool.query("DELETE FROM tg_codes WHERE created_at < now() - interval '1 day'");
  await pool.query("DELETE FROM notifications WHERE created_at < now() - interval '60 days'");
  // Ro'yxatdan o'tish faqat boshliq bergan kod bilan. Birinchi marta tasodifiy 6 xonali kod beriladi; boshliq Profilda o'zgartiradi (bo'sh = yopiq)
  await pool.query("INSERT INTO settings(key,value) VALUES('reg_code','') ON CONFLICT DO NOTHING");
  if (!(await getSetting('reg_mig2'))) {
    if (!(await getSetting('reg_code'))) await setSetting('reg_code', String(crypto.randomInt(100000, 1000000)));
    await setSetting('reg_mig2', '1');
  }

  /* Eski (bitta firmali) baza: hamma narsa 1-firmaga o'tadi. Firma nomi va ro'yxatdan o'tish kodi shu firmaga ko'chadi */
  let first = (await pool.query('SELECT id FROM firms ORDER BY id LIMIT 1')).rows[0];
  if (!first) {
    const nm = (await getSetting('firm')) || 'SHERA MAKS GROUP MCHJ';
    first = (await pool.query('INSERT INTO firms(name,reg_code) VALUES($1,$2) RETURNING id', [nm, await getSetting('reg_code')])).rows[0];
  }
  for (const t of ['objects', 'expenses', 'works', 'crew']) await pool.query('UPDATE ' + t + ' SET firm_id=$1 WHERE firm_id IS NULL', [first.id]);
  await pool.query("UPDATE users SET firm_id=$1 WHERE firm_id IS NULL AND role<>'boss'", [first.id]);
  for (const t of ['expenses', 'works', 'objects', 'crew', 'users']) await pool.query('CREATE INDEX IF NOT EXISTS ' + t + '_firm_idx ON ' + t + '(firm_id)').catch(() => {});

  const n = await pool.query('SELECT count(*)::int AS n FROM users');
  const l = normLogin(process.env.BOSS_LOGIN), p = process.env.BOSS_PASSWORD;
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
      if (ex.rows[0]) await pool.query("UPDATE users SET pass_hash=$1, role='boss', active=TRUE, tok_from=$3, tok_keep='' WHERE id=$2", [hashPass(p), ex.rows[0].id, Date.now()]);
      else await pool.query("INSERT INTO users(login,pass_hash,full_name,position,role) VALUES($1,$2,'Boshliq','Direktor','boss')", [l, hashPass(p)]);
      console.log("Boshliq paroli tiklandi. Login:", l, "| Endi Variables'dan BOSS_RESET ni o'chiring.");
    }
  }
}

/* ---------- API ---------- */
const app = express();
app.set('trust proxy', 1); app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': "frame-ancestors 'self' https://web.telegram.org; object-src 'none'; base-uri 'self'" });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
app.use(express.json({ limit: '3mb' }));
/* Jonli yangilanish: biror narsa o'zgarsa raqam oshadi, ochiq turgan ilovalar buni ko'rib o'zi yangilanadi */
let REV = 0; const BOOT = Date.now().toString(36), curRev = () => BOOT + '-' + REV;
const zlib = require('zlib');
const INDEX = (() => { try { return require('fs').readFileSync(path.join(__dirname, 'public', 'index.html')); } catch (e) { return Buffer.from(''); } })();
const APP_VER = (() => { const m = /<meta name="build" content="([\w-]+)">/.exec(INDEX.toString('utf8')); if (m) return m[1]; try { return crypto.createHash('sha1').update(INDEX).digest('hex').slice(0, 12); } catch (e) { return BOOT; } })();
/* Tezlik: sahifa va ma'lumot siqib yuboriladi (hajmi 4-8 barobar kichik) */
const INDEX_BR = INDEX.length ? zlib.brotliCompressSync(INDEX, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) : null, INDEX_GZ = INDEX.length ? zlib.gzipSync(INDEX, { level: 9 }) : null;
app.get(['/', '/index.html'], (req, res, next) => {
  if (!INDEX.length) return next();
  const ae = String(req.headers['accept-encoding'] || ''), tag = '"' + APP_VER + '"';
  res.set({ 'Cache-Control': 'no-cache', ETag: tag, Vary: 'Accept-Encoding', 'Content-Type': 'text/html; charset=utf-8' });
  if (String(req.headers['if-none-match'] || '').includes(APP_VER)) return res.status(304).end();
  const enc = /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : '';
  if (enc) res.set('Content-Encoding', enc);
  res.end(enc === 'br' ? INDEX_BR : enc ? INDEX_GZ : INDEX);
});
app.use('/api', (req, res, next) => {
  if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return next();
  const json = res.json.bind(res);
  res.json = o => {
    const s = JSON.stringify(o); if (!s || s.length < 1400) return json(o);
    zlib.gzip(s, { level: 5 }, (e, z) => { if (e) return json(o); res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); res.end(z); });
    return res;
  };
  next();
});
app.use((req, res, next) => {
  const p = req.path;
  if (req.method !== 'GET' && p.startsWith('/api/') && p !== '/api/login' && p !== '/api/notifs/read' && p !== '/api/stt') res.on('finish', () => { if (res.statusCode < 400) REV++; });
  next();
});
/* Manifest: ilova nomi tilga qarab (?lang=ru). Telefon bosh ekraniga qo'yilganda shu nom chiqadi */
app.get('/manifest.webmanifest', (req, res, next) => {
  try {
    const m = JSON.parse(require('fs').readFileSync(path.join(__dirname, 'public', 'manifest.webmanifest'), 'utf8'));
    const lg = LANGS.includes(String(req.query.lang)) ? String(req.query.lang) : 'uz';
    m.name = APP_NAMES[lg]; m.short_name = APP_NAMES[lg].slice(0, 12); m.lang = lg;
    res.set('Cache-Control', 'no-cache').type('application/manifest+json').send(JSON.stringify(m));
  } catch (e) { next(); }
});
app.use('/.well-known', express.static(path.join(__dirname, 'public', '.well-known'), { dotfiles: 'allow' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', wrap(async (req, res) => {
  const ip = clientIp(req);
  if (limited(ip)) return fail(req, res, 429, 'toomany');
  const b = req.body || {};
  const r = await pool.query('SELECT * FROM users WHERE login=$1 AND active', [normLogin(b.login)]);
  const u = r.rows[0];
  if (!checkPass(String(b.password || '').slice(0, 200), u ? u.pass_hash : DUMMY) || !u) { strike(ip); return fail(req, res, 401, 'badlogin'); }
  res.json({ token: sign(u.id), user: pub(u) });
}));

// Kirish oynasi uchun: firma nomi va ro'yxatdan o'tish ochiqmi
app.get('/api/public', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const n = (await pool.query("SELECT count(*)::int AS n FROM firms WHERE reg_code<>''")).rows[0].n;
  res.json({ app: APP_NAME, app_custom: APP_CUSTOM, firm: APP_NAME, reg_open: n > 0 });
}));

/* Pod-obyektlar: boshliq yozganlari + zayavka, ish va xarajatlarda ishlatilganlari */
const usedParts = async fid => (await pool.query("SELECT object_id, part, count(*)::int AS n FROM (SELECT object_id, part FROM works WHERE firm_id=$1 AND part<>'' UNION ALL SELECT r.object_id, r.part FROM requests r JOIN objects o ON o.id=r.object_id WHERE o.firm_id=$1 AND r.part<>'' UNION ALL SELECT object_id, part FROM expenses WHERE firm_id=$1 AND part<>'') x GROUP BY object_id, part", [fid])).rows;
const objParts = (o, used) => {
  const defs = cleanParts(o.parts), mine = used.filter(x => Number(x.object_id) === o.id).sort((a, b) => b.n - a.n).map(x => x.part);
  return { defs, all: mapUnion(defs, mine) };
};
/* Xodimning ish joylari (obyekt + pod-obyekt). Boshliq obyektdan olib qo'ysa, o'sha joy ham ko'rinmaydi */
const PLACE_MAX = 20;
const userPlaces = async (uid, fid) => (await pool.query('SELECT p.id, p.object_id, o.name AS object, p.part FROM user_places p JOIN objects o ON o.id=p.object_id JOIN user_objects x ON x.user_id=p.user_id AND x.object_id=p.object_id WHERE p.user_id=$1 AND o.firm_id=$2 ORDER BY p.id', [uid, fid])).rows;
const addPlace = (uid, oid, part) => pool.query('INSERT INTO user_places(user_id,object_id,part) SELECT $1::int,$2::int,$3::text WHERE NOT EXISTS (SELECT 1 FROM user_places WHERE user_id=$1 AND object_id=$2 AND lower(part)=lower($3)) AND (SELECT count(*) FROM user_places WHERE user_id=$1) < ' + PLACE_MAX, [uid, oid, part]);

/* Ro'yxatdan o'tishda: to'g'ri kod kiritilsa, o'sha firmaning obyektlari chiqadi. Kodsiz hech narsa ko'rinmaydi */
app.post('/api/reg-places', wrap(async (req, res) => {
  const ip = clientIp(req);
  if (limited(ip)) return fail(req, res, 429, 'toomany');
  const given = str((req.body || {}).code, 30).toLowerCase();
  let fid = 0;
  for (const c of (await pool.query("SELECT id,reg_code FROM firms WHERE reg_code<>''")).rows) if (safeEq(given, c.reg_code.toLowerCase())) fid = c.id;
  if (!fid) { strike(ip); return bad(req, res, 'regcode'); }
  const used = await usedParts(fid);
  res.set('Cache-Control', 'no-store').json({ objects: (await pool.query('SELECT id,name,parts FROM objects WHERE firm_id=$1 ORDER BY id DESC', [fid])).rows.map(o => ({ id: o.id, name: o.name, parts: objParts(o, used).all })) });
}));

// Xodim o'zi ro'yxatdan o'tadi: login va parolni o'zi tanlaydi, boshliq bergan kodni kiritadi va o'zini prorab yoki brigadir deb tanlaydi.
app.post('/api/register', wrap(async (req, res) => {
  const ip = clientIp(req);
  if (limited(ip)) return fail(req, res, 429, 'toomany');
  const b = req.body || {};
  const codes = (await pool.query("SELECT id,reg_code FROM firms WHERE reg_code<>''")).rows;
  if (!codes.length) return fail(req, res, 403, 'regclosed');
  if (regLimited(ip)) return fail(req, res, 429, 'regmany');
  /* Kod qaysi firmaniki bo'lsa, xodim o'sha firmaga qo'shiladi */
  const given = str(b.code, 30).toLowerCase();
  let firmId = 0;
  for (const c of codes) if (safeEq(given, c.reg_code.toLowerCase())) firmId = c.id;
  if (!firmId) { strike(ip); return bad(req, res, 'regcode'); }
  const login = normLogin(b.login), name = str(b.full_name, 80), pass = String(b.password || '');
  const role = b.role === 'foreman' ? 'foreman' : b.role === 'supply' ? 'supply' : (b.role === 'worker' || b.role === 'other') ? 'worker' : '';
  if (!role) return bad(req, res, 'regrole');
  /* "Boshqa": o'z kasbini o'zi yozadi (usta, haydovchi, omborchi...). Huquqi brigadirniki bilan bir xil: faqat zayavka yuboradi */
  const prof = b.role === 'other' ? str(b.profession, 40) : '';
  if (b.role === 'other' && !prof) return bad(req, res, 'regprof');
  if (!loginOk(login)) return bad(req, res, 'login');
  if (!name) return bad(req, res, 'fullname');
  if (pass.length < 6 || pass.length > 100) return bad(req, res, 'passlen');
  /* Ish joyi: obyekt va pod-obyekt. Tanlasa, o'sha obyektga biriktiriladi; boshliq keyin o'zgartira oladi */
  let place = null;
  if (b.object_id) {
    const o = await objExists(b.object_id, firmId); if (!o) return bad(req, res, 'objreq');
    const part = str(b.part, 60); if (!part) return bad(req, res, 'reqpart');
    place = { id: o.id, name: o.name, part };
  }
  let u;
  try {
    const r = await pool.query("INSERT INTO users(login,pass_hash,full_name,position,role,firm_id,profession) VALUES($1,$2,$3,'',$4,$5,$6) RETURNING *",
      [login, hashPass(pass), name, role, firmId, prof]);
    u = r.rows[0];
  } catch (e) { if (e.code === '23505') return bad(req, res, 'taken'); throw e; }
  regs.get(ip).n++;
  if (place) {
    await pool.query('INSERT INTO user_objects(user_id,object_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [u.id, place.id]);
    await addPlace(u.id, place.id, place.part);
  }
  const nf = (await pool.query('SELECT id,name FROM firms WHERE id=$1', [firmId])).rows[0];
  await notify(await bossIds(), 'user_new', { uid: u.id, fid: firmId, firm: await firmTag(nf), by: name, sup: role === 'supply', object: place ? place.name : '', part: place ? place.part : '' });
  res.json({ token: sign(u.id), user: pub(u) });
}));

/* Hisobotni yuklab olish: imzolangan qisqa muddatli havola (kirish tokeni kerak emas, shuning uchun brauzer yoki Telegram to'g'ridan-to'g'ri ocha oladi) */
app.get('/api/dl/:token', async (req, res) => {
  const o = verifyDl(req.params.token), p = o && o.p, lg = p && LANGS.includes(p.lang) ? p.lang : 'uz';
  const err = (code, k) => res.status(code).type('text/plain; charset=utf-8').send(M[k][lg]);
  if (!p) return err(400, 'dlbad');
  try {
    const u = (await pool.query('SELECT id,role FROM users WHERE id=$1 AND active', [o.u])).rows[0];
    if (!u || u.role !== 'boss') return err(403, 'forbidden');
    if ((p.fmt === 'xlsx' && !ExcelJS) || (p.fmt === 'pdf' && !PDFDoc)) return err(500, 'repnolib');
    const fr = (await pool.query('SELECT id,name FROM firms WHERE id=$1', [Number(p.firm) || 0])).rows[0];
    if (!fr) return err(404, 'notfound');
    const L = RL[lg], firm = fr.name;
    const d = p.type === 'object' ? await repObjectData(p, L, fr.id) : await repPayrollData(p.month, L, fr.id);
    if (!d) return err(404, 'notfound');
    const buf = p.fmt === 'pdf' ? await buildPdf(d, L, firm) : await buildXlsx(d, L, firm);
    res.set({
      'Content-Type': p.fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': (p.fmt === 'pdf' ? 'inline' : 'attachment') + '; filename="' + d.file + '.' + p.fmt + '"',
      'Cache-Control': 'no-store', 'Content-Length': buf.length
    });
    res.end(buf);
  } catch (e) { console.error(e); err(500, 'server'); }
});

app.use('/api', wrap(auth));

const EXP_SQL = `SELECT e.id, e.name, e.qty, e.sum::float8 AS sum, to_char(e.date,'YYYY-MM-DD') AS date, e.note, e.object_id, e.part, e.shop, e.address, e.lat, e.lng,
  (e.photo IS NOT NULL) AS has_photo, (e.receipt IS NOT NULL) AS has_receipt, e.no_receipt, e.user_id, u.full_name AS by, u.position AS by_pos,
  extract(epoch from e.created_at)*1000 AS ts FROM expenses e LEFT JOIN users u ON u.id=e.user_id`;
const REQ_SQL = `SELECT r.id, r.object_id, o.name AS object, r.part, r.item, r.qty, r.note, (r.voice IS NOT NULL) AS has_voice, r.status, r.user_id, r.expense_id, r.buyer_id, r.buy_from,
  u.full_name AS by, u.position AS by_pos, bu.full_name AS buyer, d.full_name AS dec_by, r.dec_note,
  extract(epoch from r.created_at)*1000 AS ts, extract(epoch from r.decided_at)*1000 AS dts
  FROM requests r JOIN objects o ON o.id=r.object_id LEFT JOIN users u ON u.id=r.user_id LEFT JOIN users d ON d.id=r.decided_by LEFT JOIN users bu ON bu.id=r.buyer_id`;
/* Prorab va brigadir uchun: summa ham, holat ham yo'q */
const REQ_SQL_OWN = `SELECT r.id, r.object_id, o.name AS object, r.part, r.item, r.qty, r.note, (r.voice IS NOT NULL) AS has_voice, extract(epoch from r.created_at)*1000 AS ts
  FROM requests r JOIN objects o ON o.id=r.object_id`;
const REQ_SQL_TASK = `SELECT r.id, r.object_id, o.name AS object, r.part, r.item, r.qty, r.note, (r.voice IS NOT NULL) AS has_voice, r.buy_from, extract(epoch from r.decided_at)*1000 AS ts
  FROM requests r JOIN objects o ON o.id=r.object_id`;

/* ---------- Bildirishnomalar (ilova ichida + Telegram botga) ---------- */
const iq = d => d.item + (d.qty ? ' \u2014 ' + d.qty : '');
const fx = d => d.firm ? ' \u2022 ' + d.firm : '';
const firmTag = async f => (await pool.query('SELECT count(*)::int AS n FROM firms')).rows[0].n > 1 ? f.name : '';
const where = d => d.object + (d.part ? ' \u2192 ' + d.part : '') + fx(d);
const NT = {
  req_new: {
    uz: d => `\u{1F195} Yangi zayavka\n${d.by} \u2022 ${where(d)}\n${iq(d)}` + (d.use ? `\n\u{1F4AC} ${d.use}` : ''),
    ru: d => `\u{1F195} Новая заявка\n${d.by} \u2022 ${where(d)}\n${iq(d)}` + (d.use ? `\n\u{1F4AC} ${d.use}` : '')
  },
  req_assign: {
    uz: d => `\u{1F6D2} Sizga topshiriq: sotib olib bering\n\u{1F4E6} ${iq(d)}\n\u{1F3D7} ${where(d)}` + (d.from ? `\n\u{1F3EA} Qayerdan: ${d.from}` : '') + (d.use ? `\n\u{1F4AC} ${d.use}` : ''),
    ru: d => `\u{1F6D2} Вам поручение: купите\n\u{1F4E6} ${iq(d)}\n\u{1F3D7} ${where(d)}` + (d.from ? `\n\u{1F3EA} Где: ${d.from}` : '') + (d.use ? `\n\u{1F4AC} ${d.use}` : '')
  },
  req_msg: {
    uz: d => `\u{1F4AC} ${d.by}: ${d.text}\n\u{1F4E6} ${iq(d)}\n\u{1F3D7} ${where(d)}`,
    ru: d => `\u{1F4AC} ${d.by}: ${d.text}\n\u{1F4E6} ${iq(d)}\n\u{1F3D7} ${where(d)}`
  },
  user_new: {
    uz: d => `\u{1F464} Yangi xodim: ${d.by}` + (d.firm ? ` (${d.firm})` : '') + (d.sup ? '\nSnabjeniye' : '') + (d.object ? `\n\u{1F3D7} ${where(d)}` : d.sup ? '' : `\nQaysi obyektda ishlashini belgilang`),
    ru: d => `\u{1F464} Новый сотрудник: ${d.by}` + (d.firm ? ` (${d.firm})` : '') + (d.sup ? '\nСнабжение' : '') + (d.object ? `\n\u{1F3D7} ${where(d)}` : d.sup ? '' : `\nУкажите, на каком объекте он работает`)
  },
  obj_assign: {
    uz: d => `\u{1F3D7} Siz obyektga biriktirildingiz: ${d.object}`,
    ru: d => `\u{1F3D7} Вас прикрепили к объекту: ${d.object}`
  },
  req_approved: {
    uz: d => `\u2705 Direktor olishga ruxsat berdi\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : ''),
    ru: d => `\u2705 Директор разрешил купить\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : '')
  },
  req_rejected: {
    uz: d => `\u274C Direktor zayavkani rad etdi\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : ''),
    ru: d => `\u274C Директор отклонил заявку\n${d.object}: ${iq(d)}` + (d.note ? `\n${d.note}` : '')
  },
  req_bought: {
    uz: d => `\u{1F6D2} ${d.by} sotib oldi\n${where(d)}: ${d.item}\n${d.sum} so'm` + (d.shop ? `\n\u{1F4CD} ${d.shop}` : ''),
    ru: d => `\u{1F6D2} ${d.by} купил(а)\n${where(d)}: ${d.item}\n${d.sum} сум` + (d.shop ? `\n\u{1F4CD} ${d.shop}` : '')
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
async function notifList(me) {
  const uid = me.id, f = me.role === 'boss' ? '' : " AND type IN ('req_assign','obj_assign','req_msg')";
  const r = await pool.query('SELECT id,type,data,seen,extract(epoch from created_at)*1000 AS ts FROM notifications WHERE user_id=$1' + f + ' ORDER BY id DESC LIMIT 40', [uid]);
  const c = await pool.query('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND NOT seen' + f, [uid]);
  return { unread: c.rows[0].n, items: r.rows.map(x => { let d = {}; try { d = JSON.parse(x.data); } catch (e) {} return { id: x.id, type: x.type, data: d, seen: x.seen, ts: Number(x.ts) }; }) };
}

const userObjs = async (uid, fid) => (await pool.query('SELECT x.object_id FROM user_objects x JOIN objects o ON o.id=x.object_id WHERE x.user_id=$1 AND o.firm_id=$2', [uid, fid])).rows.map(r => r.object_id);
/* Boshliq biriktiradi. Faqat o'sha firmaning obyektlari; yangi qo'shilgani haqida xodimga xabar boradi */
async function setUserObjs(uid, fid, ids, by) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).slice(0, 300).map(Number).filter(Number.isInteger))];
  const list = (await pool.query('SELECT id,name FROM objects WHERE firm_id=$1', [fid])).rows.filter(o => want.includes(o.id));
  const had = await userObjs(uid, fid);
  await pool.query('DELETE FROM user_objects WHERE user_id=$1', [uid]);
  for (const o of list) await pool.query('INSERT INTO user_objects(user_id,object_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [uid, o.id]);
  const add = list.filter(o => !had.includes(o.id));
  if (add.length) await notify([uid], 'obj_assign', { object: add.map(o => o.name).join(', '), by });
}
/* Zayavkalarga xabarlar sonini qo'shadi */
async function withMsgs(list, fid) {
  if (!list.length) return;
  const c = (await pool.query('SELECT m.request_id, COUNT(*)::int AS n FROM req_msgs m JOIN requests r ON r.id=m.request_id JOIN objects o ON o.id=r.object_id WHERE o.firm_id=$1 GROUP BY m.request_id', [fid])).rows;
  list.forEach(r => { const x = c.find(y => y.request_id === r.id); r.msgs = x ? x.n : 0; });
}
app.get('/api/data', wrap(async (req, res) => {
  const me = req.user, boss = isMgr(me), L = langHdr(req);
  if (L && L !== me.lang) await pool.query('UPDATE users SET lang=$1 WHERE id=$2', [L, me.id]);
  const fid = req.fid, q = (sql, a) => pool.query(sql, a).then(r => r.rows);
  const ob = await q('SELECT id,name,note,lat,lng,address,parts FROM objects WHERE firm_id=$1 ORDER BY id DESC', [fid]);
  const used = await usedParts(fid), partsOf = o => objParts(o, used);
  if (!boss) {
    /* Prorab va brigadir: faqat obyekt nomlari, o'zi yuborgan zayavkalar va unga topshirilgan xaridlar. Summa va holat yo'q */
    const mineReq = await q(REQ_SQL_OWN + ' WHERE o.firm_id=$1 AND r.user_id=$2 ORDER BY r.id DESC LIMIT 200', [fid, me.id]);
    const tasks = await q(REQ_SQL_TASK + " WHERE o.firm_id=$1 AND r.buyer_id=$2 AND r.status='approved' ORDER BY r.id DESC LIMIT 100", [fid, me.id]);
    await withMsgs(mineReq, fid); await withMsgs(tasks, fid);
    const my = await userObjs(me.id, fid);
    return res.json({ me: pub(me), app: APP_NAME, app_custom: APP_CUSTOM, firm: req.firm.name, firm_id: req.fid,
      objects: ob.filter(o => my.includes(o.id)).map(o => ({ id: o.id, name: o.name, parts: partsOf(o).all })), places: await userPlaces(me.id, fid), orphan: null,
      expenses: [], works: [], requests: mineReq, tasks, users: [], notifs: await notifList(me), tg_bot: !!BOT, tg_user: BOT_USER, stt: !!(await sttConf()) });
  }
  const ex = await pool.query(EXP_SQL + ' WHERE e.firm_id=$1 ORDER BY e.date DESC, e.id DESC LIMIT 3000', [fid]);
  const ag = await pool.query('SELECT object_id, SUM(sum)::float8 AS s, COUNT(*)::int AS n FROM expenses WHERE firm_id=$1 GROUP BY object_id', [fid]);
  const w = await pool.query('SELECT id,name,note,pct,object_id,part FROM works WHERE firm_id=$1 ORDER BY id', [fid]);
  const rq = await pool.query(REQ_SQL + ' WHERE o.firm_id=$1 ORDER BY r.id DESC LIMIT 500', [fid]);
  await withMsgs(rq.rows, fid);
  const sum = (oid) => { const a = ag.rows.find(x => (x.object_id == null ? null : Number(x.object_id)) === oid); return { spent: a ? a.s : 0, exp_n: a ? a.n : 0 }; };
  const jobs = (oid) => { const l = w.rows.filter(x => (x.object_id == null ? null : Number(x.object_id)) === oid); return { works_n: l.length, pct: l.length ? Math.round(l.reduce((a, x) => a + x.pct, 0) / l.length) : 0 }; };
  const objects = ob.map(o => { const pp = partsOf(o); return Object.assign({ id: o.id, name: o.name, note: o.note, address: o.address || '', lat: o.lat == null ? null : Number(o.lat), lng: o.lng == null ? null : Number(o.lng), parts: pp.all, parts_def: pp.defs }, sum(o.id), jobs(o.id),
    { req_pending: rq.rows.filter(r => r.object_id === o.id && r.status === 'pending').length }); });
  const orphan = Object.assign(sum(null), jobs(null));
  const out = { me: pub(me), app: APP_NAME, app_custom: APP_CUSTOM, firm: req.firm.name, firm_id: req.fid, objects, orphan: (orphan.exp_n || orphan.works_n) ? orphan : null,
    expenses: ex.rows, works: w.rows, requests: rq.rows, users: [], notifs: await notifList(me), tg_bot: !!BOT, tg_user: BOT_USER };
  const wa = await pool.query('SELECT object_id, SUM(amount)::float8 AS s, COUNT(*)::int AS n FROM work_pay WHERE firm_id=$1 GROUP BY object_id', [fid]);
  out.objects.forEach(o => { const a = wa.rows.find(x => Number(x.object_id) === o.id); o.wp_sum = a ? a.s : 0; o.wp_n = a ? a.n : 0; });
  out.work_pays = (await pool.query("SELECT id, object_id, work_id, title, who, amount::float8 AS amount, to_char(date,'YYYY-MM-DD') AS date, note, extract(epoch from created_at)*1000 AS ts FROM work_pay WHERE firm_id=$1 ORDER BY date DESC, id DESC LIMIT 5000", [fid])).rows;
  out.users = (await pool.query("SELECT id,login,full_name,position,profession,role,active FROM users WHERE firm_id=$1 OR role='boss' ORDER BY id", [fid])).rows.map(pub);
  const uo = (await pool.query('SELECT user_id, object_id FROM user_objects')).rows;
  const up = (await pool.query('SELECT p.user_id, p.object_id, p.part FROM user_places p JOIN user_objects x ON x.user_id=p.user_id AND x.object_id=p.object_id ORDER BY p.id')).rows;
  out.users.forEach(u => { u.places = up.filter(x => x.user_id === u.id).map(x => ({ object_id: x.object_id, part: x.part })); u.objs = uo.filter(x => x.user_id === u.id).map(x => x.object_id); u.firm_id = u.role === 'boss' ? null : fid; });
  out.all_objects = (await pool.query('SELECT id,name,firm_id FROM objects ORDER BY id DESC')).rows;
  out.reg_code = req.firm.reg_code || '';
  out.stt = ((await sttConf()) || {}).provider || '';
  out.firms = (await pool.query('SELECT id,name FROM firms ORDER BY id')).rows;
  res.json(out);
}));

app.get('/api/notifs', wrap(async (req, res) => { res.set('Cache-Control', 'no-store');
  const rev = curRev();
  if (req.query.rev === rev) return res.json({ rev, ver: APP_VER, same: true });
  res.json(Object.assign({ rev, ver: APP_VER }, await notifList(req.user)));
}));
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

const sendPhoto = col => wrap(async (req, res) => {
  if (!isMgr(req.user)) return res.status(404).end();
  const r = await pool.query('SELECT ' + col + ' AS img FROM expenses WHERE id=$1 AND firm_id=$2', [Number(req.params.id) || 0, req.fid]);
  const e = r.rows[0];
  if (!e || !e.img) return res.status(404).end();
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(e.img);
  if (!m) return res.status(404).end();
  res.set('Content-Type', m[1]).set('Cache-Control', 'private, max-age=86400').send(Buffer.from(m[2], 'base64'));
});
app.get('/api/photo/:id', sendPhoto('photo'));
app.get('/api/receipt/:id', sendPhoto('receipt'));

/* Obyektlar: qo'shadi, o'zgartiradi va o'chiradi faqat boshliq. Joylashuv, manzil va pod-obyektlar ixtiyoriy */
function objBody(b) {
  b = b || {};
  const name = str(b.name, 80); if (!name) return { err: 'objname' };
  let lat = null, lng = null;
  if (b.lat !== undefined && b.lat !== null && b.lat !== '') {
    lat = Number(b.lat); lng = Number(b.lng);
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return { err: 'badloc' };
  }
  return { name, note: str(b.note, 300), address: str(b.address, 200), lat, lng, parts: cleanParts(b.parts).join('\n') };
}
const objExists = async (id, fid) => (await pool.query('SELECT id,name FROM objects WHERE id=$1 AND firm_id=$2', [Number(id) || 0, fid])).rows[0];
app.post('/api/objects', need('boss'), wrap(async (req, res) => {
  const b = objBody(req.body); if (b.err) return bad(req, res, b.err);
  const r = await pool.query('INSERT INTO objects(name,note,address,lat,lng,parts,created_by,firm_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [b.name, b.note, b.address, b.lat, b.lng, b.parts, req.user.id, req.fid]);
  res.json({ id: r.rows[0].id });
}));
app.put('/api/objects/:id', need('boss'), wrap(async (req, res) => {
  const b = objBody(req.body); if (b.err) return bad(req, res, b.err);
  if (!(await objExists(req.params.id, req.fid))) return fail(req, res, 404, 'notfound');
  await pool.query('UPDATE objects SET name=$1,note=$2,address=$3,lat=$4,lng=$5,parts=$6 WHERE id=$7', [b.name, b.note, b.address, b.lat, b.lng, b.parts, Number(req.params.id)]); res.json({ ok: true });
}));
app.delete('/api/objects/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await objExists(id, req.fid))) return fail(req, res, 404, 'notfound');
  const c = await pool.query('SELECT count(*)::int AS n FROM expenses WHERE object_id=$1', [id]);
  if (c.rows[0].n > 0) return bad(req, res, 'objhasexp');
  const ca = await pool.query('SELECT count(*)::int AS n FROM crew_att WHERE object_id=$1', [id]);
  if (ca.rows[0].n > 0) return bad(req, res, 'objhascrew');
  const cp = await pool.query('SELECT count(*)::int AS n FROM work_pay WHERE object_id=$1', [id]);
  if (cp.rows[0].n > 0) return bad(req, res, 'objhaspay');
  await pool.query('DELETE FROM objects WHERE id=$1', [id]); res.json({ ok: true });
}));

/* Xarajatlar: har biri bitta obyektga tegishli. Tovar rasmi (photo) va chek rasmi (receipt) alohida */
function expBody(b) {
  b = b || {};
  const name = str(b.name, 80), sum = Math.round(Number(b.sum)), date = str(b.date, 10);
  if (!name) return { err: 'expname' };
  if (!(sum > 0) || sum > 1e13) return { err: 'expsum' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { err: 'expdate' };
  const photo = readPhoto(b.photo), receipt = readPhoto(b.receipt);
  if (photo === false || receipt === false) return { err: 'photo' };
  let lat = null, lng = null;
  if (b.lat !== undefined && b.lat !== null && b.lat !== '') {
    lat = Number(b.lat); lng = Number(b.lng);
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return { err: 'badloc' };
  }
  return { name, sum, date, qty: str(b.qty, 30), note: str(b.note, 300), photo, receipt, noReceipt: b.no_receipt === true, part: str(b.part, 60), shop: str(b.shop, 100), address: str(b.address, 200), lat, lng };
}

app.post('/api/expenses', wrap(async (req, res) => {
  const raw = req.body || {}, rid = Number(raw.request_id) || 0;
  /* Zayavka bo'yicha xaridda nom zayavkadan olinadi, shuning uchun nom va sana kelmasa ham bo'ladi */
  const b = expBody(rid ? Object.assign({}, raw, { name: raw.name || 'zayavka', date: raw.date || todayUTC() }) : raw); if (b.err) return bad(req, res, b.err);
  const boss = isMgr(req.user);
  let oid = Number((req.body || {}).object_id) || 0, rq = null;
  /* Prorab va brigadir faqat o'ziga topshirilgan xaridni yopa oladi; boshliq istalganini */
  if (!boss && !rid) return fail(req, res, 403, 'forbidden');
  if (rid) {
    rq = (await pool.query('SELECT r.* FROM requests r JOIN objects o ON o.id=r.object_id WHERE r.id=$1 AND o.firm_id=$2', [rid, req.fid])).rows[0];
    if (!rq || rq.status !== 'approved' || (!boss && rq.buyer_id !== req.user.id)) return bad(req, res, 'reqstate');
    oid = rq.object_id;
    // Zayavka bo'yicha xaridda isbot majburiy: qayerdan, joylashuv (yoki manzil), tovar rasmi va chek rasmi (yoki "chek yo'q")
    if (!b.shop) return bad(req, res, 'buyshop');
    if (b.lat === null && !b.address) return bad(req, res, 'buyloc');
    if (!b.photo) return bad(req, res, 'buygoods');
    if (!b.receipt && !b.noReceipt) return bad(req, res, 'buyrcpt');
    /* Do'konda boshqa o'lcham bo'lsa, xaridor aslida olingan miqdorni yozadi; boshliqqa ikkalasi ham ko'rinadi */
    b.name = rq.item === VOICE_ONLY ? 'Ovozli zayavka' : rq.item; b.qty = b.qty || rq.qty; b.part = rq.part || '';
  }
  const ob = await objExists(oid, req.fid); if (!ob) return bad(req, res, 'objreq');
  const r = await pool.query('INSERT INTO expenses(name,qty,sum,date,note,photo,receipt,no_receipt,part,user_id,object_id,shop,address,lat,lng,firm_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id',
    [b.name, b.qty, b.sum, b.date, b.note, b.photo || null, b.receipt || null, !!b.noReceipt && !b.receipt, b.part, req.user.id, oid, b.shop, b.address, b.lat, b.lng, req.fid]);
  const id = r.rows[0].id;
  if (rq) {
    await pool.query("UPDATE requests SET status='bought', expense_id=$1 WHERE id=$2 AND status='approved'", [id, rq.id]);
    await notify(await bossIds(req.user.id), 'req_bought', { rid: rq.id, fid: req.fid, firm: await firmTag(req.firm), object: ob.name, part: rq.part || '', item: rq.item, qty: rq.qty && b.qty !== rq.qty ? rq.qty + ' \u2192 ' + b.qty : b.qty, by: req.user.full_name, shop: b.shop, sum: String(b.sum).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') });
  }
  res.json({ id });
}));

async function ownedExpense(req, res) {
  const r = await pool.query('SELECT id,user_id FROM expenses WHERE id=$1 AND firm_id=$2', [Number(req.params.id) || 0, req.fid]);
  const e = r.rows[0];
  if (!e) { fail(req, res, 404, 'notfound'); return null; }
  if (!isMgr(req.user)) { fail(req, res, 403, 'forbidden'); return null; }
  return e;
}
app.put('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  const b = expBody(req.body); if (b.err) return bad(req, res, b.err);
  const ob = await objExists((req.body || {}).object_id, req.fid); if (!ob) return bad(req, res, 'objreq');
  // Yuborilmagan maydonlar o'zgarmay qoladi (do'kon, manzil, joylashuv, qayeri)
  const cur = (await pool.query('SELECT shop,address,lat,lng,part,no_receipt FROM expenses WHERE id=$1', [e.id])).rows[0] || {}, rb = req.body || {};
  const shop = rb.shop !== undefined ? b.shop : cur.shop, address = rb.address !== undefined ? b.address : cur.address;
  const part = rb.part !== undefined ? b.part : (cur.part || '');
  const lat = rb.lat !== undefined ? b.lat : cur.lat, lng = rb.lat !== undefined ? b.lng : cur.lng;
  const params = [b.name, b.qty, b.sum, b.date, b.note, e.id, ob.id, shop || '', address || '', lat == null ? null : lat, lng == null ? null : lng, part];
  let set = 'name=$1,qty=$2,sum=$3,date=$4,note=$5,object_id=$7,shop=$8,address=$9,lat=$10,lng=$11,part=$12';
  if (b.photo !== undefined) { params.push(b.photo); set += ',photo=$' + params.length; }
  if (b.receipt !== undefined) { params.push(b.receipt); set += ',receipt=$' + params.length; }
  if (rb.no_receipt !== undefined) { params.push(b.noReceipt); set += ',no_receipt=$' + params.length; }
  await pool.query('UPDATE expenses SET ' + set + ' WHERE id=$6', params);
  res.json({ ok: true });
}));
app.delete('/api/expenses/:id', wrap(async (req, res) => {
  const e = await ownedExpense(req, res); if (!e) return;
  await pool.query('DELETE FROM expenses WHERE id=$1', [e.id]); res.json({ ok: true });
}));

/* Ishlar (har biri bitta obyektning bitta qismida): faqat boshliq o'zgartiradi */
async function workBody(b, fid) {
  b = b || {};
  const name = str(b.name, 80), pct = Math.round(Number(b.pct));
  if (!name) return { err: 'workname' };
  if (!(pct >= 0 && pct <= 100)) return { err: 'workpct' };
  const ob = await objExists(b.object_id, fid); if (!ob) return { err: 'objreq' };
  return { name, pct, note: str(b.note, 300), part: str(b.part, 60), oid: ob.id };
}
app.post('/api/works', need('boss'), wrap(async (req, res) => {
  const b = await workBody(req.body, req.fid); if (b.err) return bad(req, res, b.err);
  await pool.query('INSERT INTO works(name,note,pct,object_id,part,firm_id) VALUES($1,$2,$3,$4,$5,$6)', [b.name, b.note, b.pct, b.oid, b.part, req.fid]); res.json({ ok: true });
}));
app.put('/api/works/:id', need('boss'), wrap(async (req, res) => {
  const b = await workBody(req.body, req.fid); if (b.err) return bad(req, res, b.err);
  await pool.query('UPDATE works SET name=$1,note=$2,pct=$3,object_id=$4,part=$5 WHERE id=$6 AND firm_id=$7', [b.name, b.note, b.pct, b.oid, b.part, Number(req.params.id) || 0, req.fid]); res.json({ ok: true });
}));
app.delete('/api/works/:id', need('boss'), wrap(async (req, res) => {
  await pool.query('DELETE FROM works WHERE id=$1 AND firm_id=$2', [Number(req.params.id) || 0, req.fid]); res.json({ ok: true });
}));

/* Zayavkalar: prorab va brigadir yuboradi (obyekt, uning qayeri va nimaga kerakligi bilan). Qabul qiladi, rad etadi va xaridorni tanlaydi faqat boshliq */
/* ---------- Ovozli zayavka ---------- */
const VOICE_ONLY = '\u{1F3A4}'; /* faqat ovoz yuborilganda nom o'rnida turadi */
const readVoice = v => !v ? null : (typeof v === 'string' && /^data:audio\/wav;base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 2.8e6) ? v : false;
async function sttConf() {
  const r = (await pool.query("SELECT v FROM app_settings WHERE k='stt'")).rows[0];
  try { const c = r && JSON.parse(r.v); return c && c.key ? c : null; } catch (e) { return null; }
}
const deepText = o => {
  if (!o || typeof o !== 'object') return '';
  for (const k of ['text', 'transcript', 'transcription', 'result']) if (typeof o[k] === 'string') return o[k];
  for (const k of Object.keys(o)) { const x = deepText(o[k]); if (x) return x; }
  return '';
};
async function sttCall(c, buf, lg) {
  const f = new FormData(), file = new Blob([buf], { type: 'audio/wav' }), el = c.provider === 'elevenlabs';
  f.append(el ? 'file' : 'audio', file, 'audio.wav');
  if (el) { f.append('model_id', 'scribe_v2'); f.append('language_code', lg); f.append('tag_audio_events', 'false'); }
  const url = el ? 'https://api.elevenlabs.io/v1/speech-to-text' : (process.env.MUXLISA_STT_URL || 'https://service.muxlisa.uz/api/v2/stt');
  const r = await fetch(url, { method: 'POST', headers: { [el ? 'xi-api-key' : 'x-api-key']: c.key }, body: f, signal: AbortSignal.timeout(30000) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, text: j ? deepText(j).trim() : '', raw: t.slice(0, 200) };
}
/* Xizmat ba'zan turkcha harf bilan yozadi (Üç qop cement): o'zbekcha yozuvga keltiramiz */
const uzText = s => {
  const m = { 'ç': 'ch', 'Ç': 'Ch', 'ş': 'sh', 'Ş': 'Sh', 'ğ': "g'", 'Ğ': "G'", 'ö': "o'", 'Ö': "O'", 'ü': 'u', 'Ü': 'U', 'ı': 'i', 'İ': 'I' };
  return s.normalize('NFC').replace(/[çÇşŞğĞöÖüÜıİ]/g, c => m[c]).replace(/[\u2018\u2019\u02BB\u02BC`]/g, "'").replace(/\b([Cc])ement/g, (x, c) => (c === 'C' ? 'S' : 's') + 'ement');
};
const sttUse = new Map();
app.post('/api/stt', need('boss', 'foreman', 'worker', 'supply'), wrap(async (req, res) => {
  const a = readVoice((req.body || {}).audio); if (!a) return bad(req, res, 'badvoice');
  const sl = (req.body || {}).lang === 'ru' ? 'ru' : 'uz'; /* gapirish tili: ilova tiliga bog'liq emas */
  const c = await sttConf(); if (!c) return res.json({ text: '', off: true });
  const h = Math.floor(Date.now() / 3600000), u = sttUse.get(req.user.id);
  const n = u && u.h === h ? u.n + 1 : 1; sttUse.set(req.user.id, { h, n });
  if (n > 40) return res.json({ text: '', err: true });
  try {
    const r = await sttCall(c, Buffer.from(a.slice(a.indexOf(',') + 1), 'base64'), sl);
    if (r.status >= 300) { console.error('OVOZ XIZMATI XATOSI:', r.status, r.raw); return res.json({ text: '', err: true }); }
    res.json({ text: (sl === 'uz' ? uzText(r.text) : r.text).replace(/\s+/g, ' ').slice(0, 1000) });
  } catch (e) { console.error('OVOZ XIZMATI XATOSI:', e.message); res.json({ text: '', err: true }); }
}));
/* Kalitni faqat boshliq qo'yadi; u bazada turadi va hech kimga qaytarib ko'rsatilmaydi */
app.put('/api/stt-key', need('boss'), wrap(async (req, res) => {
  const b = req.body || {}, key = String(b.key || '').trim(), provider = b.provider === 'elevenlabs' ? 'elevenlabs' : 'muxlisa';
  if (!key) { await pool.query("DELETE FROM app_settings WHERE k='stt'"); return res.json({ ok: true, stt: '' }); }
  if (key.length > 300 || /[^\x21-\x7e]/.test(key)) return bad(req, res, 'sttkey');
  const w = Buffer.alloc(44 + 32000); w.write('RIFF', 0); w.writeUInt32LE(36 + 32000, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22);
  w.writeUInt32LE(16000, 24); w.writeUInt32LE(32000, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(32000, 40);
  let r; try { r = await sttCall({ provider, key }, w, 'uz'); } catch (e) { return bad(req, res, 'sttnet'); }
  if (r.status === 401 || r.status === 403) return bad(req, res, 'sttkey');
  if (r.status === 402) return bad(req, res, 'sttpay');
  if (r.status === 404 || r.status >= 500) { console.error('OVOZ XIZMATI XATOSI:', r.status, r.raw); return bad(req, res, 'sttnet'); }
  await pool.query("DELETE FROM app_settings WHERE k='stt'");
  await pool.query("INSERT INTO app_settings(k,v) VALUES('stt',$1)", [JSON.stringify({ provider, key })]);
  res.json({ ok: true, stt: provider });
}));
app.get('/api/requests/:id/voice', wrap(async (req, res) => {
  const r = await chatReq(req, res); if (!r) return;
  const v = ((await pool.query('SELECT voice FROM requests WHERE id=$1', [r.id])).rows[0] || {}).voice;
  if (!v) return res.status(404).end();
  res.set('Content-Type', 'audio/wav').set('Cache-Control', 'private, max-age=86400').send(Buffer.from(v.slice(v.indexOf(',') + 1), 'base64'));
}));
app.post('/api/requests', need('boss', 'foreman', 'worker', 'supply'), wrap(async (req, res) => {
  const b = req.body || {}, voice = readVoice(b.voice), item = str(b.item, 100) || (voice ? VOICE_ONLY : ''), qty = str(b.qty, 30), note = str(b.note, 300), part = str(b.part, 60);
  if (voice === false) return bad(req, res, 'badvoice');
  if (!item) return bad(req, res, 'reqitem');
  const ob = await objExists(b.object_id, req.fid); if (!ob) return bad(req, res, 'objreq');
  const mgr = isMgr(req.user);
  if (!mgr && !(await userObjs(req.user.id, req.fid)).includes(ob.id)) return fail(req, res, 403, 'objnot');
  /* Ovoz bo'lsa, qayeri va nimagaligini ovozda aytadi */
  if (!part && !voice) return bad(req, res, 'reqpart');
  if (!note && !voice) return bad(req, res, 'requse');
  /* Boshliq o'zi zayavka tashlaganda sotib oluvchini ham tanlasa, ruxsat kutilmaydi: topshiriq darrov boradi */
  const buyer = mgr && b.buyer_id ? await buyerOk(b.buyer_id, req) : null;
  if (mgr && b.buyer_id && !buyer) return bad(req, res, 'buyer');
  const r = await pool.query('INSERT INTO requests(object_id,part,item,qty,note,user_id,voice) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id', [ob.id, part, item, qty, note, req.user.id, voice]);
  if (buyer) {
    await pool.query("UPDATE requests SET status='approved', decided_by=$1, decided_at=now(), buyer_id=$2 WHERE id=$3", [req.user.id, buyer.id, r.rows[0].id]);
    if (buyer.id !== req.user.id) await notify([buyer.id], 'req_assign', { rid: r.rows[0].id, object: ob.name, part, item, qty, use: note, from: '', by: req.user.full_name });
    return res.json({ id: r.rows[0].id });
  }
  if (!mgr && b.save_place && part) await addPlace(req.user.id, ob.id, part);
  await notify(await bossIds(req.user.id), 'req_new', { rid: r.rows[0].id, fid: req.fid, firm: await firmTag(req.firm), object: ob.name, part, item, qty, use: note, by: req.user.full_name });
  res.json({ id: r.rows[0].id });
}));
/* Xaridor: boshliqning o'zi, snabjeniye yoki "boshqa" kasbdagi xodim. Prorab va brigadir faqat zayavka yuboradi */
const buyerOk = async (id, req) => {
  id = Number(id) || 0; if (!id) return null;
  if (id === req.user.id) return { id, full_name: req.user.full_name };
  return (await pool.query("SELECT id,full_name FROM users WHERE id=$1 AND active AND (role='supply' OR (role='worker' AND profession<>'')) AND firm_id=$2", [id, req.fid])).rows[0] || null;
};
app.put('/api/requests/:id/decide', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body || {};
  if (!['approve', 'reject', 'assign'].includes(b.action)) return bad(req, res, 'badact');
  const r = (await pool.query(REQ_SQL + ' WHERE r.id=$1 AND o.firm_id=$2', [id, req.fid])).rows[0];
  if (!r) return fail(req, res, 404, 'notfound');
  const note = str(b.note, 300), from = str(b.buy_from, 100);
  const ntf = (uid) => uid === req.user.id ? Promise.resolve() : notify([uid], 'req_assign', { rid: id, object: r.object, part: r.part || '', item: r.item, qty: r.qty, use: r.note || '', from, by: req.user.full_name });
  if (b.action === 'reject') {
    /* Rad etilsa yuboruvchiga xabar bormaydi: holatni faqat boshliq biladi */
    const u = await pool.query("UPDATE requests SET status='rejected', decided_by=$1, decided_at=now(), dec_note=$2 WHERE id=$3 AND status='pending' RETURNING id", [req.user.id, note, id]);
    if (!u.rows[0]) return bad(req, res, 'reqdone');
    return res.json({ ok: true });
  }
  const buyer = await buyerOk(b.buyer_id, req); if (!buyer) return bad(req, res, 'buyer');
  if (b.action === 'approve') {
    const u = await pool.query("UPDATE requests SET status='approved', decided_by=$1, decided_at=now(), dec_note=$2, buyer_id=$3, buy_from=$4 WHERE id=$5 AND status='pending' RETURNING id", [req.user.id, note, buyer.id, from, id]);
    if (!u.rows[0]) return bad(req, res, 'reqdone');
  } else {
    const u = await pool.query("UPDATE requests SET buyer_id=$1, buy_from=$2, decided_at=now() WHERE id=$3 AND status='approved' RETURNING id", [buyer.id, from, id]);
    if (!u.rows[0]) return bad(req, res, 'reqdone');
  }
  await ntf(buyer.id);
  res.json({ ok: true });
}));
/* ---------- Zayavka chati: faqat zayavka egasi, tanlangan xaridor va boshliq ---------- */
async function chatReq(req, res) {
  const r = (await pool.query('SELECT r.id, r.user_id, r.buyer_id, r.item, r.qty, r.part, o.name AS object FROM requests r JOIN objects o ON o.id=r.object_id WHERE r.id=$1 AND o.firm_id=$2', [Number(req.params.id) || 0, req.fid])).rows[0];
  if (!r || (!isMgr(req.user) && r.user_id !== req.user.id && r.buyer_id !== req.user.id)) { fail(req, res, 404, 'notfound'); return null; }
  return r;
}
const msgMark = rid => '{"rid":' + rid + ',%';
app.get('/api/requests/:id/chat', wrap(async (req, res) => {
  const r = await chatReq(req, res); if (!r) return;
  const m = (await pool.query('SELECT m.id, m.user_id, m.text, extract(epoch from m.created_at)*1000 AS ts, u.full_name AS by, u.role, u.profession FROM req_msgs m LEFT JOIN users u ON u.id=m.user_id WHERE m.request_id=$1 ORDER BY m.id DESC LIMIT 300', [r.id])).rows.reverse();
  await pool.query("UPDATE notifications SET seen=TRUE WHERE user_id=$1 AND type='req_msg' AND data LIKE $2 AND NOT seen", [req.user.id, msgMark(r.id)]);
  res.set('Cache-Control', 'no-store');
  res.json({ items: m.map(x => ({ id: x.id, mine: x.user_id === req.user.id, by: x.by || '', role: x.role || '', profession: x.profession || '', text: x.text, ts: Number(x.ts) })) });
}));
app.post('/api/requests/:id/chat', wrap(async (req, res) => {
  const r = await chatReq(req, res); if (!r) return;
  const text = String((req.body || {}).text || '').trim().slice(0, 1000); if (!text) return bad(req, res, 'msgempty');
  const id = (await pool.query('INSERT INTO req_msgs(request_id,user_id,text) VALUES($1,$2,$3) RETURNING id', [r.id, req.user.id, text])).rows[0].id;
  const to = [...new Set([...(await bossIds()), r.user_id, r.buyer_id])].filter(x => x && x !== req.user.id);
  /* Bitta zayavka bo'yicha qo'ng'iroqchada bitta (oxirgi) xabar turadi, ro'yxat to'lib ketmaydi */
  for (const u of to) await pool.query("DELETE FROM notifications WHERE user_id=$1 AND type='req_msg' AND data LIKE $2", [u, msgMark(r.id)]);
  await notify(to, 'req_msg', { rid: r.id, fid: req.fid, object: r.object, part: r.part || '', item: r.item, qty: r.qty, by: req.user.full_name, text: text.length > 200 ? text.slice(0, 200) + '\u2026' : text });
  res.json({ id });
}));
app.delete('/api/requests/:id', need('boss'), wrap(async (req, res) => {
  const r = (await pool.query('SELECT r.id FROM requests r JOIN objects o ON o.id=r.object_id WHERE r.id=$1 AND o.firm_id=$2', [Number(req.params.id) || 0, req.fid])).rows[0];
  if (!r) return fail(req, res, 404, 'notfound');
  await pool.query('DELETE FROM requests WHERE id=$1', [r.id]); res.json({ ok: true });
}));

/* O'z ismini o'zgartirish (hamma uchun) */
app.put('/api/me', wrap(async (req, res) => {
  const name = str((req.body || {}).full_name, 80); if (!name) return bad(req, res, 'fullname');
  await pool.query('UPDATE users SET full_name=$1 WHERE id=$2', [name, req.user.id]); res.json({ ok: true });
}));

/* Xodim o'z ish joylarini qo'shadi va o'chiradi: faqat biriktirilgan obyektlari ichida */
app.post('/api/places', need('foreman', 'worker', 'supply'), wrap(async (req, res) => {
  const b = req.body || {}, part = str(b.part, 60), ob = await objExists(b.object_id, req.fid);
  if (!ob) return bad(req, res, 'objreq');
  if (!(await userObjs(req.user.id, req.fid)).includes(ob.id)) return fail(req, res, 403, 'objnot');
  if (!part) return bad(req, res, 'reqpart');
  await addPlace(req.user.id, ob.id, part); res.json({ ok: true });
}));
app.delete('/api/places/:id', need('foreman', 'worker', 'supply'), wrap(async (req, res) => {
  await pool.query('DELETE FROM user_places WHERE id=$1 AND user_id=$2', [Number(req.params.id) || 0, req.user.id]); res.json({ ok: true });
}));

/* Xodimlar: faqat boshliq. Boshliq har qanday firmaning xodimini va boshqa boshliqlarni boshqaradi, boshqa firmaning prorabi/xodimiga tegmaydi */
const userInScope = async (id, fid) => (await pool.query("SELECT id,role,firm_id FROM users WHERE id=$1 AND (firm_id=$2 OR role='boss')", [id, fid])).rows[0];
const pickFirm = async (want, def) => { const w = Number(want) || 0; return w && (await pool.query('SELECT id FROM firms WHERE id=$1', [w])).rows[0] ? w : def; };
app.post('/api/users', need('boss'), wrap(async (req, res) => {
  const b = req.body || {}, login = normLogin(b.login), name = str(b.full_name, 80), pass = String(b.password || '');
  if (!loginOk(login)) return bad(req, res, 'login');
  if (!name) return bad(req, res, 'fullname');
  if (pass.length < 6 || pass.length > 100) return bad(req, res, 'passlen');
  if (!ROLES.includes(b.role)) return bad(req, res, 'role');
  const prof = b.role === 'worker' ? str(b.profession, 40) : '';
  const ufid = b.role === 'boss' ? null : await pickFirm(b.firm_id, req.fid);
  let nu;
  try {
    nu = (await pool.query('INSERT INTO users(login,pass_hash,full_name,position,role,firm_id,profession) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id', [login, hashPass(pass), name, str(b.position, 60), b.role, ufid, prof])).rows[0];
  } catch (e) { if (e.code === '23505') return bad(req, res, 'taken'); throw e; }
  if (nu && b.role !== 'boss') await setUserObjs(nu.id, ufid, b.objs, req.user.full_name);
  res.json({ ok: true });
}));
app.put('/api/users/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body || {}, name = str(b.full_name, 80);
  if (!name) return bad(req, res, 'fullname');
  if (!ROLES.includes(b.role)) return bad(req, res, 'role');
  const active = b.active !== false;
  if (id === req.user.id && (b.role !== 'boss' || !active)) return bad(req, res, 'selfrole');
  if (b.password && (String(b.password).length < 6 || String(b.password).length > 100)) return bad(req, res, 'passlen');
  const tu = await userInScope(id, req.fid);
  if (!tu) return fail(req, res, 404, 'notfound');
  const ufid = b.role === 'boss' ? null : await pickFirm(b.firm_id, tu.firm_id || req.fid);
  await pool.query('UPDATE users SET full_name=$1,position=$2,role=$3,active=$4,firm_id=$6,profession=$7 WHERE id=$5', [name, str(b.position, 60), b.role, active, id, ufid, b.role === 'worker' ? str(b.profession, 40) : '']);
  if (b.role === 'boss') await pool.query('DELETE FROM user_objects WHERE user_id=$1', [id]);
  else if (Array.isArray(b.objs)) await setUserObjs(id, ufid, b.objs, req.user.full_name);
  else if (ufid !== tu.firm_id) await setUserObjs(id, ufid, [], req.user.full_name);
  if (b.password) await pool.query('UPDATE users SET pass_hash=$1, tok_from=$3, tok_keep=$4 WHERE id=$2', [hashPass(String(b.password)), id, Date.now(), id === req.user.id ? tokId(req.tk) : '']);
  res.json({ ok: true });
}));
app.delete('/api/users/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (id === req.user.id) return bad(req, res, 'selfdel');
  if (!(await userInScope(id, req.fid))) return fail(req, res, 404, 'notfound');
  await pool.query('DELETE FROM users WHERE id=$1', [id]); res.json({ ok: true });
}));

/* ---------- Ishchilar, davomat, oylik va hisobotlar ---------- */
/* Ishchilar (loginsiz): ro'yxatni boshliq va prorab yuritadi, kunlik haqni va to'lovlarni faqat boshliq ko'radi */
app.get('/api/crew', need('boss'), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  let m = str(req.query.month, 7); if (!validMonth(m)) m = todayUTC().slice(0, 7);
  res.json(await crewStatement(m, req.user.role === 'boss', req.fid));
}));
function crewBody(b, boss) {
  b = b || {};
  const name = str(b.name, 80); if (!name) return { err: 'crewname' };
  const o = { name, trade: str(b.trade, 60), phone: str(b.phone, 30) };
  if (boss && b.rate !== undefined && b.rate !== null && b.rate !== '') {
    const r = Math.round(Number(b.rate)); if (!(r >= 0 && r <= 1e9)) return { err: 'crewrate' }; o.rate = r;
  }
  return o;
}
app.post('/api/crew/workers', need('boss'), wrap(async (req, res) => {
  const b = crewBody(req.body, req.user.role === 'boss'); if (b.err) return bad(req, res, b.err);
  const r = await pool.query('INSERT INTO crew(name,trade,phone,rate,firm_id) VALUES($1,$2,$3,$4,$5) RETURNING id', [b.name, b.trade, b.phone, b.rate || 0, req.fid]);
  res.json({ id: r.rows[0].id });
}));
app.put('/api/crew/workers/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, boss = req.user.role === 'boss';
  const cur = (await pool.query('SELECT id,rate FROM crew WHERE id=$1 AND firm_id=$2', [id, req.fid])).rows[0];
  if (!cur) return fail(req, res, 404, 'notfound');
  const b = crewBody(req.body, boss); if (b.err) return bad(req, res, b.err);
  const active = (req.body || {}).active !== false;
  await pool.query('UPDATE crew SET name=$1,trade=$2,phone=$3,active=$4 WHERE id=$5', [b.name, b.trade, b.phone, active, id]);
  if (b.rate !== undefined && b.rate !== num(cur.rate)) {
    await pool.query('UPDATE crew SET rate=$1 WHERE id=$2', [b.rate, id]);
    // Yangi kunlik haq shu oyning boshidan qo'llanadi, oldingi oylar o'zgarmaydi
    await pool.query('UPDATE crew_att SET rate=$1 WHERE worker_id=$2 AND date >= $3', [b.rate, id, todayUTC().slice(0, 7) + '-01']);
  }
  res.json({ ok: true });
}));
app.delete('/api/crew/workers/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await pool.query('SELECT id FROM crew WHERE id=$1 AND firm_id=$2', [id, req.fid])).rows[0]) return fail(req, res, 404, 'notfound');
  const a = await pool.query('SELECT count(*)::int AS n FROM crew_att WHERE worker_id=$1', [id]);
  const p = await pool.query('SELECT count(*)::int AS n FROM crew_pay WHERE worker_id=$1', [id]);
  if (a.rows[0].n > 0 || p.rows[0].n > 0) return bad(req, res, 'crewhas');
  await pool.query('DELETE FROM crew WHERE id=$1', [id]); res.json({ ok: true });
}));

/* Davomat: ishchi + obyekt + kun uchun 0 (kelmadi), 0.5 (yarim kun) yoki 1 (to'liq kun). Bir kunda jami 1 dan oshmaydi */
app.put('/api/crew/att', need('boss'), wrap(async (req, res) => {
  const b = req.body || {}, wid = Number(b.worker_id) || 0, oid = Number(b.object_id) || 0, date = str(b.date, 10), units = Number(b.units);
  if (![0, 0.5, 1].includes(units)) return bad(req, res, 'crewunits');
  if (!validDate(date)) return bad(req, res, 'expdate');
  const w = (await pool.query('SELECT id,rate,active FROM crew WHERE id=$1 AND firm_id=$2', [wid, req.fid])).rows[0];
  if (!w) return fail(req, res, 404, 'notfound');
  if (!(await objExists(oid, req.fid))) return bad(req, res, 'objreq');
  const tdy = todayUTC();
  if (date > addDays(tdy, 1) || (req.user.role !== 'boss' && date < addDays(tdy, -15))) return bad(req, res, 'crewdate');
  if (units > 0) {
    if (!w.active) return bad(req, res, 'crewinact');
    const o = await pool.query('SELECT units FROM crew_att WHERE worker_id=$1 AND date=$2 AND object_id<>$3', [wid, date, oid]);
    if (o.rows.reduce((a, x) => a + num(x.units), 0) + units > 1.0001) return bad(req, res, 'crewday');
  }
  await pool.query('DELETE FROM crew_att WHERE worker_id=$1 AND date=$2 AND object_id=$3', [wid, date, oid]);
  if (units > 0) await pool.query('INSERT INTO crew_att(worker_id,object_id,date,units,rate,by_user) VALUES($1,$2,$3,$4,$5,$6)', [wid, oid, date, units, num(w.rate), req.user.id]);
  res.json({ ok: true });
}));

/* To'lovlar (avans va oylik): faqat boshliq */
app.post('/api/crew/pay', need('boss'), wrap(async (req, res) => {
  const b = req.body || {}, wid = Number(b.worker_id) || 0, amount = Math.round(Number(b.amount)), date = str(b.date, 10) || todayUTC();
  if (!(amount > 0) || amount > 1e12) return bad(req, res, 'payamt');
  if (!validDate(date) || date > addDays(todayUTC(), 1)) return bad(req, res, 'expdate');
  if (!(await pool.query('SELECT id FROM crew WHERE id=$1 AND firm_id=$2', [wid, req.fid])).rows[0]) return fail(req, res, 404, 'notfound');
  const r = await pool.query('INSERT INTO crew_pay(worker_id,date,amount,kind,note,by_user) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
    [wid, date, amount, b.kind === 'salary' ? 'salary' : 'advance', str(b.note, 200), req.user.id]);
  res.json({ id: r.rows[0].id });
}));
app.delete('/api/crew/pay/:id', need('boss'), wrap(async (req, res) => {
  const pid = Number(req.params.id) || 0;
  const pp = (await pool.query('SELECT p.id FROM crew_pay p JOIN crew c ON c.id=p.worker_id WHERE p.id=$1 AND c.firm_id=$2', [pid, req.fid])).rows[0];
  if (!pp) return fail(req, res, 404, 'notfound');
  await pool.query('DELETE FROM crew_pay WHERE id=$1', [pid]); res.json({ ok: true });
}));

/* Ish to'lovlari: obyekt ichida, qaysi ish uchun kimga qancha berilgani. Faqat boshliq */
async function wpBody(b, fid) {
  b = b || {};
  const title = str(b.title, 80), who = str(b.who, 80), amount = Math.round(Number(b.amount)), date = str(b.date, 10) || todayUTC();
  if (!title) return { err: 'wptitle' };
  if (!who) return { err: 'wpwho' };
  if (!(amount > 0) || amount > 1e12) return { err: 'payamt' };
  if (!validDate(date) || date > addDays(todayUTC(), 1)) return { err: 'expdate' };
  const ob = await objExists(b.object_id, fid); if (!ob) return { err: 'objreq' };
  let wid = null;
  if (b.work_id) { const w = (await pool.query('SELECT id FROM works WHERE id=$1 AND object_id=$2 AND firm_id=$3', [Number(b.work_id) || 0, ob.id, fid])).rows[0]; if (w) wid = w.id; }
  return { title, who, amount, date, note: str(b.note, 200), oid: ob.id, wid };
}
app.post('/api/workpay', need('boss'), wrap(async (req, res) => {
  const b = await wpBody(req.body, req.fid); if (b.err) return bad(req, res, b.err);
  const r = await pool.query('INSERT INTO work_pay(object_id,work_id,firm_id,title,who,amount,date,note,by_user) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
    [b.oid, b.wid, req.fid, b.title, b.who, b.amount, b.date, b.note, req.user.id]);
  res.json({ id: r.rows[0].id });
}));
app.put('/api/workpay/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await pool.query('SELECT id FROM work_pay WHERE id=$1 AND firm_id=$2', [id, req.fid])).rows[0]) return fail(req, res, 404, 'notfound');
  const b = await wpBody(req.body, req.fid); if (b.err) return bad(req, res, b.err);
  await pool.query('UPDATE work_pay SET object_id=$1,work_id=$2,title=$3,who=$4,amount=$5,date=$6,note=$7 WHERE id=$8 AND firm_id=$9',
    [b.oid, b.wid, b.title, b.who, b.amount, b.date, b.note, id, req.fid]);
  res.json({ ok: true });
}));
app.delete('/api/workpay/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await pool.query('SELECT id FROM work_pay WHERE id=$1 AND firm_id=$2', [id, req.fid])).rows[0]) return fail(req, res, 404, 'notfound');
  await pool.query('DELETE FROM work_pay WHERE id=$1', [id]); res.json({ ok: true });
}));

/* Hisobot: tekshiradi va 10 daqiqalik yuklab olish havolasini beradi */
app.post('/api/report/link', need('boss'), wrap(async (req, res) => {
  const b = req.body || {}, fmt = b.fmt === 'pdf' ? 'pdf' : b.fmt === 'xlsx' ? 'xlsx' : '';
  if (!fmt) return bad(req, res, 'repbad');
  if ((fmt === 'xlsx' && !ExcelJS) || (fmt === 'pdf' && !PDFDoc)) return bad(req, res, 'repnolib');
  const p = { type: b.type, fmt, lang: lang(req), firm: req.fid };
  if (b.type === 'object') {
    p.object_id = Number(b.object_id) || 0; p.from = str(b.from, 10); p.to = str(b.to, 10);
    if (!validDate(p.from) || !validDate(p.to) || p.from > p.to || addDays(p.from, 1100) < p.to) return bad(req, res, 'repbad');
    if (!(await objExists(p.object_id, req.fid))) return bad(req, res, 'objreq');
  } else if (b.type === 'payroll') {
    p.month = str(b.month, 7); if (!validMonth(p.month)) return bad(req, res, 'repbad');
  } else return bad(req, res, 'repbad');
  res.json({ url: '/api/dl/' + signDl({ u: req.user.id, p, e: Date.now() + 10 * 60e3 }) });
}));

app.post('/api/password', wrap(async (req, res) => {
  const b = req.body || {}, np = String(b.new || '');
  if (limited('pw' + req.user.id)) return fail(req, res, 429, 'toomany');
  if (!checkPass(String(b.old || '').slice(0, 200), req.user.pass_hash)) { strike('pw' + req.user.id); return bad(req, res, 'oldpass'); }
  if (np.length < 6 || np.length > 100) return bad(req, res, 'passlen');
  await pool.query('UPDATE users SET pass_hash=$1, tok_from=$3, tok_keep=$4 WHERE id=$2', [hashPass(np), req.user.id, Date.now(), tokId(req.tk)]); res.json({ ok: true });
}));
app.put('/api/firm', need('boss'), wrap(async (req, res) => {
  const f = str((req.body || {}).firm, 60); if (!f) return bad(req, res, 'firm');
  await pool.query('UPDATE firms SET name=$1 WHERE id=$2', [f, req.fid]); res.json({ ok: true });
}));
/* Firma qo'shish va o'chirish: faqat boshliq (egasi). O'chirish faqat bo'sh firmani */
app.post('/api/firms', need('boss'), wrap(async (req, res) => {
  const f = str((req.body || {}).name, 60); if (!f) return bad(req, res, 'firm');
  const used = (await pool.query('SELECT reg_code FROM firms')).rows.map(x => String(x.reg_code).toLowerCase());
  let code = ''; do { code = String(crypto.randomInt(100000, 1000000)); } while (used.includes(code));
  const r = await pool.query('INSERT INTO firms(name,reg_code) VALUES($1,$2) RETURNING id', [f, code]);
  res.json({ id: r.rows[0].id });
}));
app.delete('/api/firms/:id', need('boss'), wrap(async (req, res) => {
  const id = Number(req.params.id) || 0, cnt = async (sql) => (await pool.query(sql, [id])).rows[0].n;
  if (!(await pool.query('SELECT id FROM firms WHERE id=$1', [id])).rows[0]) return fail(req, res, 404, 'notfound');
  if ((await pool.query('SELECT count(*)::int AS n FROM firms')).rows[0].n < 2) return bad(req, res, 'firmlast');
  const n = (await cnt('SELECT count(*)::int AS n FROM objects WHERE firm_id=$1')) + (await cnt('SELECT count(*)::int AS n FROM expenses WHERE firm_id=$1')) +
    (await cnt('SELECT count(*)::int AS n FROM works WHERE firm_id=$1')) + (await cnt('SELECT count(*)::int AS n FROM crew WHERE firm_id=$1')) +
    (await cnt("SELECT count(*)::int AS n FROM users WHERE firm_id=$1 AND role<>'boss'"));
  if (n > 0) return bad(req, res, 'firmhas');
  await pool.query('DELETE FROM firms WHERE id=$1', [id]); res.json({ ok: true });
}));
// Ro'yxatdan o'tish kodi (bo'sh = ro'yxatdan o'tish yopiq)
app.put('/api/regcode', need('boss'), wrap(async (req, res) => {
  const c = str((req.body || {}).code, 30).replace(/\s+/g, '');
  if (c && c.length < 4) return bad(req, res, 'codelen');
  if (c) {
    const o = (await pool.query("SELECT id,reg_code FROM firms WHERE id<>$1 AND reg_code<>''", [req.fid])).rows;
    if (o.some(x => String(x.reg_code).toLowerCase() === c.toLowerCase())) return bad(req, res, 'codetaken');
  }
  await pool.query('UPDATE firms SET reg_code=$1 WHERE id=$2', [c, req.fid]); res.json({ ok: true });
}));

/* ---------- Telegram bot (ixtiyoriy) ---------- */
const BOT_TEXT = {
  uz: {
    start: "Assalomu alaykum! {APP} botiga xush kelibsiz.\n\nPastdagi tugmani bosib mini appga kiring: zayavka yuboring yoki boshliq bergan xaridni bajaring. Boshliq obyektlar, xarajatlar va ishlar hisobini yuritadi.\n\nLogin va parolingiz bo'lmasa, ilovada \"Ro'yxatdan o'tish\" ni bosing va boshliqdan kod so'rang.",
    more: 'Ishni davom ettirish uchun tugmani bosing.', btn: 'Mini appni ochish',
    linkok: "\u2705 Telegram ulandi. Endi zayavkalar va xabarlar telefoningizga shu yerga, Telegram ovozi bilan keladi.",
    linkbad: "Havola eskirgan. Ilovada Profil bo'limidan \"Telegramga ulash\" tugmasini qaytadan bosing.",
    desc: "{APP} boti. Mini appga kirib ishni boshlash uchun START tugmasini bosing."
  },
  ru: {
    start: "Здравствуйте! Добро пожаловать в бот {APP}.\n\nНажмите кнопку ниже и откройте мини-приложение: отправляйте заявки или выполняйте поручения на покупку. Руководитель ведёт учёт объектов, расходов и работ.\n\nЕсли у вас ещё нет логина и пароля, нажмите в приложении «Регистрация» и спросите код у руководителя.",
    more: 'Нажмите кнопку, чтобы продолжить работу.', btn: 'Открыть мини-приложение',
    linkok: "\u2705 Telegram подключён. Теперь заявки и сообщения будут приходить на телефон сюда, со звуком Telegram.",
    linkbad: "Ссылка устарела. В приложении откройте «Профиль» и нажмите «Подключить Telegram» ещё раз.",
    desc: "Бот {APP}. Нажмите START, откройте мини-приложение и начинайте работу."
  },
  en: {
    start: "Hello! Welcome to the {APP} bot.\n\nTap the button below to open the mini app and get started: add expenses per site, attach photos, check job progress, send purchase requests.\n\nIf you do not have a login yet, tap \"Create an account\" in the app and ask your boss for the code.",
    more: 'Tap the button to continue.', btn: 'Open mini app',
    linkok: "\u2705 Telegram connected. Requests and updates will now arrive here on your phone, with the Telegram sound.",
    linkbad: "This link has expired. In the app, open Profile and tap \"Connect Telegram\" again.",
    desc: "{APP} bot. Tap START and open the mini app to begin."
  }
};
for (const l of LANGS) for (const k of Object.keys(BOT_TEXT[l])) BOT_TEXT[l][k] = String(BOT_TEXT[l][k]).split('{APP}').join(APP_NAMES[l]);
const botLang = m => { const c = String((m.from && m.from.language_code) || '').slice(0, 2).toLowerCase(); return c === 'ru' ? 'ru' : 'uz'; };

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
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: APP_NAME.slice(0, 16), web_app: { url: WEBAPP } } });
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
