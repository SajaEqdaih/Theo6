/**
 * The O — Data Service — assets/js/data-service.js
 * ------------------------------------------------------------
 * FRONT-END ONLY. Single abstraction layer for every read/write the
 * pages need. Today it persists to localStorage (key `mada_db_v1`);
 * every method returns a Promise so that swapping the body for real
 * API / Firestore calls later needs no changes in the HTML pages.
 *
 * ⚠ localStorage is NOT secure storage and NOT authentication. Never
 *   store passwords, tokens or other sensitive data through this layer.
 *
 * Collections
 *   users          { uid, role, name, nameEn, contact, city, governorate, instagram, tiktok,
 *                    followers, bio, interests[], verificationStatus, createdAt }
 *   offers         { offerId, num, isDemo, featured, businessUid, businessName, businessNameEn,
 *                    title, titleEn, description, descriptionEn, category (key), city, area, areaEn,
 *                    includes, includesEn, deliverables[], deliverablesEn[], rulesList[], rulesListEn[],
 *                    seatsTotal, seatsFilled, minFollowers, compensationType, budget,
 *                    eventDate, eventTime, deadline, image, imageClass, status, createdAt }
 *   applications   { applicationId, offerId, influencerUid, influencerName, influencerHandle,
 *                    instagram, tiktok, followers, proposalNote, previousWork, termsAccepted,
 *                    status, bookingRef, cancelReason, cancelledAt, appliedAt, respondedAt,
 *                    proofUrl, proofNote, proofStatus, rating, review, completedAt }
 *   notifications  { notificationId, uid, title, titleEn, body, bodyEn, type, read, createdAt }
 *
 * Also exposes:
 *   MadaDB.favorites  — saved offers (localStorage key `mada_saved_offers`)
 *   MadaDB.util       — shared formatting / label helpers (categories, cities, statuses, dates)
 */
(function (global) {
  "use strict";

  var DB_KEY = "mada_db_v1";
  var DB_VERSION = 2;
  var FAV_KEY = "mada_saved_offers";
  var LATENCY = 120; // simulated network latency (ms) — remove once a real API exists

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
    "dining": "experience-dining.jpg",
    "adventure": "experience-adventure.jpg",
    "cafe-local": "business-cafe.jpg"
  };
  var PHOTO_URLS = {
    "photo-restaurant": "experience-dining.jpg",
    "photo-cafe": "business-cafe.jpg",
    "photo-event": "hero-oman.jpg",
    "photo-resort": "experience-dining.jpg",
    "photo-gym": "experience-adventure.jpg",
    "photo-desert": "experience-adventure.jpg"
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

  // ---------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------
  function uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function now() { return new Date().toISOString(); }
  function delay(value) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(value); }, LATENCY); });
  }
  function fail(code, message) {
    var err = new Error(message || code);
    err.code = code;
    return new Promise(function (_, reject) { setTimeout(function () { reject(err); }, LATENCY); });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoDay(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function relDay(days) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + days); return isoDay(d); }
  function todayIso() { return isoDay(new Date()); }

  function lang() {
    try {
      var l = (global.MadaI18n && global.MadaI18n.lang && global.MadaI18n.lang()) || localStorage.getItem("mada_site_lang") || document.documentElement.lang || "ar";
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
    var d = new Date(String(iso).length <= 10 ? iso + "T12:00:00" : iso);
    if (isNaN(d)) return "";
    try {
      return d.toLocaleDateString((l || lang()) === "en" ? "en-GB" : "ar-OM-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) { return iso; }
  }
  function formatTime(hhmm, l) {
    if (!hhmm) return "";
    var parts = String(hhmm).split(":");
    var h = parseInt(parts[0], 10), m = parts[1] || "00";
    if (isNaN(h)) return "";
    var en = (l || lang()) === "en";
    var suffix = h >= 12 ? (en ? "PM" : "مساءً") : (en ? "AM" : "صباحًا");
    var h12 = h % 12 || 12;
    return h12 + ":" + m + " " + suffix;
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

  // ---------------------------------------------------------------
  // Seed (demo) data — every record is flagged isDemo:true.
  // Demo dates are relative to "today" so the demo never shows expired
  // opportunities; real offers keep the dates their business entered.
  // ---------------------------------------------------------------
  var DEMO_RULES_AR = ["الحضور بالموعد المحدد مسبقاً", "منشن وتاغ لحساب المنشأة الرسمي", "الالتزام بجودة تصوير احترافية"];
  var DEMO_RULES_EN = ["Arrive at the agreed time", "Mention and tag the business's official account", "Maintain professional-quality photography"];

  function seedOffers() {
    return [
      {
        offerId: "off_2001", num: 1, isDemo: true, featured: true, demoEventIn: 12,
        businessUid: "biz_theview", businessName: "مطعم ذا فيو", businessNameEn: "The View Restaurant",
        title: "تجربة عشاء بإطلالة بحرية", titleEn: "Seaside Dinner Experience",
        description: "دعوة عشاء وتجربة ضيافة راقية لشخصين لتذوق أطباقنا الخاصة ومشاركتها مع متابعيك بأجواء مميزة.",
        descriptionEn: "A dinner invitation and refined hospitality experience for two — taste our signature dishes and share the atmosphere with your followers.",
        includes: "عشاء لشخصين", includesEn: "Dinner for two",
        category: "restaurants", city: "مسقط", area: "", areaEn: "",
        deliverables: ["3 ستوريات إنستغرام توثق التجربة كاملة", "فيديو ريلز قصير (Reel)", "تقييم التجربة على خرائط جوجل"],
        deliverablesEn: ["3 Instagram Stories covering the full experience", "One short Reel", "A Google Maps review of the experience"],
        rulesList: DEMO_RULES_AR.slice(), rulesListEn: DEMO_RULES_EN.slice(),
        seatsTotal: 4, seatsFilled: 1, minFollowers: 5000, eventTime: "19:30",
        compensationType: "barter", budget: 0, platformsRequired: ["Instagram"],
        image: "dining", imageClass: "photo-restaurant", status: "published"
      },
      {
        offerId: "off_2002", num: 2, isDemo: true, featured: true, demoEventIn: 32,
        businessUid: "biz_omanadventures", businessName: "مغامرات عُمان", businessNameEn: "Oman Adventures",
        title: "رحلة استكشاف الجبال", titleEn: "Mountain Exploration Trip",
        description: "رحلة استكشافية بين جبال نزوى لتوثيق المسارات والإطلالات ومشاركتها مع متابعيك بأسلوبك الخاص.",
        descriptionEn: "A guided exploration of the mountains around Nizwa — capture the trails and views and share them with your followers in your own style.",
        includes: "رحلة مرشدة ليوم كامل", includesEn: "A full-day guided trip",
        category: "adventures", city: "نزوى", area: "", areaEn: "",
        deliverables: ["3 ستوريات إنستغرام توثق التجربة كاملة", "فيديو ريلز قصير (Reel)"],
        deliverablesEn: ["3 Instagram Stories covering the full experience", "One short Reel"],
        rulesList: DEMO_RULES_AR.slice(), rulesListEn: DEMO_RULES_EN.slice(),
        seatsTotal: 6, seatsFilled: 2, minFollowers: 5000, eventTime: "07:00",
        compensationType: "barter", budget: 0, platformsRequired: ["Instagram", "TikTok"],
        image: "adventure", imageClass: "photo-desert", status: "published"
      },
      {
        offerId: "off_2003", num: 3, isDemo: true, featured: true, demoEventIn: 25,
        businessUid: "biz_omanevents", businessName: "فعاليات عُمان", businessNameEn: "Oman Events",
        title: "مهرجان الموسيقى العُمانية", titleEn: "Omani Music Festival",
        description: "تغطية أمسية من مهرجان الموسيقى العُمانية ونقل أجوائها لمتابعيك بأسلوبك الخاص.",
        descriptionEn: "Cover an evening of the Omani Music Festival and bring its atmosphere to your followers in your own style.",
        includes: "دخول لشخصين", includesEn: "Entry for two",
        category: "events", city: "صلالة", area: "", areaEn: "",
        deliverables: ["3 ستوريات إنستغرام توثق التجربة كاملة", "فيديو ريلز قصير (Reel)"],
        deliverablesEn: ["3 Instagram Stories covering the full experience", "One short Reel"],
        rulesList: DEMO_RULES_AR.slice(), rulesListEn: DEMO_RULES_EN.slice(),
        seatsTotal: 8, seatsFilled: 3, minFollowers: 5000, eventTime: "20:00",
        compensationType: "barter", budget: 0, platformsRequired: ["Instagram"],
        // NOTE: still uses the approved homepage photo (café) — an event photo is pending client approval.
        image: "cafe-local", imageClass: "photo-event", status: "published"
      },
      {
        offerId: "off_1001", num: 4, isDemo: true, demoEventIn: 18,
        businessUid: "biz_luna", businessName: "Luna Restaurant", businessNameEn: "Luna Restaurant",
        title: "تجربة عشاء خاصة لشخصين", titleEn: "Private Dinner for Two",
        description: "عشاء تجريبي كامل يشمل الأطباق الرئيسية والحلا، مناسب لمحتوى فيديو وصور دافئة.",
        descriptionEn: "A full tasting dinner with mains and dessert — ideal for warm video and photo content.",
        includes: "عشاء لشخصين", includesEn: "Dinner for two",
        category: "restaurants", city: "بوشر", area: "القرم", areaEn: "Qurum",
        deliverables: ["2 ستوري", "ريل واحد"], deliverablesEn: ["2 Stories", "1 Reel"],
        rulesList: ["ذكر اسم المطعم في الوصف", "تسليم المحتوى خلال 5 أيام"],
        rulesListEn: ["Mention the restaurant's name in the caption", "Deliver content within 5 days"],
        seatsTotal: 4, seatsFilled: 1, minFollowers: 5000, eventTime: "19:30",
        compensationType: "barter", budget: 0, platformsRequired: ["Instagram", "TikTok"],
        imageClass: "photo-restaurant", status: "published"
      },
      {
        offerId: "off_1002", num: 5, isDemo: true, demoEventIn: 9,
        businessUid: "biz_brew", businessName: "Brew & Co", businessNameEn: "Brew & Co",
        title: "جلسة تصوير قهوة الصباح", titleEn: "Morning Coffee Shoot",
        description: "زيارة صباحية لتجربة قائمة المشروبات الجديدة وتصويرها بأسلوب هادئ.",
        descriptionEn: "A morning visit to try the new drinks menu and capture it in a calm, simple style.",
        includes: "تجربة قائمة المشروبات الجديدة", includesEn: "Tasting of the new drinks menu",
        category: "cafes", city: "مسقط", area: "", areaEn: "",
        deliverables: ["3 صور", "ستوري واحد"], deliverablesEn: ["3 photos", "1 Story"],
        rulesList: ["التصوير خلال ساعات الصباح", "الوسم الرسمي للمقهى"],
        rulesListEn: ["Shoot during morning hours", "Tag the café's official account"],
        seatsTotal: 6, seatsFilled: 4, minFollowers: 3000, eventTime: "09:00",
        compensationType: "barter", budget: 0, platformsRequired: ["Instagram"],
        imageClass: "photo-cafe", status: "published"
      },
      {
        offerId: "off_1003", num: 6, isDemo: true, demoEventIn: 21,
        businessUid: "biz_pulse", businessName: "Pulse Gym", businessNameEn: "Pulse Gym",
        title: "تحدي أسبوع في النادي", titleEn: "One-Week Gym Challenge",
        description: "أسبوع اشتراك مجاني مقابل توثيق التمارين اليومية ومشاركة تجربة صادقة.",
        descriptionEn: "A free one-week membership in exchange for documenting your daily workouts and sharing an honest review.",
        includes: "اشتراك مجاني لمدة أسبوع", includesEn: "One-week free membership",
        category: "fitness", city: "صلالة", area: "", areaEn: "",
        deliverables: ["فيديو تلخيصي", "5 ستوري يومي"], deliverablesEn: ["Recap video", "5 daily Stories"],
        rulesList: ["الالتزام بالحضور اليومي", "نشر الفيديو النهائي خلال أسبوعين"],
        rulesListEn: ["Attend every day", "Publish the final video within two weeks"],
        seatsTotal: 3, seatsFilled: 0, minFollowers: 5000, eventTime: "18:00",
        compensationType: "commission", budget: 45, platformsRequired: ["Instagram", "YouTube"],
        imageClass: "photo-gym", status: "published"
      },
      {
        offerId: "off_1004", num: 7, isDemo: true, demoEventIn: 40,
        businessUid: "biz_dunes", businessName: "Dunes Resort", businessNameEn: "Dunes Resort",
        title: "إقامة نهاية أسبوع", titleEn: "Weekend Stay",
        description: "إقامة ليلتين مقابل حزمة محتوى متكاملة عن المنتجع ومرافقه.",
        descriptionEn: "A two-night stay in exchange for a complete content package about the resort and its facilities.",
        includes: "إقامة ليلتين", includesEn: "Two-night stay",
        category: "hotels", city: "صحار", area: "", areaEn: "",
        deliverables: ["فيديو جولة", "4 ستوري", "منشور واحد"], deliverablesEn: ["Tour video", "4 Stories", "1 post"],
        rulesList: ["حجز مسبق مطلوب", "تسليم خلال أسبوع من المغادرة"],
        rulesListEn: ["Advance booking required", "Deliver within one week of checkout"],
        seatsTotal: 2, seatsFilled: 2, minFollowers: 10000, eventTime: "15:00",
        compensationType: "barter", budget: 0, platformsRequired: ["Instagram", "TikTok", "YouTube"],
        imageClass: "photo-resort", status: "published"
      }
    ].map(function (o) { o.createdAt = now(); return o; });
  }

  function seedUsers() {
    return [
      { uid: "inf_sara", role: "influencer", isDemo: true, name: "سارة الهاشمية", nameEn: "Sara Al Hashmi", contact: "sara@example.com", city: "مسقط", governorate: "مسقط", instagram: "@sara.oman", tiktok: "", followers: 48200, bio: "صانعة محتوى لايف ستايل في مسقط", bioEn: "Lifestyle creator in Muscat", interests: ["restaurants", "cafes"], verificationStatus: "verified", trustScore: 92, createdAt: now() },
      { uid: "biz_luna", role: "business", isDemo: true, name: "Luna Restaurant", nameEn: "Luna Restaurant", category: "restaurants", contact: "luna@example.com", city: "بوشر", governorate: "مسقط", verificationStatus: "verified", plan: "growth", createdAt: now() },
      { uid: "biz_theview", role: "business", isDemo: true, name: "مطعم ذا فيو", nameEn: "The View Restaurant", category: "restaurants", city: "مسقط", governorate: "مسقط", verificationStatus: "unverified", createdAt: now() },
      { uid: "biz_omanadventures", role: "business", isDemo: true, name: "مغامرات عُمان", nameEn: "Oman Adventures", category: "adventures", city: "نزوى", governorate: "الداخلية", verificationStatus: "unverified", createdAt: now() },
      { uid: "biz_omanevents", role: "business", isDemo: true, name: "فعاليات عُمان", nameEn: "Oman Events", category: "events", city: "صلالة", governorate: "ظفار", verificationStatus: "unverified", createdAt: now() },
      { uid: "biz_brew", role: "business", isDemo: true, name: "Brew & Co", nameEn: "Brew & Co", category: "cafes", city: "مسقط", governorate: "مسقط", verificationStatus: "unverified", createdAt: now() },
      { uid: "biz_pulse", role: "business", isDemo: true, name: "Pulse Gym", nameEn: "Pulse Gym", category: "fitness", city: "صلالة", governorate: "ظفار", verificationStatus: "unverified", createdAt: now() },
      { uid: "biz_dunes", role: "business", isDemo: true, name: "Dunes Resort", nameEn: "Dunes Resort", category: "hotels", city: "صحار", governorate: "شمال الباطنة", verificationStatus: "unverified", createdAt: now() }
    ];
  }

  function seed() {
    return {
      offers: seedOffers(),
      applications: [{
        applicationId: "app_5001", offerId: "off_1001", influencerUid: "inf_sara", isDemo: true,
        influencerName: "سارة الهاشمية", influencerHandle: "@sara.oman", instagram: "@sara.oman", tiktok: "",
        followers: 48200, proposalNote: "أعمل محتوى مطاعم بأسلوب سينمائي وأقدر أسلم خلال 3 أيام.",
        previousWork: "", termsAccepted: true, status: "pending", appliedAt: now(),
        proofUrl: "", proofNote: "", proofStatus: "not_submitted", rating: null, review: ""
      }],
      users: seedUsers(),
      notifications: [
        { notificationId: uid("ntf"), uid: "inf_sara", title: "تم استلام طلبك", titleEn: "Application received", body: "تم إرسال طلبك لتجربة Luna Restaurant وهو الآن قيد المراجعة.", bodyEn: "Your application to Luna Restaurant was sent and is now under review.", type: "application", read: false, createdAt: now() },
        { notificationId: uid("ntf"), uid: "biz_luna", title: "متقدم جديد", titleEn: "New applicant", body: "سارة الهاشمية تقدمت لعرض تجربة عشاء خاصة لشخصين.", bodyEn: "Sara Al Hashmi applied to Private Dinner for Two.", type: "applicant", read: false, createdAt: now() }
      ],
      meta: { seededAt: now(), version: DB_VERSION }
    };
  }

  // ---------------------------------------------------------------
  // Persistence + migration
  // ---------------------------------------------------------------
  var cache = null;
  function load() {
    try { var raw = localStorage.getItem(DB_KEY); if (raw) return JSON.parse(raw); } catch (e) {}
    return null;
  }
  function save(db) {
    cache = db;
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { console.error("MadaDB: failed to persist", e); }
  }

  function migrate(db) {
    var fresh = seed();
    var seedById = {};
    fresh.offers.forEach(function (o) { seedById[o.offerId] = o; });
    // Replace demo offers with their corrected definitions (keep live seat counts), keep user-created ones.
    var kept = [];
    db.offers.forEach(function (o) {
      if (seedById[o.offerId]) return;
      o.category = normalizeCategory(o.category);
      kept.push(o);
    });
    db.offers = fresh.offers.concat(kept);
    // Users: add / refresh demo users without touching real registrations.
    var users = {};
    db.users.forEach(function (u) { users[u.uid] = u; });
    fresh.users.forEach(function (u) { users[u.uid] = Object.assign({}, u, users[u.uid] && !users[u.uid].isDemo ? users[u.uid] : {}); });
    db.users = Object.keys(users).map(function (k) {
      var u = users[k];
      if (!u.verificationStatus) u.verificationStatus = u.verified ? "verified" : "unverified";
      delete u.verified;
      return u;
    });
    // Applications: legacy cancellations were stored as "rejected" + a side key.
    db.applications.forEach(function (a) {
      try {
        var c = JSON.parse(localStorage.getItem("theo_cancel_" + a.applicationId) || "null");
        if (c) { a.status = "cancelled"; a.cancelReason = c.reason; a.cancelledAt = c.at; a.cancelledBy = "creator"; }
      } catch (e) {}
    });
    db.meta = Object.assign({}, db.meta, { version: DB_VERSION, migratedAt: now() });
    return db;
  }

  function refreshDemo(db) {
    db.offers.forEach(function (o, i) {
      if (o.isDemo && typeof o.demoEventIn === "number") {
        o.eventDate = relDay(o.demoEventIn);
        o.deadline = relDay(o.demoEventIn - 3);
      }
      if (o.num == null) o.num = 0;
    });
    var maxNum = 0;
    db.offers.forEach(function (o) { if (o.num > maxNum) maxNum = o.num; });
    db.offers.forEach(function (o) { if (!o.num) o.num = ++maxNum; });
  }

  function ensureDb() {
    if (cache) return cache;
    var db = load();
    if (!db) db = seed();
    ["offers", "applications", "users", "notifications"].forEach(function (k) { if (!Array.isArray(db[k])) db[k] = []; });
    if (!db.meta || (db.meta.version || 1) < DB_VERSION) db = migrate(db);
    refreshDemo(db);
    save(db);
    return db;
  }

  // ---------------------------------------------------------------
  // Session (front-end simulation only)
  // ---------------------------------------------------------------
  function readSession() {
    try { var raw = localStorage.getItem("mada_user_session"); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function currentUid() {
    var s = readSession();
    if (s && s.uid) return s.uid;
    try { return localStorage.getItem("mada_current_uid") || "inf_sara"; } catch (e) { return "inf_sara"; }
  }
  function setCurrentUid(u) { try { localStorage.setItem("mada_current_uid", u); } catch (e) {} }

  // ---------------------------------------------------------------
  // Offers
  // ---------------------------------------------------------------
  function findOffer(db, id) {
    if (id == null || id === "") return null;
    id = String(id);
    return db.offers.find(function (o) { return o.offerId === id || String(o.num) === id; }) || null;
  }
  function searchable(o) {
    return [o.title, o.titleEn, o.businessName, o.businessNameEn, o.city, placeLabel(o.city, "en"), o.area, o.areaEn,
      categoryLabel(o.category, "ar"), categoryLabel(o.category, "en"), o.description, o.descriptionEn].join(" ").toLowerCase();
  }
  function decorate(db, o) {
    var biz = db.users.find(function (u) { return u.uid === o.businessUid; });
    return Object.assign({}, o, {
      category: normalizeCategory(o.category),
      businessVerified: !!(biz && biz.verificationStatus === "verified")
    });
  }

  function getOffers(filters) {
    var db = ensureDb();
    filters = filters || {};
    var list = db.offers.map(function (o) { return decorate(db, o); });
    if (filters.publicOnly) list = list.filter(function (o) { return o.status === "published" && !isExpired(o); });
    if (filters.featured) list = list.filter(function (o) { return o.featured; });
    if (filters.city && filters.city !== "all") list = list.filter(function (o) { return o.city === filters.city; });
    if (filters.platform) list = list.filter(function (o) { return (o.platformsRequired || []).indexOf(filters.platform) > -1; });
    if (filters.compensationType) list = list.filter(function (o) { return o.compensationType === filters.compensationType; });
    if (filters.category && filters.category !== "all") {
      var key = normalizeCategory(filters.category);
      list = list.filter(function (o) { return o.category === key; });
    }
    if (filters.status) list = list.filter(function (o) { return o.status === filters.status; });
    if (filters.businessUid) list = list.filter(function (o) { return o.businessUid === filters.businessUid; });
    if (filters.search) {
      var q = String(filters.search).trim().toLowerCase();
      if (q) list = list.filter(function (o) { return searchable(o).indexOf(q) > -1; });
    }
    if (filters.sort === "num") list.sort(function (a, b) { return a.num - b.num; });
    else list.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.num - b.num; });
    return delay(list);
  }

  function getOffer(offerId) {
    var db = ensureDb();
    var o = findOffer(db, offerId);
    return delay(o ? decorate(db, o) : null);
  }

  function createOffer(data) {
    var db = ensureDb();
    var maxNum = db.offers.reduce(function (m, o) { return Math.max(m, o.num || 0); }, 0);
    var offer = Object.assign({
      offerId: uid("off"), num: maxNum + 1, seatsFilled: 0, status: "published", isDemo: false, createdAt: now()
    }, data);
    offer.category = normalizeCategory(offer.category);
    if (!offer.imageClass) offer.imageClass = CATEGORIES[offer.category].photo;
    db.offers.unshift(offer);
    save(db);
    return delay(offer);
  }

  function updateOffer(offerId, patch) {
    var db = ensureDb();
    var o = findOffer(db, offerId);
    if (!o) return delay(null);
    Object.assign(o, patch);
    if (patch.category) { o.category = normalizeCategory(patch.category); o.imageClass = CATEGORIES[o.category].photo; }
    save(db);
    return delay(decorate(db, o));
  }

  function deleteOffer(offerId) {
    var db = ensureDb();
    var o = findOffer(db, offerId);
    db.offers = db.offers.filter(function (x) { return x !== o; });
    save(db);
    return delay(true);
  }

  // ---------------------------------------------------------------
  // Applications
  // ---------------------------------------------------------------
  function withOffer(db, a) {
    var o = findOffer(db, a.offerId);
    return Object.assign({}, a, { offer: o ? decorate(db, o) : null });
  }
  function getApplicants(offerId) {
    var db = ensureDb();
    var o = findOffer(db, offerId);
    var id = o ? o.offerId : offerId;
    var list = db.applications.filter(function (a) { return a.offerId === id; });
    list.sort(function (a, b) { return new Date(b.appliedAt) - new Date(a.appliedAt); });
    return delay(list.map(function (a) { return withOffer(db, a); }));
  }
  function getApplicationsByUser(influencerUid) {
    var db = ensureDb();
    var list = db.applications.filter(function (a) { return a.influencerUid === influencerUid; }).map(function (a) { return withOffer(db, a); });
    list.sort(function (a, b) { return new Date(b.appliedAt) - new Date(a.appliedAt); });
    return delay(list);
  }
  function getApplication(offerId, influencerUid) {
    var db = ensureDb();
    var o = findOffer(db, offerId);
    if (!o) return delay(null);
    var a = db.applications.find(function (x) { return x.offerId === o.offerId && x.influencerUid === influencerUid && x.status !== "cancelled"; });
    return delay(a ? withOffer(db, a) : null);
  }

  function createApplication(data) {
    var db = ensureDb();
    var offer = findOffer(db, data.offerId);
    if (!offer) return fail("NOT_FOUND", "Offer not found");
    var existing = db.applications.find(function (a) {
      return a.offerId === offer.offerId && a.influencerUid === data.influencerUid && a.status !== "cancelled";
    });
    if (existing) return fail("DUPLICATE", "Already applied");
    if (offer.status !== "published") return fail("CLOSED", "Offer is not accepting applications");
    if (isExpired(offer)) return fail("EXPIRED", "Application deadline has passed");
    if (seatsLeft(offer) <= 0) return fail("FULL", "No seats left");
    var application = Object.assign({
      applicationId: uid("app"), status: "pending", appliedAt: now(),
      proofUrl: "", proofNote: "", proofStatus: "not_submitted", rating: null, review: ""
    }, data, { offerId: offer.offerId });
    db.applications.unshift(application);
    save(db);
    var name = data.influencerName || "صانع محتوى";
    pushNotification(db, {
      uid: offer.businessUid, type: "applicant",
      title: "متقدم جديد", titleEn: "New applicant",
      body: name + " تقدم لتجربة " + offer.title + ".", bodyEn: name + " applied to " + (offer.titleEn || offer.title) + "."
    });
    pushNotification(db, {
      uid: data.influencerUid, type: "application",
      title: "تم استلام طلبك", titleEn: "Application received",
      body: "تم إرسال طلبك لتجربة " + offer.title + " وهو الآن قيد المراجعة.",
      bodyEn: "Your application to " + (offer.titleEn || offer.title) + " was sent and is now under review."
    });
    save(db);
    return delay(withOffer(db, application));
  }

  var STATUS_NOTES = {
    accepted: ["تم قبول طلبك", "Your application was accepted"],
    rejected: ["لم يتم قبول طلبك", "Your application was not accepted"],
    negotiating: ["هناك تفاوض على طلبك", "The business wants to discuss your application"],
    completed: ["تم اعتماد تسليمك", "Your delivery was approved"],
    in_review: ["تم إرسال التسليم للمراجعة", "Delivery sent for review"],
    cancelled: ["تم إلغاء الحجز", "Booking cancelled"],
    confirmed: ["تم تأكيد موعدك", "Your booking is confirmed"],
    in_progress: ["التعاون قيد التنفيذ", "Collaboration in progress"]
  };

  function updateApplicationStatus(applicationId, status, extra) {
    var db = ensureDb();
    var a = db.applications.find(function (x) { return x.applicationId === applicationId; });
    if (!a) return delay(null);
    var offer = findOffer(db, a.offerId);
    var wasOccupying = OCCUPYING.indexOf(a.status) > -1;
    var willOccupy = OCCUPYING.indexOf(status) > -1;
    if (offer && !wasOccupying && willOccupy && seatsLeft(offer) <= 0) return fail("FULL", "No seats left");
    Object.assign(a, { status: status, respondedAt: now() }, extra || {});
    if (willOccupy && !a.bookingRef) { a.bookingRef = makeBookingRef(); a.bookingRefIsDemo = true; }
    if (offer) {
      if (!wasOccupying && willOccupy) offer.seatsFilled = (offer.seatsFilled || 0) + 1;
      if (wasOccupying && !willOccupy) offer.seatsFilled = Math.max((offer.seatsFilled || 0) - 1, 0);
    }
    var note = STATUS_NOTES[status] || ["تحديث على طلبك", "Update on your application"];
    var title = offer ? offer.title : "";
    var titleEn = offer ? (offer.titleEn || offer.title) : "";
    if (status === "cancelled" && a.cancelledBy === "creator" && offer) {
      pushNotification(db, { uid: offer.businessUid, type: "status", title: "ألغى صانع المحتوى الحجز", titleEn: "Creator cancelled the booking",
        body: (a.influencerName || "") + " — " + title, bodyEn: (a.influencerName || "") + " — " + titleEn });
    } else {
      pushNotification(db, { uid: a.influencerUid, type: "status", title: note[0], titleEn: note[1], body: title, bodyEn: titleEn });
    }
    save(db);
    return delay(withOffer(db, a));
  }

  function cancelApplication(applicationId, reason, by) {
    return updateApplicationStatus(applicationId, "cancelled", { cancelReason: reason || "", cancelledAt: now(), cancelledBy: by || "creator" });
  }
  function submitProof(applicationId, proofUrl, proofNote) {
    return updateApplicationStatus(applicationId, "in_review", { proofUrl: proofUrl, proofNote: proofNote || "", proofStatus: "submitted" });
  }
  function submitRating(applicationId, rating, review) {
    var db = ensureDb();
    var a = db.applications.find(function (x) { return x.applicationId === applicationId; });
    if (!a) return delay(null);
    Object.assign(a, { rating: rating, review: review || "", status: "completed", completedAt: a.completedAt || now() });
    save(db);
    return delay(a);
  }

  // ---------------------------------------------------------------
  // Users
  // ---------------------------------------------------------------
  function getUserProfile(userUid) {
    var db = ensureDb();
    return delay(db.users.find(function (u) { return u.uid === userUid; }) || null);
  }
  function updateUserProfile(userUid, patch) {
    var db = ensureDb();
    var u = db.users.find(function (x) { return x.uid === userUid; });
    if (!u) db.users.push(Object.assign({ uid: userUid, verificationStatus: "unverified", createdAt: now() }, patch));
    else Object.assign(u, patch);
    save(db);
    return delay(true);
  }

  // ---------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------
  function pushNotification(db, data) {
    if (!data.uid) return null;
    var n = Object.assign({ notificationId: uid("ntf"), read: false, createdAt: now() }, data);
    db.notifications.unshift(n);
    return n;
  }
  function getNotifications(userUid) {
    var db = ensureDb();
    var list = db.notifications.filter(function (n) { return n.uid === userUid; });
    list.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    return delay(list);
  }
  function createNotification(data) {
    var db = ensureDb();
    var n = pushNotification(db, data);
    save(db);
    return delay(n);
  }
  function markNotificationRead(notificationId) {
    var db = ensureDb();
    var n = db.notifications.find(function (x) { return x.notificationId === notificationId; });
    if (!n) return delay(false);
    n.read = true;
    save(db);
    return delay(true);
  }

  // ---------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------
  function getBusinessStats(businessUid) {
    var db = ensureDb();
    var offers = db.offers.filter(function (o) { return o.businessUid === businessUid; });
    var ids = offers.map(function (o) { return o.offerId; });
    var apps = db.applications.filter(function (a) { return ids.indexOf(a.offerId) > -1; });
    var rated = apps.filter(function (a) { return typeof a.rating === "number"; });
    return delay({
      totalOffers: offers.length,
      activeOffers: offers.filter(function (o) { return o.status === "published" && !isExpired(o); }).length,
      totalApplicants: apps.length,
      pending: apps.filter(function (a) { return a.status === "pending" || a.status === "negotiating"; }).length,
      accepted: apps.filter(function (a) { return OCCUPYING.indexOf(a.status) > -1; }).length,
      completed: apps.filter(function (a) { return a.status === "completed"; }).length,
      avgRating: rated.length ? Math.round(rated.reduce(function (s, a) { return s + a.rating; }, 0) / rated.length * 10) / 10 : 0
    });
  }
  function getPlatformStats() {
    var db = ensureDb();
    return delay({ totalOffers: db.offers.length, totalUsers: db.users.length, totalApplications: db.applications.length, openDisputes: 0 });
  }
  function resetDb() {
    cache = null;
    var db = seed();
    refreshDemo(db);
    save(db);
    return delay(true);
  }

  // ---------------------------------------------------------------
  // Favorites (mada_saved_offers) — synchronous, local-only
  // ---------------------------------------------------------------
  var favorites = (function () {
    function read() {
      var list = [];
      try { list = JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); } catch (e) { list = []; }
      return Array.isArray(list) ? list : [];
    }
    function write(list) {
      try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); } catch (e) {}
      try { document.dispatchEvent(new CustomEvent("mada-favorites-change", { detail: { list: list.slice() } })); } catch (e) {}
    }
    function canonical(id) {
      var o = findOffer(ensureDb(), id);
      return o ? o.offerId : null;
    }
    // One-time migration from the older "saved" key.
    (function migrateLegacy() {
      try {
        if (localStorage.getItem(FAV_KEY) != null) return;
        var legacy = JSON.parse(localStorage.getItem("saved") || "[]");
        var out = [];
        (Array.isArray(legacy) ? legacy : []).forEach(function (id) { var c = canonical(id); if (c && out.indexOf(c) < 0) out.push(c); });
        localStorage.setItem(FAV_KEY, JSON.stringify(out));
      } catch (e) {}
    })();
    return {
      list: function () { return read().filter(function (id) { return !!canonical(id); }); },
      has: function (id) { var c = canonical(id); return !!c && read().indexOf(c) > -1; },
      toggle: function (id) {
        var c = canonical(id); if (!c) return false;
        var list = read(), i = list.indexOf(c);
        if (i > -1) list.splice(i, 1); else list.push(c);
        write(list);
        return i === -1;
      },
      remove: function (id) { var c = canonical(id); write(read().filter(function (x) { return x !== c; })); }
    };
  })();

  // ---------------------------------------------------------------
  // URLs
  // ---------------------------------------------------------------
  function offerUrl(o, audience) {
    var page = audience === "creator" ? "influencer-offer.html" : "offer-guest.html";
    return page + "?id=" + encodeURIComponent(o && o.num != null ? o.num : (o && o.offerId) || "");
  }

  global.MadaDB = {
    getOffers: getOffers, getOffer: getOffer, createOffer: createOffer, updateOffer: updateOffer, deleteOffer: deleteOffer,
    getApplicants: getApplicants, getApplicationsByUser: getApplicationsByUser, getApplication: getApplication,
    createApplication: createApplication, updateApplicationStatus: updateApplicationStatus, cancelApplication: cancelApplication,
    submitProof: submitProof, submitRating: submitRating,
    getUserProfile: getUserProfile, updateUserProfile: updateUserProfile, currentUid: currentUid, setCurrentUid: setCurrentUid,
    getNotifications: getNotifications, createNotification: createNotification, markNotificationRead: markNotificationRead,
    getBusinessStats: getBusinessStats, getPlatformStats: getPlatformStats,
    resetDb: resetDb,
    favorites: favorites,
    util: {
      lang: lang, pick: pick, escapeHtml: escapeHtml, safeUrl: safeUrl,
      CATEGORIES: CATEGORIES, CITIES: CITIES, STATUSES: STATUSES, OCCUPYING: OCCUPYING,
      normalizeCategory: normalizeCategory, categoryLabel: categoryLabel, placeLabel: placeLabel,
      formatDate: formatDate, formatTime: formatTime, formatFollowers: formatFollowers, parseFollowers: parseFollowers,
      isExpired: isExpired, isOpen: isOpen, seatsLeft: seatsLeft, deadlineOf: deadlineOf, offerImage: offerImage,
      statusInfo: statusInfo, offerStatusInfo: offerStatusInfo, verificationInfo: verificationInfo,
      offerUrl: offerUrl, todayIso: todayIso
    }
  };
})(window);
