<?php
/**
 * api/lead.php — приём заявки с лендинга и отправка в Telegram.
 * Для обычного хостинга с PHP (Beget, Timeweb, reg.ru и т. п.).
 * Положите файл по пути /api/lead.php, рядом — config.php с токеном,
 * или задайте переменные окружения TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'use_post']);
    exit;
}

$TOKEN   = getenv('TELEGRAM_BOT_TOKEN') ?: '';
$CHAT_ID = getenv('TELEGRAM_CHAT_ID') ?: '';

// локальный конфиг, если не хочется трогать env
if (is_file(__DIR__ . '/config.php')) {
    $cfg = require __DIR__ . '/config.php';
    $TOKEN   = $TOKEN ?: ($cfg['token'] ?? '');
    $CHAT_ID = $CHAT_ID ?: ($cfg['chat_id'] ?? '');
}

$raw  = file_get_contents('php://input');
$data = json_decode($raw ?: '{}', true);
if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'bad_json']);
    exit;
}

if (!empty($data['company'])) {           // honeypot
    echo json_encode(['ok' => true, 'spam' => true]);
    exit;
}

$name        = trim((string)($data['name'] ?? ''));
$phoneDigits = preg_replace('/\D+/', '', (string)($data['phone'] ?? ''));

if (mb_strlen($name) < 2) {
    http_response_code(422);
    echo json_encode(['ok' => false, 'error' => 'name']);
    exit;
}
if (strlen($phoneDigits) !== 11) {
    http_response_code(422);
    echo json_encode(['ok' => false, 'error' => 'phone']);
    exit;
}

// слишком быстрая отправка — бот
$ts = (int)($data['ts'] ?? 0);
if ($ts && (round(microtime(true) * 1000) - $ts) < 1200) {
    http_response_code(429);
    echo json_encode(['ok' => false, 'error' => 'too_fast']);
    exit;
}

if ($TOKEN === '') {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'no_token']);
    exit;
}

$esc = static fn($s) => htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

$chatIds = array_values(array_filter(preg_split('/[,\s]+/', $CHAT_ID)));

// если chat_id не задан — берём последний чат, писавший боту
if (!$chatIds) {
    $upd = @file_get_contents("https://api.telegram.org/bot{$TOKEN}/getUpdates?limit=10");
    $upd = $upd ? json_decode($upd, true) : null;
    if (!empty($upd['result']) && is_array($upd['result'])) {
        for ($i = count($upd['result']) - 1; $i >= 0; $i--) {
            $u = $upd['result'][$i];
            $chat = $u['message']['chat'] ?? $u['channel_post']['chat'] ?? $u['my_chat_member']['chat'] ?? null;
            if (!empty($chat['id'])) { $chatIds[] = (string)$chat['id']; break; }
        }
    }
}

if (!$chatIds) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'no_chat']);
    exit;
}

$phone = sprintf('+7 (%s) %s-%s-%s',
    substr($phoneDigits, 1, 3), substr($phoneDigits, 4, 3),
    substr($phoneDigits, 7, 2), substr($phoneDigits, 9, 2));

$now = (new DateTime('now', new DateTimeZone('Asia/Yekaterinburg')))->format('d.m.Y H:i');

$text = implode("\n", [
    '🥊 <b>Новая заявка с сайта UNDERDOG</b>',
    '',
    '👤 <b>Имя:</b> ' . $esc($name),
    '📞 <b>Телефон:</b> ' . $esc($phone),
    '🥋 <b>Направление:</b> ' . $esc($data['direction'] ?? '— подобрать'),
    '🎂 <b>Возраст:</b> ' . $esc($data['age'] ?? '—'),
    '🕘 <b>Удобное время:</b> ' . $esc($data['slot'] ?? '— не важно'),
    '💬 <b>Комментарий:</b> ' . $esc(mb_substr((string)($data['comment'] ?? ''), 0, 400) ?: '—'),
    '',
    '🕐 ' . $esc($now) . ' (ЕКБ)',
    '🌐 ' . $esc(mb_substr((string)($data['page'] ?? ''), 0, 180)),
]);

$delivered = 0;
foreach ($chatIds as $chatId) {
    $payload = json_encode([
        'chat_id' => $chatId,
        'text' => $text,
        'parse_mode' => 'HTML',
        'disable_web_page_preview' => true,
        'reply_markup' => ['inline_keyboard' => [[
            ['text' => '📞 Позвонить', 'url' => 'tel:' . $phoneDigits],
        ]]],
    ], JSON_UNESCAPED_UNICODE);

    $ch = curl_init("https://api.telegram.org/bot{$TOKEN}/sendMessage");
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 15,
    ]);
    $resp = curl_exec($ch);
    curl_close($ch);

    $res = $resp ? json_decode($resp, true) : null;
    if (!empty($res['ok'])) { $delivered++; }
}

if (!$delivered) {
    http_response_code(502);
    echo json_encode(['ok' => false, 'error' => 'telegram_failed']);
    exit;
}

echo json_encode(['ok' => true]);
