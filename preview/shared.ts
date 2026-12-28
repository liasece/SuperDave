/* shared.ts — 预览页共用逻辑：导航注入、资源卡片、详情弹窗、工具栏小工具。
 *
 * 数据来源 window.PREVIEW_MANIFEST（tools/preview_manifest.ts 生成）。
 * 本文件由 tools/preview_manifest.ts 用 esbuild 打包为 preview/shared.js（经典脚本）。
 * 图片一律用相对路径引用 src/assets 源文件，所以改完美术刷新页面就是新图，
 * 不需要在预览页里内嵌或复制任何资源。
 * 每页结构：<nav data-nav></nav> 占位 + <body data-page="fish"> 标当前页，
 * 本文件负责把导航链接补齐并高亮当前页。
 */
import { lightStudio } from '../tools/render3d/studio.ts';

(function () {
  'use strict';

  var NAV = [
    ['index.html', '总览'],
    ['assets.html', '全部资源'],
    ['fish.html', '鱼类图鉴'],
    ['chars.html', '角色'],
    ['scene.html', '场景'],
    ['ui.html', 'UI 图标'],
    ['model3d.html', '3D 模型'],
    ['gallery.html', '运行时截图'],
  ];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtBytes(n) {
    if (n == null) return '-';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  function manifest() {
    return window.PREVIEW_MANIFEST || { assets: [], fish: {}, shots: [], models: [],
      totals: { assets: 0, chars: 0, fish: 0, scene: 0, ui: 0, shots: 0, models: 0, bytes: 0 } };
  }
  function assetByKey() {
    var map = Object.create(null);
    manifest().assets.forEach(function (a) { map[a.key] = a; });
    return map;
  }
  function emptyAssets(host, cat) {
    if (manifest().assets.some(function (a) { return !cat || a.cat === cat; })) return false;
    var empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML = '暂无 SVG 资源。游戏画面使用模型实时渲染，' +
      '<a href="model3d.html' + (cat ? '?cat=' + cat : '') + '">查看 3D 模型</a>。';
    host.replaceChildren(empty);
    if (document.body.dataset.page !== 'index.html') {
      $$('.sub, .toolbar, main > .note').forEach(function (el) { el.hidden = true; });
    }
    return true;
  }
  function bindCard(el, open) {
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.addEventListener('click', open);
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  }

  /* ---------- 导航注入 + 页脚 ---------- */
  function buildNav() {
    if (!window.PREVIEW_MANIFEST) {
      var error = document.createElement('div');
      error.className = 'note';
      error.innerHTML = '资源清单未加载。请运行 <code>make preview</code> 生成清单，再刷新本页。';
      $('main').prepend(error);
    }
    var page = document.body.getAttribute('data-page') || 'index.html';
    $$('nav[data-nav]').forEach(function (nav) {
      nav.innerHTML = NAV.map(function (it) {
        var on = it[0] === page ? ' class="active"' : '';
        return '<a href="' + it[0] + '"' + on + '>' + esc(it[1]) + '</a>';
      }).join('');
    });
    var foot = $('footer .wrap');
    if (foot && !foot.dataset.done) {
      foot.dataset.done = '1';
      foot.innerHTML = '<span>Super 戴夫 · 资源预览（开发工具，不进游戏构建产物）</span>' +
        '<span>清单由 <code>node tools/preview_manifest.ts</code> 生成</span>' +
        '<a href="../README.md">项目说明</a><a href="../docs/spec/ASSETS.md">美术规范</a>';
    }
  }

  /* ---------- 通用资源卡片 ---------- */
  function imgBox(a, style) {
    var ar = a.vbW && a.vbH ? ' style="aspect-ratio:' + a.vbW + '/' + a.vbH + (style || '') + '"' : '';
    return '<div class="imgbox"' + ar + '><img loading="lazy" src="' + esc(a.src) + '" alt="' + esc(a.name) + '"></div>';
  }
  function assetCard(a, extraMeta) {
    var el = document.createElement('article');
    el.className = 'card clickable';
    el.dataset.key = a.key;
    el.title = '点击查看大图与详细信息';
    var meta = '<span class="row"><span class="file">' + esc(a.file) + '</span></span>' +
      '<span>' + (a.vbW ? a.vbW + '×' + a.vbH + ' 格' : '尺寸未知') + ' · ' + fmtBytes(a.bytes) +
      ' · ' + a.rects + ' rect · ' + a.colorCount + ' 色</span>';
    if (a.gameScale) meta += '<span>游戏内约 ' + a.gameScale.w + '×' + a.gameScale.h + 'px</span>';
    if (extraMeta) meta += extraMeta;
    el.innerHTML = imgBox(a) + '<div><div class="name">' + esc(a.name) + '</div><div class="meta">' + meta + '</div></div>';
    bindCard(el, function () { openAssetDetail(a.key); });
    return el;
  }

  /* ---------- 详情弹窗 ---------- */
  var dialogEl = null;
  function ensureDialog() {
    if (dialogEl) return dialogEl;
    dialogEl = document.createElement('dialog');
    dialogEl.id = 'asset-dialog';
    document.body.appendChild(dialogEl);
    dialogEl.addEventListener('close', function () { setDetailKey(null); });
    dialogEl.addEventListener('click', function (e) {
      var r = dialogEl.getBoundingClientRect();
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dialogEl.close();
    });
    return dialogEl;
  }
  function setDetailKey(key) {
    var url = new URL(location.href);
    if (key) url.searchParams.set('key', key);
    else url.searchParams.delete('key');
    try { history.replaceState(null, '', url); } catch (e) { /* file:// 下无妨 */ }
  }
  function row(k, v) { return v == null || v === '' ? '' : '<tr><th>' + esc(k) + '</th><td>' + v + '</td></tr>'; }
  function openAssetDetail(key) {
    var a = assetByKey()[key];
    if (!a) return;
    var dlg = ensureDialog();
    var rows = '';
    rows += row('资源 key', '<code>' + esc(a.key) + '</code>');
    rows += row('源文件', '<code>' + esc(a.path) + '</code>');
    rows += row('画布', a.vbW ? a.vbW + '×' + a.vbH + ' 格（viewBox ' + esc(a.viewBox) + '，1 单位 = 1 格）' : '-');
    rows += row('体积 / rect', fmtBytes(a.bytes) + ' · ' + a.rects + ' 个 rect 方块');
    if (a.colors && a.colors.length) {
      var sw = a.colors.map(function (c) {
        return '<span class="swatch" title="' + esc(c.hex) + '（' + c.n + ' 块）" style="background:' + esc(c.hex) + '"></span>';
      }).join('');
      rows += row('用色 ' + a.colorCount, '<span class="swatches">' + sw + '</span><span style="color:var(--dim)">悬停看色号与块数</span>');
    }
    if (a.gameScale) rows += row('游戏内尺寸', a.gameScale.w + '×' + a.gameScale.h + ' px<br><span style="color:var(--dim)">' + esc(a.gameScale.note || '') + '</span>');
    if (a.usage && a.usage.length) rows += row('在数据里的名字', a.usage.map(esc).join('、'));
    if (a.fish) {
      var f = a.fish;
      var zoneName = { shallow: '浅海', mid: '中海', deep: '深海' }[f.zone] || f.zone;
      rows += row('鱼种数据', zoneName + ' · ' + f.price + ' 円 · 稀有度 ' + f.rarity + ' · 行为 ' + esc(f.behavior) +
        ' · 接触伤害 ' + f.damage + (f.boss ? ' · <span class="tag red">BOSS</span>' : '') + '<br>' + esc(f.desc));
    }
    dlg.innerHTML =
      '<div class="detail-in">' +
      '<div class="detail-img imgbox" style="min-height:100%">' +
      (a.vbW ? '<img src="' + esc(a.src) + '" alt="' + esc(a.name) + '" style="max-height:62vh">' : '<img src="' + esc(a.src) + '" alt="">') +
      '</div>' +
      '<div class="detail-info">' +
      '<button class="btn detail-close" data-close>关闭 ✕</button>' +
      '<h3>' + esc(a.name) + '</h3><div class="key">' + esc(a.key) + '</div>' +
      '<table>' + rows + '</table>' +
      '<div class="detail-actions">' +
      '<a class="btn primary" href="' + esc(a.src) + '" target="_blank" rel="noopener">打开原图</a>' +
      '<button class="btn" data-copy="' + esc(a.key) + '">复制资源 key</button>' +
      '<a class="btn" href="' + esc(a.src) + '" download="' + esc(a.file) + '">下载 SVG</a>' +
      '</div></div></div>';
    $('[data-close]', dlg).addEventListener('click', function () { dlg.close(); });
    var copyBtn = $('[data-copy]', dlg);
    copyBtn.addEventListener('click', function () {
      var done = function () { copyBtn.textContent = '已复制 ✓'; setTimeout(function () { copyBtn.textContent = '复制资源 key'; }, 1400); };
      var failed = function () { copyBtn.textContent = '复制失败，请手动复制上方 key'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(a.key).then(done, failed);
      else failed();
    });
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    setDetailKey(a.key);
  }

  /* ---------- 深链接：?key=fish:sardine 直接开详情 ---------- */
  function openFromQuery() {
    try {
      var key = new URLSearchParams(location.search).get('key');
      if (key && assetByKey()[key]) openAssetDetail(key);
    } catch (e) { /* 忽略 */ }
  }

  /* ---------- 工具栏小工具：缩放滑杆改网格列宽、底色切换 ---------- */
  function bindZoom(inputEl, gridEl) {
    if (!inputEl || !gridEl) return;
    function apply() {
      var v = parseInt(inputEl.value, 10) || 190;
      gridEl.style.setProperty('--card-size', v + 'px');
    }
    inputEl.addEventListener('input', apply);
    apply();
  }
  function bindImgBg(container) {
    if (!container) return;
    $$('[data-imgbg-set]', container).forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.body.dataset.imgbg = btn.dataset.imgbgSet;
        $$('[data-imgbg-set]', container).forEach(function (b) { b.classList.toggle('on', b === btn); });
      });
    });
  }
  function stars(n) { return '★★★★'.slice(0, Math.max(0, Math.min(4, n || 0))) || '★'; }

  window.PreviewShared = {
    lightStudio,
    $: $, $$: $$, esc: esc, fmtBytes: fmtBytes, manifest: manifest,
    assetByKey: assetByKey, assetCard: assetCard, imgBox: imgBox, emptyAssets: emptyAssets, bindCard: bindCard,
    openAssetDetail: openAssetDetail, bindZoom: bindZoom, bindImgBg: bindImgBg, stars: stars,
  };

  document.addEventListener('DOMContentLoaded', function () {
    buildNav();
    openFromQuery();
  });
})();
