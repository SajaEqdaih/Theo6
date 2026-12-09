/**
 * The O — Data Service — assets/js/data-service.js
 * ------------------------------------------------------------
 * Single data-access layer for every page. Backed by Supabase (Postgres + Auth + Storage + RLS).
 * Public API and object shapes are unchanged from the previous localStorage version so the pages
 * did not have to change:  every method returns a Promise (except favorites.* and util.*).
 *
 *   Security model: this file only ever uses the PUBLISHABLE key (see supabase-config.js).
 *   Authorization is enforced by Row Level Security + SECURITY DEFINER functions in /sql —
 *   nothing in this file is trusted by the database.
 *
 * Shapes (camelCase) ←→ columns (snake_case) are converted by the fromX()/toX() helpers below.
 *   offers         { offerId, num, businessUid, businessName(En), title(En), description(En), includes(En),
 *                    category, city, area(En), deliverables(En)[], rulesList(En)[], seatsTotal, seatsFilled,
 *                    minFollowers, eventDate, eventTime, deadline, compensationType, budget,
 *                    platformsRequired[], image, imageClass, status, featured, businessVerified, createdAt }
 *   applications   { applicationId, offerId, influencerUid, influencerName, influencerHandle, instagram, tiktok,
 *                    followers, proposalNote, previousWork, termsAccepted, status, bookingRef, cancelReason,
 *                    cancelledAt, cancelledBy, appliedAt, respondedAt, proofUrl, proofNote, proofStatus,
 *                    rating, review, completedAt, offer }
 *   notifications  { notificationId, uid, title, titleEn, body, bodyEn, type, link, read, createdAt }
 *   users/profile  { uid, role, name, nameEn, contact, phone, governorate, city, category, instagram, tiktok,
 *                    followers, bio, bioEn, description, interests, avatarUrl, profileCompletion, onboardingStatus,
 *                    verificationStatus, verificationRequestedAt, trustScore, plan, isDemo, createdAt }
 */
(function (global) {
  "use strict";

  var FAV_KEY = "theo_saved_offers";        // guest favourites + instant-paint mirror of the signed-in user's list
  var FAV_UID_KEY = "theo_saved_offers_uid";

  // ---------------------------------------------------------------
  // Reference data
  // ---------------------------------------------------------------
  var CATEGORIES = {
    restaurants: { ar: "مطاعم", en: "Restaurants", photo: "photo-restaurant" },
    cafes:       { ar: "مقاهي", en: "Cafés", photo: "photo-cafe" },
    events:      { ar: "فعاليات", en: "Events", photo: "photo-event" },
    hotels:      { ar: "فنادق", en: "Hotels", photo: "photo-resort" },
    fitness:     { ar: "لياقة", en: "Fitness", photo: "photo-gym" },
    adventures:  { ar: "مغامرات", en: "Adventures", photo: "photo-desert" }
  };
  var CATEGORY_ALIASES = {
    "مطعم": "restaurants", "مطاعم": "restaurants", "أكل ومطاعم": "restaurants", "مطاعم وتجارب طعام": "restaurants",
    "مقهى": "cafes", "مقاهي": "cafes", "قهوة وهدوء": "cafes",
    "فعالية": "events", "فعاليات": "events",
    "فندق": "hotels", "فنادق": "hotels", "منتجع": "hotels", "منتجعات": "hotels", "فنادق وإقامة": "hotels", "إقامة": "hotels",
    "رياضة": "fitness", "لياقة": "fitness", "رياضة ولياقة": "fitness", "نادي رياضي": "fitness",
    "مغامرات": "adventures", "صحراء": "adventures", "نشاط / تجربة": "adventures", "رحلات ومغامرات": "adventures"
  };
  var CITIES = [
    { ar: "مسقط", en: "Muscat" }, { ar: "بوشر", en: "Bawshar" }, { ar: "السيب", en: "Seeb" },
    { ar: "مطرح", en: "Muttrah" }, { ar: "صلالة", en: "Salalah" }, { ar: "صحار", en: "Sohar" }, { ar: "نزوى", en: "Nizwa" }
  ];
  var PLACE_EN = {
    "مسقط": "Muscat", "بوشر": "Bawshar", "السيب": "Seeb", "مطرح": "Muttrah", "صلالة": "Salalah", "صحار": "Sohar", "نزوى": "Nizwa",
    "العامرات": "Al Amerat", "قريات": "Qurayyat", "القرم": "Qurum", "الموج": "Al Mouj", "الخوير": "Al Khuwair", "الحافة": "Al Hafa",
    "ظفار": "Dhofar", "شمال الباطنة": "North Al Batinah", "جنوب الباطنة": "South Al Batinah", "الداخلية": "Ad Dakhiliyah",
    "شمال الشرقية": "North Ash Sharqiyah", "جنوب الشرقية": "South Ash Sharqiyah", "الظاهرة": "Ad Dhahirah",
    "البريمي": "Al Buraimi", "مسندم": "Musandam", "الوسطى": "Al Wusta", "عُمان": "Oman"
  };
  // Local photography first; external photos only where no local asset exists yet.
  var IMAGES = {
    "dining": "assets/images/experience-dining.jpg",
    "adventure": "assets/images/experience-adventure.jpg",
    "cafe-local": "assets/images/business-cafe.jpg"
  };
  var PHOTO_URLS = {
    "photo-restaurant": "assets/images/experience-dining.jpg",
    "photo-cafe": "assets/images/business-cafe.jpg",
    "photo-event": "assets/images/hero-oman.jpg",
    "photo-resort": "assets/images/experience-dining.jpg",
    "photo-gym": "assets/images/experience-adventure.jpg",
    "photo-desert": "assets/images/experience-adventure.jpg"
  };

  // Application status registry — the single source for labels & badge colours.
  var STATUSES = {
    pending:     { ar: "قيد المراجعة", en: "Under Review", color: "orange" },
    negotiating: { ar: "قيد التفاوض", en: "In negotiation", color: "orange" },
    accepted:    { ar: "مقبول", en: "Accepted", color: "green" },
    rejected:    { ar: "غير مقبول", en: "Rejected", color: "red" },
    confirmed:   { ar: "مؤكد", en: "Confirmed", color: "green" },
    in_progress: { ar: "قيد التنفيذ", en: "In Progress", color: "blue" },
    in_review:   { ar: "قيد مراجعة التسليم", en: "Delivery under review", color: "violet" },
    completed:   { ar: "مكتمل", en: "Completed", color: "violet" },
    cancelled:   { ar: "ملغي", en: "Cancelled", color: "gray" }
  };
  // Statuses that hold a seat in the offer.
  var OCCUPYING = ["accepted", "confirmed", "in_progress", "in_review", "completed"];

  var OFFER_STATUSES = {
    published: { ar: "متاح", en: "Live", color: "green" },
    paused:    { ar: "موقوف مؤقتًا", en: "Paused", color: "orange" },
    closed:    { ar: "مغلق", en: "Closed", color: "gray" },
    draft:     { ar: "مسودة", en: "Draft", color: "gray" },
    expired:   { ar: "انتهى التقديم", en: "Applications closed", color: "gray" }
  };

  var VERIFICATION = {
    unverified:     { ar: "غير موثّق", en: "Unverified", color: "gray" },
    pending_review: { ar: "قيد مراجعة التوثيق", en: "Pending Review", color: "orange" },
    verified:       { ar: "موثّق", en: "Verified", color: "green" },
    rejected:       { ar: "طلب التوثيق مرفوض", en: "Verification rejected", color: "red" }
  };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoDay(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function relDay(days) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + days); return isoDay(d); }
  function todayIso() { return isoDay(new Date()); }

  function lang() {
    try {
      var l = (global.TheoI18n && global.TheoI18n.lang && global.TheoI18n.lang()) || localStorage.getItem("theo_site_lang") || document.documentElement.lang || "ar";
      return String(l).indexOf("en") === 0 ? "en" : "ar";
    } catch (e) { return "ar"; }
  }
  function escapeHtml(s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, function (m) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]; });
  }
  function safeUrl(u) {
    u = String(u || "").trim();
    return /^https?:\/\//i.test(u) ? u : "";
  }
  function normalizeCategory(c) {
    if (!c) return "restaurants";
    if (CATEGORIES[c]) return c;
    return CATEGORY_ALIASES[String(c).trim()] || "restaurants";
  }
  function categoryLabel(c, l) { var k = CATEGORIES[normalizeCategory(c)]; return k[l || lang()]; }
  function placeLabel(ar, l) {
    if (!ar) return "";
    if ((l || lang()) === "ar") return ar;
    return String(ar).split(/\s*[،,]\s*/).map(function (p) { return PLACE_EN[p] || p; }).join(", ");
  }
  // Pick a bilingual field: offer.title / offer.titleEn
  function pick(obj, field, l) {
    if (!obj) return "";
    if ((l || lang()) === "en") {
      var en = obj[field + "En"];
      if (en != null && en !== "" && !(Array.isArray(en) && !en.length)) return en;
    }
    var v = obj[field];
    return v == null ? (Array.isArray(obj[field + "En"]) ? [] : "") : v;
  }
  function formatDate(iso, l) {
    if (!iso) return "";
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return "";
    return m[3] + "/" + m[2] + "/" + m[1];          // always dd/mm/yyyy (Latin digits) in both languages
  }
  // "dd/mm/yyyy" → "yyyy-mm-dd" (PostgreSQL date). Returns null unless it is a REAL calendar date.
  function parseDmy(s) {
    var m = /^\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})\s*$/.exec(String(s || ""));
    if (!m) return null;
    var d = +m[1], mo = +m[2], y = +m[3];
    var dt = new Date(y, mo - 1, d, 12, 0, 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return y + "-" + pad(mo) + "-" + pad(d);
  }
  // "hh:mm AM/PM" (also ص/م) → "HH:MM" 24h for storage. Returns null when invalid.
  function parseTime12(s) {
    var m = /^\s*(\d{1,2})\s*:\s*(\d{2})\s*(AM|PM|am|pm|ص|م)\s*$/.exec(String(s || ""));
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h < 1 || h > 12 || mi > 59) return null;
    var pm = /^(PM|pm|م)$/.test(m[3]);
    if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0;
    return pad(h) + ":" + pad(mi);
  }
  function formatTime(hhmm, l) {
    if (!hhmm) return "";
    var parts = String(hhmm).split(":");
    var h = parseInt(parts[0], 10), m = parts[1] || "00";
    if (isNaN(h)) return "";
    var suffix = h >= 12 ? "PM" : "AM";                // 12-hour clock with AM/PM in both languages
    var h12 = h % 12 || 12;
    return pad(h12) + ":" + m + " " + suffix;
  }
  function formatFollowers(n) {
    n = Number(n) || 0;
    if (n >= 1000000) return (Math.round(n / 100000) / 10) + "M";
    if (n >= 1000) return (Math.round(n / 100) / 10).toString().replace(/\.0$/, "") + "K";
    return String(n);
  }
  function parseFollowers(v) {
    if (typeof v === "number") return v;
    var s = String(v || "").replace(/[+,\s]/g, "").toUpperCase();
    var m = s.match(/^(\d+(?:\.\d+)?)([KM])?$/);
    if (!m) return 0;
    return Math.round(parseFloat(m[1]) * (m[2] === "M" ? 1000000 : m[2] === "K" ? 1000 : 1));
  }
  function deadlineOf(o) { return (o && (o.deadline || o.eventDate)) || ""; }
  function isExpired(o) { var d = deadlineOf(o); return !!d && d < todayIso(); }
  function seatsLeft(o) { return Math.max((o.seatsTotal || 0) - (o.seatsFilled || 0), 0); }
  function isOpen(o) { return o && o.status === "published" && !isExpired(o) && seatsLeft(o) > 0; }
  function offerImage(o) {
    if (o && o.image && /^https:\/\//i.test(o.image)) return o.image;   // uploaded image (Supabase Storage)
    if (o && o.image && IMAGES[o.image]) return IMAGES[o.image];
    return PHOTO_URLS[(o && o.imageClass) || CATEGORIES[normalizeCategory(o && o.category)].photo] || PHOTO_URLS["photo-restaurant"];
  }
  function statusInfo(s, l) { var st = STATUSES[s] || { ar: "غير معروف", en: "Unknown", color: "gray" }; return { label: st[l || lang()], color: st.color }; }
  function offerStatusInfo(o, l) {
    var key = o.status === "published" && isExpired(o) ? "expired" : (OFFER_STATUSES[o.status] ? o.status : "draft");
    return { key: key, label: OFFER_STATUSES[key][l || lang()], color: OFFER_STATUSES[key].color };
  }
  function verificationInfo(s, l) { var v = VERIFICATION[s] || VERIFICATION.unverified; return { key: VERIFICATION[s] ? s : "unverified", label: v[l || lang()], color: v.color }; }
  function makeBookingRef() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return "O-" + out.slice(0, 3) + "-" + out.slice(3);
  }


  // ===============================================================
  // Supabase access layer
  // ===============================================================
  function client() { return global.sb || null; }
  function dbErr(error, fallbackCode) {
    // Postgres/PostgREST error → Error with a stable machine code taken from our "CODE: message" convention.
    var msg = (error && (error.message || error.error_description)) || "Request failed";
    if (isNetErr(error)) { var ne = new Error(msg); ne.code = "OFFLINE"; ne.details = error; return ne; }
    var m = /^([A-Z_]{3,}):\s*(.*)$/.exec(msg);
    var e = new Error(m ? m[2] || m[1] : msg);
    e.code = m ? m[1] : (error && error.code) || fallbackCode || "ERROR";
    e.details = error;
    return e;
  }
  function noBackend() { var e = new Error("Backend unavailable"); e.code = "NO_BACKEND"; return Promise.reject(e); }
  // Run a supabase query builder; resolve with data, reject with a coded Error.
  function run(builder) {
    if (!client()) return noBackend();
    return Promise.resolve(builder).then(function (res) {
      if (res.error) throw dbErr(res.error);
      return res.data;
    }, function (thrown) { throw dbErr(thrown); });   // fetch() rejections (offline) become coded OFFLINE errors
  }
  function isNetErr(e) {
    if (!e) return false;
    if (e.code === "OFFLINE") return true;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
    return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|network error/i.test(String(e.message || e));
  }
  function rpc(name, args) { if (!client()) return noBackend(); return run(client().rpc(name, args || {})); }
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function isUuid(v) { return UUID_RE.test(String(v || "")); }


  // ---------------------------------------------------------------
  // Offline & sync resilience.
  //  * Only IDEMPOTENT writes are queued while offline (favourites, notification read, profile/offer edits,
  //    offer creation with a client-generated UUID). State-validated actions (apply, accept, cancel, plans,
  //    disputes, verification) are never queued: they fail with OFFLINE so nothing is shown as "saved".
  //  * localStorage holds only the pending queue; the database remains the source of truth.
  //  * "Saved" feedback is shown by callers only after the awaited Supabase call returned without error.
  // ---------------------------------------------------------------
  var Q_KEY = "theo_sync_queue_v1";
  // An UPDATE that matched no row (RLS filtered it / wrong id) is a failure — never reported as saved.
  function mustMatch(rows) { if (!rows || !rows.length) { var e = new Error("Not found or not allowed"); e.code = "FORBIDDEN"; throw e; } return rows; }
  var EXEC = {
    "offer.create": function (p) {
      return run(client().from("offers").select("id").eq("id", p.row.id).maybeSingle()).then(function (ex) {
        return ex ? ex : run(client().from("offers").upsert(p.row, { onConflict: "id", ignoreDuplicates: true }));
      });
    },
    "offer.update": function (p) { return run(client().from("offers").update(p.row).eq("id", p.id).select("id")).then(function (r) { return mustMatch(r); }); },
    "fav.set": function (p) {
      return p.on
        ? run(client().from("favorites").upsert({ user_id: p.uid, offer_id: p.offer_id }, { onConflict: "user_id,offer_id", ignoreDuplicates: true }))
        : run(client().from("favorites").delete().eq("user_id", p.uid).eq("offer_id", p.offer_id));
    },
    "notif.read": function (p) { return run(client().from("notifications").update({ read: true }).eq("id", p.id).select("id")); },
    "profile.update": function (p) { return run(client().from("profiles").update(p.row).eq("id", p.uid).select("id")).then(function (r) { return mustMatch(r); }); }
  };
  function qRead() { try { var q = JSON.parse(localStorage.getItem(Q_KEY) || "[]"); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function qWrite(q) { try { localStorage.setItem(Q_KEY, JSON.stringify(q)); } catch (e) {} paintPill(); }
  function uuid4() {
    if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });
  }
  function enqueue(type, payload, key, merge) {
    var q = qRead(), uid = currentUid(), hit = -1;
    if (key) for (var i = 0; i < q.length; i++) if (q[i].key === key && q[i].u === uid) { hit = i; break; }
    if (hit > -1) {
      if (merge && q[hit].p && q[hit].p.row) q[hit].p.row = Object.assign({}, q[hit].p.row, payload.row); else q[hit].p = payload;
    } else q.push({ id: uuid4(), t: type, p: payload, u: uid, key: key || null, at: Date.now() });
    qWrite(q);
  }
  // Run a write; if the network is down queue it and reject with OFFLINE_QUEUED (never a success).
  function durable(type, payload, key, merge) {
    return EXEC[type](payload).catch(function (e) {
      if (!isNetErr(e)) throw e;
      enqueue(type, payload, key, merge);
      var qe = new Error("Saved locally, will sync when online"); qe.code = "OFFLINE_QUEUED"; throw qe;
    });
  }
  var flushing = false, lastFail = 0, doneFlash = 0;
  function flush() {
    if (flushing || !client() || (typeof navigator !== "undefined" && navigator.onLine === false)) return Promise.resolve(0);
    var uid = currentUid(); if (!uid) return Promise.resolve(0);
    flushing = true; paintPill();
    var synced = 0;
    function step() {
      var q = qRead(), idx = -1;
      for (var i = 0; i < q.length; i++) if (q[i].u === uid) { idx = i; break; }
      if (idx < 0) return Promise.resolve();
      var e = q[idx];
      return Promise.resolve().then(function () { return EXEC[e.t] ? EXEC[e.t](e.p) : null; }).then(function () {
        var cur = qRead().filter(function (x) { return x.id !== e.id; }); qWrite(cur); synced++;
        if (e.t === "offer.create") { try { if (localStorage.getItem("theo_offer_idem") === e.p.row.id) { localStorage.removeItem("theo_offer_idem"); localStorage.removeItem("theo_draft_offer"); } } catch (x) {} }
        return step();
      }, function (err) {
        if (isNetErr(err)) throw err;                       // still offline → keep the queue, retry later
        qWrite(qRead().filter(function (x) { return x.id !== e.id; }));   // permanent rejection (RLS/limit): drop, tell the user
        lastFail = Date.now();
        try { document.dispatchEvent(new CustomEvent("theo-sync-failed", { detail: { type: e.t, error: err } })); } catch (x) {}
        return step();
      });
    }
    return step().catch(function () {}).then(function () {
      flushing = false;
      if (synced) { doneFlash = Date.now(); try { document.dispatchEvent(new CustomEvent("theo-sync-flushed", { detail: { count: synced } })); } catch (x) {} setTimeout(paintPill, 2600); }
      paintPill(); return synced;
    });
  }
  // Small, unobtrusive status pill. Hidden while online with nothing pending.
  function pillLang() { try { return (localStorage.getItem("theo_site_lang") === "en") ? "en" : "ar"; } catch (e) { return "ar"; } }
  function paintPill() {
    if (typeof document === "undefined" || !document.body) return;
    var uid = currentUid(), n = qRead().filter(function (x) { return !uid || x.u === uid; }).length;
    var off = typeof navigator !== "undefined" && navigator.onLine === false, en = pillLang() === "en", txt = "", kind = "";
    if (off) { kind = "off"; txt = en ? ("You're offline" + (n ? " — " + n + " change(s) will sync automatically" : "")) : ("لا يوجد اتصال" + (n ? " — " + n + " تغيير سيُزامَن تلقائياً" : "")); }
    else if (flushing || n) { kind = "sync"; txt = en ? "Syncing…" : "جارٍ المزامنة…"; }
    else if (Date.now() - lastFail < 6000) { kind = "fail"; txt = en ? "Some changes couldn't be saved" : "تعذّر حفظ بعض التغييرات"; }
    else if (Date.now() - doneFlash < 2500) { kind = "ok"; txt = en ? "All changes synced" : "تمت مزامنة كل التغييرات"; }
    var el = document.getElementById("theo-sync-pill");
    if (!txt) { if (el) el.style.display = "none"; return; }
    if (!el) {
      el = document.createElement("div"); el.id = "theo-sync-pill"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
      el.style.cssText = "position:fixed;inset-inline-start:14px;bottom:14px;z-index:99998;padding:7px 13px;border-radius:999px;font:600 12.5px/1.3 inherit;font-family:inherit;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.18);pointer-events:none;max-width:80vw";
      document.body.appendChild(el);
    }
    el.style.background = kind === "off" ? "#4a4a4a" : kind === "fail" ? "#b3261e" : kind === "ok" ? "#2e7d32" : "#555";
    el.textContent = txt; el.style.display = "block";
  }
  if (typeof window !== "undefined") {
    window.addEventListener("online", function () { paintPill(); flush(); });
    window.addEventListener("offline", paintPill);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) flush(); });
    setInterval(function () { if (qRead().length) flush(); }, 30000);
    document.addEventListener("DOMContentLoaded", function () { paintPill(); setTimeout(flush, 1200); });
    if (document.readyState !== "loading") setTimeout(function () { paintPill(); flush(); }, 1200);
  }

  // ---------------------------------------------------------------
  // Session helpers (the browser session itself is owned by supabase-js)
  // ---------------------------------------------------------------
  function readSession() {
    try { var raw = localStorage.getItem("theo_user_session"); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function currentUid() {
    if (global.TheoSession) { var s = global.TheoSession.get(); if (s && s.uid) return s.uid; }
    var c = readSession();
    return (c && c.uid) || null;
  }
  function setCurrentUid() { /* legacy no-op: identity now comes from the Supabase session */ }
  function authUid() {
    if (!client()) return Promise.resolve(null);
    return client().auth.getSession().then(function (r) { return r && r.data && r.data.session ? r.data.session.user.id : null; });
  }

  // ---------------------------------------------------------------
  // Mappers
  // ---------------------------------------------------------------
  function fromProfile(r) {
    if (!r) return null;
    return {
      uid: r.id, role: r.role, name: r.name, nameEn: r.name_en, contact: r.contact, phone: r.phone,
      governorate: r.governorate, city: r.city, category: r.category, instagram: r.instagram, tiktok: r.tiktok,
      followers: r.followers, bio: r.bio, bioEn: r.bio_en, description: r.description, interests: r.interests || [],
      avatarUrl: r.avatar_url, profileCompletion: r.profile_completion, onboardingStatus: r.onboarding_status,
      verificationStatus: r.verification_status, verificationRequestedAt: r.verification_requested_at,
      trustScore: r.trust_score, plan: r.plan_id, adminPermissions: r.admin_permissions || [], isSuspended: !!r.is_suspended, isDemo: !!r.is_demo, createdAt: r.created_at
    };
  }
  var PROFILE_FIELDS = { // patch key → column. Protected columns (role, verification, plan, trust…) are NOT writable here.
    name: "name", nameEn: "name_en", contact: "contact", phone: "phone", governorate: "governorate", city: "city",
    category: "category", instagram: "instagram", tiktok: "tiktok", followers: "followers", bio: "bio", bioEn: "bio_en",
    description: "description", interests: "interests", avatarUrl: "avatar_url", profileCompletion: "profile_completion",
    onboardingStatus: "onboarding_status"
  };
  function toProfile(patch) {
    var out = {};
    Object.keys(PROFILE_FIELDS).forEach(function (k) {
      if (patch[k] === undefined) return;
      var v = patch[k];
      if (k === "followers" || k === "profileCompletion") v = Math.max(0, parseInt(v, 10) || 0);
      if (k === "category") v = v ? normalizeCategory(v) : null;
      out[PROFILE_FIELDS[k]] = v;
    });
    return out;
  }

  function fromOffer(r, biz) {
    if (!r) return null;
    var cat = normalizeCategory(r.category);
    return {
      offerId: r.id, num: Number(r.num), isDemo: !!r.is_demo, featured: !!r.featured,
      businessUid: r.business_id,
      businessName: (biz && biz.name) || "", businessNameEn: (biz && biz.name_en) || "",
      businessVerified: !!(biz && biz.verification_status === "verified"),
      title: r.title, titleEn: r.title_en, description: r.description, descriptionEn: r.description_en,
      includes: r.includes, includesEn: r.includes_en, category: cat, governorate: r.governorate || "", city: r.city, area: r.area, areaEn: r.area_en, locationNote: r.location_note || "",
      deliverables: r.deliverables || [], deliverablesEn: r.deliverables_en || [],
      rulesList: r.rules || [], rulesListEn: r.rules_en || [],
      seatsTotal: r.seats_total, seatsFilled: r.seats_filled, minFollowers: r.min_followers,
      eventDate: r.event_date || "", eventTime: r.event_time || "", deadline: r.deadline || "",
      compensationType: r.compensation_type, budget: Number(r.budget) || 0, platformsRequired: r.platforms || [],
      image: r.image || "", imageClass: r.image_class || CATEGORIES[cat].photo, status: r.status, createdAt: r.created_at
    };
  }
  var arr = function (v) { return Array.isArray(v) ? v.filter(function (x) { return String(x || "").trim() !== ""; }).map(String) : []; };
  function toOffer(d) {
    var o = {};
    var map = { title: "title", titleEn: "title_en", description: "description", descriptionEn: "description_en",
      includes: "includes", includesEn: "includes_en", governorate: "governorate", city: "city", area: "area", areaEn: "area_en", locationNote: "location_note",
      eventTime: "event_time", compensationType: "compensation_type", image: "image", imageClass: "image_class", status: "status" };
    Object.keys(map).forEach(function (k) { if (d[k] !== undefined) o[map[k]] = d[k] == null ? "" : d[k]; });
    if (d.category !== undefined) { o.category = normalizeCategory(d.category); if (d.imageClass === undefined) o.image_class = CATEGORIES[o.category].photo; }
    if (d.deliverables !== undefined) o.deliverables = arr(d.deliverables);
    if (d.deliverablesEn !== undefined) o.deliverables_en = arr(d.deliverablesEn);
    if (d.rulesList !== undefined) o.rules = arr(d.rulesList);
    if (d.rulesListEn !== undefined) o.rules_en = arr(d.rulesListEn);
    if (d.platformsRequired !== undefined) o.platforms = arr(d.platformsRequired);
    if (d.seatsTotal !== undefined) o.seats_total = Math.max(1, parseInt(d.seatsTotal, 10) || 1);
    if (d.minFollowers !== undefined) o.min_followers = Math.max(0, parseInt(d.minFollowers, 10) || 0);
    if (d.budget !== undefined) o.budget = Math.max(0, Number(d.budget) || 0);
    if (d.eventDate !== undefined) o.event_date = d.eventDate || null;
    if (d.deadline !== undefined) o.deadline = d.deadline || null;
    return o;
  }

  function fromApplication(r) {
    return {
      applicationId: r.id, offerId: r.offer_id, influencerUid: r.creator_id, influencerName: r.creator_name,
      influencerHandle: r.instagram || r.tiktok || "", instagram: r.instagram, tiktok: r.tiktok, followers: r.followers,
      proposalNote: r.proposal_note, previousWork: r.previous_work, termsAccepted: r.terms_accepted, status: r.status,
      bookingRef: r.booking_ref || "", cancelReason: r.cancel_reason, cancelledAt: r.cancelled_at, cancelledBy: r.cancelled_by,
      appliedAt: r.applied_at, respondedAt: r.responded_at, completedAt: r.completed_at,
      proofUrl: r.proof_url, proofNote: r.proof_note, proofStatus: r.proof_status, rating: r.rating, review: r.review, isDemo: !!r.is_demo
    };
  }
  function fromNotification(r) {
    return { notificationId: r.id, uid: r.user_id, title: r.title, titleEn: r.title_en, body: r.body, bodyEn: r.body_en,
      type: r.type, link: r.link, read: !!r.read, createdAt: r.created_at };
  }

  // ---------------------------------------------------------------
  // Offers
  // ---------------------------------------------------------------
  var offerIndex = {}; // num|id → canonical uuid (lets the synchronous favourites API resolve ids)
  function indexOffers(list) { list.forEach(function (o) { offerIndex[String(o.num)] = o.offerId; offerIndex[o.offerId] = o.offerId; }); }

  function attachBusinesses(rows) {
    var ids = []; rows.forEach(function (r) { if (ids.indexOf(r.business_id) < 0) ids.push(r.business_id); });
    if (!ids.length) return Promise.resolve([]);
    return run(client().from("public_profiles").select("id,name,name_en,verification_status").in("id", ids)).then(function (profiles) {
      var by = {}; profiles.forEach(function (p) { by[p.id] = p; });
      var list = rows.map(function (r) { return fromOffer(r, by[r.business_id]); });
      indexOffers(list);
      return list;
    });
  }
  function offerQuery(id) {
    var q = client().from("offers").select("*");
    var s = String(id == null ? "" : id).trim();
    if (/^\d+$/.test(s)) return q.eq("num", Number(s));
    if (isUuid(s)) return q.eq("id", s);
    return null;
  }

  function getOffers(filters) {
    if (!client()) return noBackend();
    filters = filters || {};
    var q = client().from("offers").select("*");
    if (filters.publicOnly) { q = q.eq("status", "published").or("deadline.is.null,deadline.gte." + todayIso()); }
    if (filters.featured) q = q.eq("featured", true);
    if (filters.city && filters.city !== "all") q = q.eq("city", filters.city);
    if (filters.platform) q = q.contains("platforms", [filters.platform]);
    if (filters.compensationType) q = q.eq("compensation_type", filters.compensationType);
    if (filters.category && filters.category !== "all") q = q.eq("category", normalizeCategory(filters.category));
    if (filters.status) q = q.eq("status", filters.status);
    if (filters.businessUid) q = q.eq("business_id", filters.businessUid);
    q = filters.sort === "num" ? q.order("num", { ascending: true }) : q.order("featured", { ascending: false }).order("num", { ascending: true });
    return run(q).then(function (rows) {
      // public pages must never list drafts/paused offers that RLS lets the owner see
      return attachBusinesses(rows);
    }).then(function (list) {
      if (filters.search) {
        var needle = String(filters.search).trim().toLowerCase();
        if (needle) list = list.filter(function (o) { return searchable(o).indexOf(needle) > -1; });
      }
      return list;
    });
  }
  function searchable(o) {
    return [o.title, o.titleEn, o.businessName, o.businessNameEn, o.city, placeLabel(o.city, "en"), o.area, o.areaEn,
      categoryLabel(o.category, "ar"), categoryLabel(o.category, "en"), o.description, o.descriptionEn].join(" ").toLowerCase();
  }

  function getOffer(offerId) {
    if (!client()) return noBackend();
    var q = offerQuery(offerId);
    if (!q) return Promise.resolve(null);
    return run(q.maybeSingle()).then(function (row) { return row ? attachBusinesses([row]).then(function (l) { return l[0]; }) : null; });
  }

  function createOffer(data) {
    if (!client()) return noBackend();
    return authUid().then(function (uid) {
      if (!uid) { var e = new Error("Sign in required"); e.code = "AUTH_REQUIRED"; throw e; }
      var row = toOffer(Object.assign({ status: "published" }, data));
      row.business_id = uid;
      row.id = isUuid(data && data.id) ? data.id : uuid4();      // client-generated id = idempotency key (a retry can never duplicate)
      return durable("offer.create", { row: row }, "offer.create:" + row.id).then(function () { return run(client().from("offers").select("*").eq("id", row.id).single()); });
    }).then(function (row) { return attachBusinesses([row]).then(function (l) { return l[0]; }); });
  }

  function updateOffer(offerId, patch) {
    if (!client()) return noBackend();
    var row = toOffer(patch || {});
    return durable("offer.update", { id: offerId, row: row }, "offer.update:" + offerId, true).then(function () {
      return run(client().from("offers").select("*").eq("id", offerId).maybeSingle());
    }).then(function (r) {
      return r ? attachBusinesses([r]).then(function (l) { return l[0]; }) : null;
    });
  }

  function deleteOffer(offerId) {
    if (!client()) return noBackend();
    return run(client().from("offers").delete().eq("id", offerId).select("id")).then(function (rows) { return !!(rows && rows.length); });
  }

  // ---------------------------------------------------------------
  // Applications
  // ---------------------------------------------------------------
  function withOffers(rows) {
    var ids = []; rows.forEach(function (r) { if (ids.indexOf(r.offer_id) < 0) ids.push(r.offer_id); });
    if (!ids.length) return Promise.resolve([]);
    return run(client().from("offers").select("*").in("id", ids)).then(attachBusinesses).then(function (offers) {
      var by = {}; offers.forEach(function (o) { by[o.offerId] = o; });
      return rows.map(function (r) { return Object.assign(fromApplication(r), { offer: by[r.offer_id] || null }); });
    });
  }
  function resolveOfferUuid(offerId) {
    if (isUuid(offerId)) return Promise.resolve(String(offerId));
    return getOffer(offerId).then(function (o) { return o ? o.offerId : null; });
  }

  function getApplicants(offerId) {
    if (!client()) return noBackend();
    return resolveOfferUuid(offerId).then(function (id) {
      if (!id) return [];
      return run(client().from("applications").select("*").eq("offer_id", id).order("applied_at", { ascending: false })).then(withOffers);
    });
  }
  function getApplicationsByUser(influencerUid) {
    if (!client()) return noBackend();
    return run(client().from("applications").select("*").eq("creator_id", influencerUid).order("applied_at", { ascending: false })).then(withOffers);
  }
  function getApplication(offerId, influencerUid) {
    if (!client()) return noBackend();
    return resolveOfferUuid(offerId).then(function (id) {
      if (!id) return null;
      return run(client().from("applications").select("*").eq("offer_id", id).eq("creator_id", influencerUid).neq("status", "cancelled").limit(1)).then(function (rows) {
        return rows.length ? withOffers(rows).then(function (l) { return l[0]; }) : null;
      });
    });
  }
  // Business-side listing: every application to any of the signed-in business's offers.
  function getBusinessApplications(businessUid) {
    if (!client()) return noBackend();
    return run(client().from("offers").select("id").eq("business_id", businessUid)).then(function (offers) {
      var ids = offers.map(function (o) { return o.id; });
      if (!ids.length) return [];
      return run(client().from("applications").select("*").in("offer_id", ids).order("applied_at", { ascending: false })).then(withOffers);
    });
  }

  function createApplication(data) {
    if (!client()) return noBackend();
    return resolveOfferUuid(data.offerId).then(function (id) {
      if (!id) { var e = new Error("Offer not found"); e.code = "NOT_FOUND"; throw e; }
      return rpc("apply_to_offer", { p_offer: id, p_note: data.proposalNote || "", p_previous: data.previousWork || "", p_terms: data.termsAccepted !== false });
    }).then(function (row) { return withOffers([row]).then(function (l) { return l[0]; }); });
  }
  function updateApplicationStatus(applicationId, status, extra) {
    extra = extra || {};
    if (status === "cancelled") return cancelApplication(applicationId, extra.cancelReason || extra.reason || "", extra.cancelledBy);
    if (status === "in_review" && extra.proofUrl) return submitProof(applicationId, extra.proofUrl, extra.proofNote);
    return rpc("set_application_status", { p_app: applicationId, p_status: status, p_reason: extra.reason || "" })
      .then(function (row) { return withOffers([row]).then(function (l) { return l[0]; }); });
  }
  function cancelApplication(applicationId, reason) {
    return rpc("cancel_application", { p_app: applicationId, p_reason: reason || "" })
      .then(function (row) { return withOffers([row]).then(function (l) { return l[0]; }); });
  }
  function submitProof(applicationId, proofUrl, proofNote) {
    return rpc("submit_proof", { p_app: applicationId, p_url: proofUrl, p_note: proofNote || "" })
      .then(function (row) { return withOffers([row]).then(function (l) { return l[0]; }); });
  }
  function submitRating(applicationId, rating, review) {
    return rpc("submit_rating", { p_app: applicationId, p_rating: rating, p_review: review || "" })
      .then(function (row) { return withOffers([row]).then(function (l) { return l[0]; }); });
  }

  // ---------------------------------------------------------------
  // Users / profiles
  // ---------------------------------------------------------------
  function getUserProfile(userUid) {
    if (!client()) return noBackend();
    if (!userUid) return Promise.resolve(null);
    return authUid().then(function (me) {
      // own row = full profile (RLS); someone else = safe public view only
      var table = me && me === userUid ? "profiles" : "public_profiles";
      return run(client().from(table).select("*").eq("id", userUid).maybeSingle());
    }).then(fromProfile);
  }
  function updateUserProfile(userUid, patch) {
    if (!client()) return noBackend();
    patch = patch || {};
    var chain = Promise.resolve();
    // "verificationStatus: pending_review" is how the old UI asked for verification → proper request RPC.
    if (patch.verificationStatus === "pending_review") chain = chain.then(function () { return rpc("request_verification", { p_doc_paths: patch.docPaths || [], p_note: patch.verificationNote || "" }); });
    var row = toProfile(patch);
    if (Object.keys(row).length) chain = chain.then(function () { return durable("profile.update", { uid: userUid, row: row }, "profile.update:" + userUid, true); });
    return chain.then(function () { refreshSessionCache(); return true; });
  }
  function refreshSessionCache() {
    if (global.TheoAuthApi && global.TheoAuthApi.refreshProfile) return global.TheoAuthApi.refreshProfile();
    return Promise.resolve(null);
  }

  // ---------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------
  function getNotifications(userUid) {
    if (!client()) return noBackend();
    return run(client().from("notifications").select("*").eq("user_id", userUid).order("created_at", { ascending: false }).limit(100)).then(function (rows) { return rows.map(fromNotification); });
  }
  // Notifications are created by database triggers/functions only; clients cannot insert them.
  function createNotification() { return Promise.resolve(null); }
  function markNotificationRead(notificationId) {
    if (!client()) return noBackend();
    return durable("notif.read", { id: notificationId }, "notif.read:" + notificationId).then(function (r) { return !!(r && r.length); }, function (e) { if (e && e.code === "OFFLINE_QUEUED") return true; throw e; });
  }

  // ---------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------
  function getBusinessStats(businessUid) {
    if (!client()) return noBackend();
    return run(client().from("offers").select("id,status,deadline,event_date").eq("business_id", businessUid)).then(function (offers) {
      var ids = offers.map(function (o) { return o.id; });
      var appsP = ids.length ? run(client().from("applications").select("status,rating").in("offer_id", ids)) : Promise.resolve([]);
      return appsP.then(function (apps) {
        var rated = apps.filter(function (a) { return typeof a.rating === "number"; });
        return {
          totalOffers: offers.length,
          activeOffers: offers.filter(function (o) { return o.status === "published" && !isExpired({ deadline: o.deadline, eventDate: o.event_date }); }).length,
          totalApplicants: apps.length,
          pending: apps.filter(function (a) { return a.status === "pending" || a.status === "negotiating"; }).length,
          accepted: apps.filter(function (a) { return OCCUPYING.indexOf(a.status) > -1; }).length,
          completed: apps.filter(function (a) { return a.status === "completed"; }).length,
          avgRating: rated.length ? Math.round(rated.reduce(function (s, a) { return s + a.rating; }, 0) / rated.length * 10) / 10 : 0
        };
      });
    });
  }
  function getPlatformStats() {
    return rpc("platform_stats").then(function (s) {
      return { totalOffers: s.offers, totalUsers: (s.creators || 0) + (s.businesses || 0), totalApplications: s.applications, openDisputes: 0, raw: s };
    });
  }
  function resetDb() { return Promise.resolve(true); } // legacy demo helper — nothing to reset on a real backend

  // ---------------------------------------------------------------
  // Favourites — synchronous API (cache) backed by the `favorites` table when signed in.
  // Guests keep a local list which is merged into their account at sign-in.
  // ---------------------------------------------------------------
  var favorites = (function () {
    var list = null;
    function readLocal() { try { var l = JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
    function writeLocal(l) { try { localStorage.setItem(FAV_KEY, JSON.stringify(l)); } catch (e) {} }
    function ensure() {
      if (list) return list;
      var owner = null; try { owner = localStorage.getItem(FAV_UID_KEY); } catch (e) {}
      var me = currentUid();
      list = (owner && me && owner !== me) ? [] : readLocal();   // never show another user's list
      return list;
    }
    function emit() { writeLocal(list); try { document.dispatchEvent(new CustomEvent("theo-favorites-change", { detail: { list: list.slice() } })); } catch (e) {} }
    function canonical(id) {
      if (id == null || id === "") return null;
      var s = String(id);
      if (offerIndex[s]) return offerIndex[s];
      return isUuid(s) ? s : null;
    }
    function persist(id, on) {
      var me = currentUid();
      if (!me || !client()) return;
      // idempotent upsert/delete; if offline it is queued (cache keeps the optimistic state) and flushed on reconnect
      durable("fav.set", { uid: me, offer_id: id, on: on }, "fav:" + me + ":" + id).catch(function (e) {
        if (e && e.code === "OFFLINE_QUEUED") return;
        var l = ensure(), i = l.indexOf(id);                      // real rejection → revert
        if (on && i > -1) l.splice(i, 1); else if (!on && i < 0) l.push(id);
        emit();
      });
    }
    // Called after sign-in / on boot: merge guest list up, then replace the cache with the server truth.
    function hydrate() {
      var me = currentUid();
      if (!me || !client()) return Promise.resolve();
      var guest = ensure().slice();
      var owner = null; try { owner = localStorage.getItem(FAV_UID_KEY); } catch (e) {}
      var toPush = (!owner || owner === me) ? guest.filter(isUuid) : [];
      var pushP = toPush.length ? Promise.resolve(client().from("favorites").upsert(toPush.map(function (id) { return { user_id: me, offer_id: id }; }), { onConflict: "user_id,offer_id", ignoreDuplicates: true })) : Promise.resolve();
      return pushP.then(function () { return client().from("favorites").select("offer_id").order("created_at"); }).then(function (res) {
        if (res.error) return;
        list = res.data.map(function (r) { return r.offer_id; });
        try { localStorage.setItem(FAV_UID_KEY, me); } catch (e) {}
        emit();
      });
    }
    function reset() { list = []; try { localStorage.removeItem(FAV_KEY); localStorage.removeItem(FAV_UID_KEY); } catch (e) {} emit(); }
    return {
      list: function () { return ensure().slice(); },
      has: function (id) { var c = canonical(id); return !!c && ensure().indexOf(c) > -1; },
      toggle: function (id) {
        var c = canonical(id); if (!c) return false;
        var l = ensure(), i = l.indexOf(c);
        if (i > -1) l.splice(i, 1); else l.push(c);
        emit(); persist(c, i === -1);
        return i === -1;
      },
      remove: function (id) {
        var c = canonical(id); if (!c) return;
        var l = ensure(), i = l.indexOf(c);
        if (i > -1) { l.splice(i, 1); emit(); persist(c, false); }
      },
      hydrate: hydrate, reset: reset
    };
  })();

  // ---------------------------------------------------------------
  // Auth (email + password). Roles are set by the database trigger from signup metadata
  // and only 'influencer' | 'business' are accepted — admins are promoted manually in SQL.
  // ---------------------------------------------------------------
  function authFail(error) {
    var m = String(error && error.message || "");
    var code = /already registered|already been registered/i.test(m) ? "EMAIL_EXISTS"
      : /invalid login/i.test(m) ? "INVALID_CREDENTIALS"
      : /email not confirmed/i.test(m) ? "EMAIL_NOT_CONFIRMED"
      : /rate limit|too many/i.test(m) ? "RATE_LIMIT"
      : /password/i.test(m) ? "WEAK_PASSWORD" : "AUTH_ERROR";
    var e = new Error(m); e.code = code; e.details = error; return e;
  }
  function siteUrl(page) { return location.origin + location.pathname.replace(/[^\/]*$/, "") + page; }

  var auth = {
    available: function () { return !!client(); },
    signUp: function (o) {
      if (!client()) return noBackend();
      var meta = { role: o.role === "business" ? "business" : "influencer", name: o.name || "", contact: o.contact || o.email || "",
        governorate: o.governorate || "", city: o.city || o.governorate || "", category: o.category ? normalizeCategory(o.category) : "" };
      return client().auth.signUp({ email: o.email, password: o.password, options: { data: meta, emailRedirectTo: siteUrl("login.html") } }).then(function (r) {
        if (r.error) throw authFail(r.error);
        return { user: r.data.user, session: r.data.session, needsConfirmation: !r.data.session };
      });
    },
    signIn: function (email, password) {
      if (!client()) return noBackend();
      return client().auth.signInWithPassword({ email: email, password: password }).then(function (r) {
        if (r.error) throw authFail(r.error);
        return global.TheoAuthApi ? global.TheoAuthApi.refreshProfile().then(function (p) { return favorites.hydrate().then(function () { return p; }); }) : null;
      });
    },
    // ---- Staff two-factor authentication (Supabase Auth MFA, TOTP authenticator app). No custom crypto: Supabase issues and checks the codes.
    mfaState: function () {
      var none = { supported: false, enrolled: false, level: "aal1", factorId: null };
      if (!client() || !client().auth || !client().auth.mfa) return Promise.resolve(none);
      var m = client().auth.mfa;
      return Promise.all([m.getAuthenticatorAssuranceLevel(), m.listFactors()]).then(function (r) {
        if (r[0].error || r[1].error) return none;
        var f = ((r[1].data && r[1].data.totp) || []).filter(function (x) { return x.status === "verified"; })[0];
        return { supported: true, enrolled: !!f, factorId: f ? f.id : null, level: (r[0].data && r[0].data.currentLevel) || "aal1" };
      }).catch(function () { return none; });
    },
    mfaEnroll: function () {
      var m = client().auth.mfa, fail = function (e) { var x = new Error((e && e.message) || "MFA unavailable"); x.code = "MFA_UNAVAILABLE"; return x; };
      return m.listFactors().then(function (r) {
        if (r.error) throw fail(r.error);
        var stale = ((r.data && r.data.all) || []).filter(function (f) { return f.factor_type === "totp" && f.status !== "verified"; });
        return Promise.all(stale.map(function (f) { return m.unenroll({ factorId: f.id }); }));
      }).then(function () { return m.enroll({ factorType: "totp", friendlyName: "The O admin" }); }).then(function (r) {
        if (r.error || !r.data) throw fail(r.error);
        return { factorId: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret };
      });
    },
    mfaVerify: function (factorId, code) {
      return client().auth.mfa.challengeAndVerify({ factorId: factorId, code: String(code || "").replace(/\s/g, "") }).then(function (r) {
        if (r.error) { var e = new Error(r.error.message || "bad code"); e.code = "MFA_BAD_CODE"; throw e; }
        return true;
      });
    },
    signOut: function () {
      favorites.reset();
      if (!client()) return Promise.resolve();
      return client().auth.signOut({ scope: "local" }).catch(function () {});
    },
    sendPasswordReset: function (email) {
      if (!client()) return noBackend();
      return client().auth.resetPasswordForEmail(email, { redirectTo: siteUrl("forgot-password.html?mode=reset") }).then(function (r) { if (r.error) throw authFail(r.error); return true; });
    },
    updatePassword: function (newPassword) {
      if (!client()) return noBackend();
      return client().auth.updateUser({ password: newPassword }).then(function (r) { if (r.error) throw authFail(r.error); return true; });
    },
    // Re-authenticate with the current password, then set the new one (change-password mode).
    changePassword: function (current, next) {
      if (!client()) return noBackend();
      return client().auth.getUser().then(function (u) {
        var email = u && u.data && u.data.user && u.data.user.email;
        if (!email) throw authFail({ message: "Invalid login" });
        return client().auth.signInWithPassword({ email: email, password: current });
      }).then(function (r) { if (r.error) throw authFail(r.error); return auth.updatePassword(next); });
    },
    onEvent: function (cb) { if (client()) client().auth.onAuthStateChange(function (ev, session) { cb(ev, session); }); }
  };

  // ---------------------------------------------------------------
  // Lookups, plans, verification, disputes, storage, admin
  // ---------------------------------------------------------------
  var _pub = {};
  function cachedPublic(k, f) { return _pub[k] || (_pub[k] = f().catch(function (e) { delete _pub[k]; throw e; })); }
  var lookups = {
    content: function () { return run(client().from("site_content").select("key,value_ar,value_en")); },
    cities: function () { return run(client().from("cities").select("*").eq("active", true).order("sort")); },
    categories: function () { return run(client().from("categories").select("*").eq("active", true).order("sort")); }
  };
  var plans = {
    list: function () { return run(client().from("plans").select("*").eq("active", true).order("sort")); },
    mine: function () { return authUid().then(function (u) { return u ? run(client().from("subscriptions").select("*").eq("user_id", u).eq("status", "active").maybeSingle()) : null; }); },
    subscribe: function (planId) { return rpc("subscribe_to_plan", { p_plan: planId }); }
  };
  var VERIF_BUCKET = "verification-docs";
  var verification = {
    // Uploads go to the PRIVATE bucket under <uid>/ ; only the path is stored in the DB.
    uploadDocument: function (file) {
      return authUid().then(function (u) {
        if (!u) { var e = new Error("Sign in required"); e.code = "AUTH_REQUIRED"; throw e; }
        if (!file) throw new Error("No file");
        if (file.size > 10 * 1024 * 1024) { var e2 = new Error("File too large (max 10 MB)"); e2.code = "FILE_TOO_LARGE"; throw e2; }
        var ext = (String(file.name || "").split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
        var path = u + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + "." + ext;
        return client().storage.from(VERIF_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false }).then(function (r) { if (r.error) throw dbErr(r.error); return path; });
      });
    },
    request: function (paths, note) { return rpc("request_verification", { p_doc_paths: paths || [], p_note: note || "" }); },
    mine: function () { return authUid().then(function (u) { return u ? run(client().from("verifications").select("*").eq("user_id", u).order("created_at", { ascending: false })) : []; }); },
    // short-lived signed URL (owner or admin only — enforced by storage policies)
    signedUrl: function (path) { return client().storage.from(VERIF_BUCKET).createSignedUrl(path, 120).then(function (r) { if (r.error) throw dbErr(r.error); return r.data.signedUrl; }); }
  };
  var disputes = {
    open: function (subject, details, applicationId) { return rpc("open_dispute", { p_subject: subject, p_details: details || "", p_application: applicationId || null }); },
    mine: function () { return run(client().from("disputes").select("*").order("created_at", { ascending: false })); }
  };
  var storage = {
    uploadOfferImage: function (file) {
      return authUid().then(function (u) {
        if (!u) { var e = new Error("Sign in required"); e.code = "AUTH_REQUIRED"; throw e; }
        if (file.size > 5 * 1024 * 1024) { var e2 = new Error("Image too large (max 5 MB)"); e2.code = "FILE_TOO_LARGE"; throw e2; }
        var ext = (String(file.name || "").split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
        var path = u + "/" + uuid4() + "." + ext;
        return client().storage.from("offer-images").upload(path, file, { contentType: file.type || undefined }).then(function (r) {
          if (r.error) throw dbErr(r.error);
          return client().storage.from("offer-images").getPublicUrl(path).data.publicUrl;
        });
      });
    }
  };
  var admin = {
    users: function () { return run(client().from("profiles").select("*").order("created_at", { ascending: false })).then(function (r) { return r.map(fromProfile); }); },
    setUser: function (uid, o) { o = o || {}; return rpc("admin_set_user", { p_user: uid, p_suspended: o.suspended == null ? null : o.suspended, p_role: o.role || null, p_permissions: o.permissions || null, p_trust: o.trust == null ? null : o.trust }); },
    offers: function () { return run(client().from("offers").select("*").order("num", { ascending: false })).then(attachBusinesses); },
    setOffer: function (id, o) { o = o || {}; return rpc("admin_set_offer", { p_offer: id, p_status: o.status || null, p_featured: o.featured == null ? null : o.featured }); },
    verifications: function () { return run(client().from("verifications").select("*").order("created_at", { ascending: false })); },
    reviewVerification: function (id, approve, note) { return rpc("admin_review_verification", { p_id: id, p_approve: !!approve, p_note: note || "" }); },
    disputes: function () { return run(client().from("disputes").select("*").order("created_at", { ascending: false })); },
    updateDispute: function (id, status, resolution) { return rpc("admin_update_dispute", { p_id: id, p_status: status, p_resolution: resolution || "" }); },
    subscriptions: function () { return run(client().from("subscriptions").select("*").order("created_at", { ascending: false })); },
    activateSubscription: function (id) { return rpc("admin_activate_subscription", { p_id: id }); },
    activity: function () { return run(client().from("activity_log").select("*").order("created_at", { ascending: false }).limit(200)); },
    applications: function () { return run(client().from("applications").select("*").order("applied_at", { ascending: false }).limit(100)).then(withOffers); },
    staffMfa: function () { return rpc("admin_staff_mfa", {}); },
    cities: function () { return run(client().from("cities").select("*").order("sort")); },
    saveCity: function (row) { return run(client().from("cities").upsert(row).select("*")).then(function (r) { if (!r || !r.length) { var e = new Error("not saved"); e.code = "FORBIDDEN"; throw e; } return r[0]; }); },
    content: function () { return run(client().from("site_content").select("*")); },
    saveContent: function (key, ar, en) { return run(client().from("site_content").upsert({ key: key, value_ar: ar, value_en: en, updated_at: new Date().toISOString() }).select("*")).then(function (r) { if (!r || !r.length) { var e = new Error("not saved"); e.code = "FORBIDDEN"; throw e; } return r[0]; }); }
  };

  // ---------------------------------------------------------------
  // URLs
  // ---------------------------------------------------------------
  function offerUrl(o, audience) {
    var page = audience === "creator" ? "influencer-offer.html" : "offer-guest.html";
    return page + "?id=" + encodeURIComponent(o && o.num != null ? o.num : (o && o.offerId) || "");
  }

  global.TheoDB = {
    newId: uuid4, sync: { flush: flush, pending: function () { return qRead().length; } },
    getOffers: getOffers, getOffer: getOffer, createOffer: createOffer, updateOffer: updateOffer, deleteOffer: deleteOffer,
    getApplicants: getApplicants, getApplicationsByUser: getApplicationsByUser, getApplication: getApplication,
    getBusinessApplications: getBusinessApplications,
    createApplication: createApplication, updateApplicationStatus: updateApplicationStatus, cancelApplication: cancelApplication,
    submitProof: submitProof, submitRating: submitRating,
    getUserProfile: getUserProfile, updateUserProfile: updateUserProfile, currentUid: currentUid, setCurrentUid: setCurrentUid,
    getNotifications: getNotifications, createNotification: createNotification, markNotificationRead: markNotificationRead,
    getBusinessStats: getBusinessStats, getPlatformStats: getPlatformStats,
    resetDb: resetDb,
    favorites: favorites,
    publicCities: function () { return cachedPublic("cities", lookups.cities); },
    publicContent: function () { return cachedPublic("content", lookups.content); },
    auth: auth, lookups: lookups, plans: plans, verification: verification, disputes: disputes, storage: storage, admin: admin,
    util: {
      lang: lang, pick: pick, escapeHtml: escapeHtml, safeUrl: safeUrl,
      CATEGORIES: CATEGORIES, CITIES: CITIES, STATUSES: STATUSES, OCCUPYING: OCCUPYING,
      normalizeCategory: normalizeCategory, categoryLabel: categoryLabel, placeLabel: placeLabel,
      formatDate: formatDate, formatTime: formatTime, parseDmy: parseDmy, parseTime12: parseTime12, formatFollowers: formatFollowers, parseFollowers: parseFollowers,
      isExpired: isExpired, isOpen: isOpen, seatsLeft: seatsLeft, deadlineOf: deadlineOf, offerImage: offerImage,
      statusInfo: statusInfo, offerStatusInfo: offerStatusInfo, verificationInfo: verificationInfo,
      offerUrl: offerUrl, todayIso: todayIso
    }
  };
})(window);
