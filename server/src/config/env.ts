import { z } from "zod";
const envSchema=z.object({NODE_ENV:z.enum(["development","test","production"]).default("development"),PORT:z.coerce.number().int().positive().default(4000),CLIENT_URL:z.string().url().default("http://localhost:5173"),CRON_ENABLED:z.enum(["true","false"]).default("false").transform(v=>v==="true"),JWT_SECRET:z.string().min(16)});
export const env=envSchema.parse(process.env);
