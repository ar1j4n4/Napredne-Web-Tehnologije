import { spawnSync } from "node:child_process";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  console.error("TEST_DATABASE_URL nije postavljen. Kopiraj .env.example u .env.");
  process.exit(1);
}

// Hard fail unless tests target the explicitly named isolated test DB.
// This prevents a swapped/misconfigured URL from executing destructive test fixtures on development data.
try {
  const target=new URL(testDatabaseUrl);
  if(decodeURIComponent(target.pathname.replace(/^\//, ""))!=="mealsync_test") {
    console.error("TEST_DATABASE_URL mora pokazivati isključivo na bazu mealsync_test.");
    process.exit(1);
  }
  if(!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname.toLowerCase())) {
    console.error("TEST_DATABASE_URL mora pokazivati na lokalni PostgreSQL host (localhost/127.0.0.1).");
    process.exit(1);
  }
} catch {
  console.error("TEST_DATABASE_URL nije valjan PostgreSQL URL.");
  process.exit(1);
}
if(process.env.NODE_ENV==="production") {
  console.error("Integracijski testovi ne smiju se pokretati u produkciji.");
  process.exit(1);
}

// Safeguard: two connection strings may name the same database even with
// different passwords, default ports, or harmless query parameter ordering.
function databaseIdentity(connection: string) {
  const url = new URL(connection);
  const host = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())
    ? "loopback" : url.hostname.toLowerCase();
  const port = url.port || "5432";
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const schema = url.searchParams.get("schema") || "public";
  return `${host}:${port}/${database}?schema=${schema}`;
}

if (process.env.DATABASE_URL) {
  let sameDatabase = process.env.DATABASE_URL.trim() === testDatabaseUrl.trim();
  try { sameDatabase ||= databaseIdentity(process.env.DATABASE_URL) === databaseIdentity(testDatabaseUrl); }
  catch { /* Invalid URL is handled by Prisma; exact-string safeguard still applies. */ }
  if (sameDatabase) {
    console.error("TEST_DATABASE_URL i DATABASE_URL upućuju na istu bazu. Testiranje je zaustavljeno prije migracija.");
    process.exit(1);
  }
}

const env = { ...process.env, DATABASE_URL: testDatabaseUrl, NODE_ENV: "test" };

function run(args: string[]) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env,
    shell: process.platform === "win32",
  });

  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(["run", "prisma:deploy"]);
run(["run", "test:integration:vitest"]);
