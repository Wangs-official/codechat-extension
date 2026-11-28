/* ══════════════════════════════════════════════════════════════════
 * bcmp-render.js —— 把编程猫角色文件（.bcmp）里的积木树，
 * 还原成 Blockly 的 XML，让 Kitten4 用**它自己的积木渲染器**画出来。
 *
 * 为什么必须走这条路：bcmp 里只有「积木类型 + 槽位名」，没有 Blockly XML，
 * 也不带任何样式。想在网页上得到和编辑器里**一模一样**的积木外观，
 * 唯一可靠的办法就是喂给编辑器自己的 Blockly —— 用 SVG 仿造永远对不上。
 *
 * ★ bcmp 的真实结构（逆向自真实样本，勿凭直觉改）：
 *   theatre.entity.block_data_json = { blocks: {id: block}, connections: {...}, comments }
 *   block = { type, id, fields:{}, shadows:{槽名: XML字符串|""|block对象},
 *             parent_id, is_shadow, is_output, collapsed, disabled, ... }
 *   connections[parentId][childId] = { input_name, input_type:'value'|'statement' }
 *   —— **树只靠 parent_id 表达，块里没有 next/children 字段**。
 *   —— 影子块(shadow)就写在宿主的 shadows 里，值是**现成的 XML 字符串**。
 *
 * 纯数据，无 DOM 依赖（生成字符串），可在任意上下文 import。
 * ══════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CCBcmpRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function escAttr(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function escText(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function safeType(t) {
    /* Blockly type 就是标识符；过滤掉非法字符，避免生成破损 XML */
    return String(t == null ? '' : t).replace(/[^A-Za-z0-9_]/g, '');
  }

  /* ── 一个 block 的 fields → <field> 串 ──
     Blockly 的字段值就是元素文本；空值省掉，交给 Blockly 用默认值。 */
  function fieldsXml(b, opts) {
    var out = '';
    var f = (b && b.fields) || null;
    if (!f || typeof f !== 'object') return out;
    Object.keys(f).forEach(function (name) {
      var nm = safeType(name);
      if (!nm) return;
      var v = f[name];
      /* 变量类字段的值是 {id,name} 或数组，取能显示的那个 */
      var val = v;
      if (v && typeof v === 'object' && !Array.isArray(v)) val = (v.name != null ? v.name : '');
      if (Array.isArray(v)) val = v.length ? v[0] : '';
      if (val === '' || val == null) return;
      out += '<field name="' + escAttr(nm) + '">' + escText(val) + '</field>';
    });
    return out;
  }

  /* ── 单个积木 → XML ──
     b        : bcmp 的 block 对象
     byId     : {id: block}
     conns    : d.connections
     childOf  : 由 connections 反查出的「我作为 child 的槽位信息」{name, inputType}
     depth    : 递归深度（防环）
  */
  function oneBlockXml(b, byId, conns, childOf, depth, opts) {
    if (!b || depth > (opts.maxDepth || 20)) return '';
    var t = safeType(b.type);
    if (!t) return '';

    /* 连根节点上的 xmlns 会污染整棵子树，剥掉后由外层统一加 */
    var inner = fieldsXml(b, opts);

    /* 2) 真正的子积木（connections 里登记的）
          ★ 影子块(shadow)也走这里 —— 它在 bcmp 里就是一个 is_shadow:true 的 block，
            通过 connections[parent][child] 挂到父块的槽位上，字段值以**子块自己**的
            fields 为准。（父块 shadows[name] 里那份 XML 是编辑器的初始占位，
              值可能是旧的，直接嵌进去会显示错内容 —— 实测样本就是这样：
              shadows 写「十连抽」，而子块 fields.MESSAGE 才是「抽奖」。）

       ★★ 2026-10-18「输入框/下拉框全部消失」的根因修复 ★★
       之前 <shadow> 是 <block> 的**直接子级**（没有 <value> 包），
       而 Kitten4 的 Blockly.Xml.dom_to_block_headless 遍历 <block> 子标签时
       switch(p.nodeName) 只有 mutation/comment/data/field/value/statement/next 七种，
       落到 default 就 `console.warn("Ignoring unknown tag: shadow")` **整个丢掉**。
       结果：数字输入框、广播下拉框、滑杆、颜色板……所有插口里的东西全没了，
       只剩一个带缺口的积木外壳（用户原话：「为什么输入框/选择框全部消失了」）。
       正确形态和编辑器自己 define_block_xml 里写的一模一样：
         <value name="x"><shadow type="math_number"><field name="NUM">0</field></shadow></value>
       —— <shadow>/<block> 必须包在 <value name="槽名">（或 <statement>）里。 */
    var kids = conns && conns[b.id];
    if (kids && depth < (opts.maxDepth || 20)) {
      /* 先按槽名归拢：同一个槽可能同时登记了 shadow 和真块（bcmp 里是两条独立连接），
         真块优先（它才是用户实际塞进去的东西，shadow 只是占位）。 */
      var _slots = {}, _order = [], _next = '';
      Object.keys(kids).forEach(function (cid) {
        var slot = kids[cid] || {};
        var child = byId[cid];
        if (!child) return;

        /* ★★ 连接有三种（实测自真实样本 2026-10-17：value 15 / statement 4 / next 7）：
             type:'next'                     → <next>              一串脚本的下一步
             type:'input' + input_type:'statement' → <statement name=槽>  C 型口（积木下方）
             type:'input' + input_type:'value'     → <value name=槽>     插口（积木上方）
           早先只认 value、把 next 也当 value 输出，结果每段只剩一两块 —— 真积木严重残缺。 */
        if (slot.type === 'next') {
          var nx = oneBlockXml(child, byId, conns, null, depth + 1, opts);
          if (nx) _next = '<next>' + nx + '</next>';
          return;
        }

        var sn = safeType(slot.input_name);
        if (!sn) return;
        if (!_slots[sn]) {
          _slots[sn] = {
            kind: (slot.input_type === 'statement') ? 'statement' : 'value',
            shadow: '', block: ''
          };
          _order.push(sn);
        }
        if (child.is_shadow === true) {
          /* 影子块只带它自己的 fields —— 值以子块为准，不用父块 shadows[] 的旧占位 */
          _slots[sn].shadow = '<shadow id="' + escAttr(child.id) + '" type="' + escAttr(safeType(child.type)) + '">' +
            fieldsXml(child, opts) + '</shadow>';
          return;
        }
        var cx = oneBlockXml(child, byId, conns, { name: sn, inputType: slot.input_type }, depth + 1, opts);
        if (cx) _slots[sn].block = cx;
      });
      /* 输出顺序：插口 → C 型口 → next。和编辑器 define_block_xml 的写法对齐。 */
      _order.forEach(function (sn) {
        var v = _slots[sn];
        var ins = v.block || v.shadow;
        if (ins) inner += '<' + v.kind + ' name="' + escAttr(sn) + '">' + ins + '</' + v.kind + '>';
      });
      inner += _next;
    }

    /* 4) attributes：disabled 让外观和作者写的一致；
          ★ collapsed（2026-10-18 补）：作者保存时收起的块（最典型是「定义函数」帽块）
            必须带 collapsed="true"，dom_to_block_headless 会 set_collapsed ⇒
            update_collapsed 画成单行摘要（和编辑器里的折叠形态一致）。
            之前漏了它 ⇒ 函数定义块被整个展开，官网 pv 和编辑器完全两样。 */
    var attrs = '';
    if (b.disabled === true) attrs += ' disabled="true"';
    if (b.collapsed === true) attrs += ' collapsed="true"';

    return '<block type="' + escAttr(t) + '" id="' + escAttr(b.id) + '"' + attrs + '>' +
      inner + '</block>';
  }

  /* ── 找出所有「一段脚本」的头块 ──
     ★ 不能只看 parent_id：影子块常常也带 parent_id，但它是被父块当插口挂着的，
       误当根会渲染出一个孤立的影子积木。所以先按 connections 建一张「被谁连着」表。
     ★ 也不能用「parent_id 不存在」当唯一判据：真实样本里 7 条 next 连接同样靠
       connections 登记（type:'next'），只认 parent_id 会漏掉真正的链头。 */
  function rootsOf(blocks, conns) {
    var ids = Object.keys(blocks);
    var isChild = {};
    ids.forEach(function (id) {
      var kids = conns[id];
      if (kids) Object.keys(kids).forEach(function (cid) { if (cid !== id) isChild[cid] = 1; });
    });
    var roots = ids.filter(function (id) {
      var b = blocks[id];
      if (!b || b.is_shadow === true || isChild[id]) return false;
      var p = b.parent_id ? String(b.parent_id) : '';
      return !p || !blocks[p];
    });
    if (!roots.length) {
      /* 全被认领（成环 / 结构异常）时退回「parent_id 指向不存在块」的那些 */
      roots = ids.filter(function (id) {
        var b = blocks[id];
        if (!b || b.is_shadow === true) return false;
        var p = b.parent_id ? String(b.parent_id) : '';
        return !p || !blocks[p];
      });
    }
    if (!roots.length) roots = ids.slice(0, 1);
    return roots;
  }

  /* 兼容两种入参：完整 bcmp 对象 或 block_data_json 本身 */
  function asData(x) {
    if (!x || typeof x !== 'object') return null;
    if (x.theatre) return dataOf(x);
    return x.blocks && typeof x.blocks === 'object' ? x : null;
  }

  /* ── 构建完整 <xml> ──
     data : 完整 bcmp 对象 或 block_data_json
     opts : { maxRoots, maxDepth }
   */
  function buildXml(data, opts) {
    opts = opts || {};
    var d = asData(data);
    if (!d) return '';
    var blocks = d.blocks, conns = d.connections || {};
    var roots = rootsOf(blocks, conns);

    /* 每条链自带 <next>，段与段之间直接并排拼接 ——
       ★ 不能在外面再套 <next>：Blockly 的 <next> 只能挂一个子块，套上去第一段有内容、其余全丢。 */
    var maxRoots = Math.max(1, Math.min(24, opts.maxRoots || 8));
    var parts = [];
    for (var i = 0; i < roots.length && parts.length < maxRoots; i++) {
      var x = oneBlockXml(blocks[roots[i]], blocks, conns, null, 0, opts);
      if (x) parts.push(x);
    }
    var chain = parts.join('');
    if (!chain) return '';
    return '<xml xmlns="http://www.w3.org/1999/xhtml" id="cc-bcmp">' + chain + '</xml>';
  }

  /* ── 从 bcmp 里抽出「动态下拉的值 → 显示文本」映射 ──
     ★ 背景：bcmp 是 is_partial 的局部文件，**不带广播表/造型表**。
       编辑器的动态下拉（field_dropdown_advanced）在选项表里找不到当前值时，
       会退回 EMPTY_OPTION 文本「?」⇒ 渲染出来的积木上广播/造型全显示「?」。
       - 广播（broadcast_input.MESSAGE）：值本身就是名字（「抽奖」），直接显示即可；
       - 造型（get_current_costume.style_id）：值是 uuid，必须翻成 theatre.styles 里的名字。
     纯数据，无 DOM 依赖。 */
  function labelsOf(bcmp) {
    var out = {};
    try {
      var t = bcmp && bcmp.theatre;
      var st = t && t.styles;
      if (st && typeof st === 'object') {
        Object.keys(st).forEach(function (id) {
          var n = st[id] && st[id].name;
          if (id && n) out[String(id)] = String(n);
        });
      }
      var ent = t && t.entity;
      if (ent && Array.isArray(ent.styles)) {
        ent.styles.forEach(function (s) {
          if (s && s.id && s.name) out[String(s.id)] = String(s.name);
        });
      }
      /* ★ 2026-10-18 补：变量表。variables_set / variables_get 的 VAR 字段值是
         变量 id（uuid），编辑器的变量下拉按 workspace 变量表校验，
         bcmp 局部文件里没注册变量 ⇒ set_value 失败显示「?」。
         变量名就在 bcmp 顶层 variables 表（id → {name}），翻成名字即可。 */
      var vs = bcmp && bcmp.variables;
      if (vs && typeof vs === 'object') {
        if (Array.isArray(vs)) {
          vs.forEach(function (v) { if (v && v.id && v.name) out[String(v.id)] = String(v.name); });
        } else {
          Object.keys(vs).forEach(function (id) {
            var n = vs[id] && vs[id].name;
            if (id && n) out[String(id)] = String(n);
          });
        }
      }
    } catch (e) { }
    return out;
  }

  /* 从完整 bcmp 对象里取出 block_data_json（做过 string 解包） */
  function dataOf(bcmp) {
    if (!bcmp || typeof bcmp !== 'object') return null;
    var d = bcmp.theatre && bcmp.theatre.entity && bcmp.theatre.entity.block_data_json;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return null; } }
    return d && typeof d === 'object' ? d : null;
  }

  /* 把 bcmp 拆成「一段段脚本」，每段一份独立 <xml>。
     这样预览能一行一段，和「我的积木」里多段积木的观感一致。
     每段独立成 xml 是必须的：Blockly 的 <next> 只能挂一个子块，多段挤进同一个
     <xml> 只会保住第一段。 */
  function buildSegments(bcmp, opts) {
    var d = asData(bcmp);
    if (!d) return [];
    var blocks = d.blocks;
    var conns = d.connections || {};
    if (!Object.keys(blocks).length) return [];
    var roots = rootsOf(blocks, conns);

    var maxRoots = Math.max(1, Math.min(48, (opts && opts.maxRoots) || 24));
    var out = [];
    for (var i = 0; i < roots.length && out.length < maxRoots; i++) {
      var x = oneBlockXml(blocks[roots[i]], blocks, conns, null, 0, opts || {});
      if (!x) continue;
      out.push({
        xml: '<xml xmlns="http://www.w3.org/1999/xhtml" id="cc-bcmp">' + x + '</xml>',
        head: safeType(blocks[roots[i]] && blocks[roots[i]].type)
      });
    }
    return out;
  }

  return {
    buildXml: buildXml, oneBlockXml: oneBlockXml, dataOf: dataOf,
    buildSegments: buildSegments, labelsOf: labelsOf, escAttr: escAttr, escText: escText
  };
});