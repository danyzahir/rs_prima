CREATE FUNCTION normalize_polyclinic_floor(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT regexp_replace(btrim(value), '^(lantai|lt[.]?)[[:space:]]*([0-9]+)$', 'Lantai \2', 'i');
$$;

UPDATE polyclinics
SET floor = normalize_polyclinic_floor(floor)
WHERE floor IS DISTINCT FROM normalize_polyclinic_floor(floor);

ALTER TABLE polyclinics
    ADD CONSTRAINT polyclinics_floor_normalized
    CHECK (floor = normalize_polyclinic_floor(floor));
