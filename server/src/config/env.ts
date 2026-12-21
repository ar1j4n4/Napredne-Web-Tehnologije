import { z } from "zod";

/** No publicly shipped or trivially guessed key may sign a session, in ANY environment. */
export function validateJwtSecret(secret: string): boolean {
  const known = /generate_a_unique|generate.*secret|replace|placeholder|changeme|change-me|your[-_ ]?secret|example|sample|mealsync123|development-secret/i;

  return Buffer.byteLength(secret, "utf8") >= 32 && !known.test(secret) &&
    new Set(secret).size >= 12 && !/^(.)\1+$/.test(secret);
}

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_URL: z.string().url().default("http://localhost:5173"),
  CRON_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  MEAL_IMAGE_DIR: z.string().min(1).optional(),
  JWT_SECRET: z.string().refine(validateJwtSecret, "JWT_SECRET mora biti nasumičan ključ od barem 32 bajta, a ne javni primjer."),
});

export const env = envSchema.parse(process.env);
