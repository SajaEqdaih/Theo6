/**
 * The O — app shell — assets/js/app.js
 * ------------------------------------------------------------
 *   • TheoSession is a read-only view of the Supabase Auth session (see below).
 *   • The route guard is a UX convenience, NOT authorization:
 *     access control is enforced by Row Level Security in the database (/sql).
 */
(function () {
  "use strict";
  if (window.__THEO_APP__) return;
  window.__THEO_APP__ = true;

  var PAGE = (location.pathname.split("/").pop() || "index.html").toLowerCase();

  // ------------------------------------------------------------------
  // Session
  // ------------------------------------------------------------------
  // The real session belongs to Supabase Auth (supabase-js persists it in localStorage under
  // "sb-<ref>-auth-token"). This object is a synchronous READ-ONLY view of it plus a small cache of
  // the signed-in profile (role / name) so pages can render before the first network round-trip.
  // The route guard below is UX only — authorization is enforced by Row Level Security in the database.
  var TheoSession = (function () {
    var CACHE_KEY = "theo_user_session";
    function normalizeRole(r) {
      if (r === "creator") return "influencer";
      if (r === "venue") return "business";
      return r;
    }
    function tokenUid() {
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!/^sb-.+-auth-token$/.test(k)) continue;
          var t = JSON.parse(localStorage.getItem(k) || "null");
          if (t && t.user && t.user.id && (t.refresh_token || !t.expires_at || t.expires_at * 1000 > Date.now())) return t.user.id;
        }
      } catch (e) {}
      return null;
    }
    function cached() {
      try { var raw = localStorage.getItem(CACHE_KEY); if (raw) { var p = JSON.parse(raw); p.role = normalizeRole(p.role); return p; } } catch (e) {}
      return null;
    }
    function isAuthenticated() { return !!tokenUid(); }
    function get() {
      var uid = tokenUid();
      if (!uid) return { role: "guest", name: null, uid: null };
      var c = cached();
      if (c && c.uid === uid && c.role) return c;
      return { role: "guest", name: null, uid: uid };   // role unknown until the profile has been fetched
    }
    function set(session) {
      session = Object.assign({}, session, { role: normalizeRole(session.role) });
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ role: session.role, name: session.name || null, uid: session.uid || tokenUid() }));
        localStorage.setItem("theo_registered", "1");
        localStorage.setItem("theo_user_role", session.role === "influencer" ? "creator" : session.role);
        if (session.uid) localStorage.setItem("theo_last_uid", session.uid);
        if (session.name) localStorage.setItem("theo_user_name", session.name); else localStorage.removeItem("theo_user_name");
      } catch (e) {}
    }
    function clearCache() {
      [CACHE_KEY, "theo_registered", "theo_user_role", "theo_user_name", "theo_last_uid"].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
    }
    // Sign out: drop the cache, ask supabase-js to end the local session, and remove any persisted token.
    function clear() {
      clearCache();
      try { if (window.TheoDB && TheoDB.favorites) TheoDB.favorites.reset(); } catch (e) {}
      try { if (window.sb) window.sb.auth.signOut({ scope: "local" }).catch(function () {}); } catch (e) {}
      try {
        for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (/^sb-.+-auth-token$/.test(k)) localStorage.removeItem(k); }
      } catch (e) {}
    }
    function currentBusinessUid() { var s = get(); return s.uid || null; }
    function currentCreatorUid() { var s = get(); return s.uid || null; }
    return { get: get, set: set, clear: clear, clearCache: clearCache, isAuthenticated: isAuthenticated, currentBusinessUid: currentBusinessUid, currentCreatorUid: currentCreatorUid, normalizeRole: normalizeRole };
  })();
  window.TheoSession = TheoSession;

  // ------------------------------------------------------------------
  // Redirect-back helper — only local .html pages are accepted
  // (prevents open redirects through ?return=).
  // ------------------------------------------------------------------
  var TheoAuth = {
    safeReturn: function (value) {
      if (!value) return "";
      var v = String(value).trim();
      return /^[a-z0-9\-]+\.html(\?[a-z0-9=&_\-%.]*)?(#[a-z0-9\-]*)?$/i.test(v) ? v : "";
    },
    currentPath: function () {
      return PAGE + (location.search || "");
    },
    loginUrl: function (returnTo, reason) {
      return "login.html?return=" + encodeURIComponent(returnTo || TheoAuth.currentPath()) + (reason ? "&reason=" + reason : "");
    },
    registerUrl: function (returnTo) {
      return "influencer-register.html?return=" + encodeURIComponent(returnTo || TheoAuth.currentPath());
    },
    homeFor: function (role) {
      return role === "business" ? "business-dashboard.html" : role === "influencer" ? "influencer-my-offers.html" : role === "admin" ? "admin-overview.html" : "index.html";
    }
  };
  window.TheoAuth = TheoAuth;

  // ------------------------------------------------------------------
  // Route guard (UX only)
  // ------------------------------------------------------------------
  var BUSINESS_PROTECTED = ["business-dashboard.html", "applicants.html", "business-my-offers.html", "business-analytics.html", "business-settings.html", "business-calendar.html", "business-notifications.html", "create-offer.html", "business-onboarding.html", "business-welcome.html"];
  var INFLUENCER_PROTECTED = ["influencer-my-offers.html", "influencer-profile.html", "influencer-calendar.html", "influencer-notifications.html", "saved-offers.html", "influencer-offer.html", "creator-welcome.html"];
  var ADMIN_PROTECTED = ["relationship-details.html", "admin-activity.html", "admin-cities.html", "admin-content.html", "admin-disputes.html", "admin-offers.html", "admin-overview.html", "admin-staff.html", "admin-users.html", "admin-verifications.html", "owner-dashboard.html"];
  window.TheoRoutes = { BUSINESS_PROTECTED: BUSINESS_PROTECTED, INFLUENCER_PROTECTED: INFLUENCER_PROTECTED, ADMIN_PROTECTED: ADMIN_PROTECTED };

  function neededRole() {
    return ADMIN_PROTECTED.indexOf(PAGE) > -1 ? "admin" : BUSINESS_PROTECTED.indexOf(PAGE) > -1 ? "business" : INFLUENCER_PROTECTED.indexOf(PAGE) > -1 ? "influencer" : null;
  }

  function guardRoute() {
    var needs = neededRole();
    if (!needs) return false;
    if (!TheoSession.isAuthenticated()) {
      location.replace(needs === "admin" ? "admin-login.html" : TheoAuth.loginUrl(TheoAuth.currentPath()));
      return true;
    }
    var role = TheoSession.get().role;
    if (role && role !== "guest" && role !== needs) {
      location.replace(needs === "admin" ? "admin-login.html" : TheoAuth.loginUrl(TheoAuth.currentPath(), "role"));
      return true;
    }
    return false;
  }
  var redirecting = guardRoute();

  // ------------------------------------------------------------------
  // Toast passthrough (implementation lives in ui-kit.js)
  // ------------------------------------------------------------------
  window.showToast = function (message, type) {
    (window.TheoUI ? TheoUI.toast : function () {})(message, type || "success");
  };

  if (redirecting) return;

  // ------------------------------------------------------------------
  // Favorites — any [data-save="<offerId|num>"] button toggles a saved offer.
  // ------------------------------------------------------------------
  function paintSaveButton(btn) {
    if (!window.TheoDB) return;
    var on = TheoDB.favorites.has(btn.getAttribute("data-save"));
    btn.classList.toggle("is-saved", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("aria-label", on ? "إزالة من المحفوظات" : "حفظ");
    var label = btn.querySelector("[data-save-label]");
    if (btn.classList.contains("theo-opp-save")) btn.textContent = on ? "♥" : "♡";
    else if (label) label.textContent = on ? "محفوظ" : "حفظ العرض";
    var icon = btn.querySelector("[data-save-icon]");
    if (icon) icon.textContent = on ? "♥" : "♡";
  }
  window.TheoPaintSaves = function (root) {
    (root || document).querySelectorAll("[data-save]").forEach(paintSaveButton);
  };
  document.addEventListener("click", function (e) {
    var save = e.target.closest("[data-save]");
    if (!save || !window.TheoDB) return;
    e.preventDefault();
    var added = TheoDB.favorites.toggle(save.getAttribute("data-save"));
    showToast(added ? "تمت إضافة العرض إلى المحفوظات" : "تمت إزالة العرض من المحفوظات", added ? "success" : "info");
  });
  document.addEventListener("theo-favorites-change", function () { window.TheoPaintSaves(); });

  // ------------------------------------------------------------------
  // Theme (control lives in the mobile menu)
  // ------------------------------------------------------------------
  var currentTheme = "light";
  try { currentTheme = localStorage.getItem("theoTheme") || "light"; } catch (e) {}
  document.body.setAttribute("data-theme", currentTheme);
  function toggleTheme() {
    var next = document.body.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.body.setAttribute("data-theme", next);
    try { localStorage.setItem("theoTheme", next); } catch (e) {}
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
    if (document.querySelector(".theo-bottom-nav")) return;
    var role = TheoSession.get().role;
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
    nav.className = "theo-bottom-nav theo-floating-nav";
    nav.setAttribute("aria-label", "التنقل الرئيسي");
    nav.setAttribute("data-i18n-skip", "");
    nav.innerHTML = items.map(function (it, i) {
      var active = activeFor(it[0]);
      return '<a href="' + it[0] + '" data-index="' + i + '"' + (active ? ' class="active" aria-current="page"' : "") + '><span class="nav-icon" aria-hidden="true">' + it[1] + '</span><small data-ar="' + it[2] + '" data-en="' + it[3] + '">' + it[2] + "</small></a>";
    }).join("");
    document.body.appendChild(nav);
    document.body.classList.add("has-theo-bottom-nav");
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
    document.addEventListener("theo-language-change", sync);
  }

  // ------------------------------------------------------------------
  // Assistant launcher: get out of the way while typing / scrolling
  // ------------------------------------------------------------------
  var HEAVY_FORM_PAGES = ["create-offer.html", "business-register.html", "influencer-register.html"];
  function setupChatbotBehavior() {
    var inputFocused = false;
    function setHidden(hide) { var l = document.querySelector(".theo-chat-launcher"); if (l) l.classList.toggle("theo-chat-hidden", hide); }
    document.addEventListener("focusin", function (e) {
      if (e.target.matches && e.target.matches("input, textarea, select") && !e.target.closest("#theo-assistant-root")) { inputFocused = true; setHidden(true); }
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
    if (document.querySelector(".theo-offline-banner")) return;
    var banner = document.createElement("div");
    banner.className = "theo-offline-banner";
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

  // ------------------------------------------------------------------
  // Auth API used by login/register pages and the async session check.
  // ------------------------------------------------------------------
  var AUTH_MESSAGES = {
    EMAIL_EXISTS: "هذا البريد مسجّل مسبقًا، سجّل الدخول بدلًا من ذلك",
    INVALID_CREDENTIALS: "بيانات الدخول غير صحيحة",
    EMAIL_NOT_CONFIRMED: "لم يتم تأكيد البريد الإلكتروني بعد",
    RATE_LIMIT: "عدد المحاولات كبير، حاول بعد قليل",
    WEAK_PASSWORD: "كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف ورقم",
    SUSPENDED: "تم تعليق هذا الحساب",
    NO_BACKEND: "تعذّر الاتصال بالخادم، حاول لاحقًا",
    NO_PROFILE: "تعذّر تحميل بيانات الحساب، حاول مرة أخرى",
    FULL: "اكتملت المقاعد لهذه الفرصة.",
    PLAN_LIMIT: "وصلت إلى الحد الأقصى للتجارب النشطة في باقتك",
    REASON_REQUIRED: "سبب الإلغاء مطلوب",
    EXPIRED: "انتهى موعد التقديم على هذه الفرصة.",
    CLOSED: "هذه الفرصة لا تستقبل طلبات حاليًا.",
    DUPLICATE: "تم تنفيذ هذا الإجراء مسبقًا",
    FORBIDDEN: "ليس لديك صلاحية لتنفيذ هذا الإجراء",
    AUTH_REQUIRED: "سجّل الدخول للمتابعة",
    FINAL_STATE: "لا يمكن تعديل هذه الحالة",
    BAD_STATE: "لا يمكن تنفيذ هذا الإجراء في الحالة الحالية",
    SEATS_BELOW_FILLED: "عدد المقاعد أقل من عدد المقبولين",
    FILE_TOO_LARGE: "حجم الملف كبير جدًا",
    NOT_FOUND: "العنصر المطلوب غير موجود",
    MFA_BAD_CODE: "رمز التحقق غير صحيح أو انتهت مدته. أدخل الرمز الحالي من تطبيق المصادقة",
    MFA_UNAVAILABLE: "المصادقة الثنائية غير مفعّلة في إعدادات Supabase",
    CITY_NAME_LOCKED: "لا يمكن تغيير اسم المدينة العربي. أضف مدينة جديدة وأوقف القديمة",
    CITY_IN_USE: "هذه المدينة مستخدمة في عروض أو حسابات. أوقفها بدلًا من حذفها",
    HAS_ACTIVE: "لا يمكن حذف عرض لديه تعاونات مؤكدة. أغلق العرض بدلًا من حذفه",
    INVALID_DATE: "التاريخ غير صالح. اختر تاريخًا حقيقيًا وغير منتهٍ خلال السنوات القادمة",
    OFFLINE: "لا يوجد اتصال بالإنترنت. لم يتم الحفظ، حاول مجدداً عند عودة الاتصال",
    OFFLINE_QUEUED: "لا يوجد اتصال حالياً. حُفظ التغيير مؤقتاً على جهازك وسيُرسل تلقائياً عند عودة الاتصال"
  };
  window.TheoAuthApi = {
    errorMessage: function (err) {
      var code = err && err.code;
      if (AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];
      if (!navigator.onLine || (err && /fetch|network/i.test(String(err.message || "")))) return AUTH_MESSAGES.NO_BACKEND;
      return "حدث خطأ غير متوقع، حاول مرة أخرى";
    },
    strongPassword: function (v) { v = String(v || ""); return v.length >= 8 && /\d/.test(v) && /[A-Za-z\u0600-\u06FF]/.test(v); },
    // Fetch the signed-in user's profile, refresh the cache, return the profile (or null when signed out).
    refreshProfile: function () {
      if (!window.sb || !window.TheoDB) return Promise.resolve(null);
      return window.sb.auth.getSession().then(function (r) {
        var session = r && r.data && r.data.session;
        if (!session) { TheoSession.clearCache(); return null; }
        return TheoDB.getUserProfile(session.user.id).then(function (p) {
          if (!p) { TheoSession.clearCache(); return null; }
          TheoSession.set({ role: p.role, name: p.name, uid: p.uid });
          return p;
        });
      }).catch(function () { return null; });
    }
  };
  // Validate the persisted session against Supabase; fix up the guard decision made synchronously above.
  function validateSession() {
    var needs = neededRole();
    if (!window.sb || !TheoSession.isAuthenticated()) return;
    window.TheoAuthApi.refreshProfile().then(function (p) {
      if (!p) { if (needs) location.replace(needs === "admin" ? "admin-login.html" : TheoAuth.loginUrl(TheoAuth.currentPath())); return; }
      if (p.isSuspended) { TheoSession.clear(); location.replace("login.html?reason=suspended"); return; }
      if (needs && p.role !== needs) { location.replace(needs === "admin" ? "admin-login.html" : TheoAuth.loginUrl(TheoAuth.currentPath(), "role")); return; }
      // Staff with 2FA enrolled must have completed the code step in this session (the database enforces the same rule).
      if (needs === "admin" && window.TheoDB && TheoDB.auth.mfaState) {
        TheoDB.auth.mfaState().then(function (st) { if (st.enrolled && st.level !== "aal2") location.replace("admin-login.html"); });
      }
      try { TheoDB.favorites.hydrate(); } catch (e) {}
      paintAccountChip();
    });
    window.sb.auth.onAuthStateChange(function (ev) {
      if (ev === "SIGNED_OUT") { TheoSession.clearCache(); if (neededRole()) location.replace(neededRole() === "admin" ? "admin-login.html" : TheoAuth.loginUrl(TheoAuth.currentPath())); }
    });
  }
  function paintAccountChip() {
    var chip = document.querySelector(".sidebar .userchip");
    var sess = TheoSession.get();
    if (chip && sess.name) {
      var strong = chip.querySelector("strong"), small = chip.querySelector("small");
      if (strong) { strong.textContent = sess.name; strong.setAttribute("data-i18n-skip", ""); }
      if (small) small.textContent = sess.role === "business" ? "حساب نشاط" : sess.role === "influencer" ? "صانع محتوى" : sess.role === "admin" ? "إدارة المنصة" : small.textContent;
    }
  }

  // Safety net: a rejected data call nobody handled still gives the user feedback.
  window.addEventListener("unhandledrejection", function (ev) {
    var err = ev && ev.reason;
    if (!err || !err.code || !window.TheoUI) return;
    ev.preventDefault();
    try { TheoUI.toast(window.TheoAuthApi.errorMessage(err), "error"); } catch (e) {}
  });

  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    injectBottomNav();
    setupChatbotBehavior();
    setupOfflineBanner();
    window.TheoPaintSaves();
    paintAccountChip();
    validateSession();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  // Repaint saved state once the data layer (loaded after this file) is ready.
  document.addEventListener("DOMContentLoaded", function () { window.TheoPaintSaves(); });
})();
