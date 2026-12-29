# CampusPass — Student Digital ID

A single-page student digital ID site. One page shows the digital ID card, achievements, campus events and a student behaviour wall with a feedback form. Each post names the student it is about (name or roll number) and is submitted with the button **Post to behaviour activity**.

The backend is a **Cloudflare Worker** (`worker.js`) with an API and a **SQL database** (Cloudflare D1, SQLite). The frontend is static HTML, CSS and JavaScript in `public/`.

## Files

| Path | Purpose |
| --- | --- |
| `public/index.html` | The page: hero, dashboard, digital ID, achievements, behaviour activity wall |
| `public/styles.css` | All styles |
| `public/app.js` | Page interactions, form validation, wall rendering |
| `public/backend.js` | Frontend client: calls the API (`/database`) |
| `worker.js` | **Backend**: serves `public/` and handles `GET` / `POST /database` and the `/sql` test page |
| `sql/schema.sql` | **SQL**: `feedback` table, checks, index and 5 demo notes |
| `sql/test-schema.sql` | **SQL**: `test_students` table for the `/sql` test page only |
| `wrangler.jsonc` | Worker settings, assets folder and D1 database binding (`DB`) |
| `scripts/build-intel.mjs` | Builds the standalone offline `intel.html` |
| `scripts/offline-wall.js` | LocalStorage stand-in for the API, used only in `intel.html` |
| `intel.html` | Standalone offline copy. Open it from disk with no internet |

## Backend API

| Method | Path | Result |
| --- | --- | --- |
| `GET` | `/database` | `{ items, stats }` — latest 12 posts (safe columns only) and `{ count, average }` |
| `POST` | `/database` | Saves one post after checks, returns `{ ok, item, items, stats }` |
| `GET` | `/sql` | Test page: the `test_students` table shown in column and row form |

The API never selects or returns the `phone` column. Phone is saved only so the college can follow up.

The worker creates the `feedback` table and the 5 demo posts by itself on the first request. The SQL is also in `sql/schema.sql` for manual use (for example in Wrangler or the D1 console).

The `/sql` page shows a separate test table (`test_students`) in column and row form. It is for a demo or test only and is not used by the behaviour wall. Its SQL is in `sql/test-schema.sql`; the worker creates it on the first request.

## Set up the database and deploy

```bash
npm install
npx wrangler d1 create campuspass-db
```

Copy the `database_id` from the output into `wrangler.jsonc` (replace `REPLACE_WITH_YOUR_D1_DATABASE_ID`).

```bash
npx wrangler d1 execute campuspass-db --remote --file=sql/schema.sql
npx wrangler deploy
```

If your database already has an old `feedback` table without `subject`, run this once first:

```bash
npx wrangler d1 execute campuspass-db --remote --command "alter table feedback add column subject text not null default 'Campus community'"
```

## Run locally

```bash
npm install
npx wrangler d1 execute campuspass-db --local --file=sql/schema.sql
npm run dev
```

Open http://localhost:3000. Wrangler uses a local copy of the D1 database for `npm run dev`.

## Build the offline copy

```bash
node scripts/build-intel.mjs
```

This writes `intel.html` and `public/intel.html`. In the offline copy, notes and phone numbers stay in the browser's local storage and are never shown on the wall.
