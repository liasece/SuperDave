"use strict";
(() => {
  // tools/render3d/studio.ts
  function lightStudio(THREE, renderer, scene) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    scene.add(new THREE.HemisphereLight(16775405, 10662639, 1.68));
    const directional = (color, intensity, x, y, z) => {
      const light = new THREE.DirectionalLight(color, intensity);
      light.position.set(x, y, z);
      scene.add(light);
    };
    directional(16772041, 2.32, 3.5, 5, 4);
    directional(9043962, 2.15, -5, 2, -4);
    directional(13757439, 0.68, -2, -1, 5);
  }

  // preview/shared.ts
  (function() {
    "use strict";
    var NAV = [
      ["index.html", "\u603B\u89C8"],
      ["assets.html", "\u5168\u90E8\u8D44\u6E90"],
      ["fish.html", "\u9C7C\u7C7B\u56FE\u9274"],
      ["chars.html", "\u89D2\u8272"],
      ["scene.html", "\u573A\u666F"],
      ["ui.html", "UI \u56FE\u6807"],
      ["model3d.html", "3D \u6A21\u578B"],
      ["gallery.html", "\u8FD0\u884C\u65F6\u622A\u56FE"]
    ];
    function $(sel, root) {
      return (root || document).querySelector(sel);
    }
    function $$(sel, root) {
      return Array.prototype.slice.call((root || document).querySelectorAll(sel));
    }
    function esc(s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function(c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    }
    function fmtBytes(n) {
      if (n == null) return "-";
      if (n < 1024) return n + " B";
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
      return (n / 1024 / 1024).toFixed(2) + " MB";
    }
    function manifest() {
      return window.PREVIEW_MANIFEST || {
        assets: [],
        fish: {},
        shots: [],
        models: [],
        totals: { assets: 0, chars: 0, fish: 0, scene: 0, ui: 0, shots: 0, models: 0, bytes: 0 }
      };
    }
    function assetByKey() {
      var map = /* @__PURE__ */ Object.create(null);
      manifest().assets.forEach(function(a) {
        map[a.key] = a;
      });
      return map;
    }
    function emptyAssets(host, cat) {
      if (manifest().assets.some(function(a) {
        return !cat || a.cat === cat;
      })) return false;
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.innerHTML = '\u6682\u65E0 SVG \u8D44\u6E90\u3002\u6E38\u620F\u753B\u9762\u4F7F\u7528\u6A21\u578B\u5B9E\u65F6\u6E32\u67D3\uFF0C<a href="model3d.html' + (cat ? "?cat=" + cat : "") + '">\u67E5\u770B 3D \u6A21\u578B</a>\u3002';
      host.replaceChildren(empty);
      if (document.body.dataset.page !== "index.html") {
        $$(".sub, .toolbar, main > .note").forEach(function(el) {
          el.hidden = true;
        });
      }
      return true;
    }
    function bindCard(el, open) {
      el.setAttribute("role", "button");
      el.tabIndex = 0;
      el.addEventListener("click", open);
      el.addEventListener("keydown", function(e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    }
    function buildNav() {
      if (!window.PREVIEW_MANIFEST) {
        var error = document.createElement("div");
        error.className = "note";
        error.innerHTML = "\u8D44\u6E90\u6E05\u5355\u672A\u52A0\u8F7D\u3002\u8BF7\u8FD0\u884C <code>make preview</code> \u751F\u6210\u6E05\u5355\uFF0C\u518D\u5237\u65B0\u672C\u9875\u3002";
        $("main").prepend(error);
      }
      var page = document.body.getAttribute("data-page") || "index.html";
      $$("nav[data-nav]").forEach(function(nav) {
        nav.innerHTML = NAV.map(function(it) {
          var on = it[0] === page ? ' class="active"' : "";
          return '<a href="' + it[0] + '"' + on + ">" + esc(it[1]) + "</a>";
        }).join("");
      });
      var foot = $("footer .wrap");
      if (foot && !foot.dataset.done) {
        foot.dataset.done = "1";
        foot.innerHTML = '<span>Super \u6234\u592B \xB7 \u8D44\u6E90\u9884\u89C8\uFF08\u5F00\u53D1\u5DE5\u5177\uFF0C\u4E0D\u8FDB\u6E38\u620F\u6784\u5EFA\u4EA7\u7269\uFF09</span><span>\u6E05\u5355\u7531 <code>node tools/preview_manifest.ts</code> \u751F\u6210</span><a href="../README.md">\u9879\u76EE\u8BF4\u660E</a><a href="../docs/spec/ASSETS.md">\u7F8E\u672F\u89C4\u8303</a>';
      }
    }
    function imgBox(a, style) {
      var ar = a.vbW && a.vbH ? ' style="aspect-ratio:' + a.vbW + "/" + a.vbH + (style || "") + '"' : "";
      return '<div class="imgbox"' + ar + '><img loading="lazy" src="' + esc(a.src) + '" alt="' + esc(a.name) + '"></div>';
    }
    function assetCard(a, extraMeta) {
      var el = document.createElement("article");
      el.className = "card clickable";
      el.dataset.key = a.key;
      el.title = "\u70B9\u51FB\u67E5\u770B\u5927\u56FE\u4E0E\u8BE6\u7EC6\u4FE1\u606F";
      var meta = '<span class="row"><span class="file">' + esc(a.file) + "</span></span><span>" + (a.vbW ? a.vbW + "\xD7" + a.vbH + " \u683C" : "\u5C3A\u5BF8\u672A\u77E5") + " \xB7 " + fmtBytes(a.bytes) + " \xB7 " + a.rects + " rect \xB7 " + a.colorCount + " \u8272</span>";
      if (a.gameScale) meta += "<span>\u6E38\u620F\u5185\u7EA6 " + a.gameScale.w + "\xD7" + a.gameScale.h + "px</span>";
      if (extraMeta) meta += extraMeta;
      el.innerHTML = imgBox(a) + '<div><div class="name">' + esc(a.name) + '</div><div class="meta">' + meta + "</div></div>";
      bindCard(el, function() {
        openAssetDetail(a.key);
      });
      return el;
    }
    var dialogEl = null;
    function ensureDialog() {
      if (dialogEl) return dialogEl;
      dialogEl = document.createElement("dialog");
      dialogEl.id = "asset-dialog";
      document.body.appendChild(dialogEl);
      dialogEl.addEventListener("close", function() {
        setDetailKey(null);
      });
      dialogEl.addEventListener("click", function(e) {
        var r = dialogEl.getBoundingClientRect();
        var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) dialogEl.close();
      });
      return dialogEl;
    }
    function setDetailKey(key) {
      var url = new URL(location.href);
      if (key) url.searchParams.set("key", key);
      else url.searchParams.delete("key");
      try {
        history.replaceState(null, "", url);
      } catch (e) {
      }
    }
    function row(k, v) {
      return v == null || v === "" ? "" : "<tr><th>" + esc(k) + "</th><td>" + v + "</td></tr>";
    }
    function openAssetDetail(key) {
      var a = assetByKey()[key];
      if (!a) return;
      var dlg = ensureDialog();
      var rows = "";
      rows += row("\u8D44\u6E90 key", "<code>" + esc(a.key) + "</code>");
      rows += row("\u6E90\u6587\u4EF6", "<code>" + esc(a.path) + "</code>");
      rows += row("\u753B\u5E03", a.vbW ? a.vbW + "\xD7" + a.vbH + " \u683C\uFF08viewBox " + esc(a.viewBox) + "\uFF0C1 \u5355\u4F4D = 1 \u683C\uFF09" : "-");
      rows += row("\u4F53\u79EF / rect", fmtBytes(a.bytes) + " \xB7 " + a.rects + " \u4E2A rect \u65B9\u5757");
      if (a.colors && a.colors.length) {
        var sw = a.colors.map(function(c) {
          return '<span class="swatch" title="' + esc(c.hex) + "\uFF08" + c.n + ' \u5757\uFF09" style="background:' + esc(c.hex) + '"></span>';
        }).join("");
        rows += row("\u7528\u8272 " + a.colorCount, '<span class="swatches">' + sw + '</span><span style="color:var(--dim)">\u60AC\u505C\u770B\u8272\u53F7\u4E0E\u5757\u6570</span>');
      }
      if (a.gameScale) rows += row("\u6E38\u620F\u5185\u5C3A\u5BF8", a.gameScale.w + "\xD7" + a.gameScale.h + ' px<br><span style="color:var(--dim)">' + esc(a.gameScale.note || "") + "</span>");
      if (a.usage && a.usage.length) rows += row("\u5728\u6570\u636E\u91CC\u7684\u540D\u5B57", a.usage.map(esc).join("\u3001"));
      if (a.fish) {
        var f = a.fish;
        var zoneName = { shallow: "\u6D45\u6D77", mid: "\u4E2D\u6D77", deep: "\u6DF1\u6D77" }[f.zone] || f.zone;
        rows += row("\u9C7C\u79CD\u6570\u636E", zoneName + " \xB7 " + f.price + " \u5186 \xB7 \u7A00\u6709\u5EA6 " + f.rarity + " \xB7 \u884C\u4E3A " + esc(f.behavior) + " \xB7 \u63A5\u89E6\u4F24\u5BB3 " + f.damage + (f.boss ? ' \xB7 <span class="tag red">BOSS</span>' : "") + "<br>" + esc(f.desc));
      }
      dlg.innerHTML = '<div class="detail-in"><div class="detail-img imgbox" style="min-height:100%">' + (a.vbW ? '<img src="' + esc(a.src) + '" alt="' + esc(a.name) + '" style="max-height:62vh">' : '<img src="' + esc(a.src) + '" alt="">') + '</div><div class="detail-info"><button class="btn detail-close" data-close>\u5173\u95ED \u2715</button><h3>' + esc(a.name) + '</h3><div class="key">' + esc(a.key) + "</div><table>" + rows + '</table><div class="detail-actions"><a class="btn primary" href="' + esc(a.src) + '" target="_blank" rel="noopener">\u6253\u5F00\u539F\u56FE</a><button class="btn" data-copy="' + esc(a.key) + '">\u590D\u5236\u8D44\u6E90 key</button><a class="btn" href="' + esc(a.src) + '" download="' + esc(a.file) + '">\u4E0B\u8F7D SVG</a></div></div></div>';
      $("[data-close]", dlg).addEventListener("click", function() {
        dlg.close();
      });
      var copyBtn = $("[data-copy]", dlg);
      copyBtn.addEventListener("click", function() {
        var done = function() {
          copyBtn.textContent = "\u5DF2\u590D\u5236 \u2713";
          setTimeout(function() {
            copyBtn.textContent = "\u590D\u5236\u8D44\u6E90 key";
          }, 1400);
        };
        var failed = function() {
          copyBtn.textContent = "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236\u4E0A\u65B9 key";
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(a.key).then(done, failed);
        else failed();
      });
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
      setDetailKey(a.key);
    }
    function openFromQuery() {
      try {
        var key = new URLSearchParams(location.search).get("key");
        if (key && assetByKey()[key]) openAssetDetail(key);
      } catch (e) {
      }
    }
    function bindZoom(inputEl, gridEl) {
      if (!inputEl || !gridEl) return;
      function apply() {
        var v = parseInt(inputEl.value, 10) || 190;
        gridEl.style.setProperty("--card-size", v + "px");
      }
      inputEl.addEventListener("input", apply);
      apply();
    }
    function bindImgBg(container) {
      if (!container) return;
      $$("[data-imgbg-set]", container).forEach(function(btn) {
        btn.addEventListener("click", function() {
          document.body.dataset.imgbg = btn.dataset.imgbgSet;
          $$("[data-imgbg-set]", container).forEach(function(b) {
            b.classList.toggle("on", b === btn);
          });
        });
      });
    }
    function stars(n) {
      return "\u2605\u2605\u2605\u2605".slice(0, Math.max(0, Math.min(4, n || 0))) || "\u2605";
    }
    window.PreviewShared = {
      lightStudio,
      $,
      $$,
      esc,
      fmtBytes,
      manifest,
      assetByKey,
      assetCard,
      imgBox,
      emptyAssets,
      bindCard,
      openAssetDetail,
      bindZoom,
      bindImgBg,
      stars
    };
    document.addEventListener("DOMContentLoaded", function() {
      buildNav();
      openFromQuery();
    });
  })();
})();
