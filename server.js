/**
 * server.js — мини-сервер на Node без зависимостей.
 * Отдаёт статику и обрабатывает POST /api/lead (заявка в Telegram).
 *
 * Запуск:  node server.js        → http://localhost:3000
 * Переменные: см. .env.example (читаются из .env в папке проекта)
 *
 * Подходит для VPS, Timeweb, Beget VPS, Railway, Render и т. п.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

/* ----------------------------- .env ------------------------------- */
const env = Object.assign({}, process.env);
try {
  const raw = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  raw.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m) return;
    if (!env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  });
} catch (e) { /* .env не обязателен */ }

const TOKEN = env.TELEGRAM_BOT_TOKEN || "";
const CHAT_ID = env.TELEGRAM_CHAT_ID || "";
const PORT = Number(env.PORT || 3000);

/* --------------------------- helpers ------------------------------ */
const ROOT = __dirname;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8"
};

const esc = (s) =>
  String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const digits = (s) => (s || "").replace(/\D/g, "");

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const win = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
}

function send(res, status, data, headers) {
  res.writeHead(status, Object.assign({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }, headers || {}));
  res.end(typeof data === "string" ? data : JSON.stringify(data));
}

async function tg(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: payload ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined
  });
  return r.json();
}

async function resolveChatIds() {
  if (CHAT_ID) return CHAT_ID.split(/[,\s]+/).filter(Boolean);
  const d = await tg("getUpdates", null);
  if (!d || !d.ok || !Array.isArray(d.result)) return [];
  for (let i = d.result.length - 1; i >= 0; i--) {
    const u = d.result[i];
    const chat =
      (u.message && u.message.chat) ||
      (u.channel_post && u.channel_post.chat) ||
      (u.my_chat_member && u.my_chat_member.chat);
    if (chat && chat.id) return [String(chat.id)];
  }
  return [];
}

async function handleLead(req, res) {
  let body = "";
  req.on("data", (c) => {
    body += c;
    if (body.length > 20000) req.destroy();
  });
  req.on("end", async () => {
    let data;
    try { data = JSON.parse(body || "{}"); }
    catch (e) { return send(res, 400, { ok: false, error: "bad_json" }); }

    if (data.company) return send(res, 200, { ok: true, spam: true });

    const name = String(data.name || "").trim().slice(0, 60);
    const phoneDigits = digits(data.phone);
    if (name.length < 2) return send(res, 422, { ok: false, error: "name" });
    if (phoneDigits.length !== 11) return send(res, 422, { ok: false, error: "phone" });

    const ts = Number(data.ts || 0);
    if (ts && Date.now() - ts < 1200) return send(res, 429, { ok: false, error: "too_fast" });

    const ip = (req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] ||
      req.socket.remoteAddress || "unknown").toString().split(",")[0];
    if (rateLimited(ip)) return send(res, 429, { ok: false, error: "rate_limited" });

    if (!TOKEN) return send(res, 500, { ok: false, error: "no_token" });

    const chatIds = await resolveChatIds();
    if (!chatIds.length) return send(res, 500, { ok: false, error: "no_chat" });

    const phone = `+7 (${phoneDigits.slice(1, 4)}) ${phoneDigits.slice(4, 7)}-${phoneDigits.slice(7, 9)}-${phoneDigits.slice(9, 11)}`;
    const now = new Date().toLocaleString("ru-RU", { timeZone: "Asia/Yekaterinburg" });

    const text = [
      "🥊 <b>Новая заявка с сайта UNDERDOG</b>",
      "",
      `👤 <b>Имя:</b> ${esc(name)}`,
      `📞 <b>Телефон:</b> ${esc(phone)}`,
      `🥋 <b>Направление:</b> ${esc(data.direction || "— подобрать")}`,
      `🎂 <b>Возраст:</b> ${esc(data.age || "—")}`,
      `🕘 <b>Удобное время:</b> ${esc(data.slot || "— не важно")}`,
      `💬 <b>Комментарий:</b> ${esc(String(data.comment || "").slice(0, 400) || "—")}`,
      "",
      `🕐 ${esc(now)} (ЕКБ)`,
      `🌐 ${esc(String(data.page || "").slice(0, 180))}`
    ].join("\n");

    let delivered = 0;
    for (const chatId of chatIds) {
      try {
        const r = await tg("sendMessage", {
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [[{ text: "📞 Позвонить", url: `tel:${phoneDigits}` }]] }
        });
        if (r && r.ok) delivered++;
        else console.error("[tg]", JSON.stringify(r));
      } catch (e) { console.error("[tg]", e.message); }
    }

    if (!delivered) return send(res, 502, { ok: false, error: "telegram_failed" });
    send(res, 200, { ok: true });
  });
}

/* --------------------------- static ------------------------------- */
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(ROOT, rel));

  if (!file.startsWith(ROOT) || file.includes("node_modules") || file.startsWith(path.join(ROOT, "functions")) ||
      file.startsWith(path.join(ROOT, ".git"))) {
    return send(res, 403, { ok: false, error: "forbidden" });
  }

  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      return fs.stat(path.join(ROOT, "index.html"), (e2, s2) => {
        if (e2) return send(res, 404, { ok: false, error: "not_found" });
        res.writeHead(200, { "content-type": MIME[".html"], "cache-control": "no-cache" });
        fs.createReadStream(path.join(ROOT, "index.html")).pipe(res);
      });
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600"
    });
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------------------------- server ------------------------------ */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/lead") {
    if (req.method === "OPTIONS") return send(res, 204, "", { "access-control-allow-origin": "*" });
    if (req.method !== "POST") return send(res, 405, { ok: false, error: "use_post" });
    return handleLead(req, res);
  }

  if (url.pathname === "/api/health") {
    return send(res, 200, { ok: true, token: !!TOKEN, chat: !!CHAT_ID });
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`Underdog landing → http://localhost:${PORT}`);
  console.log(`Telegram token: ${TOKEN ? "задан" : "НЕ задан (см. .env)"}`);
});
