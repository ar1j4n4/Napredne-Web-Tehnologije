/** Explicitly opt in to seeding a local, named demo/development database. */
export function assertDemoSeedAllowed(environment: NodeJS.ProcessEnv) {
  if (environment.NODE_ENV === "production")
    throw new Error("Demo seed je zabranjen u produkciji.");
  if (environment.DEMO_SEED_CONFIRM !== "LOCAL_ONLY")
    throw new Error(
      "Za siguran demo seed postavite DEMO_SEED_CONFIRM=LOCAL_ONLY samo za ovu CMD naredbu.",
    );
  if (!environment.DATABASE_URL)
    throw new Error("DATABASE_URL nije postavljen.");

  let parsed: URL;

  try {
    parsed = new URL(environment.DATABASE_URL);
  } catch {
    throw new Error("DATABASE_URL nije valjan URL.");
  }

  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname.toLowerCase())
  )
    throw new Error("Demo seed dopušten je samo za lokalni PostgreSQL host.");

  const database = decodeURIComponent(parsed.pathname.slice(1));

  if (!["mealsync", "mealsync_demo", "mealsync_test"].includes(database))
    throw new Error(
      "Demo seed dopušten je samo za bazu mealsync, mealsync_demo ili mealsync_test.",
    );
  return database;
}
