-- Preferences are always an object. Some came from the import as a JSON string, and changing
-- one then made a list of the old string and each change: here they're merged back, in order
-- (the last value of each preference wins), without nulls.
UPDATE "users" SET "settings" = ("settings" #>> '{}')::jsonb WHERE jsonb_typeof("settings") = 'string';
--> statement-breakpoint
UPDATE "users" SET "settings" = coalesce((
  SELECT jsonb_strip_nulls(jsonb_object_agg("key", "value"))
  FROM (
    SELECT DISTINCT ON ("key") "key", "value"
    FROM jsonb_array_elements("users"."settings") WITH ORDINALITY AS "item"("element", "n"),
      jsonb_each(CASE WHEN jsonb_typeof("element") = 'string' THEN ("element" #>> '{}')::jsonb ELSE "element" END)
    ORDER BY "key", "n" DESC
  ) AS "last"
), '{}'::jsonb) WHERE jsonb_typeof("settings") = 'array';
--> statement-breakpoint
UPDATE "users" SET "settings" = '{}'::jsonb WHERE jsonb_typeof("settings") <> 'object';
