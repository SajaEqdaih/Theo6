/**
 * THEO UI Kit — assets/js/ui-kit.js
 * ------------------------------------------------------------
 * Shared, dependency-free UI primitives used across every page:
 *   TheoUI.toast(message, type)                 success | error | warning | info
 *   TheoUI.confirm({ title, body, confirmLabel, cancelLabel, danger })  -> Promise<boolean>
 *   TheoUI.skeleton(container, { rows, height })  paints shimmer placeholders
 *   TheoUI.animateCount(el, target, opts)         number counter animation
 *   TheoUI.previewImage(inputEl, targetEl)        FileReader instant preview
 *   TheoUI.stars(container, { value, editable, onChange })  star rating widget
 *
 * Include once, after data-service.js, before the page's own inline script.
 * Ripple + touch-scale feedback on .btn/.card is wired automatically.
 */
(function (global) {
  "use strict";

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  // ---------------------------------------------------------------
  // Toast manager
  // ---------------------------------------------------------------
  var toastHost;
  function ensureToastHost() {
    if (toastHost) return toastHost;
    toastHost = el("div", "theo-toast-host");
    toastHost.setAttribute("aria-live", "polite");
    toastHost.setAttribute("role", "status");
    document.body.appendChild(toastHost);
    return toastHost;
  }

  var ICONS = { success: "✓", error: "!", warning: "!", info: "i" };

  function toast(message, type) {
    type = type && ICONS[type] ? type : "success";
    var host = ensureToastHost();
    var t = el("div", "theo-toast theo-toast-" + type);
    t.innerHTML = '<span class="theo-toast-ic">' + ICONS[type] + '</span><span class="theo-toast-msg"></span>';
    t.querySelector(".theo-toast-msg").textContent = message;
    host.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    var remove = function () {
      t.classList.remove("show");
      setTimeout(function () { t.remove(); }, 220);
    };
    var timer = setTimeout(remove, 3200);
    t.addEventListener("click", function () { clearTimeout(timer); remove(); });
    return t;
  }

  // Back-compat with the old inline window.toast(text) helper.
  global.toast = function (msg) { toast(msg, "success"); };

  // ---------------------------------------------------------------
  // Confirmation modal (accessible, promise-based)
  // ---------------------------------------------------------------
  // ---------------------------------------------------------------
  // Mobile modal history trap: pushes a history entry when a modal
  // opens so the hardware/gesture back button closes the modal
  // instead of leaving the page. Shared by confirmModal & openDialog.
  // ---------------------------------------------------------------
  function withHistoryTrap(finalize){
    var pushed = false;
    try{ history.pushState({ theoModal: true }, ""); pushed = true; }catch(e){}
    var pendingArg;
    function onPopState(){ window.removeEventListener("popstate", onPopState); finalize(pendingArg); }
    if(pushed) window.addEventListener("popstate", onPopState);
    return function requestClose(arg){
      pendingArg = arg;
      if(pushed && history.state && history.state.theoModal){
        pushed = false; // about to be consumed by the resulting popstate
        history.back();
      } else {
        window.removeEventListener("popstate", onPopState);
        finalize(arg);
      }
    };
  }

  function trapFocus(container, e) {
    var f = Array.prototype.filter.call(container.querySelectorAll("a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex='-1'])"), function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function escapeHtml(s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, function (m) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]; });
  }

  // Copy to clipboard with a toast; falls back to a selectable prompt-free dialog.
  function copyText(text, successMsg) {
    function fallback() {
      openDialog({ title: "نسخ", render: function (b) {
        b.innerHTML = '<p class="muted" style="font-size:12px">انسخ النص التالي:</p><input class="theo-copy-field" readonly>';
        var i = b.querySelector("input"); i.value = text; setTimeout(function () { i.select(); }, 50);
      } });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast(successMsg || "تم النسخ", "success"); }, fallback);
    }
    fallback();
    return Promise.resolve();
  }

  // Brand empty-state illustrations (inline SVG, emerald identity).
  var EMPTY_ART = {
    search: '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false"><circle cx="80" cy="60" r="52" class="t"/><rect x="40" y="34" width="56" height="44" rx="8" class="w s" stroke-width="2.5"/><path d="M48 48h30M48 58h22M48 68h26" class="m" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="74" r="15" class="w s" stroke-width="3.5"/><path d="M111 85l12 12" class="s" stroke-width="5" stroke-linecap="round"/></svg>',
    applicants: '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false"><circle cx="80" cy="60" r="52" class="t"/><rect x="36" y="38" width="88" height="54" rx="10" class="w s" stroke-width="2.5"/><path d="M36 46l44 28 44-28" class="s" fill="none" stroke-width="2.5" stroke-linejoin="round"/><circle cx="118" cy="38" r="12" class="f"/><path d="M118 32v7M118 43v.5" class="wl" stroke-width="3" stroke-linecap="round"/></svg>',
    dashboard: '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false"><circle cx="80" cy="60" r="52" class="t"/><path d="M44 86h72" class="s" stroke-width="3" stroke-linecap="round"/><path d="M52 86V62l28-18 28 18v24" class="w s" stroke-width="2.5" stroke-linejoin="round"/><rect x="72" y="68" width="16" height="18" rx="3" class="t s" stroke-width="2.5"/><path d="M108 30v14M101 37h14" class="s" stroke-width="3.5" stroke-linecap="round"/></svg>',
    saved: '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false"><circle cx="80" cy="60" r="52" class="t"/><path d="M80 92s-30-17-30-38a16 16 0 0 1 30-8 16 16 0 0 1 30 8c0 21-30 38-30 38z" class="w s" stroke-width="3" stroke-linejoin="round"/></svg>',
    notfound: '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false"><circle cx="80" cy="60" r="52" class="t"/><circle cx="80" cy="58" r="26" class="w s" stroke-width="3"/><path d="M71 52l18 12M89 52L71 64" class="s" stroke-width="3.5" stroke-linecap="round"/></svg>'
  };
  // emptyState({art, title, text, actionsHtml}) -> HTML string
  function emptyState(o) {
    o = o || {};
    return '<div class="theo-empty" role="status">' +
      '<div class="theo-empty-art">' + (EMPTY_ART[o.art] || EMPTY_ART.search) + "</div>" +
      "<h3>" + escapeHtml(o.title || "") + "</h3>" +
      (o.text ? "<p>" + escapeHtml(o.text) + "</p>" : "") +
      (o.actionsHtml ? '<div class="theo-empty-actions">' + o.actionsHtml + "</div>" : "") +
      "</div>";
  }

  function confirmModal(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var overlay = el("div", "theo-modal-overlay");
      var card = el("div", "theo-modal-card" + (opts.danger ? " danger" : ""));
      card.setAttribute("role", "alertdialog");
      card.setAttribute("aria-modal", "true");
      card.innerHTML =
        '<h3 class="theo-modal-title"></h3>' +
        '<p class="theo-modal-body"></p>' +
        '<div class="theo-modal-actions">' +
        '<button type="button" class="btn light theo-modal-cancel"></button>' +
        '<button type="button" class="btn ' + (opts.danger ? "red" : "primary") + ' theo-modal-confirm"></button>' +
        "</div>";
      card.querySelector(".theo-modal-title").textContent = opts.title || "تأكيد";
      card.querySelector(".theo-modal-body").textContent = opts.body || "هل أنت متأكد من إتمام هذا الإجراء؟";
      card.querySelector(".theo-modal-cancel").textContent = opts.cancelLabel || "إلغاء";
      card.querySelector(".theo-modal-confirm").textContent = opts.confirmLabel || "تأكيد";
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      document.body.classList.add("theo-modal-open");
      requestAnimationFrame(function () { overlay.classList.add("show"); });

      var opener = document.activeElement;
      card.querySelector(".theo-modal-title").id = "theo-modal-title-" + Date.now();
      card.setAttribute("aria-labelledby", card.querySelector(".theo-modal-title").id);
      var done = false;
      function onKey(e) {
        if (e.key === "Escape") requestClose(false);
        else if (e.key === "Tab") trapFocus(card, e);
      }
      function close(result) {
        if (done) return; done = true;
        document.removeEventListener("keydown", onKey);
        overlay.classList.remove("show");
        document.body.classList.remove("theo-modal-open");
        setTimeout(function () { overlay.remove(); }, 180);
        if (opener && opener.focus) { try { opener.focus(); } catch (e) {} }
        resolve(result);
      }
      var requestClose = withHistoryTrap(close);
      card.querySelector(".theo-modal-cancel").addEventListener("click", function () { requestClose(false); });
      card.querySelector(".theo-modal-confirm").addEventListener("click", function () { requestClose(true); });
      overlay.addEventListener("click", function (e) { if (e.target === overlay) requestClose(false); });
      document.addEventListener("keydown", onKey);
      card.querySelector(".theo-modal-confirm").focus();
    });
  }

  // Generic dismissible dialog with custom body content (used for proof-of-delivery, forms, etc).
  function openDialog(opts) {
    opts = opts || {};
    var overlay = el("div", "theo-modal-overlay");
    var card = el("div", "theo-modal-card theo-modal-wide");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    var closeBtn = el("button", "theo-modal-x", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "إغلاق");
    var title = el("h3", "theo-modal-title");
    title.textContent = opts.title || "";
    title.id = "theo-dialog-title-" + Date.now();
    card.setAttribute("aria-labelledby", title.id);
    var opener = document.activeElement;
    var body = el("div", "theo-modal-custom-body");
    if (typeof opts.render === "function") opts.render(body);
    card.appendChild(closeBtn);
    card.appendChild(title);
    card.appendChild(body);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    document.body.classList.add("theo-modal-open");
    requestAnimationFrame(function () { overlay.classList.add("show"); });

    var closed = false;
    function onKey(e) {
      if (e.key === "Escape") requestClose();
      else if (e.key === "Tab") trapFocus(card, e);
    }
    function close() {
      if (closed) return; closed = true;
      document.removeEventListener("keydown", onKey);
      overlay.classList.remove("show");
      document.body.classList.remove("theo-modal-open");
      setTimeout(function () { overlay.remove(); }, 180);
      if (opener && opener.focus) { try { opener.focus(); } catch (e) {} }
      if (typeof opts.onClose === "function") opts.onClose();
    }
    var requestClose = withHistoryTrap(close);
    closeBtn.addEventListener("click", function(){ requestClose(); });
    overlay.addEventListener("click", function (e) { if (e.target === overlay) requestClose(); });
    document.addEventListener("keydown", onKey);
    setTimeout(function () {
      var first = body.querySelector("input, textarea, select, button");
      (first || closeBtn).focus();
    }, 30);
    return { close: requestClose, body: body };
  }

  // ---------------------------------------------------------------
  // Skeleton loading placeholders
  // ---------------------------------------------------------------
  function skeleton(container, opts) {
    opts = opts || {};
    var rows = opts.rows || 3;
    container.innerHTML = "";
    container.setAttribute("aria-busy", "true");
    for (var i = 0; i < rows; i++) {
      var line = el("div", "theo-skel-card");
      line.innerHTML = '<div class="theo-skel theo-skel-img"></div><div class="theo-skel theo-skel-line w70"></div><div class="theo-skel theo-skel-line w40"></div>';
      container.appendChild(line);
    }
    return function clear() {
      container.setAttribute("aria-busy", "false");
      // remove the placeholders themselves (previously they stayed on screen when the result list was empty → endless "loading")
      Array.prototype.slice.call(container.querySelectorAll(":scope > .theo-skel-card")).forEach(function (n) { n.remove(); });
    };
  }

  // ---------------------------------------------------------------
  // Number counter animation
  // ---------------------------------------------------------------
  function animateCount(target, endValue, opts) {
    opts = opts || {};
    var duration = opts.duration || 900;
    var decimals = opts.decimals || 0;
    var start = 0;
    var startTime = null;
    function step(ts) {
      if (!startTime) startTime = ts;
      var progress = Math.min((ts - startTime) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      var value = start + (endValue - start) * eased;
      target.textContent = (opts.prefix || "") + value.toFixed(decimals) + (opts.suffix || "");
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function animateCountersIn(root) {
    var nodes = (root || document).querySelectorAll("[data-count-to]");
    if (!nodes.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var node = entry.target;
        animateCount(node, parseFloat(node.getAttribute("data-count-to")), {
          decimals: parseInt(node.getAttribute("data-count-decimals") || "0", 10),
          prefix: node.getAttribute("data-count-prefix") || "",
          suffix: node.getAttribute("data-count-suffix") || ""
        });
        io.unobserve(node);
      });
    }, { threshold: 0.4 });
    nodes.forEach(function (n) { io.observe(n); });
  }

  // ---------------------------------------------------------------
  // Image upload preview
  // ---------------------------------------------------------------
  function previewImage(inputEl, targetEl) {
    inputEl.addEventListener("change", function () {
      var file = inputEl.files && inputEl.files[0];
      if (!file) return;
      if (!/^image\//.test(file.type)) { toast("الرجاء اختيار ملف صورة", "error"); return; }
      var reader = new FileReader();
      reader.onload = function (e) {
        if (targetEl.tagName === "IMG") targetEl.src = e.target.result;
        else targetEl.style.backgroundImage = "url(" + e.target.result + ")";
        targetEl.classList.add("has-image");
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------------------------------------------------------------
  // Star rating widget
  // ---------------------------------------------------------------
  function stars(container, opts) {
    opts = opts || {};
    var value = opts.value || 0;
    container.classList.add("theo-stars");
    container.setAttribute("role", opts.editable ? "radiogroup" : "img");
    container.innerHTML = "";
    for (var i = 1; i <= 5; i++) {
      var s = el("span", "theo-star" + (i <= value ? " filled" : ""), "★");
      (function (i, s) {
        if (opts.editable) {
          s.setAttribute("role", "radio");
          s.setAttribute("tabindex", "0");
          s.setAttribute("aria-label", i + " / 5");
          s.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); s.click(); } });
          s.addEventListener("click", function () {
            value = i;
            Array.from(container.children).forEach(function (c, idx) { c.classList.toggle("filled", idx < value); });
            if (typeof opts.onChange === "function") opts.onChange(value);
          });
        }
      })(i, s);
      container.appendChild(s);
    }
  }

  // ---------------------------------------------------------------
  // Ripple / press feedback delegated to every .btn and .card
  // ---------------------------------------------------------------
  document.addEventListener("pointerdown", function (e) {
    var target = e.target.closest(".btn, .card, .my-offer-card, .filter-chip");
    if (!target) return;
    var rect = target.getBoundingClientRect();
    var ripple = el("span", "theo-ripple");
    var size = Math.max(rect.width, rect.height);
    ripple.style.width = ripple.style.height = size + "px";
    ripple.style.left = (e.clientX - rect.left - size / 2) + "px";
    ripple.style.top = (e.clientY - rect.top - size / 2) + "px";
    var prevPosition = getComputedStyle(target).position;
    if (prevPosition === "static") target.style.position = "relative";
    target.classList.add("theo-ripple-host");
    target.appendChild(ripple);
    setTimeout(function () { ripple.remove(); }, 600);
  }, { passive: true });

  // ---------------------------------------------------------------
  // Site-wide confirmation guards (logout, delete, disconnect...)
  // Any element anywhere in the app can opt in just by adding the
  // matching data-attribute — no per-page JS required.
  // ---------------------------------------------------------------
  document.addEventListener("click", function (e) {
    var logoutLink = e.target.closest("[data-logout]");
    if (logoutLink) {
      e.preventDefault();
      confirmModal({
        title: "تسجيل الخروج",
        body: "هل تريد تسجيل الخروج من حسابك؟",
        confirmLabel: "تسجيل الخروج"
      }).then(function (ok) {
        if (!ok) return;
        if (window.TheoSession) TheoSession.clear();
        toast("تم تسجيل الخروج", "info");
        setTimeout(function () { window.location.href = logoutLink.getAttribute("href") || "index.html"; }, 300);
      });
      return;
    }
    var dangerAction = e.target.closest("[data-confirm-danger]");
    if (dangerAction) {
      e.preventDefault();
      confirmModal({
        title: dangerAction.getAttribute("data-confirm-title") || "تأكيد الإجراء",
        body: dangerAction.getAttribute("data-confirm-danger"),
        danger: true,
        confirmLabel: dangerAction.getAttribute("data-confirm-label") || "تأكيد"
      }).then(function (ok) {
        if (ok) toast(dangerAction.getAttribute("data-confirm-success") || "تم تنفيذ الإجراء", "success");
      });
    }
  });

  global.TheoUI = {
    toast: toast,
    confirm: confirmModal,
    openDialog: openDialog,
    skeleton: skeleton,
    animateCount: animateCount,
    animateCountersIn: animateCountersIn,
    previewImage: previewImage,
    stars: stars,
    copy: copyText,
    emptyState: emptyState,
    escape: escapeHtml
  };

  document.addEventListener("DOMContentLoaded", function () { animateCountersIn(document); });
})(window);
