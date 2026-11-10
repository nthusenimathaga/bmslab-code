-- A brief now describes any kind of app: what it does is a list of features and its rules are a
-- list too. Briefs stored with the four fixed booking rules are moved to that shape.
UPDATE "briefs"
SET "data" = ("data" - 'appType') || jsonb_build_object(
  'features', '[]'::jsonb,
  'rules', coalesce((
    SELECT jsonb_agg(jsonb_build_object('name', initcap(r.key), 'detail', r.value))
    FROM jsonb_each_text("data" -> 'rules') AS r
    WHERE r.value IS NOT NULL AND lower(r.value) <> 'none'
  ), '[]'::jsonb)
)
WHERE jsonb_typeof("data" -> 'rules') = 'object';
