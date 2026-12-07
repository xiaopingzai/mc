<?php
// ---------------------------------------------------------------------------
// 正版皮肤代理：输入正版玩家名，经 Mojang 官方接口取皮肤，返回 {png(base64), slim}
// 路由：skin.php?name=<name>  （结果本地缓存 24 小时）
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

$name = trim((string)($_GET['name'] ?? ''));
if (!preg_match('/^[A-Za-z0-9_]{3,16}$/', $name)) err('玩家名格式不对');

$SKIN_DIR = DATA_DIR . '/skins';
if (!is_dir($SKIN_DIR)) @mkdir($SKIN_DIR, 0755, true);
$cache = $SKIN_DIR . '/' . strtolower($name) . '.json';

// 24 小时缓存
if (is_file($cache)) {
    $c = json_read($cache, null);
    if ($c && isset($c['png']) && (time() - ($c['at'] ?? 0) < 86400)) {
        json_out(['png' => $c['png'], 'slim' => !empty($c['slim'])]);
    }
}

// 1) 用户名 → UUID
list($st, $body) = http_get('https://api.mojang.com/users/profiles/minecraft/' . urlencode($name), 10);
if ($st !== 200) err('没查到这个正版玩家（' . $st . '）', 404);
$profile = json_decode($body, true);
if (!$profile || empty($profile['id'])) err('没查到这个正版玩家', 404);
$uuid = $profile['id'];

// 2) UUID → 纹理属性
list($st2, $body2) = http_get('https://sessionserver.mojang.com/session/minecraft/profile/' . $uuid, 10);
if ($st2 !== 200) err('取皮肤资料失败（' . $st2 . '）', 502);
$prof2 = json_decode($body2, true);
$textures = null;
if (!empty($prof2['properties'])) {
    foreach ($prof2['properties'] as $prop) {
        if (($prop['name'] ?? '') === 'textures') {
            $dec = json_decode(base64_decode($prop['value']), true);
            if ($dec && isset($dec['textures']['SKIN']['url'])) $textures = $dec['textures'];
            break;
        }
    }
}
if (!$textures) err('这个玩家没有上传皮肤', 404);

// 3) 下载皮肤图片 → base64
list($st3, $img) = http_get($textures['SKIN']['url'], 12);
if ($st3 !== 200 || !$img) err('下载皮肤图片失败', 502);
$png = base64_encode($img);
$slim = !empty($textures['SKIN']['metadata']['model']) && $textures['SKIN']['metadata']['model'] === 'slim';

json_write($cache, ['png' => $png, 'slim' => $slim, 'at' => time()]);
json_out(['png' => $png, 'slim' => $slim]);
