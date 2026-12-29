/**
 * CampusPass Worker — backend and static site server.
 *
 * Backend routes:
 *   GET  /database  -> { items, stats }  (behaviour wall data)
 *   POST /database  -> { ok, item, items, stats }
 *   GET  /sql       -> HTML table of the test table (columns and rows)
 *
 * Storage: Cloudflare D1 (SQLite database, binding DB). The worker creates
 * the tables and the demo seed on the first request, so no manual setup is
 * needed. The same SQL is in sql/schema.sql and sql/test-schema.sql. The
 * phone column is saved on insert but is never selected or returned, so it
 * never reaches the browser.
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

/* Test table for /sql only. This structure is separate from the behaviour wall. */
const CREATE_TEST_TABLE_SQL = `create table if not exists test_students (
  id integer primary key,
  roll_no text not null unique,
  name text not null,
  course text not null,
  semester integer not null,
  email text not null,
  city text not null
)`;

const TEST_SEED_ROWS = [
  [1, "STU2026001", "Aarav Mehta", "BCA", 1, "aarav.mehta@example.edu", "Pune"],
  [2, "STU2026002", "Diya Sharma", "BBA", 1, "diya.sharma@example.edu", "Jaipur"],
  [3, "STU2026003", "Ishan Verma", "BSc", 1, "ishan.verma@example.edu", "Bhopal"],
  [4, "STU2026004", "Kavya Reddy", "BCA", 1, "kavya.reddy@example.edu", "Hyderabad"],
  [5, "STU2026005", "Arjun Nair", "BCom", 1, "arjun.nair@example.edu", "Kochi"],
];

const TEST_SEED_SQL =
  "insert or ignore into test_students (id, roll_no, name, course, semester, email, city) values (?, ?, ?, ?, ?, ?, ?)";

let schemaReady = null;
let testSchemaReady = null;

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

async function ensureTestSchema(db) {
  if (!testSchemaReady) {
    testSchemaReady = (async () => {
      await db.prepare(CREATE_TEST_TABLE_SQL).run();
      const row = await db.prepare("select count(*) as count from test_students").first();
      const count = Number(row && row.count) || 0;
      if (count === 0) {
        const statement = db.prepare(TEST_SEED_SQL);
        await db.batch(TEST_SEED_ROWS.map((seed) => statement.bind(...seed)));
      }
    })().catch((error) => {
      testSchemaReady = null;
      throw error;
    });
  }
  return testSchemaReady;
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
  if (url.pathname !== "/database") return json({ error: "Not found." }, 404);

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

const escapeHtml = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const SQL_PAGE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 20px 56px; background: #fbf6ea; color: #1f2a22; font-family: "DM Sans", system-ui, sans-serif; line-height: 1.5; }
  main { max-width: 980px; margin: 0 auto; }
  .kicker { margin: 0 0 4px; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: #d95d2b; font-weight: 700; }
  h1 { margin: 0 0 6px; font-family: "Fraunces", Georgia, serif; font-size: clamp(28px, 4vw, 40px); color: #1f4d38; }
  .lead { margin: 0 0 22px; color: #55635a; }
  .meta { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 18px; }
  .chip { padding: 6px 12px; border-radius: 999px; background: #eef1e6; color: #1f4d38; font-size: 13px; font-weight: 600; }
  .table-wrap { overflow-x: auto; border: 1px solid #d9d2bf; border-radius: 16px; background: #fffdf7; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { padding: 10px 14px; text-align: left; border-bottom: 1px solid #e8e1cf; white-space: nowrap; }
  thead th { background: #1f4d38; color: #fbf6ea; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; }
  thead th small { display: block; margin-top: 2px; font-weight: 400; letter-spacing: 0; text-transform: none; opacity: .72; }
  tbody tr:nth-child(even) { background: #f6f1e2; }
  tbody tr:last-child td { border-bottom: 0; }
  tbody td:first-child { font-weight: 700; color: #d95d2b; }
  .foot { margin: 18px 0 0; font-size: 13px; color: #6b776e; }
  a { color: #1f4d38; font-weight: 600; }
`;

const TEST_COLUMNS = [
  ["id", "integer, primary key"],
  ["roll_no", "text, unique"],
  ["name", "text"],
  ["course", "text"],
  ["semester", "integer"],
  ["email", "text"],
  ["city", "text"],
];

async function handleSql(request, env) {
  const html = (body, status = 200) =>
    new Response(body, {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });

  const page = (content) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#1f4d38">
  <title>CampusPass — Test database (SQL)</title>
  <style>${SQL_PAGE_CSS}</style>
</head>
<body>
  <main>
    <p class="kicker">CampusPass · SQL test database</p>
    <h1>Test database: <em>test_students</em></h1>
    <p class="lead">Separate test table only. It is not used by the behaviour wall.</p>
    ${content}
    <p class="foot"><a href="/database">/database</a> returns the live behaviour wall data as JSON. <a href="/">Back to CampusPass</a></p>
  </main>
</body>
</html>`;

  if (request.method !== "GET") {
    return html(page('<p class="lead">Method not allowed. Open this page in a browser.</p>'), 405);
  }

  if (!env.DB) {
    return html(page('<p class="lead">The test database is not connected. Add a D1 database bound as DB.</p>'), 503);
  }

  try {
    await ensureTestSchema(env.DB);
    const result = await env.DB.prepare(
      "select id, roll_no, name, course, semester, email, city from test_students order by id asc"
    ).all();
    const rows = result.results || [];

    const head = TEST_COLUMNS.map(
      ([name, type]) => `<th scope="col">${escapeHtml(name)}<small>${escapeHtml(type)}</small></th>`
    ).join("");
    const body = rows
      .map(
        (row) =>
          "<tr>" +
          TEST_COLUMNS.map(([name]) => `<td>${escapeHtml(row[name])}</td>`).join("") +
          "</tr>"
      )
      .join("\n");

    const content = `<div class="meta"><span class="chip">Table: test_students</span><span class="chip">Columns: ${
      TEST_COLUMNS.length
    }</span><span class="chip">Rows: ${rows.length}</span></div>
    <div class="table-wrap"><table>
      <thead><tr>${head}</tr></thead>
      <tbody>
${body}
      </tbody>
    </table></div>`;

    return html(page(content));
  } catch (error) {
    console.error("CampusPass test database failed:", error && error.stack ? error.stack : error);
    return html(page('<p class="lead">The test database is not ready yet. Please try again in a moment.</p>'), 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/database") {
      try {
        return await handleApi(request, env, url);
      } catch (error) {
        console.error("CampusPass API failed:", error && error.stack ? error.stack : error);
        return json({ error: "The server hit a snag. Please try again in a moment." }, 500);
      }
    }

    if (url.pathname === "/sql") {
      try {
        return await handleSql(request, env);
      } catch (error) {
        console.error("CampusPass SQL page failed:", error && error.stack ? error.stack : error);
        return new Response("The server hit a snag. Please try again in a moment.", {
          status: 500,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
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
