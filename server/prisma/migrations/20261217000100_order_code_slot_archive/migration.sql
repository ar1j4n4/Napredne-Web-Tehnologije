BEGIN;

-- Arhiviranje termina bez brisanja povezanih narudžbi.
ALTER TABLE "PickupSlot"
ADD COLUMN "archivedAt" TIMESTAMP(3);

-- Novi javni broj narudžbe.
ALTER TABLE "Order"
ADD COLUMN "displayCode" VARCHAR(10);

-- Jedan dan smije imati najviše 9999 narudžbi.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT COUNT(*) AS broj
      FROM "Order"
      GROUP BY (
        (
          "createdAt" AT TIME ZONE 'UTC'
        ) AT TIME ZONE 'Europe/Zagreb'
      )::date
    ) AS dnevno
    WHERE broj > 9999
  ) THEN
    RAISE EXCEPTION 'Previše narudžbi za isti dan.';
  END IF;
END $$;

-- Postojećim narudžbama dodijeli kronološke brojeve.
WITH numbered AS (
  SELECT
    "id",

    TO_CHAR(
      (
        ("createdAt" AT TIME ZONE 'UTC')
        AT TIME ZONE 'Europe/Zagreb'
      ),
      'DDMMYY'
    ) AS prefix,

    ROW_NUMBER() OVER (
      PARTITION BY (
        (
          ("createdAt" AT TIME ZONE 'UTC')
          AT TIME ZONE 'Europe/Zagreb'
        )::date
      )
      ORDER BY "createdAt", "id"
    ) AS number

  FROM "Order"
)

UPDATE "Order" AS o
SET "displayCode" =
  numbered.prefix ||
  LPAD(numbered.number::text, 4, '0')
FROM numbered
WHERE o."id" = numbered."id";

-- Zamijeni stare interne identifikatore u porukama obavijesti.
UPDATE "Notification" AS n
SET "message" = REPLACE(
  n."message",
  o."id",
  o."displayCode"
)
FROM "Order" AS o
WHERE POSITION(o."id" IN n."message") > 0;

ALTER TABLE "Order"
ALTER COLUMN "displayCode" SET NOT NULL;

CREATE UNIQUE INDEX "Order_displayCode_key"
ON "Order"("displayCode");

COMMIT;