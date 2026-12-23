-- Search over the kept content: accent-insensitive full text (unaccent) and similar names
-- (pg_trgm), both shipped with PostgreSQL.
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
-- unaccent() is not immutable (its dictionary could change), so it can't be used in an
-- index or a generated column; this wrapper names the dictionary and is.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;
