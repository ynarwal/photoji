CREATE TABLE photographer_brands (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  colour TEXT,
  website TEXT,
  logo TEXT UNIQUE,
  card TEXT UNIQUE,
  CHECK ((logo IS NULL) = (card IS NULL))
);
