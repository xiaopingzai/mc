<?php
// ---------------------------------------------------------------------------
// 公告（文件型）：data/news.json 存全部条目，含草稿。
// 路由：news.php                 匿名列表（只返回已发布；一条都没有时给一条站内说明，不落盘）
//       news.php?action=admin    管理员：全部条目（含草稿）
//       news.php?action=save     管理员：新建 / 编辑（POST {id,title,body,pin,imp,gift,publish}）
//       news.php?action=delete   管理员：删除（POST {id}）
// 字段：{ id, title, text, body, gift, pin, imp, draft, at, by, date }
//      text 与 body 同义（老条目写 text，新条目写 body，读取时取哪个都行）
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';
$in = input();
$file = DATA_DIR . '/news.json';
// 老部署可能把文件叫 new.json（少一个 s）；存在就用它，避免公告板永远只有本地兜底
if (!is_file($file) && is_file(DATA_DIR . '/new.json')) $file = DATA_DIR . '/new.json';
$action = isset($_GET['action']) ? $_GET['action'] : 'list';

// 读全部条目：兼容数组本身与 {list:[...]} 两种历史写法，丢掉非对象项
function news_load($file) {
    $l = json_read($file, null);
    if (is_array($l) && isset($l['list']) && is_array($l['list'])) $l = $l['list'];
    if (!is_array($l)) $l = [];
    $out = [];
    foreach ($l as $it) if (is_array($it) && isset($it['title'])) $out[] = $it;
    // 老部署把公告写在 new.json：news.json 存在时也把旧文件里的条目合并进来，按 id/title 去重
    $legacy = dirname($file) . '/new.json';
    if ($legacy !== $file && is_file($legacy)) {
        $ll = json_read($legacy, null);
        if (is_array($ll) && isset($ll['list']) && is_array($ll['list'])) $ll = $ll['list'];
        if (is_array($ll)) foreach ($ll as $it) {
            if (!is_array($it) || !isset($it['title'])) continue;
            $dup = false;
            foreach ($out as $o) if ((string)($o['id'] ?? '') === (string)($it['id'] ?? '') || (string)($o['title'] ?? '') === (string)$it['title']) { $dup = true; break; }
            if (!$dup) $out[] = $it;
        }
    }
    return array_values($out);
}
function news_clean($t, $n) {
    $t = trim((string)$t);
    $t = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $t);
    return mb_substr($t, 0, $n);
}
// 站内说明：一条公告都没有时给出来的那条（at=0，不产生未读角标，不写盘，管理员清空后也照旧）
function news_default() {
    $t = '这是 OpusMC 的二创离线部署：皮肤、披风、帽子、宠物、前缀已全部解锁，衣柜可导入本地皮肤 PNG；联机为房主直连，存档存在本浏览器与站点云存档。';
    return [[
        'id' => 'welcome', 'title' => '本地自托管版',
        'text' => $t, 'body' => $t,
        'gift' => null, 'draft' => false, 'at' => 0, 'by' => '站点', 'date' => '',
    ]];
}
function news_out_list($list, $admin) {
    $out = [];
    foreach ($list as $it) {
        if (!$admin && !empty($it['draft'])) continue;
        $it['body'] = isset($it['body']) && $it['body'] !== '' ? $it['body'] : (isset($it['text']) ? $it['text'] : '');
        $it['text'] = $it['body'];
        $out[] = $it;
    }
    return $out;
}

if ($action === 'save') {
    $u = require_user();
    if (!is_admin_name($u['name'])) err('没有管理员权限', 403);
    $list = news_load($file);
    $title = news_clean($in['title'] ?? '', 60);
    $body = news_clean($in['body'] ?? ($in['text'] ?? ''), 4000);
    if ($title === '') err('公告标题不能为空');
    if ($body === '') err('公告内容不能为空');
    $id = isset($in['id']) && $in['id'] !== null && $in['id'] !== '' ? (string)$in['id'] : '';
    $publish = !isset($in['publish']) || $in['publish'];
    $found = null;
    foreach ($list as $k => $it) if ((string)($it['id'] ?? '') === $id) { $found = $k; break; }
    if ($found === null) {
        $id = (string)(time() * 1000 + mt_rand(0, 999));
        $item = ['id' => $id, 'at' => time() * 1000, 'by' => (string)$u['name'], 'date' => date('Y-m-d')];
        $list[] = $item;
        $found = count($list) - 1;
    }
    $list[$found]['id'] = $id;
    $list[$found]['title'] = $title;
    $list[$found]['body'] = $body;
    $list[$found]['text'] = $body;
    $list[$found]['pin'] = !empty($in['pin']);
    $list[$found]['imp'] = !empty($in['imp']);
    $list[$found]['gift'] = isset($in['gift']) && is_array($in['gift']) ? $in['gift'] : null;
    $list[$found]['draft'] = $publish ? false : true;
    if ($publish) $list[$found]['at'] = time() * 1000;
    if (!json_write($file, $list)) err('公告保存失败（data 目录不可写）', 500);
    json_out(['ok' => true, 'id' => $id, 'list' => news_out_list($list, true)]);
}

if ($action === 'delete') {
    $u = require_user();
    if (!is_admin_name($u['name'])) err('没有管理员权限', 403);
    $id = (string)($in['id'] ?? '');
    if ($id === '') err('缺少公告 id');
    $list = news_load($file);
    $left = [];
    foreach ($list as $it) if ((string)($it['id'] ?? '') !== $id) $left[] = $it;
    if (!json_write($file, $left)) err('公告删除失败（data 目录不可写）', 500);
    json_out(['ok' => true, 'list' => news_out_list($left, true)]);
}

if ($action === 'admin') {
    $u = require_user();
    if (!is_admin_name($u['name'])) err('没有管理员权限', 403);
    json_out(['list' => news_out_list(news_load($file), true)]);
}

// 匿名列表：已发布；一条都没有时给站内说明（不写盘，at=0 不算未读）
$list = news_out_list(news_load($file), false);
if (!$list) $list = news_default();
json_out(['list' => $list]);
