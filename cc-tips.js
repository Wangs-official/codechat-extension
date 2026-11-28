/* ══════════════════════════════════════════════════════════════════════════
   CodeChat · 分时机提示（社区 / 官网侧）
   2026-11-07

   引导页只教「装完此刻就能做」的事。这里补的是「真碰到那个界面时才教」：
     1. panel     首次打开社区面板 → 认识面板（三端搜索 / 草稿 / 置顶免打扰）
     2. first_dm  第一次带着未读私聊打开面板 → 怎么回应、撤回与已读
     3. recruit24 第一次进招募广场 → 邀请码只有 24 小时（Kitten4 官方限制）

   原则：
     - 每枚单独记一次 chrome.storage.local，看过就再也不出现
     - 同时只显示一枚；点「知道了」、点空白、面板关闭、页面隐藏都会收掉
     - 右下角轻卡片，不锚定任何业务 DOM，面板 DOM 改版也不会失效
     - 整段 try/catch 包住，任何异常都不影响面板本身
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    var STORE_KEY = 'cc_tips_seen';
    var TIPS = {
        panel: {
            title: '先认识一下这个面板',
            body: '输入框旁的小图标里藏着三端全局搜索（协作 / 私聊 / 社区一起搜）；没发完的话会自动存成草稿，切走再回来还在；私聊头部还能置顶和免打扰。'
        },
        first_dm: {
            title: '有人给你发私聊了',
            body: '点开头像就能回。发出去的消息在自己气泡上可以撤回，底部小字会告诉你对方读没读。不想被打扰，可以在会话头部开免打扰。'
        },
        recruit24: {
            title: '招募帖的邀请码只有 24 小时',
            body: '这是 Kitten4 官方的技术限制，CodeChat 没法延长。过期后别人点「加入协作」会失败 —— 你上线打开一次编程猫页面，扩展就会自动刷新邀请码。'
        }
    };

    var _cache = null;
    var _active = null;
    var _queue = [];

    function readSeen() {
        if (_cache) return Promise.resolve(_cache);
        return new Promise(function (resolve) {
            try {
                chrome.storage.local.get([STORE_KEY], function (r) {
                    _cache = (r && r[STORE_KEY]) || {};
                    resolve(_cache);
                });
            } catch (e) { _cache = {}; resolve(_cache); }
        });
    }

    function writeSeen(obj) {
        _cache = obj;
        try { var o = {}; o[STORE_KEY] = obj; chrome.storage.local.set(o); } catch (e) {}
    }

    function reduced() {
        try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }

    function hide() {
        if (!_active) return;
        var layer = _active;
        _active = null;
        if (typeof layer._settle === 'function') layer._settle(false);
        try { if (layer.parentNode) layer.parentNode.removeChild(layer); } catch (e) {}
    }

    /* 同时只跑一条队列；Promise 一定 settle，避免 _busy 永久卡死 */
    var _running = false;
    function drain(done) {
        if (_running) return;
        _running = true;
        readSeen().then(function (seen) {
            function next() {
                var id = _queue.shift();
                if (!id) { _running = false; if (done) done(); return; }
                if (seen[id] || !TIPS[id]) { next(); return; }
                var tip = TIPS[id];
                show(tip).then(function (closed) {
                    if (closed) {
                        var obj = Object.assign({}, _cache || {});
                        obj[id] = Date.now();
                        writeSeen(obj);
                        seen = obj;
                    }
                    setTimeout(next, reduced() ? 0 : 240);
                });
            }
            next();
        }).catch(function () { _running = false; });
    }

    function request(id) {
        if (!TIPS[id]) return;
        if (_queue.indexOf(id) < 0) _queue.push(id);
        drain();
    }

    function show(tip) {
        return new Promise(function (resolve) {
            var layer = document.createElement('div');
            layer.className = 'cc-tips-layer';
            layer.style.cssText = 'position:fixed;inset:0;z-index:2147483600;pointer-events:none;';

            var box = document.createElement('div');
            box.className = 'cc-tips-box';
            box.style.cssText = [
                'position:fixed', 'right:22px', 'bottom:22px',
                'width:288px', 'max-width:calc(100vw - 44px)',
                'padding:14px 16px 13px', 'border-radius:12px',
                'background:#ffffff', 'border:1px solid rgba(15,23,42,.10)',
                'box-shadow:0 12px 34px rgba(15,23,42,.20),0 2px 8px rgba(15,23,42,.08)',
                'pointer-events:auto',
                'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif',
                'color:#0f172a',
                'opacity:0', 'filter:blur(7px)', 'transform:translateY(12px)',
                'transition:opacity .26s cubic-bezier(.16,1,.3,1),filter .32s cubic-bezier(.2,.8,.2,1),transform .36s cubic-bezier(.16,1,.3,1)'
            ].join(';');

            var title = document.createElement('div');
            title.style.cssText = 'font-size:13px;font-weight:600;line-height:1.5;margin-bottom:5px;';
            title.textContent = tip.title;

            var bodyTx = document.createElement('div');
            bodyTx.style.cssText = 'font-size:12px;line-height:1.7;color:#475569;margin-bottom:12px;';
            bodyTx.textContent = tip.body;

            var foot = document.createElement('div');
            foot.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;';
            var tag = document.createElement('span');
            tag.style.cssText = 'font-size:11px;color:#94a3b8;';
            tag.textContent = '只提示这一次';
            var ok = document.createElement('button');
            ok.type = 'button';
            ok.textContent = '知道了';
            ok.style.cssText = [
                'border:0', 'cursor:pointer', 'padding:6px 14px', 'border-radius:8px',
                'background:#0f172a', 'color:#fff', 'font-size:12px', 'font-weight:600',
                'font-family:inherit', 'transition:background .15s ease'
            ].join(';');
            ok.onmouseenter = function () { ok.style.background = '#1e293b'; };
            ok.onmouseleave = function () { ok.style.background = '#0f172a'; };

            foot.appendChild(tag); foot.appendChild(ok);
            box.appendChild(title); box.appendChild(bodyTx); box.appendChild(foot);
            layer.appendChild(box);
            try { document.body.appendChild(layer); } catch (e) { resolve(false); return; }

            var settled = false;
            layer._settle = function (closed) {
                if (settled) return; settled = true;
                resolve(closed);
            };
            _active = layer;

            if (reduced()) {
                box.style.transition = 'none';
                box.style.opacity = '1'; box.style.filter = 'none'; box.style.transform = 'none';
            } else {
                requestAnimationFrame(function () {
                    box.style.opacity = '1'; box.style.filter = 'blur(0)'; box.style.transform = 'translateY(0)';
                });
            }

            var closed = false;
            function close() {
                if (closed) return; closed = true;
                if (!reduced()) {
                    box.style.opacity = '0'; box.style.filter = 'blur(5px)'; box.style.transform = 'translateY(10px)';
                }
                setTimeout(function () {
                    try { if (layer.parentNode) layer.parentNode.removeChild(layer); } catch (e) {}
                    if (_active === layer) _active = null;
                    layer._settle(true);
                }, reduced() ? 0 : 220);
            }
            ok.onclick = function (e) { e.stopPropagation(); close(); };
            layer.addEventListener('click', function (e) { if (e.target === layer) close(); });
        });
    }

    /* content.js 在打开面板时调用；无参数 = 认识面板，'first_dm' = 第一次看到私聊 */
    window.__ccTipsRun = function (which) {
        try { request(which === 'first_dm' ? 'first_dm' : 'panel'); } catch (e) {}
    };
    window.__ccTipsHide = function () { hide(); };

    /* 供其它入口（未来新增触发点）显式请求某一枚；已看过的会被 storage 去重挡掉 */
    window.__ccTipsTrigger = function (id) { try { request(id); } catch (e) {} };

    /* 首次进招募广场自动提醒（不依赖面板是否打开） */
    try {
        if (/^\/recruit(\/|$)/.test(location.pathname)) {
            setTimeout(function () { request('recruit24'); }, 900);
        }
    } catch (e) {}

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) hide();
    });
})();
