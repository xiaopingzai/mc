<?php
// 材质包简介翻译：服务端代理谷歌翻译，失败时退回 MyMemory。
// 放在站点 api/ 目录下，前端 js/respack.js 的 Tr.toZh 会优先调用本站这个文件。
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: public, max-age=86400');

$q = isset($_GET['q']) ? trim((string)$_GET['q']) : '';
if ($q === '') { echo json_encode(['text' => '', 'from' => 'none']); exit; }
if (function_exists('mb_substr')) { $q = mb_substr($q, 0, 1500, 'UTF-8'); } else { $q = substr($q, 0, 1500); }

function tr_get(string $url): ?string {
  if (function_exists('curl_init')) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
      CURLOPT_RETURNTRANSFER => true,
      CURLOPT_FOLLOWLOCATION => true,
      CURLOPT_TIMEOUT => 12,
      CURLOPT_CONNECTTIMEOUT => 6,
      CURLOPT_USERAGENT => 'Mozilla/5.0',
      CURLOPT_SSL_VERIFYPEER => false,
      CURLOPT_SSL_VERIFYHOST => 0,
    ]);
    $r = curl_exec($ch);
    curl_close($ch);
    if (is_string($r) && $r !== '') return $r;
  }
  $ctx = stream_context_create(['http' => ['timeout' => 12, 'header' => "User-Agent: Mozilla/5.0\r\n"], 'ssl' => ['verify_peer' => false, 'verify_peer_name' => false]]);
  $r = @file_get_contents($url, false, $ctx);
  return is_string($r) && $r !== '' ? $r : null;
}

// 1) 谷歌
$raw = tr_get('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' . urlencode($q));
if ($raw) {
  $j = json_decode($raw, true);
  if (is_array($j) && isset($j[0]) && is_array($j[0])) {
    $out = '';
    foreach ($j[0] as $seg) { if (isset($seg[0]) && is_string($seg[0])) $out .= $seg[0]; }
    if ($out !== '') { echo json_encode(['text' => $out, 'from' => 'google'], JSON_UNESCAPED_UNICODE); exit; }
  }
}
// 2) MyMemory
$raw = tr_get('https://api.mymemory.translated.net/get?q=' . urlencode($q) . '&langpair=en%7Czh-CN');
if ($raw) {
  $j = json_decode($raw, true);
  $out = $j['responseData']['translatedText'] ?? '';
  if (is_string($out) && $out !== '' && !preg_match('/MYMEMORY WARNING|QUERY LENGTH LIMIT/i', $out)) {
    echo json_encode(['text' => html_entity_decode($out, ENT_QUOTES, 'UTF-8'), 'from' => 'mymemory'], JSON_UNESCAPED_UNICODE); exit;
  }
}
http_response_code(503);
echo json_encode(['text' => '', 'error' => 'translate unavailable'], JSON_UNESCAPED_UNICODE);
