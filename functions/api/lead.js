/**
 * Cloudflare Pages Function → POST /api/lead
 * Принимает заявку с лендинга и отправляет её в Telegram-бот.
 *
 * Переменные окружения (Cloudflare Pages → Settings → Environment variables):
 *   TELEGRAM_BOT_TOKEN — токен бота (обязательно, тип: Secret)
 *   TELEGRAM_CHAT_ID   — id чата/канала тренера (необязательно;
 *                        если не задан, функция возьмёт последний чат,
 *                        который написал боту /start)
 */

const MAX_COMMENT = 400;
const MAX_NAME = 60;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*"
    }
  });

const esc = (s) =>
  String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const digits = (s) => (s || "").replace(/\D/g, "");

/* --- антиспам: не больше 5 заявок с одного IP за 10 минут ------------- */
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

/* --- если chat_id не задан в env: берём последний чат бота ------------ */
async function discoverChatId(token) {
  const r = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=10`, {
    method: "GET"
  });
  const d = await r.json().catch(() => null);
  if (!d || !d.ok || !Array.isArray(d.result)) return null;
  for (let i = d.result.length - 1; i >= 0; i--) {
    const u = d.result[i];
    const chat =
      (u.message && u.message.chat) ||
      (u.channel_post && u.channel_post.chat) ||
      (u.my_chat_member && u.my_chat_member.chat) ||
      (u.edited_message && u.edited_message.chat);
    if (chat && chat.id) return String(chat.id);
  }
  return null;
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ ok: false, error: "bad_json" }, 400);
  }

  /* honeypot: реальные люди его не видят */
  if (body.company) return json({ ok: true, spam: true });

  const name = String(body.name || "").trim().slice(0, MAX_NAME);
  const phoneRaw = String(body.phone || "");
  const phoneDigits = digits(phoneRaw);

  if (name.length < 2) return json({ ok: false, error: "name" }, 422);
  if (phoneDigits.length !== 11) return json({ ok: false, error: "phone" }, 422);

  /* слишком быстрая отправка — почти наверняка бот */
  const ts = Number(body.ts || 0);
  if (ts && Date.now() - ts < 1200) return json({ ok: false, error: "too_fast" }, 429);

  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for") ||
    "unknown";
  if (rateLimited(ip)) return json({ ok: false, error: "rate_limited" }, 429);

  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return json({ ok: false, error: "no_token" }, 500);

  let chatIds = String(env.TELEGRAM_CHAT_ID || "")
    .split(/[,\s]+/)
    .filter(Boolean);

  if (!chatIds.length) {
    const discovered = await discoverChatId(token);
    if (!discovered) return json({ ok: false, error: "no_chat" }, 500);
    chatIds = [discovered];
  }

  const phone = `+7 (${phoneDigits.slice(1, 4)}) ${phoneDigits.slice(4, 7)}-${phoneDigits.slice(7, 9)}-${phoneDigits.slice(9, 11)}`;
  const now = new Date().toLocaleString("ru-RU", { timeZone: "Asia/Yekaterinburg" });

  const lines = [
    "🥊 <b>Новая заявка с сайта UNDERDOG</b>",
    "",
    `👤 <b>Имя:</b> ${esc(name)}`,
    `📞 <b>Телефон:</b> ${esc(phone)}`,
    `🥋 <b>Направление:</b> ${esc(body.direction || "— подобрать")}`,
    `🎂 <b>Возраст:</b> ${esc(body.age || "—")}`,
    `🕘 <b>Удобное время:</b> ${esc(body.slot || "— не важно")}`,
    `💬 <b>Комментарий:</b> ${esc((body.comment || "").slice(0, MAX_COMMENT) || "—")}`,
    "",
    `🕐 ${esc(now)} (ЕКБ)`,
    `🌐 ${esc(String(body.page || "").slice(0, 180))}`
  ];

  const text = lines.join("\n");
  const results = await Promise.all(
    chatIds.map(async (chatId) => {
      try {
        const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: "HTML",
            disable_web_page_preview: true,
            reply_markup: {
              inline_keyboard: [[{ text: "📞 Позвонить", url: `tel:${phoneDigits}` }]]
            }
          })
        });
        const d = await r.json().catch(() => null);
        return !!(d && d.ok);
      } catch (e) {
        return false;
      }
    })
  );

  if (!results.some(Boolean)) return json({ ok: false, error: "telegram_failed" }, 502);
  return json({ ok: true });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type"
    }
  });
}

export async function onRequestGet() {
  return json({ ok: false, error: "use_post" }, 405);
}
