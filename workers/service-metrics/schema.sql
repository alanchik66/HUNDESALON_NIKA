CREATE TABLE IF NOT EXISTS daily (
  day TEXT PRIMARY KEY NOT NULL CHECK (day = date(day) AND length(day)=10),
  requests INTEGER CHECK (requests >= 0),
  errors INTEGER CHECK (errors >= 0 AND errors <= requests),
  sampled_events INTEGER CHECK (sampled_events >= 0),
  CHECK ((requests IS NULL) = (errors IS NULL)),
  CHECK (requests IS NOT NULL OR sampled_events IS NOT NULL)
) STRICT;
