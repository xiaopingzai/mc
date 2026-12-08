<?php
// CurseForge 文件下载代理：镜像只做 302 跳到 mediafilez，浏览器跨域取不到内容，
// 这里由站点服务端转发，前端 RPack 的下载会自动优先用它。
declare(strict_types=1);
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: *');

$u = isset($_GET['u']) ? trim((string)$_GET['u']) : '';
$p = parse_url($u);
$host = strtolower((string)($p['host'] ?? ''));
$okHost = in_array($host, ['mediafilez.forgecdn.net', 'edge.forgecdn.net', 'mod.mcimirror.top'], true);
if (!$u || !$p || ($p['scheme'] ?? '') !== 'https' || !$okHost) {
  http_response_code(400);
  header('Content-Type: text/plain; charset=utf-8');
  echo 'bad url';
  exit;
}

$name = basename(rawurldecode((string)($p['path'] ?? 'file.zip')));
header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="' . str_replace('"', '', $name) . '"');

if (function_exists('curl_init')) {
  $ch = curl_init($u);
  curl_setopt_array($ch, [
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_MAXREDIRS => 6,
    CURLOPT_TIMEOUT => 300,
    CURLOPT_CONNECTTIMEOUT => 15,
    CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    CURLOPT_SSL_VERIFYPEER => false,
    CURLOPT_SSL_VERIFYHOST => 0,
    CURLOPT_HEADER => false,
  ]);
  curl_exec($ch);
  curl_close($ch);
  exit;
}

$ctx = stream_context_create(['http' => ['timeout' => 300, 'follow_location' => 1, 'header' => "User-Agent: Mozilla/5.0\r\n"], 'ssl' => ['verify_peer' => false, 'verify_peer_name' => false]]);
@readfile($u, false, $ctx);
