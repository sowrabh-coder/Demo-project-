-- CampusPass — test database structure for the /sql page only (Cloudflare D1 / SQLite).
-- This table is separate from the behaviour wall feedback table.
-- Run it on the database with:
--   npx wrangler d1 execute campuspass-db --remote --file=sql/test-schema.sql
-- or for local development:
--   npx wrangler d1 execute campuspass-db --local --file=sql/test-schema.sql

create table if not exists test_students (
  id integer primary key,
  roll_no text not null unique,
  name text not null,
  course text not null,
  semester integer not null,
  email text not null,
  city text not null
);

-- Demo seed: fixed ids 1-5, so running this file again does nothing.
insert or ignore into test_students (id, roll_no, name, course, semester, email, city)
values
  (1, 'STU2026001', 'Aarav Mehta', 'BCA', 1, 'aarav.mehta@example.edu', 'Pune'),
  (2, 'STU2026002', 'Diya Sharma', 'BBA', 1, 'diya.sharma@example.edu', 'Jaipur'),
  (3, 'STU2026003', 'Ishan Verma', 'BSc', 1, 'ishan.verma@example.edu', 'Bhopal'),
  (4, 'STU2026004', 'Kavya Reddy', 'BCA', 1, 'kavya.reddy@example.edu', 'Hyderabad'),
  (5, 'STU2026005', 'Arjun Nair', 'BCom', 1, 'arjun.nair@example.edu', 'Kochi');
