/**
 * The O — app shell — assets/js/app.js
 * ------------------------------------------------------------
 * FRONT-END SIMULATION ONLY:
 *   • MadaSession is a localStorage record, NOT authentication.
 *   • The route guard below is a UX convenience, NOT authorization.
 *     Real access control must be enforced by the backend.
 */
(function () {
  "use strict";
  if (window.__THEO_APP__) return;
  window.__THEO_APP__ = true;

  var PAGE = (location.pathname.split("/").pop() || "index.html").toLowerCase();

  // ------------------------------------------------------------------
  // Session
  // ------------------------------------------------------------------
  var MadaSession = (function () {
    function normalizeRole(r) {
      if (r === "creator") return "influencer";
      if (r === "venue") return "business";
      return r;
    }
    function stored() {
      try { var raw = localStorage.getItem("mada_user_session"); if (raw) { var p = JSON.parse(raw); p.role = normalizeRole(p.role); return p; } } catch (e) {}
      return null;
    }
    function get() {
      var s = stored();
      if (s) return s;
      var legacyRole = null, name = null;
      try { legacyRole = localStorage.getItem("mada_user_role"); name = localStorage.getItem("mada_user_name"); } catch (e) {}
      if (legacyRole && isAuthenticated()) {
        var uid = null; try { uid = localStorage.getItem("mada_last_uid"); } catch (e) {}
        return { role: normalizeRole(legacyRole), name: name, uid: uid };
      }
      return { role: "guest", name: null, uid: null };
    }
    function set(session) {
      session = Object.assign({}, session, { role: normalizeRole(session.role) });
      try {
        localStorage.setItem("mada_user_session", JSON.stringify(session));
        localStorage.setItem("mada_registered", "1");
        localStorage.setItem("mada_user_role", session.role === "influencer" ? "creator" : session.role);
        if (session.uid) localStorage.setItem("mada_last_uid", session.uid);
        if (session.name) localStorage.setItem("mada_user_name", session.name); else localStorage.removeItem("mada_user_name");
      } catch (e) {}
    }
    function clear() {
      ["mada_user_session", "mada_registered", "mada_user_role", "mada_user_name"].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
    }
    function isAuthenticated() {
      try { return !!(localStorage.getItem("mada_user_session") || localStorage.getItem("mada_registered")); } catch (e) { return false; }
    }
    // Business pages fall back to the demo business only for display when no business session exists.
    function currentBusinessUid() {
      var s = get();
      return (s.role === "business" && s.uid) ? s.uid : "biz_luna";
    }
    function currentCreatorUid() {
      var s = get();
      return (s.role === "influencer" && s.uid) ? s.uid : "inf_sara";
    }
    return { get: get, set: set, clear: clear, isAuthenticated: isAuthenticated, currentBusinessUid: currentBusinessUid, currentCreatorUid: currentCreatorUid, normalizeRole: normalizeRole };
  })();
  window.MadaSession = MadaSession;

  // ------------------------------------------------------------------
  // Redirect-back helper — only local .html pages are accepted
  // (prevents open redirects through ?return=).
  // ------------------------------------------------------------------
  var MadaAuth = {
    safeReturn: function (value) {
      if (!value) return "";
      var v = String(value).trim();
      return /^[a-z0-9\-]+\.html(\?[a-z0-9=&_\-%.]*)?(#[a-z0-9\-]*)?$/i.test(v) ? v : "";
    },
    currentPath: function () {
      return PAGE + (location.search || "");
    },
    loginUrl: function (returnTo, reason) {
      return "login.html?return=" + encodeURIComponent(returnTo || MadaAuth.currentPath()) + (reason ? "&reason=" + reason : "");
    },
    registerUrl: function (returnTo) {
      return "influencer-register.html?return=" + encodeURIComponent(returnTo || MadaAuth.currentPath());
    },
    homeFor: function (role) {
      return role === "business" ? "business-dashboard.html" : role === "influencer" ? "influencer-my-offers.html" : "index.html";
    }
  };
  window.MadaAuth = MadaAuth;

  // ------------------------------------------------------------------
  // Route guard (UX only)
  // ------------------------------------------------------------------
  var BUSINESS_PROTECTED = ["business-dashboard.html", "applicants.html", "business-my-offers.html", "business-analytics.html", "business-settings.html", "business-calendar.html", "business-notifications.html", "create-offer.html", "business-onboarding.html", "business-welcome.html"];
  var INFLUENCER_PROTECTED = ["influencer-my-offers.html", "influencer-profile.html", "influencer-calendar.html", "influencer-notifications.html", "saved-offers.html", "influencer-offer.html", "creator-welcome.html"];
  window.MadaRoutes = { BUSINESS_PROTECTED: BUSINESS_PROTECTED, INFLUENCER_PROTECTED: INFLUENCER_PROTECTED };

  function guardRoute() {
    var needs = BUSINESS_PROTECTED.indexOf(PAGE) > -1 ? "business" : INFLUENCER_PROTECTED.indexOf(PAGE) > -1 ? "influencer" : null;
    if (!needs) return false;
    if (!MadaSession.isAuthenticated()) {
      location.replace(MadaAuth.loginUrl(MadaAuth.currentPath()));
      return true;
    }
    var role = MadaSession.get().role;
    if (role && role !== "guest" && role !== needs) {
      location.replace(MadaAuth.loginUrl(MadaAuth.currentPath(), "role"));
      return true;
    }
    return false;
  }
  var redirecting = guardRoute();

  // ------------------------------------------------------------------
  // Toast passthrough (implementation lives in ui-kit.js)
  // ------------------------------------------------------------------
  window.showToast = function (message, type) {
    (window.MadaUI ? MadaUI.toast : function () {})(message, type || "success");
  };

  if (redirecting) return;

  // ------------------------------------------------------------------
  // Favorites — any [data-save="<offerId|num>"] button toggles a saved offer.
  // ------------------------------------------------------------------
  function paintSaveButton(btn) {
    if (!window.MadaDB) return;
    var on = MadaDB.favorites.has(btn.getAttribute("data-save"));
    btn.classList.toggle("is-saved", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("aria-label", on ? "إزالة من المحفوظات" : "حفظ");
    var label = btn.querySelector("[data-save-label]");
    if (btn.classList.contains("mada-opp-save")) btn.textContent = on ? "♥" : "♡";
    else if (label) label.textContent = on ? "محفوظ" : "حفظ العرض";
    var icon = btn.querySelector("[data-save-icon]");
    if (icon) icon.textContent = on ? "♥" : "♡";
  }
  window.MadaPaintSaves = function (root) {
    (root || document).querySelectorAll("[data-save]").forEach(paintSaveButton);
  };
  document.addEventListener("click", function (e) {
    var save = e.target.closest("[data-save]");
    if (!save || !window.MadaDB) return;
    e.preventDefault();
    var added = MadaDB.favorites.toggle(save.getAttribute("data-save"));
    showToast(added ? "تمت إضافة العرض إلى المحفوظات" : "تمت إزالة العرض من المحفوظات", added ? "success" : "info");
  });
  document.addEventListener("mada-favorites-change", function () { window.MadaPaintSaves(); });

  // ------------------------------------------------------------------
  // Theme (control lives in the mobile menu)
  // ------------------------------------------------------------------
  var currentTheme = "light";
  try { currentTheme = localStorage.getItem("madaTheme") || "light"; } catch (e) {}
  document.body.setAttribute("data-theme", currentTheme);
  function toggleTheme() {
    var next = document.body.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.body.setAttribute("data-theme", next);
    try { localStorage.setItem("madaTheme", next); } catch (e) {}
    document.dispatchEvent(new CustomEvent("theo-theme-change", { detail: { theme: next } }));
  }
  window.TheOTheme = { toggle: toggleTheme, get: function () { return document.body.getAttribute("data-theme") || "light"; } };

  // ------------------------------------------------------------------
  // Floating mobile navigation (role-based)
  // ------------------------------------------------------------------
  var BOTTOM_NAV = {
    guest: [
      ["index.html", "⌂", "الرئيسية", "Home"],
      ["index.html#discover", "⌕", "الفرص", "Opportunities"],
      ["login.html", "◉", "دخول", "Sign in"]
    ],
    influencer: [
      ["index.html", "⌂", "الرئيسية", "Home"],
      ["index.html#discover", "⌕", "الفرص", "Opportunities"],
      ["influencer-my-offers.html", "◇", "طلبات التعاون", "Applications"],
      ["saved-offers.html", "♡", "المحفوظات", "Saved"],
      ["influencer-profile.html", "◉", "حسابي", "Profile"]
    ],
    business: [
      ["business-dashboard.html", "⌂", "الرئيسية", "Home"],
      ["business-my-offers.html", "□", "تجاربي", "Experiences"],
      ["applicants.html", "◇", "الطلبات", "Applications"],
      ["business-profile.html", "◉", "نشاطي", "Business"]
    ]
  };
  function injectBottomNav() {
    if (document.querySelector(".mada-bottom-nav")) return;
    var role = MadaSession.get().role;
    if (role === "guest") {
      var pageRole = document.body.getAttribute("data-role");
      if (pageRole === "admin" || pageRole === "owner") return;
    }
    var items = BOTTOM_NAV[role];
    if (!items) return;
    var hash = location.hash || "";
    function activeFor(href) {
      var parts = href.split("#"), hp = parts[0].toLowerCase(), hh = parts[1] ? "#" + parts[1] : "";
      if (PAGE !== hp) return false;
      if (hh) return hash === hh;
      return !hash || hash !== "#discover";
    }
    var nav = document.createElement("nav");
    nav.className = "mada-bottom-nav theo-floating-nav";
    nav.setAttribute("aria-label", "التنقل الرئيسي");
    nav.setAttribute("data-i18n-skip", "");
    nav.innerHTML = items.map(function (it, i) {
      var active = activeFor(it[0]);
      return '<a href="' + it[0] + '" data-index="' + i + '"' + (active ? ' class="active" aria-current="page"' : "") + '><span class="nav-icon" aria-hidden="true">' + it[1] + '</span><small data-ar="' + it[2] + '" data-en="' + it[3] + '">' + it[2] + "</small></a>";
    }).join("");
    document.body.appendChild(nav);
    document.body.classList.add("has-mada-bottom-nav");
    function sync() {
      var lang = (document.documentElement.lang || "ar").indexOf("en") === 0 ? "en" : "ar";
      nav.setAttribute("aria-label", lang === "en" ? "Main navigation" : "التنقل الرئيسي");
      nav.querySelectorAll("small").forEach(function (el) { el.textContent = el.dataset[lang]; });
      var links = Array.prototype.slice.call(nav.querySelectorAll("a"));
      var active = nav.querySelector("a.active") || links[0];
      nav.style.setProperty("--active-index", Math.max(0, links.indexOf(active)));
      nav.style.setProperty("--tab-count", links.length);
    }
    sync();
    requestAnimationFrame(sync);
    window.addEventListener("resize", sync);
    window.addEventListener("hashchange", function () {
      hash = location.hash || "";
      nav.querySelectorAll("a").forEach(function (a) { a.classList.toggle("active", activeFor(a.getAttribute("href"))); });
      sync();
    });
    document.addEventListener("mada-language-change", sync);
  }

  // ------------------------------------------------------------------
  // Assistant launcher: get out of the way while typing / scrolling
  // ------------------------------------------------------------------
  var HEAVY_FORM_PAGES = ["create-offer.html", "business-register.html", "influencer-register.html"];
  function setupChatbotBehavior() {
    var inputFocused = false;
    function setHidden(hide) { var l = document.querySelector(".mada-chat-launcher"); if (l) l.classList.toggle("mada-chat-hidden", hide); }
    document.addEventListener("focusin", function (e) {
      if (e.target.matches && e.target.matches("input, textarea, select") && !e.target.closest("#mada-assistant-root")) { inputFocused = true; setHidden(true); }
    });
    document.addEventListener("focusout", function (e) {
      if (e.target.matches && e.target.matches("input, textarea, select")) {
        setTimeout(function () {
          var a = document.activeElement;
          if (!a || !(a.matches && a.matches("input, textarea, select"))) { inputFocused = false; setHidden(false); }
        }, 80);
      }
    });
    if (HEAVY_FORM_PAGES.indexOf(PAGE) > -1) setHidden(true);
    var idle = null;
    window.addEventListener("scroll", function () {
      if (inputFocused) return;
      setHidden(true);
      clearTimeout(idle);
      idle = setTimeout(function () { if (!inputFocused) setHidden(false); }, 500);
    }, { passive: true });
  }

  // ------------------------------------------------------------------
  // Offline banner
  // ------------------------------------------------------------------
  function setupOfflineBanner() {
    if (document.querySelector(".mada-offline-banner")) return;
    var banner = document.createElement("div");
    banner.className = "mada-offline-banner";
    banner.setAttribute("role", "status");
    banner.textContent = "أنت تعمل في وضع عدم الاتصال حاليًا";
    document.body.appendChild(banner);
    function update() {
      banner.classList.toggle("show", !navigator.onLine);
      if (navigator.onLine && banner.dataset.wasOffline === "1") { showToast("تم استعادة الاتصال بالإنترنت", "success"); banner.dataset.wasOffline = "0"; }
      if (!navigator.onLine) banner.dataset.wasOffline = "1";
    }
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
  }

  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    injectBottomNav();
    setupChatbotBehavior();
    setupOfflineBanner();
    window.MadaPaintSaves();
    // Dashboard sidebar: show the signed-in account instead of the static "demo account" label.
    var chip = document.querySelector(".sidebar .userchip");
    var sess = MadaSession.get();
    if (chip && sess.name) {
      var strong = chip.querySelector("strong"), small = chip.querySelector("small");
      if (strong) { strong.textContent = sess.name; strong.setAttribute("data-i18n-skip", ""); }
      if (small) small.textContent = sess.role === "business" ? "حساب نشاط" : sess.role === "influencer" ? "صانع محتوى" : small.textContent;
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  // Repaint saved state once the data layer (loaded after this file) is ready.
  document.addEventListener("DOMContentLoaded", function () { window.MadaPaintSaves(); });
})();
