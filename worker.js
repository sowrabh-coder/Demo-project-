/**
 * CampusPass Worker
 * Serves the static single-page site from the ASSETS binding.
 * The behaviour wall backend lives in Supabase (see supabase/schema.sql and
 * public/supabase-config.js). This worker holds no API routes and no database.
 */

export default {
  async fetch(request, env) {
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
