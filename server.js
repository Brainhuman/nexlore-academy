require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { Pool } = require("pg");
const { OAuth2Client } = require("google-auth-library");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false });
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const teachers = [
  { id: 1, name: "آوا رضایی", languages: ["en","fr"], level: "advanced", style: ["warm","supportive"], strengths: ["conversation","general"], bio: "خونگرم، صبور و متخصص مکالمه روان و اعتمادبه‌نفس" },
  { id: 2, name: "آرمان نادری", languages: ["en","de"], level: "advanced", style: ["serious","structured"], strengths: ["ielts","toefl","academic"], bio: "منظم و نتیجه‌گرا؛ مناسب آمادگی آزمون و مسیر دانشگاهی" },
  { id: 3, name: "سارا کیانی", languages: ["fr"], level: "intermediate", style: ["creative","warm"], strengths: ["conversation","travel"], bio: "خلاق و پرانرژی؛ تمرکز بر مکالمه روزمره و سفر" },
  { id: 4, name: "نیما فرهمند", languages: ["en"], level: "advanced", style: ["friendly","patient"], strengths: ["duolingo","conversation"], bio: "صبور و دوستانه؛ مناسب تقویت مکالمه و آزمون دولینگو" },
  { id: 5, name: "لیلا مرادی", languages: ["de"], level: "advanced", style: ["serious","patient"], strengths: ["migration","general"], bio: "دقیق و آرام؛ مناسب زبان آلمانی و اهداف مهاجرتی" },
  { id: 6, name: "هانا پارک", languages: ["ko","en"], level: "advanced", style: ["creative","supportive"], strengths: ["conversation","travel"], bio: "خلاق و تعاملی؛ مناسب یادگیری کره‌ای و مکالمه" },
  { id: 7, name: "کیان شریفی", languages: ["en","de"], level: "intermediate", style: ["friendly","structured"], strengths: ["school","academic"], bio: "دوستانه و منظم؛ مناسب دانش‌آموزان و مسیر تحصیلی" },
  { id: 8, name: "مریم احمدی", languages: ["fr","en"], level: "advanced", style: ["warm","patient"], strengths: ["academic","conversation"], bio: "حمایتگر و دقیق؛ مناسب مکالمه و زبان دانشگاهی" },
  { id: 9, name: "پارسا زمانی", languages: ["en"], level: "intermediate", style: ["energetic","friendly"], strengths: ["travel","conversation"], bio: "پرانرژی و کاربردی؛ تمرکز بر موقعیت‌های واقعی" },
  { id: 10, name: "رها موسوی", languages: ["ko","fr"], level: "advanced", style: ["serious","creative"], strengths: ["academic","general"], bio: "ترکیبی از برنامه‌ریزی دقیق و فعالیت‌های خلاقانه" }
];

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY, full_name TEXT NOT NULL, email TEXT UNIQUE,
      phone TEXT UNIQUE, password_hash TEXT, google_sub TEXT UNIQUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS consultations (
      id BIGSERIAL PRIMARY KEY, full_name TEXT NOT NULL, phone TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS enrollments (
      id BIGSERIAL PRIMARY KEY, user_id BIGINT REFERENCES users(id),
      language TEXT NOT NULL, course_sessions INTEGER NOT NULL,
      amount INTEGER NOT NULL, status TEXT DEFAULT 'pending',
      authority TEXT, ref_id TEXT, created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

function signUser(user) {
  return jwt.sign({ id: user.id, name: user.full_name, role: "user" }, process.env.JWT_SECRET, { expiresIn: "7d" });
}
function auth(req, res, next) {
  try {
    const token = req.cookies.nexlore_session;
    if (!token) return res.status(401).json({ error: "ابتدا وارد حساب کاربری شوید." });
    req.auth = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch { return res.status(401).json({ error: "نشست شما معتبر نیست؛ دوباره وارد شوید." }); }
}
function adminAuth(req, res, next) {
  try {
    const token = req.cookies.nexlore_admin;
    if (!token) return res.status(401).json({ error: "دسترسی مدیر تأیید نشد." });
    const data = jwt.verify(token, process.env.JWT_SECRET);
    if (data.role !== "admin") throw new Error("role");
    req.auth = data; next();
  } catch { return res.status(401).json({ error: "نام کاربری یا نشست مدیر معتبر نیست." }); }
}
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" };

app.get("/api/config", (req, res) => res.json({
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID),
  paymentEnabled: Boolean(process.env.ZARINPAL_MERCHANT_ID),
  appName: "Nexlore Academy"
}));

app.post("/api/register", async (req, res) => {
  try {
    const { fullName, email, phone, password } = req.body;
    if (!fullName?.trim() || !phone?.trim() || !password || password.length < 8)
      return res.status(400).json({ error: "نام، شماره تماس و رمز حداقل ۸ کاراکتری الزامی است." });
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      "INSERT INTO users(full_name,email,phone,password_hash) VALUES($1,$2,$3,$4) RETURNING id,full_name,email,phone",
      [fullName.trim(), email?.trim() || null, phone.trim(), hash]
    );
    res.cookie("nexlore_session", signUser(result.rows[0]), cookieOptions);
    res.json({ user: result.rows[0] });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "این شماره تماس یا ایمیل قبلاً ثبت شده است." });
    console.error(e); res.status(500).json({ error: "ثبت‌نام انجام نشد. دوباره تلاش کنید." });
  }
});

app.post("/api/login", async (req, res) => {
  const { identifier, password } = req.body;
  const r = await pool.query("SELECT * FROM users WHERE phone=$1 OR email=$1 LIMIT 1", [identifier || ""]);
  if (!r.rowCount || !r.rows[0].password_hash || !(await bcrypt.compare(password || "", r.rows[0].password_hash)))
    return res.status(401).json({ error: "اطلاعات ورود صحیح نیست." });
  res.cookie("nexlore_session", signUser(r.rows[0]), cookieOptions);
  res.json({ user: { full_name: r.rows[0].full_name, email: r.rows[0].email } });
});

app.post("/api/google", async (req, res) => {
  try {
    if (!process.env.GOOGLE_CLIENT_ID) return res.status(503).json({ error: "ورود گوگل هنوز پیکربندی نشده است." });
    const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: process.env.GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    if (!p.email_verified) return res.status(401).json({ error: "ایمیل گوگل تأیید نشده است." });
    const r = await pool.query(`
      INSERT INTO users(full_name,email,google_sub) VALUES($1,$2,$3)
      ON CONFLICT (email) DO UPDATE SET google_sub=EXCLUDED.google_sub
      RETURNING id,full_name,email,phone
    `, [p.name || "Nexlore learner", p.email, p.sub]);
    res.cookie("nexlore_session", signUser(r.rows[0]), cookieOptions);
    res.json({ user: r.rows[0] });
  } catch (e) { console.error(e); res.status(401).json({ error: "ورود با گوگل ناموفق بود." }); }
});

app.get("/api/me", auth, async (req, res) => {
  const r = await pool.query("SELECT full_name,email,phone FROM users WHERE id=$1", [req.auth.id]);
  if (!r.rowCount) return res.status(404).json({ error: "کاربر پیدا نشد." });
  res.json({ user: r.rows[0] });
});
app.post("/api/logout", (req, res) => {
  res.clearCookie("nexlore_session", cookieOptions); res.clearCookie("nexlore_admin", cookieOptions); res.json({ ok: true });
});

app.post("/api/consultation", async (req, res) => {
  const { fullName, phone } = req.body;
  if (!fullName?.trim() || !phone?.trim()) return res.status(400).json({ error: "نام و شماره تماس را وارد کنید." });
  await pool.query("INSERT INTO consultations(full_name,phone) VALUES($1,$2)", [fullName.trim(), phone.trim()]);
  res.json({ ok: true, message: "درخواست مشاوره ثبت شد. کارشناسان نکسلور با شما تماس می‌گیرند." });
});

app.get("/api/teachers", (req, res) => {
  const { language } = req.query;
  res.json(teachers.filter(t => !language || t.languages.includes(language)));
});

app.post("/api/admin/login", async (req, res) => {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return res.status(503).json({ error: "اطلاعات مدیر در فایل محیطی سرور تنظیم نشده است." });
  const ok = req.body.username === username && await bcrypt.compare(req.body.password || "", await bcrypt.hash(password, 12));
  if (!ok) return res.status(401).json({ error: "نام کاربری یا رمز عبور اشتباه است." });
  const token = jwt.sign({ role: "admin", name: username }, process.env.JWT_SECRET, { expiresIn: "8h" });
  res.cookie("nexlore_admin", token, cookieOptions); res.json({ ok: true });
});

app.get("/api/admin/data", adminAuth, async (req, res) => {
  const [users, consultations, enrollments] = await Promise.all([
    pool.query("SELECT id,full_name,email,phone,created_at FROM users ORDER BY created_at DESC"),
    pool.query("SELECT id,full_name,phone,created_at FROM consultations ORDER BY created_at DESC"),
    pool.query("SELECT id,language,course_sessions,amount,status,ref_id,created_at FROM enrollments ORDER BY created_at DESC")
  ]);
  res.json({ users: users.rows, consultations: consultations.rows, enrollments: enrollments.rows });
});

app.post("/api/payment/create", auth, async (req, res) => {
  try {
    if (!process.env.ZARINPAL_MERCHANT_ID) return res.status(503).json({ error: "درگاه پرداخت هنوز به حساب پذیرنده متصل نشده است." });
    const { language, sessions } = req.body;
    // Prices shown to learners are in toman; Zarinpal API amounts are in rial.
    const plans = { 24: 145590000, 38: 195000000 };
    const amount = plans[Number(sessions)];
    if (!amount || !["en","de","fr","ko"].includes(language)) return res.status(400).json({ error: "دوره انتخابی معتبر نیست." });
    const ins = await pool.query("INSERT INTO enrollments(user_id,language,course_sessions,amount) VALUES($1,$2,$3,$4) RETURNING id", [req.auth.id, language, Number(sessions), amount]);
    const base = process.env.ZARINPAL_SANDBOX === "false" ? "https://payment.zarinpal.com/pg/v4/payment/request.json" : "https://sandbox.zarinpal.com/pg/v4/payment/request.json";
    const callback = `${process.env.APP_URL}/api/payment/callback?enrollment=${ins.rows[0].id}`;
    const response = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      merchant_id: process.env.ZARINPAL_MERCHANT_ID, amount, description: `Nexlore ${language} ${sessions} sessions`, callback_url: callback
    })});
    const data = await response.json();
    if (data.data?.code !== 100) throw new Error(data.errors?.message || "Payment request failed");
    await pool.query("UPDATE enrollments SET authority=$1 WHERE id=$2", [data.data.authority, ins.rows[0].id]);
    const payBase = process.env.ZARINPAL_SANDBOX === "false" ? "https://payment.zarinpal.com/pg/StartPay/" : "https://sandbox.zarinpal.com/pg/StartPay/";
    res.json({ url: payBase + data.data.authority });
  } catch (e) { console.error(e); res.status(502).json({ error: "اتصال به درگاه پرداخت انجام نشد." }); }
});

app.get("/api/payment/callback", async (req, res) => {
  try {
    const id = Number(req.query.enrollment), authority = req.query.Authority, status = req.query.Status;
    const r = await pool.query("SELECT * FROM enrollments WHERE id=$1 AND authority=$2", [id, authority]);
    if (!r.rowCount || status !== "OK") return res.redirect("/?payment=failed");
    const verifyBase = process.env.ZARINPAL_SANDBOX === "false" ? "https://payment.zarinpal.com/pg/v4/payment/verify.json" : "https://sandbox.zarinpal.com/pg/v4/payment/verify.json";
    const v = await fetch(verifyBase, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      merchant_id: process.env.ZARINPAL_MERCHANT_ID, amount: r.rows[0].amount, authority
    })});
    const data = await v.json();
    if ([100, 101].includes(data.data?.code)) {
      await pool.query("UPDATE enrollments SET status='paid',ref_id=$1 WHERE id=$2", [String(data.data.ref_id), id]);
      return res.redirect("/?payment=success");
    }
    await pool.query("UPDATE enrollments SET status='failed' WHERE id=$1", [id]);
    res.redirect("/?payment=failed");
  } catch (e) { console.error(e); res.redirect("/?payment=failed"); }
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
initDb().then(() => app.listen(PORT, () => console.log(`Nexlore running on ${PORT}`)))
  .catch(err => { console.error("Database initialization failed:", err); process.exit(1); });
