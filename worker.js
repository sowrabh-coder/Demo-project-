/**
 * CampusPass Worker — backend and static site server.
 *
 * Backend routes:
 *   GET  /api/feedback  -> { items, stats }
 *   POST /api/feedback  -> { ok, item, items, stats }
 *
 * Storage: Cloudflare D1 (SQLite database, binding DB). The worker creates
 * the table and the demo seed on the first request, so no manual setup is
 * needed. The same SQL is in sql/schema.sql. The phone column is saved on
 * insert but is never selected or returned, so it never reaches the browser.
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

const CREATE_TABLE_SQL = `create table if not exists feedback (
  id integer primary key,
  name text not null check (length(trim(name)) between 2 and 50),
  phone text not null check (phone glob '+[0-9]*' or phone glob '[0-9]*'),
  subject text not null check (length(trim(subject)) between 2 and 60),
  category text not null check (
    category in (
      'Helping others',
      'Class participation',
      'Leadership',
      'Kindness & respect',
      'Teamwork'
    )
  ),
  rating integer not null check (rating between 1 and 5),
  message text not null check (length(trim(message)) between 10 and 400),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  is_seed integer not null default 0
)`;

const CREATE_INDEX_SQL = "create index if not exists feedback_created_at_idx on feedback (created_at desc)";

const ADD_SUBJECT_SQL = "alter table feedback add column subject text not null default 'Campus community'";

const SEED_ROWS = [
  [
    1,
    "Priya Nair",
    "+919876543210",
    "Aarav Mehta (STU2026001)",
    "Helping others",
    5,
    "Stayed back after the database lab and walked our whole group through the joins we missed. So patient and clear.",
    "-2 days",
  ],
  [
    2,
    "Rohan Das",
    "+919876543211",
    "Aarav Mehta (STU2026001)",
    "Teamwork",
    5,
    "Took the lead on our CodeSprint presentation, shared every slide early and made sure all four of us spoke.",
    "-4 days",
  ],
  [
    3,
    "Meera Iyer",
    "+919876543212",
    "Aarav Mehta (STU2026001)",
    "Kindness & respect",
    5,
    "Checked in on me during exam week and shared her notes without being asked. That kindness made a real difference.",
    "-6 days",
  ],
  [
    4,
    "Kabir Shah",
    "+919876543213",
    "Aarav Mehta (STU2026001)",
    "Class participation",
    4,
    "Always asks the question the rest of us are thinking about. Our morning lectures are livelier because of him.",
    "-9 days",
  ],
  [
    5,
    "Ananya Rao",
    "+919876543214",
    "Aarav Mehta (STU2026001)",
    "Leadership",
    5,
    "Coordinated the library clean-up drive calmly and made sure every volunteer had a task and a break.",
    "-13 days",
  ],
];

const SEED_SQL =
  "insert or ignore into feedback (id, name, phone, subject, category, rating, message, created_at, is_seed) " +
  "values (?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?), 1)";

let schemaReady = null;

async function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await db.prepare(CREATE_TABLE_SQL).run();
      // Old tables created before the subject field existed.
      try {
        await db.prepare(ADD_SUBJECT_SQL).run();
      } catch (error) {
        const text = String((error && error.message) || error);
        if (!/duplicate column/i.test(text)) throw error;
      }
      await db.prepare(CREATE_INDEX_SQL).run();

      const row = await db.prepare("select count(*) as count from feedback").first();
      const count = Number(row && row.count) || 0;
      if (count === 0) {
        const statement = db.prepare(SEED_SQL);
        await db.batch(SEED_ROWS.map((seed) => statement.bind(...seed)));
      }
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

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
    return json({ error: "The behaviour wall database is not connected. Add a D1 database bound as DB." }, 503);
  }

  const db = env.DB;

  try {
    await ensureSchema(db);
  } catch (error) {
    console.error("CampusPass schema setup failed:", error && error.stack ? error.stack : error);
    return json({ error: "The behaviour wall database is not ready yet. Please try again in a moment." }, 500);
  }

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
      // Send created_at and is_seed explicitly: older tables (created before
      // this worker) have created_at without a default value.
      const result = await db
        .prepare("insert into feedback (name, phone, subject, category, rating, message, created_at, is_seed) values (?, ?, ?, ?, ?, ?, ?, 0)")
        .bind(values.name, values.phone, values.subject, values.category, values.rating, values.message, new Date().toISOString())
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
