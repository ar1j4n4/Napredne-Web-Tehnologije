import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// E2E always uses a purpose-named, loopback-only database, never DATABASE_URL.
const raw = process.env.E2E_DATABASE_URL;
if (!raw) throw new Error("E2E_DATABASE_URL is required; see .env.example");
function identity(value: string) {
  const parsed = new URL(value);
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new Error("E2E requires PostgreSQL URL");
  const host=parsed.hostname.toLowerCase();
  const db=decodeURIComponent(parsed.pathname.slice(1));
  const port=parsed.port||"5432";
  return {host,db,port,schema:parsed.searchParams.get("schema")||"public"};
}
const target=identity(raw);
if (!(["localhost","127.0.0.1","[::1]"].includes(target.host) && target.db === "mealsync_e2e"))
  throw new Error("E2E_DATABASE_URL must point to local mealsync_e2e database");
if (process.env.NODE_ENV === "production") throw new Error("Never execute E2E under NODE_ENV=production");
for (const name of ["DATABASE_URL","TEST_DATABASE_URL"]) {
  if (!process.env[name]) continue;
  const other=identity(process.env[name]!);
  const loopback=(h:string)=>["localhost","127.0.0.1","[::1]"].includes(h)?"loopback":h;
  if (loopback(other.host) === loopback(target.host) && other.port === target.port && other.db === target.db && other.schema === target.schema)
    throw new Error(`${name} and E2E_DATABASE_URL target the same database`);
}
const file=resolve(".e2e-fixture.json");
if (existsSync(file)) throw new Error("Stale .e2e-fixture.json exists; inspect and remove it before another E2E run.");
const env={...process.env,DATABASE_URL:raw,NODE_ENV:"test",CRON_ENABLED:"false",CLIENT_URL:"http://127.0.0.1:5173",VITE_API_URL:"http://127.0.0.1:4000",PORT:"4000",JWT_SECRET:randomBytes(48).toString("base64url")};
const cmd=process.platform==="win32"?"npm.cmd":"npm";
function run(args:string[]) {
  const result=spawnSync(cmd,args,{cwd:resolve("."),env,shell:process.platform==="win32",stdio:"inherit"});
  return result.status??1;
}
if (run(["run","prisma:deploy","-w","server"])!==0) process.exit(1);
if (run(["exec","--","tsx","e2e/fixtures.ts","setup"])!==0) process.exit(1);
let status=1;
try { status=run(["exec","--","playwright","test"]); }
finally {
  const cleanup=run(["exec","--","tsx","e2e/fixtures.ts","cleanup"]);
  if(cleanup!==0) {
    console.error("E2E cleanup FAILED; run cleanup using the same isolated E2E DB, do not delete arbitrary data.");
    status=1;
  }
}
process.exit(status);
