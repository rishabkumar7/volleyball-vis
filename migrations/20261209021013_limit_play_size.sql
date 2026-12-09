-- limit play size
-- A beat is a JSON object; the built-in lesson steps are 1-6 KB. Cap saved plays at 64 KB so a
-- runaway or hostile client can't fill the database, and refuse anything that isn't an object.
alter table public.plays
  add constraint plays_beat_is_object check (jsonb_typeof(beat) = 'object'),
  add constraint plays_beat_size check (octet_length(beat::text) <= 65536);
