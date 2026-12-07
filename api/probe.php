<?php
// 环境探针：部署后访问 api/probe.php，确认 PHP 版本、目录写入、出站外网、上传限制
require __DIR__ . '/_lib.php';

$out = [
    'php' => PHP_VERSION,
    'extensions' => [
        'curl' => extension_loaded('curl'),
        'openssl' => extension_loaded('openssl'),
        'json' => extension_loaded('json'),
        'mbstring' => extension_loaded('mbstring'),
        'gd' => extension_loaded('gd'),
    ],
    'post_max_size' => ini_get('post_max_size'),
    'upload_max_filesize' => ini_get('upload_max_filesize'),
    'allow_url_fopen' => ini_get('allow_url_fopen'),
];

// 目录写入测试
$testFile = DATA_DIR . '/probe-write.txt';
$writeOk = @file_put_contents($testFile, 'ok') !== false;
$out['data_writable'] = $writeOk;
if ($writeOk) @unlink($testFile);

// 出站外网测试（Mojang + 通用）
$out['outbound'] = [];
foreach (['mojang' => 'https://api.mojang.com/users/profiles/minecraft/Notch', 'general' => 'https://www.example.com'] as $k => $url) {
    list($st, $body) = http_get($url, 8);
    $out['outbound'][$k] = ['status' => $st, 'bytes' => is_string($body) ? strlen($body) : 0];
}

json_out($out);
