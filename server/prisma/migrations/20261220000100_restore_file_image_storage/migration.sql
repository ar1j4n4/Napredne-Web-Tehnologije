DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Meal"
    WHERE "imageData" IS NOT NULL
  ) THEN
    RAISE EXCEPTION
      'Meal image migration blocked: existing imageData must be backed up and cleared explicitly before migration.';
  END IF;
END $$;

ALTER TABLE "Meal"
ADD COLUMN "imageFileName" VARCHAR(64);

ALTER TABLE "Meal"
DROP COLUMN "imageData";