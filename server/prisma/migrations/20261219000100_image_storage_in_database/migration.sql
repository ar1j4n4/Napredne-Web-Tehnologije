ALTER TABLE "Meal"
DROP COLUMN "imageFileName",
ADD COLUMN "imageData" BYTEA,
ADD COLUMN "imageUpdatedAt" TIMESTAMP(3);