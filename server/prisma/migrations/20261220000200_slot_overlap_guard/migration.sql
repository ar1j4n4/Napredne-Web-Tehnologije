ALTER TABLE "PickupSlot"
ADD CONSTRAINT "PickupSlot_valid_interval"
CHECK ("endAt" > "startAt");

ALTER TABLE "PickupSlot"
ADD CONSTRAINT "PickupSlot_no_time_overlap"
EXCLUDE USING gist (
  tsrange("startAt", "endAt", '[]') WITH &&
)
WHERE ("archivedAt" IS NULL);