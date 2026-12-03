/**
 * The O — shared offer rendering — assets/js/theo-offers.js
 * ------------------------------------------------------------
 * One card template for every offer list (homepage, saved offers), so
 * cards stay consistent and always link to the right ?id= details page.
 * Requires data-service.js (MadaDB) — call functions after DOMContentLoaded.
 */
(function (global) {
  "use strict";

  function U() { return global.MadaDB.util; }
  function esc(s) { return U().escapeHtml(s); }

  function audience() {
    var s = global.MadaSession ? MadaSession.get() : { role: "guest" };
    return s.role === "influencer" ? "creator" : "guest";
  }

  // Card markup is identical to the approved homepage card.
  function cardHtml(o, opts) {
    opts = opts || {};
    var u = U();
    var href = u.offerUrl(o, opts.audience || audience());
    var title = u.pick(o, "title"), biz = u.pick(o, "businessName");
    var imgClass = "offer-img " + (o.imageClass || "") + (o.image ? " img-" + o.image : "");
    var meta = '<span>📍 ' + esc(u.placeLabel(o.city)) + "</span>";
    if (o.eventDate) meta += '<span>📅 ' + esc(u.formatDate(o.eventDate)) + "</span>";
    if (opts.showDetails) {
      var left = u.seatsLeft(o);
      meta += '<span>◉ ' + (left === 1 ? "1 مقعد متبقٍ" : left + " مقاعد متبقية") + "</span>";
      if (o.minFollowers) meta += '<span>👥 +' + esc(u.formatFollowers(o.minFollowers)) + " متابع كحد أدنى</span>";
    }
    var expired = u.isExpired(o);
    return '<article class="card mada-opp-card' + (expired ? " is-expired" : "") + '" data-city="' + esc(o.city) + '" data-category="' + esc(o.category) + '" data-offer="' + esc(o.offerId) + '">' +
      '<div class="mada-opp-img">' +
        '<a href="' + href + '" tabindex="-1" aria-hidden="true"><div class="' + esc(imgClass) + '"></div></a>' +
        '<span class="mada-opp-cat">' + esc(u.categoryLabel(o.category)) + "</span>" +
        (expired ? '<span class="theo-expired-badge">انتهى التقديم</span>' : "") +
        '<button type="button" class="mada-opp-save" data-save="' + esc(o.num) + '" aria-label="حفظ">♡</button>' +
      "</div>" +
      '<div class="mada-opp-body">' +
        '<a href="' + href + '"><h3 data-i18n-skip>' + esc(title) + "</h3></a>" +
        '<p class="mada-opp-biz"><span data-i18n-skip>' + esc(biz) + "</span>" +
          (o.businessVerified ? ' <span class="theo-verified" title="نشاط موثّق" aria-label="نشاط موثّق">✓</span>' : "") + "</p>" +
        '<div class="mada-opp-meta">' + meta + "</div>" +
        '<a class="btn violet full" href="' + href + '">' + (opts.cta || "عرض التفاصيل") + "</a>" +
      "</div></article>";
  }

  function renderCards(container, list, opts) {
    container.innerHTML = list.map(function (o) { return cardHtml(o, opts); }).join("");
    if (global.MadaPaintSaves) global.MadaPaintSaves(container);
  }

  // Inline background for detail heroes (local photo when available).
  function heroBackground(o) {
    return "linear-gradient(0deg,rgba(0,29,57,.78),rgba(0,29,57,.12)),url('" + U().offerImage(o) + "')";
  }

  global.TheOOffers = { cardHtml: cardHtml, renderCards: renderCards, heroBackground: heroBackground, audience: audience };
})(window);
