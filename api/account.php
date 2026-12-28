<?php
// ---------------------------------------------------------------------------
// 账号接口（文件型）：注册 / 登录 / 拉取资料 / 更新资料 / 退出
// 路由：account.php?action=register|login|me|update|logout
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

$DEFAULT_OWNED = [
    'hat:straw', 'hat:tophat', 'hat:crown',
    'pet:snowman', 'pre:potato',
    'cape:penguin', 'cape:penguinwalk', 'cape:goldapple',
];

$action = isset($_GET['action']) ? $_GET['action'] : 'me';
$in = input();

function make_user($name) {
    $uid = 'u' . substr(md5($name . microtime()), 0, 16);
    return [
        'id' => $uid,
        'name' => $name,
        'nick' => $name,
        'super' => is_admin_name($name),
        'created' => time() * 1000,
        'unlocks' => ['follow' => true, 'triple' => true],
        'owned' => $GLOBALS['DEFAULT_OWNED'],
        'skin' => new stdClass(),
        'settings' => new stdClass(),
        'code' => gen_identity_code(),
    ];
}

switch ($action) {

    case 'register': {
        $name = trim((string)($in['name'] ?? ''));
        $pass = (string)($in['pass'] ?? '');
        if (!valid_name($name)) err('用户名需为 3–16 位字母、数字或下划线');
        if (strlen($pass) < 4 || strlen($pass) > 32) err('密码需为 4–32 位');
        if (find_user_by_name($name)) err('这个名字已经被注册了');
        $u = make_user($name);
        $u['pass_hash'] = password_hash($pass, PASSWORD_DEFAULT);
        json_write(user_file($u['id']), $u);
        $token = create_session($u['id']);
        json_out(['token' => $token, 'account' => public_account($u)]);
        break;
    }

    case 'login': {
        // 两种登录：个人识别码（换设备时用），或用户名 + 密码
        $code = norm_code($in['code'] ?? '');
        if ($code !== '') {
            if (strlen($code) !== 16) err('识别码是 16 位，四组四位', 401);
            $u = find_user_by_code($code);
            if (!$u) err('识别码不对，或者已经被重设', 401);
        } else {
            $name = trim((string)($in['name'] ?? ''));
            $pass = (string)($in['pass'] ?? '');
            $u = find_user_by_name($name);
            if (!$u || empty($u['pass_hash']) || !password_verify($pass, $u['pass_hash'])) {
                err('用户名或密码不对', 401);
            }
        }
        $token = create_session($u['id']);
        json_out(['token' => $token, 'account' => public_account($u)]);
        break;
    }

    case 'code': {
        // 查看自己的识别码；reset=1 时换一个新的（旧的立刻失效）
        $u = require_user();
        $reset = !empty($in['reset']);
        if (empty($u['code']) || $reset) {
            $c = gen_identity_code();
            while (find_user_by_code($c)) $c = gen_identity_code();
            $u['code'] = $c;
            $save = $u; unset($save['_token']);
            json_write(user_file($u['id']), $save);
        }
        json_out(['ok' => true, 'code' => $u['code']]);
        break;
    }

    case 'me': {
        $u = require_user();
        json_out(['token' => $u['_token'], 'account' => public_account($u)]);
        break;
    }

    case 'update': {
        $u = require_user();
        $fields = isset($in['fields']) && is_array($in['fields']) ? $in['fields'] : $in;
        // 仅允许客户端写这些资料字段；权限/解锁/创建时间不可改
        $allow = ['skin', 'settings', 'owned', 'nick', 'pre', 'tempNick', 'nameColor'];
        foreach ($allow as $k) {
            if (!array_key_exists($k, $fields)) continue;
            $v = $fields[$k];
            if ($k === 'skin' || $k === 'settings') {
                // 空数组 / 纯数字键归一为空对象，落盘与对外输出都保持对象结构
                if (!is_array($v) || !array_filter(array_keys($v), 'is_string')) $v = new stdClass();
            }
            $u[$k] = $v;
        }
        json_write(user_file($u['id']), $u);
        json_out(['account' => public_account($u)]);
        break;
    }

    case 'logout': {
        $u = current_user();
        if ($u && !empty($u['_token'])) @unlink(session_file($u['_token']));
        json_out(['ok' => true]);
        break;
    }

    case 'delete': {
        // 永久删除账号：账号、登录会话、云存档、未完成分片、签到、本人反馈
        $u = require_user();
        $confirm = trim((string)($in['confirm'] ?? ''));
        if ($confirm === '' || strcasecmp($confirm, (string)$u['name']) !== 0) {
            err('确认名字不对，账号没有删除');
        }
        if (is_admin_name($u['name'])) err('管理员账号不能删除', 403);
        $uid = $u['id'];
        @unlink(user_file($uid));
        foreach (glob(SESS_DIR . '/*.json') ?: [] as $f) {
            $s = json_read($f, []);
            if (isset($s['uid']) && $s['uid'] === $uid) @unlink($f);
        }
        $cloudDir = CLOUD_DIR . '/' . $uid;
        if (is_dir($cloudDir)) {
            foreach (glob($cloudDir . '/*') ?: [] as $f) if (is_file($f)) @unlink($f);
            // 没传完的分片目录也一起清掉
            foreach (glob($cloudDir . '/.chunks/*/*') ?: [] as $f) if (is_file($f)) @unlink($f);
            foreach (glob($cloudDir . '/.chunks/*', GLOB_ONLYDIR) ?: [] as $d) @rmdir($d);
            @rmdir($cloudDir . '/.chunks');
            @rmdir($cloudDir);
        }
        @unlink(CHECKIN_DIR . '/' . $uid . '.json');
        $fbDir = DATA_DIR . '/feedback';
        foreach (glob($fbDir . '/*.json') ?: [] as $f) {
            $e = json_read($f, null);
            if (!is_array($e)) continue;
            $sameUid = isset($e['uid']) && $e['uid'] !== '' && $e['uid'] === $uid;
            $sameName = empty($e['uid']) && isset($e['name']) && $e['name'] !== '' && strcasecmp((string)$e['name'], (string)$u['name']) === 0;
            if ($sameUid || $sameName) @unlink($f);
        }
        json_out(['ok' => true]);
        break;
    }

    default:
        err('未知操作', 404);
}
