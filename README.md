# UNDERDOG — лендинг клуба смешанных единоборств (Екатеринбург)

Одностраничный сайт с записью на тренировку. Заявка уходит **напрямую в Telegram-бота**
`@UnderdogEkb_bot` — без CRM, без сторонних форм и без «почтовых» посредников.

Сделан по той же логике, что и `landing_service_plan`: вся начинка в данных, HTML/CSS/JS
разделены, пресет клуба — один файл.

```
underdog/
├── index.html              ← разметка (hero, направления, расписание, цены, форма, контакты)
├── styles.css              ← дизайн: тёмная база + красный акцент, адаптив до 360px
├── app.js                  ← рендер блоков из config.js, маска телефона, отправка формы
├── config.js               ← ВСЕ ДАННЫЕ КЛУБА: адрес, телефон, расписание, цены
├── assets/                 ← логотип, favicon, og-картинка
├── functions/api/lead.js   ← Cloudflare Pages Function: POST /api/lead → Telegram
├── server.js               ← тот же API + статика на Node (VPS / локальный тест)
├── api/lead.php            ← вариант для обычного PHP-хостинга
├── scripts/chat-id.js      ← узнать chat_id бота
├── _headers, robots.txt, sitemap.xml
└── .env.example
```

---

## 1. Как работает заявка

```
Форма → POST /api/lead → (сервер) → api.telegram.org/bot<TOKEN>/sendMessage → чат тренера
```

**Токен бота никогда не попадает в браузер.** В клиентском коде его нет вообще —
он лежит в переменной окружения `TELEGRAM_BOT_TOKEN` на сервере. Это важно: если
положить токен в JS, любой посетитель сможет забрать бота себе.

Что приходит в Telegram:

```
🥊 Новая заявка с сайта UNDERDOG
👤 Имя: Иван
📞 Телефон: +7 (992) 111-22-33
🥋 Направление: Грэпплинг
🎂 Возраст: 7–10 лет
🕘 Удобное время: Вечер 19:00 / 19:30
💬 Комментарий: первый раз
🕐 13.12.2026, 14:22 (ЕКБ)
🌐 https://underdog-ekb.ru/ | from: yandex.ru
```

Плюс кнопка «📞 Позвонить» под сообщением.

Защита от спама: honeypot-поле, проверка «слишком быстро», лимит 5 заявок с одного IP
за 10 минут, серверная валидация имени и телефона (ровно 11 цифр).

---

## 2. Локальный запуск (проверить до деплоя)

```bash
cd underdog
cp .env.example .env      # токен уже вписан
node scripts/chat-id.js   # → сначала напишите боту /start, потом запустите
# впишите полученный id в .env → TELEGRAM_CHAT_ID=...
node server.js            # http://localhost:3000
```

Если `TELEGRAM_CHAT_ID` пустой, сервер сам возьмёт последний чат, который писал боту.
Но лучше зафиксировать id явно.

> Важно: бот не может написать первым. Пока тренер (или вы) не нажали `/start`
> в `@UnderdogEkb_bot`, заявке некуда прийти.

---

## 3. Деплой на Cloudflare Pages (рекомендую)

Домен `*.pages.dev` бесплатный, HTTPS из коробки, а Pages Functions дают серверный
`/api/lead` без отдельного хостинга.

### 3.1 Загрузить проект

Вариант А — через Git (удобнее всего, потом автодеплой на каждый коммит):

```bash
cd underdog
git init && git add . && git commit -m "Underdog landing"
git remote add origin https://github.com/<ваш-аккаунт>/underdog-landing.git
git push -u origin main
```

Дальше: **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git** →
выбрать репозиторий.

Вариант Б — без Git, из терминала:

```bash
npm i -g wrangler
wrangler login
wrangler pages deploy . --project-name underdog-ekb
```

Настройки сборки:

| Параметр | Значение |
|---|---|
| Framework preset | None |
| Build command | *(пусто)* |
| Build output directory | `/` (корень репозитория) |

### 3.2 Переменные окружения (обязательно!)

**Pages → проект → Settings → Variables and Secrets → Add**

| Имя | Значение | Тип |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | `9107034850:AAEI0nk7GjVVGWYjOsUqU2bqLs8zy99jvt8` | Secret |
| `TELEGRAM_CHAT_ID` | id чата тренера (см. `scripts/chat-id.js`) | Text |

После добавления — **Deployments → Retry deployment** (переменные подхватываются
только при новом деплое).

Проверка: откройте сайт, отправьте тестовую заявку. Сообщение должно прийти в
Telegram в течение 1–2 секунд. Если нет — **Functions → Real-time logs**: там
видно `no_token`, `no_chat` или `telegram_failed`.

### 3.3 Свой домен на Cloudflare

1. **Domain Registration → Register Domain** (или перенести уже купленный домен:
   **Add a site** → сменить NS у регистратора на выданные Cloudflare).
2. **Pages → проект → Custom domains → Set up a domain** → вписать, например,
   `underdog-ekb.ru` и `www.underdog-ekb.ru`.
3. Cloudflare сам создаст CNAME и выпустит сертификат (1–5 минут).
4. Не забудьте поменять домен в `sitemap.xml` и `og:image` в `index.html`.

Свободные варианты (проверьте доступность в момент регистрации, ~800–1200 ₽/год
за `.ru` через Cloudflare Registrar): `underdog-ekb.ru`, `underdog-ekb.com`,
`underdog-mma.ru`.

> Зарегистрировать домен и включить Cloudflare за вас я не могу — это требует
> входа в ваш аккаунт и привязки карты. Всё остальное готово: остаётся 3 клика
> по инструкции выше.

### 3.4 Если хостинг не Cloudflare

- **GitHub Pages** — только статика, `/api/lead` работать не будет. Заявки
  потеряются: нужен серверный обработчик.
- **VPS / Timeweb / Beget** — `node server.js` (порт из `PORT`), nginx проксирует
  на него. Токен — в `.env`.
- **Обычный PHP-хостинг** — залейте всё в `public_html`, форма сама найдёт
  `api/lead.php` (в `app.js` поменяйте `/api/lead` на `/api/lead.php`).

---

## 4. Что менять и где

| Что нужно | Где |
|---|---|
| Телефон, адрес, часы работы | `config.js → contacts` (и продублировать в `index.html` в блоках контактов) |
| Расписание | `config.js → schedule` — дни, время, группы, возраст |
| Цены | `config.js → prices` |
| Направления | `config.js → directions` |
| Преимущества | `config.js → features` |
| Цвета, шрифты | `styles.css` — блок `:root` (`--red`, `--ink`, `--paper`) |
| Логотип | `assets/favicon.svg` + инлайн-SVG в `index.html` (класс `brand__mark`) |
| OG-картинка для соцсетей | `assets/og.png` (1200×630) |

Данные клуба взяты из карточки 2ГИС: **Underdog, клуб смешанных единоборств**,
Широкий переулок, 6 (1 этаж, ЖК «Сириус»), +7 992 333-72-09, ежедневно 09:30–22:00,
рейтинг 5,0 (11 оценок, 8 отзывов). Цены — 600 ₽ разовое / 4 500 ₽ месяц /
2 000 ₽ персональная. **Проверьте актуальность перед запуском.**

---

## 5. Дизайн

- Тёмная база `#0B0B0D`, красный акцент `#E0312A`, тёплый «бумажный» `#EDE9E2`.
- Заголовки — Oswald (узкий, спортивный), текст — Inter. Оба с кириллицей.
- Фирменный элемент — логотип-октагон с монограммой `U` и красной диагональю.
- Расписание повторяет привычную сетку с красными шапками дней: на десктопе
  7 колонок, на мобильном — горизонтальный скролл со снапом.
- Липкий хедер, мобильная нижняя панель «Позвонить / Записаться»,
  анимации появления через IntersectionObserver, `prefers-reduced-motion` учтён.

## 6. SEO и метрики

- `lang="ru"`, title/description, OG-теги, JSON-LD `SportsActivityLocation`
  с адресом, координатами, телефоном и рейтингом.
- `robots.txt` + `sitemap.xml` (замените домен на свой).
- В `app.js` уже есть хуки на цели Яндекс.Метрики (`ym(…, 'reachGoal', 'lead')`)
  и GA4 (`gtag('event','lead')`) — просто вставьте счётчики в `<head>`.

---

## 7. Чек-лист запуска

- [ ] `/start` в боте `@UnderdogEkb_bot` сделан, `chat_id` известен
- [ ] `TELEGRAM_CHAT_ID` добавлен в Cloudflare (или `.env`)
- [ ] Тестовая заявка дошла в Telegram
- [ ] Домен привязан, HTTPS активен
- [ ] Телефон/адрес/цены сверены с 2ГИС
- [ ] Счётчики Метрики/GA вставлены
