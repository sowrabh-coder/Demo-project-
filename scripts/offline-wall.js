/* CampusPass — offline behaviour wall.
   This file is inlined into intel.html. It answers /api/feedback from
   localStorage, so the wall works without a server or an internet connection.
   Phone numbers stay in local storage and are never returned to the wall. */
(() => {
  "use strict";

  const STORAGE_KEY = "campuspass.intel.wall.v1";
  const MAX_ITEMS = 12;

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

  const storeNote = document.getElementById("wallStoreNote");
  let memoryState = null;
  let persistent = true;

  function showStorageWarning() {
    if (!storeNote) return;
    storeNote.textContent =
      "Offline copy: this browser blocked local saving, so new notes stay only until you close this page. Phone numbers are never shown on the wall.";
  }

  function seedState() {
    const now = Date.now();
    const items = SEED_NOTES.map((note, index) => ({
      id: index + 1,
      name: note.name,
      phone: note.phone,
      category: note.category,
      rating: note.rating,
      message: note.message,
      created_at: new Date(now - note.daysAgo * 86400000 - index * 3600000).toISOString(),
      is_seed: 1,
    }));
    return { version: 1, nextId: items.length + 1, items };
  }

  function isValidState(state) {
    if (!state || typeof state !== "object" || state.version !== 1 || !Array.isArray(state.items)) {
      return false;
    }
    return state.items.every(
      (item) =>
        item &&
        Number.isFinite(Number(item.id)) &&
        typeof item.name === "string" &&
        typeof item.message === "string" &&
        typeof item.category === "string" &&
        Number.isFinite(Number(item.rating)) &&
        Number.isFinite(Date.parse(item.created_at))
    );
  }

  function saveState(state) {
    memoryState = state;
    if (!persistent) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      persistent = false;
      showStorageWarning();
    }
  }

  function readState() {
    if (memoryState) return memoryState;

    let raw = null;
    if (persistent) {
      try {
        raw = window.localStorage.getItem(STORAGE_KEY);
      } catch (error) {
        persistent = false;
        showStorageWarning();
      }
    }

    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (isValidState(parsed)) {
          memoryState = parsed;
          return memoryState;
        }
      } catch (error) {
        // Replace damaged local data with a fresh demo wall.
      }
    }

    const fresh = seedState();
    memoryState = fresh;
    saveState(fresh);
    return fresh;
  }

  function readWall(state) {
    const all = Array.isArray(state.items) ? state.items : [];
    const sorted = all.slice().sort((a, b) => Number(b.id) - Number(a.id));
    const items = sorted.slice(0, MAX_ITEMS).map((row) => ({
      id: Number(row.id),
      name: row.name,
      category: row.category,
      rating: Number(row.rating),
      message: row.message,
      created_at: row.created_at,
    }));
    const count = all.length;
    const total = all.reduce((sum, row) => sum + (Number(row.rating) || 0), 0);

    return {
      items,
      stats: {
        count,
        average: count ? Math.round((total / count) * 10) / 10 : 0,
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

  function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }

  async function handlePost(init) {
    let payload;
    try {
      payload = JSON.parse(String(init && init.body != null ? init.body : ""));
    } catch (error) {
      return jsonResponse({ error: "We could not read that note. Please try again." }, 400);
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return jsonResponse({ error: "We could not read that note. Please try again." }, 400);
    }

    // Match the live site's honeypot behaviour: pretend success, store nothing.
    if (typeof payload.website === "string" && payload.website.trim() !== "") {
      return jsonResponse({ ok: true, item: null, items: [], stats: { count: 0, average: 0 } }, 201);
    }

    const { data, fields } = validateSubmission(payload);
    if (Object.keys(fields).length) {
      return jsonResponse({ error: "Please fix the highlighted fields and try again.", fields }, 422);
    }

    const state = readState();
    const highestId = state.items.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0);
    const newId = Math.max(Number(state.nextId) || 0, highestId + 1);
    const item = {
      id: newId,
      name: data.name,
      phone: data.phone,
      category: data.category,
      rating: data.rating,
      message: data.message,
      created_at: new Date().toISOString(),
      is_seed: 0,
    };

    const nextState = {
      version: 1,
      nextId: newId + 1,
      items: state.items.concat(item),
    };
    saveState(nextState);

    const wall = readWall(nextState);
    return jsonResponse(
      { ok: true, item: wall.items.find((entry) => entry.id === newId) || null, ...wall },
      201
    );
  }

  const nativeFetch = typeof window.fetch === "function" ? window.fetch.bind(window) : null;

  window.fetch = function offlineFetch(input, init) {
    const options = init || {};
    let rawUrl = "";
    if (typeof input === "string") rawUrl = input;
    else if (input && typeof input.url === "string") rawUrl = input.url;

    let pathname = rawUrl;
    try {
      pathname = new URL(rawUrl, window.location.href).pathname;
    } catch (error) {
      pathname = rawUrl;
    }

    if (pathname === "/api/feedback") {
      const method = String(options.method || (input && input.method) || "GET").toUpperCase();
      if (method === "GET") {
        return Promise.resolve(jsonResponse({ ok: true, ...readWall(readState()) }));
      }
      if (method === "POST") return handlePost(options);
      return Promise.resolve(jsonResponse({ error: "Method not allowed." }, 405));
    }

    if (nativeFetch) return nativeFetch(input, init);
    return Promise.reject(new TypeError("This is an offline copy."));
  };
})();
