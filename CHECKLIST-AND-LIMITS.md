# The O — backend checklist

## Implemented AND verified (local Postgres 16 + browser tests; see "Not verified" below)
- Signup/login/logout (email), password recovery, profile auto-creation, Creator vs Business separation, admin role (SQL-promoted only)
- Privilege-escalation blocked (role/verification/plan/trust/suspension protected by trigger + RLS)
- Offers: create / edit / publish / detail / search & filters, cities & categories, plan limits (starter 1, growth 5, partner unlimited)
- Applications: apply, duplicate block, accept/reject, mandatory cancellation reason, seat counting, re-apply after cancel
- Favorites (guest merge on login), notifications
- Verification request + document upload to PRIVATE bucket; admin review via signed URL
- Disputes (open from UI, admin resolve/escalate), plans/subscriptions (starter instant; others pending → admin activates)
- Admin dashboard: overview, users (suspend), offers, verifications, disputes, activity, cities, content, staff
- Smart offer copy kept; images upload to public `offer-images`
- ~60 SQL checks, 43/43 browser flow checks (e2e1), e2e2 functional checks pass, all pages AR/EN × desktop/mobile load with 0 JS errors

## Not implemented / limited (and why)
- Phone login/signup — needs an SMS provider; forms are email-only (phone shows a notice)
- Payments — no gateway; paid plans are pending until an admin activates
- Admin "2FA" field is not enforced
- `admin-content` saves to `site_content`, but the public homepage does not read it yet
- `admin-cities` is read-only
- Creators have no verification-request UI (business only)
- Calendar pages are static
- Small additions required by the brief: password field on both register forms; "report a problem" button on my-offers/applicants; "demo" wording removed; publish toast now "تم نشر العرض بنجاح"

## NOT verified against the real Supabase
No network from my environment to your project. Tests used a local Postgres with a stub `auth`/`storage` and a browser mock of supabase-js. Therefore unverified: the real CDN library load, real email delivery/confirmation links, real JWT/`auth.uid()` behavior, real Storage policy enforcement, redirect-URL settings. Run the SQL files, then do one signup → confirm → login → publish → apply round trip on the live site.
