#!/usr/bin/env node
/**
 * scripts/chat-id.js — узнать chat_id для отправки заявок.
 *
 * 1. Откройте бота @UnderdogEkb_bot в Telegram и нажмите /start
 *    (или добавьте бота в нужную группу и напишите там любое сообщение)
 * 2. Запустите:  node scripts/chat-id.js
 * 3. Скопируйте id в переменную окружения TELEGRAM_CHAT_ID
 */

const fs = require("fs");
const path = require("path");

let token = process.env.TELEGRAM_BOT_TOKEN || "";

if (!token) {
  try {
    const raw = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
    const m = raw.match(/^TELEGRAM_BOT_TOKEN\s*=\s*(.+)$/m);
    if (m) token = m[1].trim();
  } catch (e) { /* нет .env */ }
}

if (!token) {
  console.error("Не найден TELEGRAM_BOT_TOKEN (env или .env)");
  process.exit(1);
}

(async () => {
  const me = await (await fetch(`https://api.telegram.org/bot${token}/getMe`)).json();
  console.log("Бот:", me.ok ? `@${me.result.username}` : "ошибка токена");

  const d = await (await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=20`)).json();
  if (!d.ok) { console.error(JSON.stringify(d)); process.exit(1); }

  if (!d.result.length) {
    console.log("\nПока нет сообщений. Напишите боту /start и запустите скрипт снова.");
    process.exit(0);
  }

  const seen = new Map();
  for (const u of d.result) {
    const chat =
      (u.message && u.message.chat) ||
      (u.channel_post && u.channel_post.chat) ||
      (u.my_chat_member && u.my_chat_member.chat);
    if (chat && chat.id) {
      const title = chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(" ");
      seen.set(String(chat.id), `${chat.type} · ${title || "—"}`);
    }
  }

  console.log("\nНайденные чаты:");
  for (const [id, label] of seen) console.log(`  ${id}  —  ${label}`);
  console.log("\nВставьте id в TELEGRAM_CHAT_ID (.env или переменные Cloudflare).");
})();
