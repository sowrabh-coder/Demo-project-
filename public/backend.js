/* CampusPass — Supabase backend for the behaviour wall.
 *
 * Uses the Supabase REST API directly with the public anon key.
 *   - Reads only safe columns: id, name, subject, category, rating, message, created_at.
 *   - Sends the phone number on insert only. The schema grants no public
 *     read access to the phone column, so it can never reach the wall.
 *   - Summary stats come from the public.feedback_stats() function.
 *
 * Exposes window.CampusPassBackend = { loadWall, submitNote }.
 * The offline intel.html build swaps this file for scripts/offline-wall.js,
 * which exposes the same two methods backed by localStorage.
 */
(() => {
  "use strict";

  const SAFE_COLUMNS = "id,name,subject,category,rating,message,created_at";
  const MAX_ITEMS = 12;

  const config = (typeof window !== "undefined" && window.CAMPUSPASS_CONFIG) || {};
  const rawUrl = String(config.supabaseUrl || "").trim();
  const anonKey = String(config.supabaseAnonKey || "").trim();
  const baseUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl.replace(/\/+$/, "") : "";

  function isReady() {
    return Boolean(baseUrl) && anonKey.length > 20 && !/YOUR/i.test(rawUrl) && !/YOUR/i.test(anonKey);
  }

  const NOT_CONNECTED =
    "The behaviour wall is not connected yet. Add your Supabase project URL and anon key in public/supabase-config.js.";

  function headers(extra) {
    return {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Accept: "application/json",
      ...(extra || {}),
    };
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

  function describeError(payload) {
    if (!payload || typeof payload !== "object") return "";
    return [payload.message, payload.details, payload.hint].filter(Boolean).join(" ");
  }

  async function readError(response) {
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (payload) {
      // Keep the raw Supabase error in the console for the site owner.
      console.error("CampusPass Supabase error:", payload);
    }
    return { status: response.status, payload };
  }

  async function loadWall() {
    if (!isReady()) throw new Error(NOT_CONNECTED);

    const [itemsResponse, statsResponse] = await Promise.all([
      fetch(`${baseUrl}/rest/v1/feedback?select=${SAFE_COLUMNS}&order=id.desc&limit=${MAX_ITEMS}`, {
        headers: headers(),
        cache: "no-store",
      }),
      fetch(`${baseUrl}/rest/v1/rpc/feedback_stats`, {
        method: "POST",
        headers: headers({ "Content-Type": "application/json" }),
        body: "{}",
        cache: "no-store",
      }),
    ]);

    if (!itemsResponse.ok) {
      throw new Error("We could not load the notes right now.");
    }
    if (!statsResponse.ok) {
      throw new Error("We could not load the wall summary right now.");
    }

    const rows = await itemsResponse.json();
    const stats = await statsResponse.json();

    const items = (Array.isArray(rows) ? rows : []).map(normalizeRow);
    const count = Number(stats && stats.count) || 0;
    const average = Number(stats && stats.average) || 0;

    return {
      items,
      stats: {
        count,
        average: count ? Math.round(average * 10) / 10 : 0,
      },
    };
  }

  async function submitNote(values) {
    if (!isReady()) throw new Error(NOT_CONNECTED);

    const payload = values || {};

    // Honeypot: pretend success for bots, store nothing.
    if (typeof payload.website === "string" && payload.website.trim() !== "") {
      return { ok: true, item: null, items: [], stats: { count: 0, average: 0 } };
    }

    const row = {
      name: String(payload.name || "").trim().replace(/\s+/g, " "),
      phone: String(payload.phone || "").trim(),
      subject: String(payload.subject || "").trim().replace(/\s+/g, " "),
      category: String(payload.category || ""),
      rating: Number(payload.rating),
      message: String(payload.message || "").replace(/\r\n/g, "\n").trim(),
    };

    const response = await fetch(`${baseUrl}/rest/v1/feedback?select=${SAFE_COLUMNS}`, {
      method: "POST",
      headers: headers({
        "Content-Type": "application/json",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(row),
    });

    if (!response.ok) {
      const { status, payload: errorBody } = await readError(response);
      const detail = describeError(errorBody);
      if (status === 401 || status === 403) {
        throw new Error("The wall cannot save notes right now. Please try again later.");
      }
      if (status === 400 || status === 422) {
        throw new Error("Please check your note and try again.");
      }
      if (detail) throw new Error("We could not post your note. Please try again.");
      throw new Error("We could not post your note. Please try again.");
    }

    let inserted = null;
    try {
      const created = await response.json();
      inserted = Array.isArray(created) && created.length ? normalizeRow(created[0]) : null;
    } catch {
      inserted = null;
    }

    const wall = await loadWall();
    const item = wall.items.find((entry) => entry.id === (inserted && inserted.id)) || inserted || null;

    return { ok: true, item, ...wall };
  }

  window.CampusPassBackend = { loadWall, submitNote };
})();
