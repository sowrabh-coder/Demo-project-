/* CampusPass — backend client for the behaviour wall.
 *
 * Calls the Worker API on the same site:
 *   GET  /api/feedback  -> { items, stats }
 *   POST /api/feedback  -> { ok, item, items, stats }
 *
 * The API reads only safe columns: id, name, subject, category, rating, message, created_at.
 * The phone number is sent on insert only and is never returned by the API.
 *
 * Exposes window.CampusPassBackend = { loadWall, submitNote }.
 * The offline intel.html build swaps this file for scripts/offline-wall.js,
 * which exposes the same two methods backed by localStorage.
 */
(() => {
  "use strict";

  const API_URL = "/api/feedback";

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

  function normalizeWall(data) {
    const items = (Array.isArray(data && data.items) ? data.items : []).map(normalizeRow);
    const stats = (data && data.stats) || {};
    const count = Number(stats.count) || 0;
    const average = Number(stats.average) || 0;
    return {
      items,
      stats: { count, average: count ? Math.round(average * 10) / 10 : 0 },
    };
  }

  async function readError(response) {
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (payload) console.error("CampusPass API error:", payload);
    const error = new Error((payload && payload.error) || "We could not complete that request. Please try again.");
    if (payload && payload.fields && typeof payload.fields === "object") error.fields = payload.fields;
    return error;
  }

  async function loadWall() {
    const response = await fetch(API_URL, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) throw await readError(response);
    return normalizeWall(await response.json());
  }

  async function submitNote(values) {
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

    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(row),
    });

    if (!response.ok) throw await readError(response);

    const data = await response.json();
    const wall = normalizeWall(data);
    const inserted = data && data.item ? normalizeRow(data.item) : null;
    const item = wall.items.find((entry) => entry.id === (inserted && inserted.id)) || inserted || null;

    return { ok: true, item, ...wall };
  }

  window.CampusPassBackend = { loadWall, submitNote };
})();
