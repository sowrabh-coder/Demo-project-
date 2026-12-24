/**
 * CampusPass Worker — backend and static site server.
 *
 * Backend routes:
 *   GET  /api/feedback  -> { items, stats }
 *   POST /api/feedback  -> { ok, item, items, stats }
 *
 * Storage: Cloudflare D1 (SQLite database). The SQL schema is in
 * sql/schema.sql. The phone column is saved on insert but is never selected
 * or returned, so it never reaches the browser.
 */

const CATEGORIES = [
  "Helping others",
  "Class participation",
  "Leadership",
  "Kindness & respect",
  "Teamwork",
];

const SAFE_COLUMNS = "id, name, subject, category, rating, message, created_at";
const MAX_ITEMS = 12;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });

function normalizeRow(row) {
  return {
    id: Number(row.id),
    name: String(row.name),
    subject: row.subject == null ? "" : String(row.subject),
    category: String(row.category),
    rating: Number(row.rating),
    message: String(row.message),
    created_at: String(row.created_at),
  };
}

function validate(payload) {
  const fields = {};
  const raw = payload && typeof payload === "object" ? payload : {};

  const name = String(raw.name || "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 50) fields.name = "Please enter your name (2 to 50 characters).";

  const phone = String(raw.phone || "").trim().replace(/[()\s-]/g, "");
  if (!/^\+?[0-9]{7,15}$/.test(phone)) fields.phone = "Please enter a valid phone number.";

  const subject = String(raw.subject || "").trim().replace(/\s+/g, " ");
  if (subject.length < 2) fields.subject = "Please enter the student's name or roll number.";
  else if (subject.length > 60) fields.subject = "Please keep the name or roll number to 60 characters or fewer.";
  else if (!/^[\p{L}\p{N}][\p{L}\p{N} .()/-]*$/u.test(subject)) {
    fields.subject = "Use letters, numbers, spaces, full stops, brackets, slashes or hyphens only.";
  }

  const category = String(raw.category || "").trim();
  if (!CATEGORIES.includes(category)) fields.category = "Please choose a behaviour.";

  const rating = Number(raw.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fields.rating = "Please choose a rating from 1 to 5 stars.";

  const message = String(raw.message || "").replace(/\r\n/g, "\n").trim();
  if (message.length < 10) fields.message = "Please write at least 10 characters.";
  else if (message.length > 400) fields.message = "Please keep your message to 400 characters or fewer.";

  return {
    fields,
    values: { name, phone, subject, category, rating, message },
  };
}

async function loadWall(db) {
  const [itemsResult, statsRow] = await Promise.all([
    db.prepare(`select ${SAFE_COLUMNS} from feedback order by id desc limit ?`).bind(MAX_ITEMS).all(),
    db.prepare("select count(*) as count, avg(rating) as average from feedback").first(),
  ]);

  const items = (itemsResult.results || []).map(normalizeRow);
  const count = Number(statsRow && statsRow.count) || 0;
  const average = Number(statsRow && statsRow.average) || 0;

  return {
    items,
    stats: { count, average: count ? Math.round(average * 10) / 10 : 0 },
  };
}

async function handleApi(request, env, url) {
  if (url.pathname !== "/api/feedback") return json({ error: "Not found." }, 404);

  if (!env.DB) {
    return json({ error: "The behaviour wall database is not connected yet. Bind a D1 database as DB (see README)." }, 503);
  }

  const db = env.DB;

  if (request.method === "GET") {
    try {
      return json(await loadWall(db));
    } catch (error) {
      console.error("CampusPass load failed:", error && error.stack ? error.stack : error);
      return json({ error: "We could not load the wall right now." }, 500);
    }
  }

  if (request.method === "POST") {
    let payload = null;
    try {
      payload = await request.json();
    } catch {
      return json({ error: "Please send valid data and try again." }, 400);
    }

    // Honeypot: pretend success for bots, store nothing.
    if (payload && typeof payload.website === "string" && payload.website.trim() !== "") {
      return json({ ok: true, item: null, items: [], stats: { count: 0, average: 0 } });
    }

    const { fields, values } = validate(payload);
    if (Object.keys(fields).length) {
      return json({ error: "Please check the post and try again.", fields }, 400);
    }

    try {
      const result = await db
        .prepare("insert into feedback (name, phone, subject, category, rating, message) values (?, ?, ?, ?, ?, ?)")
        .bind(values.name, values.phone, values.subject, values.category, values.rating, values.message)
        .run();

      const newId = result && result.meta ? result.meta.last_row_id : null;
      const wall = await loadWall(db);
      const created = newId == null ? null : await db
        .prepare(`select ${SAFE_COLUMNS} from feedback where id = ?`)
        .bind(newId)
        .first();
      const item = wall.items.find((entry) => entry.id === Number(newId)) || (created ? normalizeRow(created) : null);

      return json({ ok: true, item, ...wall }, 201);
    } catch (error) {
      console.error("CampusPass post failed:", error && error.stack ? error.stack : error);
      return json({ error: "We could not save your post right now. Please try again later." }, 500);
    }
  }

  return json({ error: "Method not allowed." }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/feedback" || url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (error) {
        console.error("CampusPass API failed:", error && error.stack ? error.stack : error);
        return json({ error: "The server hit a snag. Please try again in a moment." }, 500);
      }
    }

    try {
      return await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("CampusPass request failed:", error && error.stack ? error.stack : error);
      return new Response("The server hit a snag. Please try again in a moment.", {
        status: 500,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
    }
  },
};
