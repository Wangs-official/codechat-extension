/* ══════════════════════════════════════════════════════════════════════════
 * bcmp 解析器（开源积木 · 背包素材）
 * ---------------------------------------------------------------------------
 * 【背景】编程猫「背包素材」下载得到的是 .bcmp 文件 —— 整个角色的存档：
 *   代码(积木) + 图片/外观(styles) + 声音(audio) + 角色属性。
 *   站点发布页早就支持「从我的背包获取」，但只存了 resource_url，
 *   详情页看不出素材来自背包还是我的积木、也看不到角色名，更没有积木预览。
 *
 * 【实测结构】（真实样本宝箱关，19485 字节）
 *   bcmp 就是 **纯 JSON**（不是 zip / gzip），顶层：
 *     { version:25, application_version:"4.11.15", work_type:"KITTEN",
 *       type:1, is_partial:true,
 *       theatre:{
 *         entity:{ name:"宝箱关", x,y,scale,rotation, id, scene,
 *                  workspace_offset:{x,y},
 *                  block_data_json:{ blocks:{...}, connections:{...}, comments:{} } },
 *         styles:{ styleId:{ id,name,url,cdn_url,adaptive,pivot,rotate_center_painter,rotate_center } },
 *         timer:{} },
 *       variables:{}, variable_order:[], audio:{}, audio_order:[], midimusic:{} }
 *
 *   ★ blocks 里父子关系是 `parent_id`（不是 Blockly 常见的 `parent`），
 *     影子块用 `is_shadow:true` 标记，**真正的脚本树根 = parent_id 为 null 的块**。
 *   ★ connections[parentId][childId] = {type:'input', input_type:'statement'|'value', input_name}
 *   ★ is_partial=true 表示这是「导出单个角色」的局部包（没有 scenes/groups/actors）。
 *
 * 【为什么解析放在前端】creation.bcmcdn.com 的 bcmp 带
 *   `access-control-allow-origin: *`（实测 GET/OPTIONS 均是），
 *   所以浏览器可以直接 fetch + JSON.parse，**不必经过服务端**：
 *   省一次往返、不占服务端带宽/内存、发布者与浏览者都能即时看到解析结果。
 *   服务端只在【发布时】做一次校验（校验 URL 是不是编程猫 CDN 的 bcmp）。
 *
 * 【导出为 window.CCParseBcmp】站点 index-spa.html 用 <script> 引入；
 *   同时支持 CommonJS，供 node 端单测直接 require。
 * ══════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CCParseBcmp = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ── 积木类型 → 中文可读名 ────────────────────────────────────────────
   * 编程猫的 block type 是 snake_case 的英文（self_listen / set_costume …）。
   * 这里只覆盖常见的外观/动作/流程类；未收录的直接原样显示 type，
   * 保证「永远有可读文本」，不会给用户看空白。
   * 分组按官方积木面板分类：外观 / 动作 / 事件 / 控制 / 运算 / 声音 … */
  var TYPE_CN = {
    // 外观
    self_show: '显示', self_hide: '隐藏', self_gradually_show_hide: '渐显渐隐',
    self_change_size_to: '设置大小', self_change_size_by: '改变大小',
    self_change_costume_to: '换成造型', set_costume: '换成造型',
    get_current_costume: '当前造型', self_next_costume: '下一个造型',
    self_appear_as_special_costume: '将角色作为特效', self_clear_special_effects: '移除特效',
    self_move_to: '移到指定位置', self_move_by: '移动', self_move_to_front: '移到最上层',
    self_move_to_back: '移到最后层', self_set_heading: '面向方向', self_point_in_direction: '面向',
    self_set_rotation_style: '旋转方式', self_change_rotate_by: '旋转',
    self_change_rotate_to: '面向角度', self_get_rotate_center: '获取中心点',
    // 动作
    self_move_forward: '前进', self_move_backward: '后退',
    self_broadcast: '广播', self_broadcast_wait: '广播并等待', self_broadcast_start: '当接收到',
    self_listen: '当接收到消息', self_broadcast_reset: '停止广播',
    self_disappear: '消失', self_shake: '抖动', self_tumble: '翻滚',
    self_glide: '滑行', self_fly: '飞行', self_roll: '滚动',
    self_appear: '出场', self_make_ghost: '虚化', self_make_real: '实体化',
    self_pixelate: '像素化', self_pixellate: '像素化',
    // 事件
    broadcast_input: '消息', event_start: '当绿旗被点击', event_key: '当按下按键',
    event_click: '当角色被点击', event_when: '当角色被点击', event_edge: '碰到边缘',
    event_touch: '碰到角色', when_start: '当绿旗被点击', control_start: '开始',
    // 控制
    control_wait: '等待', wait: '等待', control_repeat: '重复执行', control_repeat_forever: '重复执行',
    control_if: '如果…那么', control_if_else: '如果…否则', control_while: '重复执行直到',
    control_stop: '停止', control_ask: '询问并等待', control_wait_until: '等待直到',
    self_stop_all: '停止全部脚本', control_clone: '克隆', control_delete_clone: '删除克隆体',
    // 运算
    math_number: '数字', math_add: '加', math_sub: '减', math_mul: '乘', math_div: '除',
    math_random: '随机数', math_compare: '比较', math_logic: '逻辑', math_join: '连接文本',
    operator_add: '加', operator_subtract: '减', operator_multiply: '乘', operator_divide: '除',
    // 数据
    data_variable: '变量', data_setvariable: '设置变量', data_changevariable: '改变变量',
    data_showvariable: '显示变量', data_hidevariable: '隐藏变量',
    // 声音
    sound_play: '播放声音', sound_play_until_done: '播放声音等待播完',
    sound_stop_all: '停止所有声音', sound_change: '改变声音特效',
    // 画笔
    control_pen_clear: '全部擦除', control_pen_stamp: '图章', control_pen_pen_down: '落笔',
    // 侦测
    sensing_touching: '碰到', sensing_keypressed: '按下按键', sensing_timer: '计时器'
  };

  /* 积木分类（决定「查看全部」里左侧分组的标题） */
  var CAT_CN = {
    look: '外观', motion: '动作', event: '事件', control: '控制',
    math: '运算', data: '数据', sound: '声音', pen: '画笔', sensing: '侦测',
    other: '其它'
  };
  function catOf(type) {
    var t = String(type || '');
    if (/^self_(show|hide|gradually|change_size|change_costume|set_costume|get_current_costume|next_costume|appear_as|clear_special|move_to_front|move_to_back|set_heading|point_in_direction|set_rotation|change_rotate|get_rotate_center|clear_graphic_effects|change_graphic_effect)/.test(t)) return 'look';
    if (/^self_(move|broadcast|disappear|shake|tumble|glide|fly|roll|appear|make|pixel|pixell)/.test(t)) return 'motion';
    if (/^self_listen$/.test(t)) return 'event';   /* 当接收到消息（广播/监听类事件） */
    if (/^(event|when|broadcast_input)/.test(t)) return 'event';
    if (/^(control|sos_)/.test(t)) return 'control';
    if (/^(math|operator|logic|compare)/.test(t)) return 'math';
    if (/^(data|variable)/.test(t)) return 'data';
    if (/^(sound|audio|music)/.test(t)) return 'sound';
    if (/pen_/.test(t)) return 'pen';
    if (/^(sensing|cc_)/.test(t)) return 'sensing';
    return 'other';
  }
  function typeCn(type) {
    var t = String(type || '');
    if (!t) return '未知积木';
    if (TYPE_CN[t]) return TYPE_CN[t];
    /* 未收录：把 snake_case 拆词，读起来至少像话 */
    return t.replace(/_/g, ' ').trim();
  }

  /* ── 小工具 ── */
  function isPlainObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  /* Blockly 字段值实测有四种形态，统一取可见文本：
   *   "抽奖"                      —— 普通字符串（最常见）
   *   ["抽奖"]                    —— 数组
   *   {text:"抽奖"}               —— 包装对象
   *   {text:{TEXT:"抽奖"}}        —— ★实测嵌套一层（bcmp 导出常见）
   *   123                         —— 数字
   * 兜底：对象里没有任何 text/value 键时，把它的字符串值全拼起来。 */
  function fieldText(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return v.map(fieldText).join('');
    if (isPlainObj(v)) {
      if (v.text != null) return fieldText(v.text);
      if (v.value != null) return fieldText(v.value);
      var acc = [];
      for (var k in v) {
        if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
        var sub = v[k];
        if (typeof sub === 'string' || typeof sub === 'number' || typeof sub === 'boolean') acc.push(String(sub));
      }
      return acc.join('');
    }
    return '';
  }

  /* ── 主解析函数 ──────────────────────────────────────────────────────
   * 入参 bcmpObj = JSON.parse 后的对象
   * 出参（纯数据，无 HTML，天然 XSS 安全；调用方自己拼 DOM 并转义）：
   * {
   *   ok, version, appVersion, workType,
   *   roleName,          '宝箱关'          ← 用户要的角色名
   *   scale, x, y, pivot,rotateCenter,     ← 角色在舞台上的位置/缩放
   *   partial,                          is_partial
   *   blocks: [ {id,type,typeCn,cat,fields:[[名,值]..],shadow,disabled,
   *               parentId,nextId,inputs:[{name,type,blockId}], children:[id]} ],
   *   roots: [id],                      顶层脚本根
   *   hats:  [id],                      帽子块（绿旗/当接收到）
   *   stats: { total, real, shadows, disabled, scripts, categories:{cat:count} },
   *   styles: [ {id,name,url,pivot,rotateCenter} ],   外观/图片
   *   audio: [ {id,name,url} ],                       声音
   *   variables: [name...],
   *   summary: '31 个积木 · 5 段脚本 · 2 个外观'      ← 一行摘要
   * } */
  function parse(bcmpObj, opts) {
    var out = {
      ok: false, version: 0, appVersion: '', workType: '',
      roleName: '', scale: 0, x: 0, y: 0, pivot: null, rotateCenter: null,
      partial: false, blocks: [], roots: [], hats: [],
      stats: { total: 0, real: 0, shadows: 0, disabled: 0, scripts: 0, categories: {} },
      styles: [], audio: [], variables: [], summary: '', err: ''
    };
    if (!isPlainObj(bcmpObj)) { out.err = '素材文件不是有效的 bcmp（顶层不是对象）'; return out; }

    /* 编程猫偶尔会用 {data:…} 之类的包装，这里兼容一层 */
    var doc = bcmpObj;
    if (!doc.theatre && isPlainObj(doc.data) && doc.data.theatre) doc = doc.data;

    out.version = Number(doc.version) || 0;
    out.appVersion = String(doc.application_version || '');
    out.workType = String(doc.work_type || '');
    out.partial = doc.is_partial === true || doc.is_partial === 'true';

    var th = isPlainObj(doc.theatre) ? doc.theatre : {};
    /* 导出单角色时在 theatre.entity；整包可能在 theatre.actors[某id] */
    var ent = null;
    if (isPlainObj(th.entity) && th.entity.block_data_json) ent = th.entity;
    else if (isPlainObj(th.actors)) {
      var ids = Object.keys(th.actors);
      for (var i = 0; i < ids.length && !ent; i++) {
        if (isPlainObj(th.actors[ids[i]]) && th.actors[ids[i]].block_data_json) ent = th.actors[ids[i]];
      }
    }
    if (!ent && isPlainObj(th.scenes)) {
      var sids = Object.keys(th.scenes);
      for (var s = 0; s < sids.length && !ent; s++) {
        if (isPlainObj(th.scenes[sids[s]]) && th.scenes[sids[s]].block_data_json) ent = th.scenes[sids[s]];
      }
    }
    /* 兜底：有个 entity 就算它（可能没积木） */
    if (!ent && isPlainObj(th.entity)) ent = th.entity;

    if (ent) {
      out.roleName = fieldText(ent.name) || '';
      out.scale = Number(ent.scale) || 0;
      out.x = Number(ent.x) || 0;
      out.y = Number(ent.y) || 0;
      if (isPlainObj(ent.pivot)) out.pivot = { x: Number(ent.pivot.x) || 0, y: Number(ent.pivot.y) || 0 };
      if (isPlainObj(ent.rotate_center)) out.rotateCenter = { x: Number(ent.rotate_center.x) || 0, y: Number(ent.rotate_center.y) || 0 };
    }

    /* ── 积木 ── */
    var bdj = isPlainObj(ent && ent.block_data_json) ? ent.block_data_json : {};
    var blocks = isPlainObj(bdj.blocks) ? bdj.blocks : {};
    var conns = isPlainObj(bdj.connections) ? bdj.connections : {};

    /* ── 积木父子关系 ──────────────────────────────────────────────────
     * ★实测（样本 31 块）：**blocks 里没有任何 next / children 字段**，
     *   树只由 parent_id 表达；connections 只负责标注「这个子块接在哪个槽位」：
     *     connections[parentId][childId] = {type:'input', input_type:'statement'|'value', input_name}
     *   所以：以 parent_id 为主干（权威），connections 只用来补槽位名。
     *   —— 早期版本错误地把 input_type:'statement' 当成「下一块」，
     *      会把 DO 里的子块误当 next，导致语句链整个丢失。 */
    var slotOf = {};   // childId -> {name, kind}
    Object.keys(conns).forEach(function (pid) {
      var row = conns[pid];
      if (!isPlainObj(row)) return;
      Object.keys(row).forEach(function (cid) {
        var c = row[cid];
        if (!isPlainObj(c) || !blocks[cid] || slotOf[cid]) return;
        slotOf[cid] = { name: String(c.input_name || ''), kind: String(c.input_type || c.type || 'input') };
      });
    });

    /* 兜底：块自身若带 next / children 字段也认（别的导出格式可能有） */
    var extraKids = {};
    Object.keys(blocks).forEach(function (id) {
      var b = blocks[id];
      if (!isPlainObj(b)) return;
      if (typeof b.next === 'string' && blocks[b.next]) (extraKids[id] = extraKids[id] || []).push(b.next);
      if (Array.isArray(b.children)) {
        b.children.forEach(function (cid) { if (typeof cid === 'string' && blocks[cid]) (extraKids[id] = extraKids[id] || []).push(cid); });
      }
    });

    var st = out.stats;
    var order = Object.keys(blocks);

    /* ★ 先建「父 → 子」表：以 parent_id 为权威，extraKids 补齐 */
    var childMap = {};   // parentId -> [{id, slot, kind}]
    order.forEach(function (id) {
      var b = blocks[id];
      if (!isPlainObj(b) || !b.parent_id) return;
      var p = String(b.parent_id);
      if (!blocks[p]) return;
      (childMap[p] = childMap[p] || []).push({ id: id, slot: (slotOf[id] || {}).name, kind: (slotOf[id] || {}).kind || 'input' });
    });
    Object.keys(extraKids).forEach(function (pid) {
      if (!blocks[pid]) return;
      (childMap[pid] = childMap[pid] || []);
      extraKids[pid].forEach(function (cid) {
        if (childMap[pid].some(function (k) { return k.id === cid; })) return;
        childMap[pid].push({ id: cid, slot: (slotOf[cid] || {}).name, kind: (slotOf[cid] || {}).kind || 'next' });
      });
    });

    /* 拼出积木的可读标签：类型中文名 + 字段值，例如
     self_listen {message:'开始'} → 「当接收到消息 [开始]」
     字段名是内部量（NUM/VALUE/TEXT…）时直接把值内联，不显示噪音字段名。 */
  var FIELD_NOISE = { this: 1, option: 1, dropdown: 1, value: 1 };
  function blockText(type, cn, fl) {
    var base = cn || type || '积木';
    if (!fl || !fl.length) return base;
    var bits = [];
    for (var i = 0; i < fl.length; i++) {
      var name = String(fl[i][0] || ''), val = fl[i][1];
      if (val === '' || val === null || val === undefined) continue;
      var s = String(val);
      if (s.length > 24) continue;                 /* 长文本不塞进标签 */
      if (FIELD_NOISE[name]) continue;
      if (/^(NUM|VALUE|TEXT|NUMBER)$/i.test(name)) { bits.push(s); continue; }
      bits.push(s);
    }
    if (!bits.length) return base;
    return base + ' [' + bits.join('] [') + ']';
  }

  order.forEach(function (id) {
      var b = blocks[id];
      if (!isPlainObj(b)) return;
      var type = String(b.type || '');
      var fl = [];
      var f = b.fields;
      if (isPlainObj(f)) Object.keys(f).forEach(function (fn) {
        var t = fieldText(f[fn]);
        if (t) fl.push([fn, t]);
      });

      var pid = b.parent_id ? String(b.parent_id) : null;
      var kids = childMap[id] || [];

      var catKey = catOf(type);
      out.blocks.push({
        id: id, type: type, typeCn: typeCn(type), cat: catKey, catCn: (CAT_CN[catKey] || '其它'),
        /* ★ text：给 UI 用的可读标签。编程猫积木是「类型名 + 字段内联」的，
           例如 self_listen {message:'开始'} → 「当接收到[开始]」。
           fields 里存的是 {name, value}，value 可能是 {text:{TEXT:'…'}} 这种嵌套结构，
           必须走 fieldText 才能拿到真正的字面量。 */
        text: blockText(type, typeCn(type), fl),
        fields: fl, shadow: b.is_shadow === true, disabled: b.disabled === true,
        comment: fieldText(b.comment) || '',
        parentId: pid,
        /* 「下一块」= 我 inputs 里第一个 statement 型子块（C 形语句槽）。
           ★ 与 Blockly 原生 `next` 指针不同：这份 bcmp 导出里**没有 next 字段**，
             语句续接被编码成嵌套的 input_type:'statement'（典型槽位名 DO）。
             所以只能按「我的 statement 子块」来定义下一块；
             同父顺序（blocks 键序）只作为没有 statement 槽时的兜底。 */
        nextId: (function () {
          var stmt = null;
          for (var i = 0; i < kids.length; i++) {
            if (kids[i].kind === 'statement') { stmt = kids[i]; break; }
          }
          if (stmt) return stmt.id;
          if (!pid) return null;
          var myIdx = order.indexOf(id);
          for (var q = myIdx + 1; q < order.length; q++) {
            var sb2 = blocks[order[q]];
            if (!isPlainObj(sb2) || !sb2.parent_id || String(sb2.parent_id) !== pid) break;
            if (sb2.is_shadow === true) continue;
            return order[q];
          }
          return null;
        })(),
        inputs: kids.map(function (k) { return { name: k.slot, kind: k.kind, blockId: k.id }; }),
        children: kids.map(function (k) { return k.id; })
      });
      st.total++;
      if (b.is_shadow === true) st.shadows++; else st.real++;
      if (b.disabled === true) st.disabled++;
      var cat = catOf(type);
      if (!b.is_shadow) st.categories[cat] = (st.categories[cat] || 0) + 1;
    });

    /* 根：无 parent_id 且不是影子块 */
    out.blocks.forEach(function (b) {
      if (!b.parentId && !b.shadow) { out.roots.push(b.id); out.hats.push(b.id); }
    });
    /* 根之间用 next 串起来的话，也算同一条脚本 —— 脚本数 = 根数 */
    st.scripts = out.roots.length;

    /* ── 外观/图片 ── */
    var styles = isPlainObj(th.styles) ? th.styles : {};
    Object.keys(styles).forEach(function (k) {
      var s = styles[k];
      if (!isPlainObj(s)) return;
      var u = String(s.cdn_url || s.url || '');
      out.styles.push({
        id: String(s.id || k), name: fieldText(s.name) || '外观',
        url: /^https:\/\//.test(u) ? u : '',
        pivot: isPlainObj(s.pivot) ? { x: Number(s.pivot.x) || 0, y: Number(s.pivot.y) || 0 } : null,
        rotateCenter: isPlainObj(s.rotate_center) ? { x: Number(s.rotate_center.x) || 0, y: Number(s.rotate_center.y) || 0 } : null
      });
    });

    /* ── 声音 ── */
    var au = isPlainObj(doc.audio) ? doc.audio : {};
    Object.keys(au).forEach(function (k) {
      var a = au[k];
      if (!isPlainObj(a)) return;
      var u = String(a.cdn_url || a.url || a.src || '');
      out.audio.push({ id: String(a.id || k), name: fieldText(a.name) || '声音', url: /^https:\/\//.test(u) ? u : '' });
    });

    /* ── 变量 ── */
    var vs = doc.variables;
    if (isPlainObj(vs)) out.variables = Object.keys(vs);
    else if (Array.isArray(vs)) out.variables = vs.map(function (v) { return fieldText(v && (v.name || v)); });

    /* ── 摘要 ── */
    var bits = [];
    if (st.total) bits.push(st.total + ' 个积木');
    if (st.scripts) bits.push(st.scripts + ' 段脚本');
    if (out.styles.length) bits.push(out.styles.length + ' 个外观');
    if (out.audio.length) bits.push(out.audio.length + ' 个声音');
    if (out.variables.length) bits.push(out.variables.length + ' 个变量');
    out.summary = bits.join(' · ');
    out.ok = !!out.roleName || st.total > 0;
    if (!out.ok && !out.err) out.err = '这个素材里没找到角色或积木数据（可能不是编程猫导出的 bcmp）';
    /* ★ 把原始 bcmp 交给调用方：渲染器（bcmp-render.js）需要它，而重新下载一遍
       既慢又可能失败。默认**不**带（列表展示用不上，几十万字符白跑一趟），
       opts.keepRaw 为真时才挂上。 */
    if (opts && opts.keepRaw) out.bcmp = bcmpObj;
    return out;
  }

  /* ── 抓取 + 解析（浏览器端用；CORS * 已实测）────────────────────────
   * opts.url     必填，bcmp 的直链
   * opts.timeout 默认 12s
   * 只允许 https（防 javascript:/data: 之类被当脚本执行） */
  function parseUrl(url, opts) {
    opts = opts || {};
    var u = String(url || '').trim();
    if (!/^https:\/\//i.test(u)) {
      return Promise.resolve({ ok: false, err: '素材地址不是 https 链接' });
    }
    var ms = Number(opts.timeout) > 0 ? Number(opts.timeout) : 12000;
    var ctl = null, timer = null;
    try {
      if (typeof AbortController !== 'undefined') {
        ctl = new AbortController();
        timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms);
      }
    } catch (e) {}
    return fetch(u, { signal: ctl ? ctl.signal : undefined, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (txt) {
        var j;
        try { j = JSON.parse(txt); } catch (e) { throw new Error('素材文件不是有效的 bcmp（解析失败）'); }
        /* ★ opts 必须透传给 parse —— keepRaw（返回原始 bcmp 给渲染器）在 parse 里生效 */
        return parse(j, opts);
      })
      .catch(function (e) {
        return { ok: false, err: (e && e.message) || '读取失败', blocks: [], roots: [], stats: {}, styles: [], audio: [], variables: [] };
      })
      .then(function (r) { if (timer) clearTimeout(timer); return r; });
  }

  return {
    parse: parse,
    parseUrl: parseUrl,
    typeCn: typeCn,
    catCn: function (c) { return CAT_CN[c] || '其它'; },
    CAT_CN: CAT_CN,
    TYPE_CN: TYPE_CN,
    /* 是否像编程猫的 bcmp 直链（服务端/站点做发布前校验用） */
    isBcmpUrl: function (u) {
      return /^https:\/\/[\w.-]*(codemao\.cn|bcmcdn\.com|bcmcdn\.com\.cn)\//i.test(String(u || '')) && /\.bcmp(\?|#|$)/i.test(String(u || ''));
    }
  };
});