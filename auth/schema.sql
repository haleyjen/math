CREATE TABLE IF NOT EXISTS math_registration (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  client TEXT NOT NULL,
  slug TEXT NOT NULL,
  iv TEXT NOT NULL,
  wrapped TEXT NOT NULL
);
