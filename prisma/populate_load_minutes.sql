-- Populate load_minutes using minutes_per_m3 (fallback 5) and volume_m3
-- Run this AFTER applying the Prisma migration
UPDATE "Delivery"
SET load_minutes = CEIL(COALESCE(minutes_per_m3, 5) * COALESCE(volume_m3, 0))
WHERE load_minutes IS NULL;

-- Optionally set minutes_per_m3 to 5 where missing
UPDATE "Delivery"
SET minutes_per_m3 = 5
WHERE minutes_per_m3 IS NULL;