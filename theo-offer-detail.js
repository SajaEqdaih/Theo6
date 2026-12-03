/**
 * The O — routed offer details — assets/js/theo-offer-detail.js
 * Used by offer-guest.html?id=N (public) and influencer-offer.html?id=N (creator).
 * Accepts either the public number (?id=1) or the internal offerId (?id=off_1001).
 *
 * FRONT-END ONLY: applications are stored in localStorage via MadaDB.
 */
(function () {
  "use strict";
  var PAGE = (location.pathname.split("/").pop() || "").toLowerCase();
  var IS_CREATOR_PAGE = PAGE === "influencer-offer.html";

  function $(id) { return document.getElementById(id); }
  function L(ar, en) { return MadaDB.util.lang() === "en" ? en : ar; }
  function esc(s) { return MadaDB.util.escapeHtml(s); }
  function fill(id, text) { var el = $(id); if (el) { el.textContent = text || "—"; el.setAttribute("data-i18n-skip", ""); } }

  var offerId = new URLSearchParams(location.search).get("id");
  var state = { offer: null, application: null };

  function notFound() {
    var page = $("offerPage");
    page.removeAttribute("aria-busy");
    $("offerContent").innerHTML = '<div class="panel theo-state-page">' + MadaUI.emptyState({
      art: "notfound",
      title: "لم نعثر على هذه الفرصة",
      text: "ربما تم حذف الفرصة أو أن الرابط غير صحيح. تصفّح الفرص المتاحة حاليًا.",
      actionsHtml: '<a class="btn violet" href="index.html#discover">تصفح الفرص</a>'
    }) + "</div>";
    document.title = L("الفرصة غير موجودة | The O", "Opportunity not found | The O");
  }

  function availability(o) {
    var u = MadaDB.util;
    if (o.status === "paused") return { open: false, key: "paused", label: L("التقديم متوقف مؤقتًا", "Applications are paused") };
    if (o.status !== "published") return { open: false, key: "closed", label: L("هذه الفرصة مغلقة", "This opportunity is closed") };
    if (u.isExpired(o)) return { open: false, key: "expired", label: L("انتهى التقديم على هذه الفرصة", "Applications for this opportunity have closed") };
    if (u.seatsLeft(o) <= 0) return { open: false, key: "full", label: L("اكتملت المقاعد", "All spots are taken") };
    return { open: true, key: "open", label: L("فرصة متاحة", "Open opportunity") };
  }

  function render() {
    var o = state.offer, u = MadaDB.util;
    if (!o) return;
    var title = u.pick(o, "title"), biz = u.pick(o, "businessName");
    var city = u.placeLabel(o.city), area = u.pick(o, "area");
    var loc = [area, city].filter(Boolean).join(" · ");
    var av = availability(o);

    document.title = title + " | The O";
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute("content", u.pick(o, "description"));

    var visual = $("offerVisual");
    visual.style.backgroundImage = TheOOffers.heroBackground(o);
    visual.style.backgroundSize = "cover";
    visual.style.backgroundPosition = "center";
    visual.setAttribute("aria-label", title);

    fill("offerCategory", u.categoryLabel(o.category));
    fill("offerCategorySide", u.categoryLabel(o.category));
    fill("offerTitle", title);
    var bizEl = $("offerBiz");
    bizEl.setAttribute("data-i18n-skip", "");
    bizEl.innerHTML = esc(biz) + (o.businessVerified ? ' <span class="theo-verified" title="' + L("نشاط موثّق", "Verified business") + '">✓</span>' : "") + (loc ? " · " + esc(loc) : "");
    fill("offerLocation", loc);
    fill("offerDate", u.formatDate(o.eventDate) || L("يحدد لاحقًا", "To be confirmed"));
    fill("offerTime", u.formatTime(o.eventTime) || L("يحدد لاحقًا", "To be confirmed"));
    fill("offerDeadline", u.formatDate(u.deadlineOf(o)) || L("مفتوح", "Open"));
    fill("offerSeats", L(u.seatsLeft(o) + " من " + (o.seatsTotal || 0), u.seatsLeft(o) + " of " + (o.seatsTotal || 0)));
    fill("offerFollowers", o.minFollowers ? "+" + u.formatFollowers(o.minFollowers) : L("بدون حد أدنى", "No minimum"));
    fill("offerIncludes", u.pick(o, "includes"));
    fill("offerDescription", u.pick(o, "description"));
    var kicker = $("offerKicker"); if (kicker) fill("offerKicker", av.label);
    var stateBadge = $("offerStateBadge");
    if (stateBadge) { fill("offerStateBadge", av.open ? L("متاح", "Open") : av.label); stateBadge.className = "badge " + (av.open ? "green" : "gray"); }

    var stack = $("offerLocationStack");
    if (stack) {
      stack.setAttribute("data-i18n-skip", "");
      stack.innerHTML = [area, city].filter(Boolean).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") || "<span>" + esc(L("عُمان", "Oman")) + "</span>";
    }

    var deliv = u.pick(o, "deliverables") || [];
    $("offerDeliverables").innerHTML = deliv.length ? deliv.map(function (d, i) {
      return '<div class="deliverable-v2"><b>' + (i < 9 ? "0" : "") + (i + 1) + "</b><div><strong>" + esc(d) + "</strong></div></div>";
    }).join("") : '<p class="muted">' + L("سيتم الاتفاق على التسليمات مع صاحب النشاط.", "Deliverables will be agreed with the business.") + "</p>";
    var rules = u.pick(o, "rulesList") || [];
    $("offerRules").innerHTML = rules.length ? rules.map(function (r, i) {
      return '<div class="rule-item"><span class="rule-number">' + (i < 9 ? "0" : "") + (i + 1) + "</span><div><strong>" + esc(r) + "</strong></div></div>";
    }).join("") : '<p class="muted">' + L("لا توجد قواعد إضافية.", "No additional rules.") + "</p>";

    var saveBtn = $("offerSaveBtn");
    if (saveBtn) { saveBtn.setAttribute("data-save", o.num); if (window.MadaPaintSaves) MadaPaintSaves(saveBtn.parentNode); }

    if (IS_CREATOR_PAGE) renderCreatorCta(av); else renderGuestCta(av);
    $("offerPage").removeAttribute("aria-busy");
  }

  // ---------------- Public page CTA ----------------
  function renderGuestCta(av) {
    var o = state.offer, btn = $("offerApplyBtn"), copy = $("offerCtaCopy");
    var creatorUrl = MadaDB.util.offerUrl(o, "creator");
    var role = MadaSession.get().role;
    btn.removeAttribute("aria-disabled");
    btn.classList.remove("light"); btn.classList.add("violet");
    if (!av.open) {
      btn.textContent = av.label;
      btn.setAttribute("aria-disabled", "true");
      btn.classList.add("light"); btn.classList.remove("violet");
      btn.setAttribute("href", "index.html#discover");
      return;
    }
    if (role === "influencer") {
      btn.setAttribute("href", creatorUrl);
      btn.textContent = L("تقديم طلب", "Apply");
      if (copy) { copy.textContent = L("أنت مسجّل كصانع محتوى — يمكنك التقديم مباشرة.", "You're signed in as a creator — you can apply right away."); copy.setAttribute("data-i18n-skip", ""); }
    } else {
      // Guests register (or sign in) and come back to this exact offer.
      btn.setAttribute("href", MadaAuth.registerUrl(creatorUrl));
      btn.textContent = L("تقديم طلب", "Apply");
    }
    btn.setAttribute("data-i18n-skip", "");
  }

  // ---------------- Creator page CTA + application flow ----------------
  function renderCreatorCta(av) {
    var btn = $("applyBtn"), box = $("applicationState");
    box.setAttribute("data-i18n-skip", "");
    btn.setAttribute("data-i18n-skip", "");
    var a = state.application, u = MadaDB.util;
    box.innerHTML = "";
    if (a) {
      var st = u.statusInfo(a.status);
      btn.disabled = true;
      btn.className = "btn light full";
      btn.textContent = L("تم إرسال طلبك", "Application sent");
      var html = '<p style="margin:10px 0 6px"><span class="badge ' + st.color + '">' + esc(st.label) + "</span></p>";
      if (a.bookingRef && u.OCCUPYING.indexOf(a.status) > -1) {
        html += '<p class="theo-booking-ref">' + L("رقم الحجز", "Booking reference") + ': <code>' + esc(a.bookingRef) + '</code> <button type="button" class="btn light theo-copy-btn" data-copy="' + esc(a.bookingRef) + '">' + L("نسخ", "Copy") + "</button></p>" +
          '<p class="theo-demo-note">' + L("رقم تجريبي — سيصدر الرقم الفعلي من النظام لاحقًا.", "Demo reference — real references will be issued by the backend.") + "</p>";
      }
      html += '<a class="btn light full" style="margin-top:8px" href="influencer-my-offers.html">' + L("متابعة حالة الطلب", "Track application") + "</a>";
      box.innerHTML = html;
      return;
    }
    btn.disabled = !av.open;
    btn.className = "btn full " + (av.open ? "violet" : "light");
    btn.textContent = av.open ? L("تقديم الطلب", "Apply now") : av.label;
  }

  function openApplyForm() {
    var o = state.offer, u = MadaDB.util;
    var uid = MadaSession.currentCreatorUid();
    MadaDB.getUserProfile(uid).then(function (profile) {
      profile = profile || {};
      var hasProfile = !!(profile.instagram || profile.tiktok || profile.followers);
      var dialog = MadaUI.openDialog({
        title: L("التقديم على الفرصة", "Apply to this opportunity"),
        render: function (body) {
          body.setAttribute("data-i18n-skip", "");
          body.innerHTML =
            '<form class="theo-apply-form" novalidate>' +
            (hasProfile ? '<p class="theo-prefill-note">' + L("عبّأنا بياناتك من ملفك — عدّلها عند الحاجة.", "We pre-filled details from your profile — edit if needed.") + "</p>" : "") +
            '<div class="grid cols2">' +
              field("applyInstagram", L("حساب إنستغرام", "Instagram profile"), '<input id="applyInstagram" dir="ltr" placeholder="@username" autocomplete="off">') +
              field("applyTiktok", L("حساب تيك توك", "TikTok profile"), '<input id="applyTiktok" dir="ltr" placeholder="@username" autocomplete="off">') +
            "</div>" +
            field("applyFollowers", L("عدد المتابعين (الحساب الأكبر)", "Followers (largest account)") + (o.minFollowers ? " — " + L("الحد الأدنى", "minimum") + " +" + u.formatFollowers(o.minFollowers) : ""), '<input id="applyFollowers" inputmode="numeric" dir="ltr" placeholder="12000 / 12K">') +
            field("applyMessage", L("رسالة قصيرة لصاحب النشاط", "Short message to the business"), '<textarea id="applyMessage" rows="4" maxlength="600" placeholder="' + esc(L("عرّف بأسلوبك في المحتوى وموعد التسليم المتوقع...", "Describe your content style and expected delivery time...")) + '"></textarea>') +
            field("applyWork", L("رابط لأعمال سابقة (اختياري)", "Link to previous work (optional)"), '<input id="applyWork" type="url" dir="ltr" placeholder="https://">') +
            '<label class="theo-check"><input type="checkbox" id="applyTerms"> <span>' + L("أوافق على قواعد وشروط هذه التجربة والتزامات التسليم.", "I agree to this experience's rules and delivery commitments.") + "</span></label>" +
            '<span class="theo-field-error" id="applyTermsError" hidden></span>' +
            '<button class="btn violet full" type="submit" style="margin-top:14px">' + L("إرسال الطلب", "Send application") + "</button>" +
            "</form>";
          body.querySelector("#applyInstagram").value = profile.instagram || "";
          body.querySelector("#applyTiktok").value = profile.tiktok || "";
          body.querySelector("#applyFollowers").value = profile.followers ? String(profile.followers) : "";
          body.querySelector("form").addEventListener("submit", function (e) {
            e.preventDefault();
            submit(body, profile, uid, dialog);
          });
        }
      });
    });
  }

  function field(id, label, control) {
    return '<div class="field" data-field="' + id + '"><label for="' + id + '">' + label + "</label>" + control + '<span class="theo-field-error" hidden></span></div>';
  }
  function setError(body, id, msg) {
    var f = body.querySelector('[data-field="' + id + '"]');
    if (!f) return;
    f.classList.toggle("has-error", !!msg);
    var e = f.querySelector(".theo-field-error");
    e.hidden = !msg; e.textContent = msg || "";
  }

  function submit(body, profile, uid, dialog) {
    var u = MadaDB.util, o = state.offer;
    var ig = body.querySelector("#applyInstagram").value.trim();
    var tt = body.querySelector("#applyTiktok").value.trim();
    var followers = u.parseFollowers(body.querySelector("#applyFollowers").value);
    var msg = body.querySelector("#applyMessage").value.trim();
    var work = body.querySelector("#applyWork").value.trim();
    var terms = body.querySelector("#applyTerms").checked;
    var ok = true;
    ["applyInstagram", "applyFollowers", "applyMessage", "applyWork"].forEach(function (id) { setError(body, id, ""); });
    if (!ig && !tt) { setError(body, "applyInstagram", L("أضف حساب إنستغرام أو تيك توك على الأقل.", "Add at least an Instagram or TikTok account.")); ok = false; }
    if (!followers) { setError(body, "applyFollowers", L("أدخل عدد المتابعين بالأرقام، مثل 12000 أو 12K.", "Enter your follower count, e.g. 12000 or 12K.")); ok = false; }
    else if (o.minFollowers && followers < o.minFollowers) { setError(body, "applyFollowers", L("عدد المتابعين أقل من الحد الأدنى لهذه الفرصة.", "Your follower count is below this opportunity's minimum.")); ok = false; }
    if (msg.length < 15) { setError(body, "applyMessage", L("اكتب رسالة قصيرة (15 حرفًا على الأقل).", "Write a short message (at least 15 characters).")); ok = false; }
    if (work && !u.safeUrl(work)) { setError(body, "applyWork", L("الرابط يجب أن يبدأ بـ https://", "The link must start with https://")); ok = false; }
    var termsErr = body.querySelector("#applyTermsError");
    termsErr.hidden = terms; termsErr.textContent = terms ? "" : L("يجب الموافقة على الشروط للمتابعة.", "You must accept the terms to continue.");
    if (!terms) ok = false;
    if (!ok) { var first = body.querySelector(".has-error input, .has-error textarea"); if (first) first.focus(); return; }

    var btn = body.querySelector("button[type=submit]");
    btn.disabled = true;
    var name = (MadaSession.get().name) || profile.name || L("صانع محتوى", "Creator");
    MadaDB.updateUserProfile(uid, { instagram: ig, tiktok: tt, followers: followers }).then(function () {
      return MadaDB.createApplication({
        offerId: o.offerId, influencerUid: uid, influencerName: name,
        influencerHandle: ig || tt, instagram: ig, tiktok: tt, followers: followers,
        proposalNote: msg, previousWork: u.safeUrl(work), termsAccepted: true
      });
    }).then(function (app) {
      state.application = app;
      MadaUI.toast(L("تم إرسال طلبك بنجاح", "Your application was sent"), "success");
      dialog.close();
      return MadaDB.getOffer(o.offerId).then(function (fresh) { state.offer = fresh; render(); });
    }).catch(function (err) {
      btn.disabled = false;
      var map = {
        DUPLICATE: L("سبق أن قدّمت على هذه الفرصة.", "You've already applied to this opportunity."),
        FULL: L("اكتملت المقاعد لهذه الفرصة.", "All spots for this opportunity are taken."),
        EXPIRED: L("انتهى موعد التقديم على هذه الفرصة.", "The application deadline has passed."),
        CLOSED: L("هذه الفرصة لا تستقبل طلبات حاليًا.", "This opportunity isn't accepting applications.")
      };
      MadaUI.toast(map[err && err.code] || L("تعذّر إرسال الطلب، حاول مرة أخرى.", "Couldn't send the application. Please try again."), "error");
      if (err && err.code === "DUPLICATE") { dialog.close(); load(); }
    });
  }

  function load() {
    MadaDB.getOffer(offerId).then(function (o) {
      if (!o || (!IS_CREATOR_PAGE && o.status === "draft")) { notFound(); return; }
      state.offer = o;
      if (!IS_CREATOR_PAGE) { render(); return; }
      MadaDB.getApplication(o.offerId, MadaSession.currentCreatorUid()).then(function (a) {
        state.application = a;
        render();
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!$("offerPage")) return;
    if (!offerId) {
      // Old links without ?id= keep working: show the first featured opportunity.
      offerId = "1";
    }
    var applyBtn = $("applyBtn");
    if (applyBtn) applyBtn.addEventListener("click", function () { if (!applyBtn.disabled && state.offer) openApplyForm(); });
    document.addEventListener("click", function (e) {
      var c = e.target.closest("[data-copy]");
      if (c) MadaUI.copy(c.getAttribute("data-copy"), L("تم نسخ رقم الحجز", "Booking reference copied"));
      var dis = e.target.closest("#offerApplyBtn[aria-disabled='true']");
      if (dis) e.preventDefault();
    });
    document.addEventListener("mada-language-change", render);
    load();
  });
})();
