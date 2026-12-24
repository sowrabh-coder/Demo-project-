-- CampusPass — SQL schema for the behaviour wall (Cloudflare D1 / SQLite).
-- Run it on the database with:
--   npx wrangler d1 execute campuspass-db --remote --file=sql/schema.sql
-- or for local development:
--   npx wrangler d1 execute campuspass-db --local --file=sql/schema.sql

create table if not exists feedback (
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
);

create index if not exists feedback_created_at_idx on feedback (created_at desc);

-- If your database already has an old feedback table, run this once first:
--   alter table feedback add column subject text not null default 'Campus community';

-- Demo seed: fixed ids 1-5, so running this file again does nothing.
insert or ignore into feedback (id, name, phone, subject, category, rating, message, created_at, is_seed)
values
  (
    1,
    'Priya Nair',
    '+919876543210',
    'Aarav Mehta (STU2026001)',
    'Helping others',
    5,
    'Stayed back after the database lab and walked our whole group through the joins we missed. So patient and clear.',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'),
    1
  ),
  (
    2,
    'Rohan Das',
    '+919876543211',
    'Aarav Mehta (STU2026001)',
    'Teamwork',
    5,
    'Took the lead on our CodeSprint presentation, shared every slide early and made sure all four of us spoke.',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days'),
    1
  ),
  (
    3,
    'Meera Iyer',
    '+919876543212',
    'Aarav Mehta (STU2026001)',
    'Kindness & respect',
    5,
    'Checked in on me during exam week and shared her notes without being asked. That kindness made a real difference.',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days'),
    1
  ),
  (
    4,
    'Kabir Shah',
    '+919876543213',
    'Aarav Mehta (STU2026001)',
    'Class participation',
    4,
    'Always asks the question the rest of us are thinking about. Our morning lectures are livelier because of him.',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days'),
    1
  ),
  (
    5,
    'Ananya Rao',
    '+919876543214',
    'Aarav Mehta (STU2026001)',
    'Leadership',
    5,
    'Coordinated the library clean-up drive calmly and made sure every volunteer had a task and a break.',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-13 days'),
    1
  );
