-- A place whose exact spot could not be found is pinned at the centre of its city/area so every place is on the map;
-- this flag says that pin is approximate, and the app labels it as such. Existing places keep their positions as exact.
ALTER TABLE places ADD COLUMN location_approximate BOOLEAN NOT NULL DEFAULT FALSE;
