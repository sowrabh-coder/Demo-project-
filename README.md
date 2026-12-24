# CampusPass — Student Digital ID

A single-page student digital ID site. One page shows the digital ID card, achievements, campus events and a student behaviour wall with a feedback form. Each post names the student it is about (name or roll number) and is submitted with the button **Post to behaviour activity**.

The behaviour wall backend runs on **Supabase** (Postgres + REST API). The site is static HTML, CSS and JavaScript in `public/`.

## Files

| Path | Purpose |
| --- | --- |
| `public/index.html` | The page: hero, dashboard, digital ID, achievements, behaviour activity wall |
| `public/styles.css` | All styles |
| `public/app.js` | Page interactions, form validation, wall rendering |
| `public/backend.js` | Supabase backend calls (REST API with the public anon key) |
| `public/supabase-config.js` | Your Supabase project URL and anon public key |
| `supabase/schema.sql` | Table, Row Level Security, phone privacy grants, stats function, demo seed |
| `worker.js` | Cloudflare Worker that serves the `public/` files (no API, no database) |
| `scripts/build-intel.mjs` | Builds the standalone offline `intel.html` |
| `scripts/offline-wall.js` | LocalStorage stand-in for Supabase, used only in `intel.html` |
| `intel.html` | Standalone offline copy. Open it from disk with no internet |

## Connect Supabase (one time)

1. Create a project at https://supabase.com.
2. Open **SQL Editor → New query**. Paste all of `supabase/schema.sql` and click **Run**.
   This creates the `feedback` table, security rules and 5 demo notes.
3. Open **Project Settings → API**.
4. Copy **Project URL** and the **anon public** key into `public/supabase-config.js`:

   ```js
   window.CAMPUSPASS_CONFIG = {
     supabaseUrl: "https://your-project-ref.supabase.co",
     supabaseAnonKey: "your-anon-public-key",
   };
   ```

5. Reload the site. The wall now reads from and writes to Supabase.

Never put the `service_role` key in `public/supabase-config.js`. The anon key is safe to publish because the schema turns on Row Level Security.

## How phone privacy works

- The page reads only `id, name, subject, category, rating, message, created_at`.
- The schema grants `select` on those columns to the public role, but **not** on `phone`.
- The public role may insert `phone`, so the college can follow up, but no public read can return it.
- `public.feedback_stats()` returns only the note count and average rating.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Build the offline copy

```bash
node scripts/build-intel.mjs
```

This writes `intel.html` and `public/intel.html`. In the offline copy, notes and phone numbers stay in the browser's local storage and are never shown on the wall.
