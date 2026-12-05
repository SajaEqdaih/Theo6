# The O / ذا أو — Supabase backend (v1)

Static HTML/CSS/JS site (42 pages, AR/EN, RTL/LTR) wired to **Supabase** (Postgres + Auth + Storage + Row Level Security).
No framework was added. The page designs, colours, fonts and existing copy are unchanged.

## 1. Where the keys go
`assets/js/supabase-config.js` — the only file with project settings:

```js
window.THEO_SUPABASE = {
  url: "https://zyhnfibanjhmsswmhqtx.supabase.co",
  publishableKey: "sb_publishable_…"      // publishable key only
};
```
The **secret / service_role key must never be placed in any file of this site.**
The browser loads `@supabase/supabase-js` v2 from jsDelivr (`<script>` tag already added to every page).

## 2. Set up the database (once)
Supabase dashboard → **SQL Editor** → run these files **in order**:

| # | File | What it does |
|---|------|--------------|
| 1 | `sql/01_schema.sql` | tables, FKs, constraints, indexes (bilingual AR/EN columns) |
| 2 | `sql/02_functions_triggers.sql` | profile auto-creation on signup, seat counting, notifications, plan limits, privilege-escalation guard, all RPCs |
| 3 | `sql/03_rls.sql` | RLS on every table + minimal table grants + `public_profiles` view |
| 4 | `sql/04_storage.sql` | buckets `offer-images` (public), `avatars` (public), `verification-docs` (**private**) + policies |
| 5 | `sql/05_seed.sql` | cities, categories, the 3 plans |
| 6 | `sql/06_demo_data.sql` | *optional* — the 7 demo offers/businesses from the old static site (flagged `is_demo`, cannot be logged into) |

All files can be re-run safely.

### Create the first admin
Admins cannot be created from the website. Register normally (any role) on the site, then in the SQL Editor:
```sql
update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
```
Sign in at `admin-login.html`. Further admins: the same statement (or `admin_set_user`).

### Auth settings (Dashboard → Authentication)
* **URL Configuration** → Site URL = your published URL (e.g. `https://sajaeqdaih.github.io/The-O3/`), and add the same to *Redirect URLs* (needed for confirmation and password-reset links).
* **Providers → Email**: keep *Confirm email* ON for production (users confirm, then sign in). Switch it OFF only for quick testing.
* Phone/SMS sign-in is **not enabled** (needs an SMS provider). The forms accept **e-mail only** for now.

## 3. Deploy
Upload the project to GitHub Pages **with its folders** (`assets/css`, `assets/js`, `assets/images`) — use `The-O-Backend-STRUCTURED.zip`.
If your upload tool flattens folders, use `The-O-Backend-FLAT.zip` (all files in the root; no `sql/`).
Keep `sql/` out of the public repo if you prefer (it contains no secrets, but it is not needed to serve the site).

## 4. How access control works
* Browser uses only the publishable key; **every** read/write is checked by RLS in Postgres.
* `profiles.role` / verification / plan / trust / suspension / admin permissions can only be changed by an admin (trigger `profiles_guard`). Signup metadata can request only `influencer` or `business`.
* Applications, status changes, cancellations (reason mandatory, enforced in DB), ratings, verification review, disputes and plan changes go through `SECURITY DEFINER` functions that check who the caller is.
* Verification documents live in the private `verification-docs` bucket under `<user-id>/…`; only the owner and admins can read them (admins open them via 2-minute signed URLs).
* The client-side route guard is a convenience; the database is the real gate.

## 5. Tests
`sql/tests/` — runnable on any local Postgres 16 with a stubbed `auth` schema (`run.sh`, `t.sql`, `t2.sql`): 60+ checks of roles, RLS, escalation attempts, seats, cancellation reason, storage policies.

## 6. Cloud sync & offline behaviour
* Supabase is the single source of truth. `localStorage` holds only: the auth session, language/theme, a role/name cache for the UI, the favourites display cache (replaced by the server list on every sign-in), the offer-form draft, and the offline queue `theo_sync_queue_v1`.
* Offline: only **idempotent** writes are queued (favourites, notification read, profile edits, offer edits, offer creation with a client-generated UUID). Apply / accept / cancel / plans / disputes / verification are never queued — they fail with a clear "not saved" message.
* "Saved / published" messages appear only after the awaited Supabase call returns without error. While offline the user sees a notice that the change is kept on the device, never a success message.
* On reconnect (and every 30 s / on tab focus) the queue is flushed automatically. Offer creation uses `id` = idempotency key (`upsert … ignoreDuplicates` + a trigger guard), so retries can never duplicate. A small status pill (offline / syncing / synced / failed) appears only when relevant.
* `sql/tests/e2e3.js` covers this flow (offline publish → reconnect → exactly one row; second device sees the data).
