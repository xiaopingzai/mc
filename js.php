<?php
// Serve large JavaScript bundles from .dat companions so hosts with a 1 MB
// limit on .js files (InfinityFree) can still run the complete game.
$f = isset($_GET['f']) ? $_GET['f'] : '';
if (!is_string($f) || $f === '' || strpos($f, '..') !== false ||
    !preg_match('#^[A-Za-z0-9_./-]+\.js$#', $f)) {
    http_response_code(404);
    exit;
}
$src = __DIR__ . '/js/' . $f;
$dat = $src . '.dat';
if (is_file($src) && filesize($src) > 0) {
    $file = $src;
} elseif (is_file($dat)) {
    $file = $dat;
} else {
    http_response_code(404);
    exit;
}
$size = filesize($file);
$mtime = filemtime($file);
$etag = '"' . md5($file . '|' . $size . '|' . $mtime) . '"';
$accept = isset($_SERVER['HTTP_ACCEPT_ENCODING']) ? $_SERVER['HTTP_ACCEPT_ENCODING'] : '';
header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate, max-age=0');
header('ETag: ' . $etag);
header('Vary: Accept-Encoding');
if (isset($_SERVER['HTTP_IF_NONE_MATCH']) && trim($_SERVER['HTTP_IF_NONE_MATCH']) === $etag) {
    http_response_code(304);
    exit;
}
// .dat 可能本身已经是 gzip（为了绕过主机对 .js 的大小限制）；这种情况不能再压一次
$isGz = false;
$fh = @fopen($file, 'rb');
if ($fh) { $magic = fread($fh, 2); fclose($fh); $isGz = ($magic === "\x1f\x8b"); }
if ($isGz) {
    if (stripos($accept, 'gzip') !== false && function_exists('gzdecode')) {
        header('Content-Encoding: gzip');
        header('Content-Length: ' . $size);
        readfile($file);
        exit;
    }
    $raw = function_exists('gzdecode') ? @gzdecode(@file_get_contents($file)) : false;
    if ($raw === false) { http_response_code(500); exit; }
    header('Content-Length: ' . strlen($raw));
    echo $raw;
    exit;
}
// 三个大分片裸传 20 MB，中国访问国外免费主机要几十秒。这里压成 6 MB 左右：
// 压缩好的副本放在临时目录，文件没变就不再重复压。
if (stripos($accept, 'gzip') !== false && function_exists('gzencode')) {
    $cache = rtrim(sys_get_temp_dir(), '/\\') . '/mcjs-' . substr(md5($etag), 0, 16) . '.gz';
    if (!is_file($cache) || filemtime($cache) < $mtime) {
        $raw = @file_get_contents($file);
        if ($raw !== false) {
            $gz = @gzencode($raw, 6);
            if ($gz !== false) {
                $tmp = $cache . '.tmp' . getmypid();
                if (@file_put_contents($tmp, $gz) !== false) { @rename($tmp, $cache); }
            }
        }
    }
    if (is_file($cache)) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        header('Content-Length: ' . filesize($cache));
        readfile($cache);
        exit;
    }
}
header('Content-Length: ' . $size);
readfile($file);
