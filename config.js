/* ══════════════════════════════════════════════════════════════════════════
   CodeChat 配置中心（开源版）
   ──────────────────────────────────────────────────────────────────────────
   这是全项目唯一允许出现"服务端域名"的地方。
   如果你是 fork 本项目自建服务，只需要改下面三个常量，其余文件无需改动。
   ══════════════════════════════════════════════════════════════════════════ */

/* 服务端主机（不含协议） */
var CC_HOST = 'codechat.codemao.64mowan.top';

/* HTTP(S) 基址 */
var CC_SERVER = 'https://' + CC_HOST;

/* WebSocket 基址 */
var CC_WS = 'wss://' + CC_HOST;

/* 主机名正则（避免各文件重复硬编码；适配 fork 改域名） */
var CC_HOST_ESC = (function () { try { return CC_HOST.replace(/[.*+?^${}()|[]\]/g, '\/* 官方站点根（用于页面跳转/分享链接） */'); } catch (e) { return CC_HOST; } })();
var CC_HOST_RE = new RegExp(CC_HOST_ESC);
var CC_SITE_RE = new RegExp('^https://' + CC_HOST_ESC + '/');

/* 官方站点根（用于页面跳转/分享链接） */
var CC_SITE = CC_SERVER;

/* 更新源默认顺序（可在设置页覆盖）：
   ① CodeChat 镜像  ② GitHub raw（开源后填自己的仓库） */
var CC_DEFAULT_UPDATE_SOURCES = [
    CC_SERVER + '/version.json'
    /* 开源后如需 GitHub 作为备用更新源，取消下面一行注释并填入你的仓库：
    , 'https://raw.githubusercontent.com/wxhwxhwxh123/codechat-extension/main/version.json' */
];

/* ══════════════════════════════════════════════════════════════════════════
   注意：本文件必须比其它脚本【先加载】：
   · manifest.content_scripts 的 js 数组里放在第一个
   · background.js 顶部 importScripts('config.js')
   · popup.html / settings.html 里作为第一个 <script src>
   ══════════════════════════════════════════════════════════════════════════ */

/* 把页面里 data-cc-link="/path" 解析成 CC_SERVER + /path（fork 改域名后自动生效） */
function ccApplyLinks() {
    try {
        var nodes = document.querySelectorAll('[data-cc-link]');
        for (var i = 0; i < nodes.length; i++) {
            var path = nodes[i].getAttribute('data-cc-link') || '';
            nodes[i].setAttribute('href', CC_SERVER + path);
        }
    } catch (e) {}
}
