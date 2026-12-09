/**
 * The O — homepage discovery (search + filters) — assets/js/theo-home.js
 * Default view = the approved featured opportunities. Any search / city /
 * category filter searches all open public opportunities.
 */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    var grid = document.getElementById("discoverGrid");
    if (!grid || !window.TheoDB) return;
    var input = document.getElementById("heroSearchInput");
    var clearBtn = document.getElementById("heroSearchClear");
    var select = document.getElementById("heroCitySelect");
    var searchBtn = document.getElementById("heroSearchBtn");
    var cats = document.getElementById("discoverCategoryFilters");
    var chips = document.getElementById("discoverFilters");
    var countEl = document.getElementById("discoverResultCount");
    var emptyEl = document.getElementById("discoverEmptyMsg");
    var state = { q: "", city: "all", cat: "all" };
    var seq = 0;

    // Restore state from the URL (shareable search links).
    var qs = new URLSearchParams(location.search);
    if (qs.get("q")) state.q = qs.get("q").slice(0, 80);
    if (qs.get("city")) state.city = qs.get("city");
    if (qs.get("cat")) state.cat = qs.get("cat");

    function active() { return !!(state.q.trim() || state.city !== "all" || state.cat !== "all"); }

    function syncControls() {
      if (input && input.value !== state.q) input.value = state.q;
      if (clearBtn) clearBtn.hidden = !state.q;
      if (select) select.value = state.city;
      if (chips) chips.querySelectorAll("[data-filter-city]").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-filter-city") === state.city); });
      if (cats) cats.querySelectorAll("[data-filter-cat]").forEach(function (b) {
        var on = b.getAttribute("data-filter-cat") === state.cat;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }

    function render() {
      var my = ++seq;
      var filters = active()
        ? { publicOnly: true, search: state.q, city: state.city, category: state.cat }
        : { publicOnly: true, featured: true };
      grid.setAttribute("aria-busy", "true");
      TheoDB.getOffers(filters).then(function (list) {
        if (my !== seq) return; // a newer search superseded this one
        if (!active() && !list.length) {
          // No featured offers open — fall back to any open opportunity.
          return TheoDB.getOffers({ publicOnly: true }).then(function (all) { if (my === seq) draw(all.slice(0, 3)); });
        }
        draw(list);
      }).catch(function () {
        if (my !== seq) return;
        grid.setAttribute("aria-busy", "false"); grid.classList.add("hidden");
        emptyEl.innerHTML = TheoUI.emptyState({ art: "search", title: "تعذّر تحميل الفرص", text: "تحقق من الاتصال بالإنترنت ثم حاول مرة أخرى.", actionsHtml: '<button type="button" class="btn violet" data-retry-load>إعادة المحاولة</button>' });
        emptyEl.classList.remove("hidden");
      });
    }

    function draw(list) {
      grid.setAttribute("aria-busy", "false");
      TheOOffers.renderCards(grid, list);
      grid.classList.toggle("hidden", !list.length);
      if (active()) {
        countEl.textContent = list.length === 1 ? "فرصة واحدة" : list.length + " فرص";
        countEl.classList.remove("hidden");
      } else {
        countEl.classList.add("hidden");
      }
      if (!list.length && !active()) {
        emptyEl.innerHTML = TheoUI.emptyState({ art: "search", title: "لا توجد فرص منشورة حاليًا", text: "ستظهر هنا الفرص الحقيقية فور نشرها من الأنشطة." });
        emptyEl.classList.remove("hidden");
      } else if (!list.length) {
        emptyEl.innerHTML = TheoUI.emptyState({
          art: "search",
          title: "لا توجد فرص مطابقة لهذا الفلتر",
          text: "جرّب كلمة بحث أخرى أو مدينة أو تصنيفًا مختلفًا.",
          actionsHtml: '<button type="button" class="btn violet" data-reset-filters>إعادة ضبط الفلاتر</button>'
        });
        emptyEl.classList.remove("hidden");
      } else {
        emptyEl.classList.add("hidden");
        emptyEl.innerHTML = "";
      }
    }

    function reset() {
      state = { q: "", city: "all", cat: "all" };
      syncControls();
      render();
    }

    var debounce;
    if (input) input.addEventListener("input", function () {
      state.q = input.value;
      if (clearBtn) clearBtn.hidden = !state.q;
      clearTimeout(debounce);
      debounce = setTimeout(render, 160);
    });
    if (input) input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); document.getElementById("discover").scrollIntoView({ behavior: "smooth" }); }
      if (e.key === "Escape" && state.q) { state.q = ""; syncControls(); render(); }
    });
    if (clearBtn) clearBtn.addEventListener("click", function () { state.q = ""; syncControls(); render(); input.focus(); });
    if (select) select.addEventListener("change", function () { state.city = select.value; syncControls(); render(); });
    if (searchBtn) searchBtn.addEventListener("click", function () { state.q = input ? input.value : state.q; render(); });
    if (chips) chips.addEventListener("click", function (e) {
      var b = e.target.closest("[data-filter-city]"); if (!b) return;
      state.city = b.getAttribute("data-filter-city"); syncControls(); render();
    });
    if (cats) cats.addEventListener("click", function (e) {
      var b = e.target.closest("[data-filter-cat]"); if (!b) return;
      var key = b.getAttribute("data-filter-cat");
      state.cat = state.cat === key ? "all" : key; // tap again to clear (approved behaviour)
      syncControls(); render();
    });
    emptyEl.addEventListener("click", function (e) { if (e.target.closest("[data-reset-filters]")) reset(); if (e.target.closest("[data-retry-load]")) render(); });
    document.addEventListener("theo-sync-flushed", render);
    document.addEventListener("theo-language-change", render);

    syncControls();
    render();
  });
})();
