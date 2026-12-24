/* CampusPass — Supabase connection settings.
 *
 * In the Supabase dashboard, open Project Settings → API:
 *   1. Copy the "Project URL" into supabaseUrl.
 *   2. Copy the "anon public" key into supabaseAnonKey.
 *
 * Then run supabase/schema.sql once in the Supabase SQL Editor.
 *
 * The anon key is safe to publish with a static site. Row Level Security
 * and column grants in supabase/schema.sql protect the table and keep the
 * phone column private. Never put the service_role key in this file.
 */
window.CAMPUSPASS_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
  supabaseAnonKey: "YOUR-SUPABASE-ANON-PUBLIC-KEY",
};
