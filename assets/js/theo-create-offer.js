/**
 * The O — create / edit offer — assets/js/theo-create-offer.js
 * ------------------------------------------------------------
 * Notes:
 *   • "✨ صياغة ذكية" fills text from predefined, category-based templates
 *     (no AI service is called).
 *   • Drafts auto-save to localStorage key `mada_draft_offer` and are cleared
 *     after a successful publish.
 *   • Publishing writes to Supabase through MadaDB (offer images go to the public offer-images bucket).
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var U = MadaDB.util;
  var params = new URLSearchParams(location.search);
  var editId = params.get("edit");
  var editing = null;
  var published = false;

  var DRAFT_KEY = "mada_draft_offer";
  var FIELDS = ["offerTitle", "offerCategory", "offerGovernorate", "offerCity", "offerArea", "offerCompType", "offerBudget",
    "offerLocationNote", "offerDate", "offerTime", "offerDeadline", "offerDescription", "offerRules", "offerDeliverables", "offerSeats", "offerMinFollowers"];

  // ---- quick templates ----
  var TEMPLATES = {
    dinner: { title: "عشاء لشخصين", description: "عشاء تجريبي كامل يشمل الأطباق الرئيسية والحلا، مناسب لمحتوى فيديو وصور دافئة.", category: "restaurants", deliverables: "2 ستوري\nريل واحد\nريفيو مختصر", rules: "الحضور في الموعد المحدد\nذكر اسم الحساب في المحتوى", seats: 4, comp: "barter" },
    coffee: { title: "تجربة قهوة صباحية", description: "زيارة صباحية لتجربة قائمة المشروبات الجديدة وتصويرها بأسلوب هادئ.", category: "cafes", deliverables: "ريل واحد\n3 صور", rules: "التصوير خلال ساعات الصباح\nالوسم الرسمي للحساب", seats: 5, comp: "barter" },
    stay: { title: "إقامة ليلة وجولة تصوير", description: "إقامة ليلة كاملة مقابل حزمة محتوى متكاملة عن المكان ومرافقه.", category: "hotels", deliverables: "فيديو جولة\n4 ستوري\nمنشور واحد", rules: "حجز مسبق مطلوب\nالتسليم خلال أسبوع من المغادرة", seats: 2, comp: "barter" }
  };

  // ---- smart drafting (predefined templates per category) ----
  var SMART_RULES = "الحضور بالموعد المحدد مسبقاً\nمنشن وتاغ لحساب المنشأة الرسمي\nالالتزام بجودة تصوير احترافية";
  var SMART_DELIVERABLES = "3 ستوريات إنستغرام توثق التجربة كاملة\nفيديو ريلز قصير (Reel)\nتقييم التجربة على خرائط جوجل";
  var SMART_DESCRIPTIONS = {
    restaurants: "دعوة عشاء وتجربة ضيافة راقية لشخصين لتذوق أطباقنا الخاصة ومشاركتها مع متابعيك بأجواء مميزة.",
    cafes: "دعوة لتجربة قهوة مختصة وأجواء هادئة، لتوثيقها ومشاركتها مع متابعيك بطريقة أنيقة.",
    hotels: "دعوة لإقامة مميزة واستكشاف مرافقنا، لتوثيق التجربة كاملة ومشاركتها مع متابعيك.",
    fitness: "دعوة لتجربة تدريب مميزة في نادينا، لتوثيقها ومشاركتها مع متابعيك بحماس صادق.",
    events: "دعوة لحضور فعاليتنا وتغطيتها بأسلوبك الخاص لمشاركتها مع متابعيك.",
    adventures: "دعوة لتجربة فريدة تستحق التوثيق والمشاركة مع متابعيك."
  };

  function glow(f) { f.classList.remove("mada-field-glow"); void f.offsetWidth; f.classList.add("mada-field-glow"); }

  function collect() {
    var d = {};
    FIELDS.forEach(function (id) { var f = $(id); if (f) d[id] = f.value; });
    return d;
  }
  function saveDraft(silent) {
    if (editing || published) return; // edits are saved explicitly; nothing after publishing
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(collect())); } catch (e) {}
    if (!silent) MadaUI.toast("تم حفظ المسودة على هذا الجهاز", "success");
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); localStorage.removeItem("mada_offer_idem"); } catch (e) {} }
  // Idempotency key for creating this offer: a retry (double click / reconnect) reuses the same id, so it can never duplicate.
  function idemId() { var v = null; try { v = localStorage.getItem("mada_offer_idem"); } catch (e) {} if (!v) { v = MadaDB.newId(); try { localStorage.setItem("mada_offer_idem", v); } catch (e) {} } return v; }
  var timer;
  function scheduleSave() { clearTimeout(timer); timer = setTimeout(function () { saveDraft(true); }, 500); }

  function restoreDraft() {
    var raw; try { raw = localStorage.getItem(DRAFT_KEY); } catch (e) {}
    if (!raw) return false;
    try {
      var data = JSON.parse(raw);
      if (!Object.keys(data).some(function (k) { return String(data[k] || "").trim() && k !== "offerSeats" && k !== "offerBudget" && k !== "offerCompType" && k !== "offerCategory" && k !== "offerGovernorate" && k !== "offerCity"; })) return false;
      FIELDS.forEach(function (id) { var f = $(id); if (f && data[id] != null) f.value = data[id]; });
      if (data.offerCategory && !U.CATEGORIES[data.offerCategory]) $("offerCategory").value = U.normalizeCategory(data.offerCategory);
      MadaUI.toast("تم استرجاع مسودة العرض غير المكتملة", "info");
      return true;
    } catch (e) { return false; }
  }

  function fillFromOffer(o) {
    $("offerTitle").value = o.title || "";
    $("offerCategory").value = U.normalizeCategory(o.category);
    if (o.governorate) $("offerGovernorate").value = o.governorate;
    if (o.city) $("offerCity").value = o.city;
    $("offerArea").value = o.area || "";
    $("offerCompType").value = o.compensationType || "barter";
    $("offerBudget").value = o.budget || 0;
    $("offerLocationNote").value = o.locationNote || "";
    $("offerDate").value = o.eventDate || "";
    $("offerTime").value = o.eventTime || "";
    $("offerDeadline").value = o.deadline || "";
    $("offerDescription").value = o.description || "";
    $("offerRules").value = (o.rulesList || []).join("\n");
    $("offerDeliverables").value = (o.deliverables || []).join("\n");
    $("offerSeats").value = o.seatsTotal || 1;
    $("offerMinFollowers").value = o.minFollowers ? "+" + U.formatFollowers(o.minFollowers) : "";
  }

  function updatePreview() {
    var title = $("offerTitle").value.trim(), desc = $("offerDescription").value.trim();
    var cat = $("offerCategory").value, gov = $("offerGovernorate").value, city = $("offerCity").value;
    var seats = parseInt($("offerSeats").value, 10) || 0;
    $("previewTitle").textContent = title || "عنوان التجربة";
    $("previewDescription").textContent = desc || "اكتب وصف التجربة وسيظهر هنا مباشرة.";
    $("previewCategory").textContent = U.categoryLabel(cat);
    $("previewLocation").textContent = "📍 " + ([city, gov].filter(function (x, i, arr) { return x && arr.indexOf(x) === i; }).join("، ") || "عُمان");
    $("previewSeats").textContent = "◉ " + seats + " مقاعد";
    var img = $("previewImage");
    if (img) img.className = "theo-preview-image " + U.CATEGORIES[U.normalizeCategory(cat)].photo;
  }

  function setFieldError(id, msg) {
    var f = $(id); if (!f) return;
    var wrap = f.closest(".field"); if (!wrap) return;
    wrap.classList.toggle("has-error", !!msg);
    var e = wrap.querySelector(".theo-field-error");
    if (!e) { e = document.createElement("span"); e.className = "theo-field-error"; f.insertAdjacentElement("afterend", e); }
    e.hidden = !msg; e.textContent = msg || "";
  }

  function validate() {
    var errors = [];
    function req(id, cond, msg) { setFieldError(id, cond ? "" : msg); if (!cond) errors.push(id); }
    var today = U.todayIso();
    var date = $("offerDate").value, deadline = $("offerDeadline").value;
    var seats = parseInt($("offerSeats").value, 10);
    var mf = $("offerMinFollowers").value.trim();
    req("offerTitle", $("offerTitle").value.trim().length >= 5, "اكتب عنوانًا واضحًا (5 أحرف على الأقل).");
    req("offerDescription", $("offerDescription").value.trim().length >= 20, "اكتب وصفًا للتجربة (20 حرفًا على الأقل).");
    req("offerDate", !!date && date >= today, date ? "تاريخ التجربة يجب ألا يكون في الماضي." : "حدد تاريخ التجربة.");
    req("offerDeadline", !deadline || (deadline >= today && (!date || deadline <= date)), "آخر موعد للتقديم يجب أن يكون بين اليوم وتاريخ التجربة.");
    req("offerSeats", seats >= 1 && seats <= 100, "عدد المقاعد بين 1 و 100.");
    req("offerMinFollowers", !mf || U.parseFollowers(mf) > 0, "اكتب رقمًا مثل 5000 أو +5K.");
    req("offerDeliverables", !!$("offerDeliverables").value.trim(), "أضف عنصرًا واحدًا على الأقل من التسليمات.");
    if (errors.length) {
      var first = $(errors[0]); if (first) { first.focus(); first.scrollIntoView({ behavior: "smooth", block: "center" }); }
      MadaUI.toast("راجع الحقول المحددة قبل النشر", "warning");
    }
    return !errors.length;
  }

  function lines(id) { return $(id).value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean); }

  document.addEventListener("DOMContentLoaded", function () {
    // Templates
    $("quickTemplatesPanel").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-template]"); if (!btn) return;
      var t = TEMPLATES[btn.getAttribute("data-template")]; if (!t) return;
      function applyT() {
        $("offerTitle").value = t.title; $("offerDescription").value = t.description; $("offerCategory").value = t.category;
        $("offerDeliverables").value = t.deliverables; $("offerRules").value = t.rules; $("offerSeats").value = t.seats; $("offerCompType").value = t.comp;
        updatePreview(); saveDraft(true);
        MadaUI.toast("تم تعبئة النموذج — عدّل أي تفاصيل ثم انشر", "success");
        $("offerForm").scrollIntoView({ behavior: "smooth", block: "start" });
      }
      if ($("offerTitle").value.trim() || $("offerDescription").value.trim()) {
        MadaUI.confirm({ title: "استبدال المحتوى الحالي؟", body: "سيتم استبدال العنوان والوصف والتسليمات الحالية بمحتوى النموذج.", confirmLabel: "استبدال" }).then(function (ok) { if (ok) applyT(); });
      } else applyT();
    });

    // Smart drafting
    var smartBtn = $("smartDraftBtn");
    function runSmartDraft() {
      if (smartBtn.disabled) return;
      smartBtn.disabled = true; smartBtn.classList.add("loading");
      var cat = U.normalizeCategory($("offerCategory").value);
      setTimeout(function () {
        var desc = $("offerDescription");
        desc.value = SMART_DESCRIPTIONS[cat] || SMART_DESCRIPTIONS.restaurants; glow(desc);
        if (!$("offerRules").value.trim()) { $("offerRules").value = SMART_RULES; glow($("offerRules")); }
        if (!$("offerDeliverables").value.trim()) { $("offerDeliverables").value = SMART_DELIVERABLES; glow($("offerDeliverables")); }
        if (!(parseInt($("offerSeats").value, 10) > 0)) $("offerSeats").value = "4";
        if (!$("offerMinFollowers").value.trim()) $("offerMinFollowers").value = "+5K";
        smartBtn.disabled = false; smartBtn.classList.remove("loading");
        var badge = $("smartDraftBadge"); badge.classList.remove("hidden"); badge.classList.add("show");
        setTimeout(function () { badge.classList.remove("show"); }, 2600);
        updatePreview(); saveDraft(true);
      }, 700);
    }
    smartBtn.addEventListener("click", function () {
      if ($("offerDescription").value.trim()) {
        MadaUI.confirm({ title: "استبدال الوصف الحالي؟", body: "لديك وصف مكتوب بالفعل. هل تريد استبداله بصياغة مقترحة؟ (القواعد والتسليمات لن تُستبدل إن كانت مكتوبة)", confirmLabel: "استبدال" })
          .then(function (ok) { if (ok) runSmartDraft(); });
      } else runSmartDraft();
    });

    FIELDS.forEach(function (id) {
      var f = $(id); if (!f) return;
      f.addEventListener("input", function () { scheduleSave(); updatePreview(); setFieldError(id, ""); });
      f.addEventListener("change", function () { scheduleSave(); updatePreview(); });
    });
    $("saveDraftBtn").addEventListener("click", function () {
      if (editing) { save(true); return; }
      saveDraft(false);
    });

    MadaUI.previewImage($("offerImageInput"), $("offerUploadBox"));
    $("offerImageInput").addEventListener("change", function () { $("offerUploadHint").textContent = ""; });

    // Business defaults (category + governorate) from the registered profile.
    var bizUid = MadaSession.currentBusinessUid();
    var profileP = MadaDB.getUserProfile(bizUid);

    if (editId) {
      MadaDB.getOffer(editId).then(function (o) {
        if (!o || o.businessUid !== bizUid) {
          MadaUI.toast("لا يمكن تعديل هذا العرض من هذا الحساب", "error");
          setTimeout(function () { location.href = "business-my-offers.html"; }, 900);
          return;
        }
        editing = o;
        fillFromOffer(o);
        var header = document.querySelector(".dashtop strong"); if (header) header.textContent = "تعديل العرض";
        $("publishOfferBtn").textContent = "حفظ التعديلات";
        $("saveDraftBtn").textContent = "حفظ كمسودة";
        $("quickTemplatesPanel").classList.add("hidden");
        updatePreview();
      });
    } else {
      var restored = restoreDraft();
      profileP.then(function (p) {
        if (!restored && p) {
          if (p.category) $("offerCategory").value = U.normalizeCategory(p.category);
          if (p.governorate) $("offerGovernorate").value = p.governorate;
        }
        updatePreview();
        if (params.get("from") === "onboarding") {
          var banner = document.createElement("div");
          banner.className = "panel";
          banner.style.cssText = "max-width:900px;margin:0 auto 14px;border-color:#C9E7DF;background:var(--brand-tint)";
          banner.innerHTML = '<strong>هذا أول عرض لك 🎉</strong><p class="muted" style="margin:6px 0 0;font-size:12px">جهّزنا لك صياغة أولية تلقائيًا بالأسفل — عدّل عليها بحرية أو اختر نموذجًا جاهزًا.</p>';
          $("quickTemplatesPanel").insertAdjacentElement("beforebegin", banner);
          if (!$("offerDescription").value.trim()) setTimeout(runSmartDraft, 400);
        }
      });
    }
    updatePreview();

    function save(asDraft) {
      if (!asDraft && !validate()) return;
      if (asDraft && !$("offerTitle").value.trim()) { setFieldError("offerTitle", "اكتب عنوانًا لحفظ المسودة."); $("offerTitle").focus(); return; }
      profileP.then(function (profile) {
        var cat = U.normalizeCategory($("offerCategory").value);
        var data = {
          businessUid: bizUid,
          businessName: (profile && profile.name) || MadaSession.get().name || "نشاط تجريبي",
          businessNameEn: (profile && profile.nameEn) || "",
          title: $("offerTitle").value.trim(),
          description: $("offerDescription").value.trim(),
          category: cat,
          governorate: $("offerGovernorate").value,
          city: $("offerCity").value,
          area: $("offerArea").value.trim(),
          locationNote: $("offerLocationNote").value.trim(),
          eventDate: $("offerDate").value,
          eventTime: $("offerTime").value,
          deadline: $("offerDeadline").value || $("offerDate").value,
          compensationType: $("offerCompType").value,
          budget: parseFloat($("offerBudget").value) || 0,
          deliverables: lines("offerDeliverables"),
          rulesList: lines("offerRules"),
          seatsTotal: parseInt($("offerSeats").value, 10) || 1,
          minFollowers: U.parseFollowers($("offerMinFollowers").value),
          platformsRequired: ["Instagram"],
          imageClass: U.CATEGORIES[cat].photo
        };
        if (asDraft) data.status = "draft";
        var file = $("offerImageInput") && $("offerImageInput").files && $("offerImageInput").files[0];
        var imageP = file ? MadaDB.storage.uploadOfferImage(file).then(function (url) { data.image = url; }) : Promise.resolve();
        var op;
        if (editing) {
          if (!asDraft && editing.status !== "draft") delete data.status;
          if (!asDraft && editing.status === "draft") data.status = "published";
          // English copies of demo text no longer match an edited Arabic text.
          ["title", "description", "deliverables", "rulesList"].forEach(function (k) {
            if (JSON.stringify(data[k]) !== JSON.stringify(editing[k])) data[k + "En"] = Array.isArray(data[k]) ? [] : "";
          });
          op = imageP.then(function () { return MadaDB.updateOffer(editing.offerId, data); });
        } else {
          data.id = idemId();
          op = imageP.then(function () { return MadaDB.createOffer(data); });
        }
        op.then(function () {
          published = true; clearTimeout(timer);
          if (!editing) clearDraft();
          MadaUI.toast(asDraft ? "تم حفظ المسودة" : (editing ? "تم حفظ التعديلات" : "تم نشر العرض بنجاح"), "success");
          var fromOnboarding = params.get("from") === "onboarding";
          setTimeout(function () { location.href = (!editing && !asDraft && fromOnboarding) ? "business-dashboard.html?first_offer=1" : "business-my-offers.html"; }, 800);
        }).catch(function (err) {
          // OFFLINE_QUEUED: kept on the device and will be sent automatically — shown as info, never as "saved".
          MadaUI.toast(MadaAuthApi.errorMessage(err), err && err.code === "OFFLINE_QUEUED" ? "info" : "error");
        });
      });
    }
    $("publishOfferBtn").addEventListener("click", function () { save(false); });
  });
})();
