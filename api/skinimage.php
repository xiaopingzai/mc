<?php
// ---------------------------------------------------------------------------
// 皮肤图片链接代理：输入网上的 PNG / 展开图直链，由本站代取并返回 data URL
// 路由：skinimage.php?url=<encoded url>   （解决图站禁止跨域读取的问题）
// 只允许公网 http/https，限制体积与超时，并逐跳检查重定向，避免访问内网地址
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

function skinimage_public_url($u) {
    if (!is_string($u) || strlen($u) > 2000) return false;
    $p = @parse_url($u);
    if (!$p || empty($p['scheme']) || empty($p['host'])) return false;
    if (isset($p['user']) || isset($p['pass'])) return false;
    $scheme = strtolower($p['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') return false;
    $host = strtolower($p['host']);
    if ($host === 'localhost' || $host === '0.0.0.0' || substr($host, -6) === '.local' || substr($host, -9) === '.internal') return false;
    $host = trim($host, '[]');
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        return (bool)filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    }
    $ips = @gethostbynamel($host);
    if (!$ips) return false;
    foreach ($ips as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
    }
    return true;
}

function skinimage_resolve($base, $loc) {
    if (preg_match('#^https?://#i', $loc)) return $loc;
    $p = @parse_url($base);
    $s = isset($p['scheme']) ? $p['scheme'] : 'https';
    $h = isset($p['host']) ? $p['host'] : '';
    $port = isset($p['port']) ? ':' . $p['port'] : '';
    if (strpos($loc, '//') === 0) return $s . ':' . $loc;
    if (strpos($loc, '/') === 0) return $s . '://' . $h . $port . $loc;
    $dir = isset($p['path']) ? preg_replace('#/[^/]*$#', '/', $p['path']) : '/';
    return $s . '://' . $h . $port . $dir . $loc;
}

function skinimage_get($url) {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_USERAGENT => 'Mozilla/5.0 OpusMC-SkinImport/1.0',
        ]);
        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $ct = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        $loc = (string)curl_getinfo($ch, CURLINFO_REDIRECT_URL);
        curl_close($ch);
        return [$status, is_string($body) ? $body : '', $ct, $loc];
    }
    $ctx = stream_context_create([
        'http' => ['timeout' => 8, 'follow_location' => 0, 'max_redirects' => 1, 'header' => "User-Agent: Mozilla/5.0 OpusMC-SkinImport/1.0\r\n"],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $body = @file_get_contents($url, false, $ctx);
    $hdr = isset($http_response_header) ? $http_response_header : [];
    $status = 0; $ct = ''; $loc = '';
    foreach ($hdr as $h) {
        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $status = (int)$m[1];
        elseif (stripos($h, 'content-type:') === 0) $ct = trim(substr($h, 13));
        elseif (stripos($h, 'location:') === 0) $loc = trim(substr($h, 9));
    }
    return [$status, is_string($body) ? $body : '', $ct, $loc];
}

$url = trim((string)($_GET['url'] ?? ''));
if ($url === '' || strlen($url) > 2000 || !preg_match('#^https?://#i', $url)) err('图片链接格式不对');

$cur = $url; $body = ''; $ct = ''; $code = 0;
for ($i = 0; $i < 4; $i++) {
    if (!skinimage_public_url($cur)) err('图片链接不能指向内网地址');
    list($code, $body, $ct, $loc) = skinimage_get($cur);
    if ($code >= 300 && $code < 400 && $loc) { $cur = skinimage_resolve($cur, $loc); continue; }
    break;
}
if ($code !== 200 || $body === '') err('图片下载失败（HTTP ' . $code . '）', 502);
if (strlen($body) > 2600000) err('图片太大（最多约 2.5 MB）');
if (strlen($body) < 32) err('链接不是有效的图片');

if (substr($body, 0, 8) === "\x89PNG\r\n\x1a\n") $mime = 'image/png';
elseif (substr($body, 0, 2) === "\xFF\xD8") $mime = 'image/jpeg';
elseif (substr($body, 0, 4) === 'RIFF' && substr($body, 8, 4) === 'WEBP') $mime = 'image/webp';
else err('链接不是有效的 PNG / JPG / WebP 图片');

json_out(['ok' => true, 'dataUrl' => 'data:' . $mime . ';base64,' . base64_encode($body)]);
