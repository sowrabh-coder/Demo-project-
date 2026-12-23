/**
 * CampusPass Worker
 * - Serves the static single-page site from the ASSETS binding.
 * - GET  /api/feedback  -> latest public notes + summary stats (never phone numbers).
 * - POST /api/feedback  -> validates and stores a note in D1, then returns the wall.
 *
 * The D1 schema and the demo seed are created lazily on the first API request.
 */

const CATEGORIES = [
  "Helping others",
  "Class participation",
  "Leadership",
  "Kindness & respect",
  "Teamwork",
];

const SEED_NOTES = [
  {
    name: "Priya Nair",
    phone: "+919876543210",
    category: "Helping others",
    rating: 5,
    message:
      "Stayed back after the database lab and walked our whole group through the joins we missed. So patient and clear.",
    daysAgo: 2,
  },
  {
    name: "Rohan Das",
    phone: "+919876543211",
    category: "Teamwork",
    rating: 5,
    message:
      "Took the lead on our CodeSprint presentation, shared every slide early and made sure all four of us spoke.",
    daysAgo: 4,
  },
  {
    name: "Meera Iyer",
    phone: "+919876543212",
    category: "Kindness & respect",
    rating: 5,
    message:
      "Checked in on me during exam week and shared her notes without being asked. That kindness made a real difference.",
    daysAgo: 6,
  },
  {
    name: "Kabir Shah",
    phone: "+919876543213",
    category: "Class participation",
    rating: 4,
    message:
      "Always asks the question the rest of us are thinking about. Our morning lectures are livelier because of him.",
    daysAgo: 9,
  },
  {
    name: "Ananya Rao",
    phone: "+919876543214",
    category: "Leadership",
    rating: 5,
    message:
      "Coordinated the library clean-up drive calmly and made sure every volunteer had a task and a break.",
    daysAgo: 13,
  },
];

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

let setupPromise = null;

async function ensureDatabase(env) {
  if (!setupPromise) {
    setupPromise = (async () => {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          category TEXT NOT NULL,
          rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
          message TEXT NOT NULL,
          created_at TEXT NOT NULL,
          is_seed INTEGER NOT NULL DEFAULT 0
        )`
      ).run();

      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )`
      ).run();

      const claim = await env.DB.prepare(
        "INSERT OR IGNORE INTO meta (key, value) VALUES ('seeded', ?)"
      )
        .bind(new Date().toISOString())
        .run();

      if (claim.meta && claim.meta.changes === 1) {
        const now = Date.now();
        const statements = SEED_NOTES.map((note, index) =>
          env.DB.prepare(
            `INSERT INTO feedback (name, phone, category, rating, message, created_at, is_seed)
             VALUES (?, ?, ?, ?, ?, ?, 1)`
          ).bind(
            note.name,
            note.phone,
            note.category,
            note.rating,
            note.message,
            new Date(now - note.daysAgo * 86400000 - index * 3600000).toISOString()
          )
        );
        await env.DB.batch(statements);
      }
    })().catch((error) => {
      setupPromise = null;
      throw error;
    });
  }
  return setupPromise;
}

async function readWall(env) {
  const [list, aggregate] = await Promise.all([
    env.DB.prepare(
      `SELECT id, name, category, rating, message, created_at
       FROM feedback
       ORDER BY id DESC
       LIMIT 12`
    ).all(),
    env.DB.prepare("SELECT COUNT(*) AS count, AVG(rating) AS average FROM feedback").first(),
  ]);

  const items = (list.results || []).map((row) => ({
    id: Number(row.id),
    name: row.name,
    category: row.category,
    rating: Number(row.rating),
    message: row.message,
    created_at: row.created_at,
  }));

  const count = Number(aggregate && aggregate.count) || 0;
  const rawAverage = aggregate && aggregate.average != null ? Number(aggregate.average) : 0;

  return {
    items,
    stats: {
      count,
      average: count ? Math.round(rawAverage * 10) / 10 : 0,
    },
  };
}

function validateSubmission(payload) {
  const fields = {};

  const rawName = typeof payload.name === "string" ? payload.name : "";
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 2) fields.name = "Please enter your name (at least 2 characters).";
  else if (name.length > 50) fields.name = "Please keep your name to 50 characters or fewer.";
  else if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(name)) {
    fields.name = "Use letters, spaces, full stops, apostrophes or hyphens only.";
  }

  const rawPhone = typeof payload.phone === "string" ? payload.phone.trim() : "";
  const digits = rawPhone.replace(/\D/g, "");
  const compactPhone = rawPhone.replace(/[()\s-]/g, "");
  if (!rawPhone) fields.phone = "Please add your phone number.";
  else if (!/^[0-9+()\s-]+$/.test(rawPhone) || digits.length < 7 || digits.length > 15) {
    fields.phone = "Enter a valid phone number with 7 to 15 digits.";
  } else if (!/^\+?\d+$/.test(compactPhone)) {
    fields.phone = "Use the format +91 98765 43210.";
  }

  const rawCategory = typeof payload.category === "string" ? payload.category : "";
  if (!CATEGORIES.includes(rawCategory)) {
    fields.category = "Please choose a behaviour.";
  }

  const rating = Number(payload.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    fields.rating = "Please choose a rating from 1 to 5 stars.";
  }

  const rawMessage = typeof payload.message === "string" ? payload.message : "";
  const message = rawMessage.replace(/\r\n/g, "\n").trim();
  if (message.length < 10) fields.message = "Please write at least 10 characters.";
  else if (message.length > 400) fields.message = "Please keep your note to 400 characters or fewer.";

  return {
    data: {
      name,
      phone: compactPhone,
      category: rawCategory,
      rating,
      message,
    },
    fields,
  };
}

function isSameOrigin(request) {
  // Browsers label the request directly. This also works when a proxy rewrites the URL host.
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite) return fetchSite === "same-origin" || fetchSite === "none";

  const origin = request.headers.get("Origin");
  if (!origin) return true;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const candidates = [
      new URL(request.url).host,
      request.headers.get("Host"),
      request.headers.get("X-Forwarded-Host"),
    ]
      .filter(Boolean)
      .map((host) => String(host).split(",")[0].trim().toLowerCase());
    return candidates.includes(originHost);
  } catch {
    return false;
  }
}

async function handleGetFeedback(env) {
  await ensureDatabase(env);
  const wall = await readWall(env);
  return json({ ok: true, ...wall });
}

async function handlePostFeedback(request, env) {
  if (!isSameOrigin(request)) {
    return json({ error: "This request came from another site." }, 403);
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ error: "Send the feedback as JSON." }, 415);
  }

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > 12000) {
    return json({ error: "That note is too large." }, 413);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "We could not read that note. Please try again." }, 400);
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ error: "We could not read that note. Please try again." }, 400);
  }

  // Honeypot field: pretend success for bots, store nothing.
  if (typeof payload.website === "string" && payload.website.trim() !== "") {
    return json({ ok: true, item: null, items: [], stats: { count: 0, average: 0 } }, 201);
  }

  const { data, fields } = validateSubmission(payload);
  if (Object.keys(fields).length) {
    return json({ error: "Please fix the highlighted fields and try again.", fields }, 422);
  }

  await ensureDatabase(env);

  const createdAt = new Date().toISOString();
  const result = await env.DB.prepare(
    `INSERT INTO feedback (name, phone, category, rating, message, created_at, is_seed)
     VALUES (?, ?, ?, ?, ?, ?, 0)`
  )
    .bind(data.name, data.phone, data.category, data.rating, data.message, createdAt)
    .run();

  const wall = await readWall(env);
  const newId = result.meta && result.meta.last_row_id ? Number(result.meta.last_row_id) : null;
  const item = wall.items.find((entry) => entry.id === newId) || null;

  return json({ ok: true, item, ...wall }, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/api/feedback") {
        if (request.method === "GET") return await handleGetFeedback(env);
        if (request.method === "POST") return await handlePostFeedback(request, env);
        return json({ error: "Method not allowed." }, 405, { Allow: "GET, POST" });
      }

      if (url.pathname.startsWith("/api/")) {
        return json({ error: "Not found." }, 404);
      }

      return await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("CampusPass request failed:", error && error.stack ? error.stack : error);
      return json({ error: "The server hit a snag. Please try again in a moment." }, 500);
    }
  },
};
