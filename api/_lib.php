<?php
// ---------------------------------------------------------------------------
// OpusMC 本地自托管版 · PHP 公共库
// 纯文件型后端（无数据库）：账号 / 会话 / 存档 / 房间 / 签到 / 公告 均存 data/ 目录。
// 兼容 PHP 7.4+ 与 8.x。
// ---------------------------------------------------------------------------
error_reporting(E_ALL & ~E_DEPRECATED & ~E_NOTICE);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// 同源部署；留 CORS 头以便本地调试
if (isset($_SERVER['HTTP_ORIGIN'])) {
    header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);
    header('Access-Control-Allow-Headers: Content-Type, _t');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

define('DATA_DIR', dirname(__DIR__) . '/data');
define('USERS_DIR', DATA_DIR . '/users');
define('SESS_DIR', DATA_DIR . '/sessions');
define('CLOUD_DIR', DATA_DIR . '/cloud');
define('ROOMS_DIR', DATA_DIR . '/rooms');
define('CHECKIN_DIR', DATA_DIR . '/checkin');

foreach ([DATA_DIR, USERS_DIR, SESS_DIR, CLOUD_DIR, ROOMS_DIR, CHECKIN_DIR] as $d) {
    if (!is_dir($d)) @mkdir($d, 0755, true);
}

// 数据目录禁止通过网址直接访问（账号、会话、云存档、反馈都在这里）
$ht = DATA_DIR . '/.htaccess';
if (!is_file($ht)) {
    @file_put_contents($ht, "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n");
}

// ---- 响应 ----
function json_out($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function err($msg, $code = 400, $extra = []) {
    json_out(array_merge(['error' => $msg], $extra), $code);
}

// ---- 输入 ----
// php://input 只能读一次：缓存原始字节，JSON 解析与二进制上传复用同一份
function body_raw() {
    static $raw = null;
    if ($raw !== null) return $raw;
    $raw = file_get_contents('php://input');
    return $raw;
}
function input() {
    static $cache = null;
    if ($cache !== null) return $cache;
    $raw = body_raw();
    $body = [];
    if ($raw !== '' && $raw !== false) {
        $j = json_decode($raw, true);
        if (is_array($j)) $body = $j;
    }
    $cache = array_merge($_GET, $_POST, $body);
    return $cache;
}

// ---- 安全校验 ----
// 管理员白名单（游戏名，大小写不敏感）；仅这些账号显示管理员入口
define('ADMIN_NAMES', ['xpz']);
function is_admin_name($name) {
    return is_string($name) && in_array(strtolower(trim($name)), array_map('strtolower', ADMIN_NAMES), true);
}
// 用户名：3–16 位字母数字下划线
function valid_name($s) { return is_string($s) && preg_match('/^[A-Za-z0-9_]{3,16}$/', $s); }
// 文件名 / id 只允许字母数字下划线横线冒号，防目录穿越
function safe_id($s) { return is_string($s) && preg_match('/^[A-Za-z0-9_\-:]{1,64}$/', $s); }
function safe_wid($s) { return is_string($s) && preg_match('/^[A-Za-z0-9_\-]{1,64}$/', $s); }

function rand_token($len = 32) {
    if (function_exists('random_bytes')) {
        return rtrim(strtr(base64_encode(random_bytes($len)), '+/', '-_'), '=');
    }
    $out = '';
    for ($i = 0; $i < $len; $i++) $out .= chr(mt_rand(33, 126));
    return $out;
}

// ---- JSON 文件读写（原子写）----
function json_read($file, $default = null) {
    if (!is_file($file)) return $default;
    $c = @file_get_contents($file);
    if ($c === '' || $c === false) return $default;
    $j = json_decode($c, true);
    return is_array($j) ? $j : $default;
}
function json_write($file, $data) {
    $dir = dirname($file);
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $tmp = $file . '.tmp';
    if (@file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) === false) return false;
    return @rename($tmp, $file);
}

// ---- 账号 / 会话 ----
function user_file($uid) { return USERS_DIR . '/' . $uid . '.json'; }

function find_user_by_name($name) {
    // 用户名小写归一查找；目录下扫描（免费主机用户量小，可接受）
    foreach (glob(USERS_DIR . '/*.json') as $f) {
        $u = json_read($f, []);
        if (isset($u['name']) && strtolower($u['name']) === strtolower($name)) return $u;
    }
    return null;
}

// 个人识别码：16 位，四组四位；字符集去掉容易看错的 0 O 1 I
function gen_identity_code() {
    $set = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    $n = strlen($set) - 1;
    $raw = '';
    for ($i = 0; $i < 16; $i++) $raw .= $set[random_int(0, $n)];
    return implode('-', str_split($raw, 4));
}
// 识别码归一：大写、去掉分隔符，只留字母数字
function norm_code($c) { return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)$c)); }
function find_user_by_code($code) {
    $c = norm_code($code);
    if (strlen($c) !== 16) return null;
    foreach (glob(USERS_DIR . '/*.json') as $f) {
        $u = json_read($f, []);
        if (!is_array($u) || empty($u['code'])) continue;
        if (norm_code($u['code']) === $c) return $u;
    }
    return null;
}

function session_file($token) { return SESS_DIR . '/' . md5($token) . '.json'; }

function create_session($uid) {
    $token = rand_token(32);
    json_write(session_file($token), ['uid' => $uid, 'at' => time()]);
    return $token;
}

// 从 _t 解析当前用户；失败返回 null
function current_user() {
    $in = input();
    $token = isset($in['_t']) ? (string)$in['_t'] : '';
    if ($token === '') return null;
    $sess = json_read(session_file($token), null);
    if (!$sess || empty($sess['uid'])) return null;
    $u = json_read(user_file($sess['uid']), null);
    if (!$u) return null;
    $u['_token'] = $token;
    return $u;
}

function require_user() {
    $u = current_user();
    if (!$u) err('未登录或登录已过期', 401, ['gate' => true]);
    return $u;
}

// 账号对外输出（去掉口令哈希等敏感字段）
// 空数组 / 纯数字键数组归一为空对象，避免前端收到 [] 覆盖默认 skin/settings 结构
function as_obj($v) {
    if (is_object($v)) return $v;
    if (is_array($v)) {
        foreach (array_keys($v) as $k) if (is_string($k)) return $v;
    }
    return new stdClass();
}
function public_account($u) {
    return [
        'id' => $u['id'],
        'name' => $u['name'],
        'nick' => isset($u['nick']) ? $u['nick'] : $u['name'],
        'super' => is_admin_name($u['name']),
        'unlocks' => isset($u['unlocks']) ? $u['unlocks'] : ['follow' => true, 'triple' => true],
        'owned' => isset($u['owned']) ? $u['owned'] : [],
        'skin' => isset($u['skin']) ? as_obj($u['skin']) : new stdClass(),
        'settings' => isset($u['settings']) ? as_obj($u['settings']) : new stdClass(),
        'tempNick' => isset($u['tempNick']) ? (string)$u['tempNick'] : '',
        'nameColor' => isset($u['nameColor']) ? (string)$u['nameColor'] : '',
        'created' => isset($u['created']) ? $u['created'] : 0,
    ];
}

// 出站 HTTP GET：返回 [status, body]；curl 优先，file_get_contents 兜底
function http_get($url, $timeout = 10) {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => $timeout,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_USERAGENT => 'OpusMC-SelfHost/1.0',
        ]);
        $body = curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($body === false) return [0, $err];
        return [$status, $body];
    }
    $ctx = stream_context_create(['http' => ['timeout' => $timeout, 'follow_location' => 1], 'ssl' => ['verify_peer' => true]]);
    $body = @file_get_contents($url, false, $ctx);
    if ($body === false) return [0, 'file_get_contents 失败'];
    $status = isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m) ? (int)$m[1] : 200;
    return [$status, $body];
}
