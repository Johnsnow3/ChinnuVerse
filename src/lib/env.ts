import { z } from "zod";

/**
 * Server-only environment validation.
 * Import ONLY from server components, route handlers, and server modules.
 */
const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  MOVIEBOX_API_BASE_URL: z
    .string()
    .url()
    .default("https://movieboxapi.vercel.app"),
  JSMOVIEBOX_API_BASE_URL: z
    .string()
    .url()
    .default("https://jsmovieboxapi.vercel.app"),
  SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  SUPABASE_ANON_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  ADMIN_BOOTSTRAP_EMAILS: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in browser code.");
  }
  if (cachedEnv) return cachedEnv;

  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    APP_BASE_URL: process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    MOVIEBOX_API_BASE_URL:
      process.env.MOVIEBOX_API_BASE_URL || "https://movieboxapi.vercel.app",
    JSMOVIEBOX_API_BASE_URL:
      process.env.JSMOVIEBOX_API_BASE_URL || "https://jsmovieboxapi.vercel.app",
    SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ADMIN_BOOTSTRAP_EMAILS: process.env.ADMIN_BOOTSTRAP_EMAILS,
  });

  if (!parsed.success) {
    throw new Error(
      `Invalid server environment configuration: ${parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`
    );
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetServerEnvCacheForTest(): void {
  cachedEnv = null;
}

export function getResolvedSupabaseConfig(): {
  configured: boolean;
  url: string;
  anonKey: string;
  hasServiceRoleKey: boolean;
} {
  const env = getServerEnv();
  const url = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL).trim();
  const anonKey = (
    env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ).trim();
  const hasServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY.trim().length > 0;

  return {
    configured: Boolean(url && anonKey),
    url,
    anonKey,
    hasServiceRoleKey,
  };
}

export function getAdminBootstrapEmails(): string[] {
  const env = getServerEnv();
  return env.ADMIN_BOOTSTRAP_EMAILS.split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Returns non-sensitive readiness flags for /api/health.
 */
export function getSafeEnvDiagnostics() {
  const env = getServerEnv();
  const sb = getResolvedSupabaseConfig();
  return {
    environment: env.NODE_ENV,
    primaryProviderConfigured: Boolean(env.MOVIEBOX_API_BASE_URL),
    fallbackProviderConfigured: Boolean(env.JSMOVIEBOX_API_BASE_URL),
    supabaseConfigured: sb.configured,
    supabaseServiceRoleConfigured: sb.hasServiceRoleKey,
  };
}
