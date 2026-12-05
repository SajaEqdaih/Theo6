/**
 * The O — Supabase client bootstrap — assets/js/supabase-client.js
 * Requires (loaded before this file):  @supabase/supabase-js v2 (CDN)  and  supabase-config.js
 * Exposes  window.sb  (the client, or null when the library could not be loaded).
 */
(function (global) {
  "use strict";
  var cfg = global.THEO_SUPABASE || {};
  var ok = !!(global.supabase && global.supabase.createClient && cfg.url && cfg.publishableKey && /^https:\/\//.test(cfg.url) && !/PASTE|YOUR/i.test(cfg.publishableKey));
  if (!ok) {
    console.warn("[The O] Supabase client not initialised — check supabase-config.js and that the supabase-js script loaded.");
    global.sb = null;
    return;
  }
  global.sb = global.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
  });
  // Project ref → used to find the persisted session synchronously (UX route guards only).
  try { global.THEO_SUPABASE.ref = new URL(cfg.url).hostname.split(".")[0]; } catch (e) {}
})(window);
