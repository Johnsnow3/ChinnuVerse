import { z } from "zod";

export const CANONICAL_MOVIEBOX_API_BASE_URL = "https://movieboxapi.vercel.app";
export const CANONICAL_JSMOVIEBOX_API_BASE_URL = "https://jsmovieboxapi.vercel.app";

const NON_API_OR_SWAPPED_HOSTS: Record<"moviebox" | "jsmoviebox", Map<string, string>> = {
  jsmoviebox: new Map([
    [
      "https://jsmoviebox.vercel.app",
      "JSMOVIEBOX_API_BASE_URL pointed to https://jsmoviebox.vercel.app (HTTP 404 DEPLOYMENT_NOT_FOUND); resolved to verified https://jsmovieboxapi.vercel.app.",
    ],
    [
      "https://moviebox.vercel.app",
      "JSMOVIEBOX_API_BASE_URL pointed to HTML frontend https://moviebox.vercel.app; resolved to verified https://jsmovieboxapi.vercel.app.",
    ],
    [
      "https://movieboxapi.vercel.app",
      "JSMOVIEBOX_API_BASE_URL pointed to MovieBox host https://movieboxapi.vercel.app; separated to verified https://jsmovieboxapi.vercel.app to prevent silent provider mixing.",
    ],
  ]),
  moviebox: new Map([
    [
      "https://moviebox.vercel.app",
      "MOVIEBOX_API_BASE_URL pointed to HTML frontend https://moviebox.vercel.app; resolved to verified https://movieboxapi.vercel.app.",
    ],
    [
      "https://jsmoviebox.vercel.app",
      "MOVIEBOX_API_BASE_URL pointed to dead host https://jsmoviebox.vercel.app; resolved to verified https://movieboxapi.vercel.app.",
    ],
    [
      "https://jsmovieboxapi.vercel.app",
      "MOVIEBOX_API_BASE_URL pointed to JSMovieBox host https://jsmovieboxapi.vercel.app; separated to verified https://movieboxapi.vercel.app.",
    ],
  ]),
};

function resolveProviderEndpoint(
  kind: "moviebox" | "jsmoviebox",
  rawValue?: string
): { url: string; warning?: string } {
  const canonical =
    kind === "jsmoviebox"
      ? CANONICAL_JSMOVIEBOX_API_BASE_URL
      : CANONICAL_MOVIEBOX_API_BASE_URL;
  const trimmed = (rawValue || "").trim();
  if (!trimmed) return { url: canonical };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: canonical,
      warning: `${kind.toUpperCase()}_API_BASE_URL was invalid; using ${canonical}.`,
    };
  }

  const origin = parsed.origin.toLowerCase();
  const mismatchWarning = NON_API_OR_SWAPPED_HOSTS[kind].get(origin);
  if (mismatchWarning) {
    return { url: canonical, warning: mismatchWarning };
  }

  return { url: parsed.toString().replace(/\/+$/, "") };
}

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
    .default(CANONICAL_MOVIEBOX_API_BASE_URL),
  JSMOVIEBOX_API_BASE_URL: z
    .string()
    .url()
    .default(CANONICAL_JSMOVIEBOX_API_BASE_URL),
  SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  SUPABASE_ANON_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  ADMIN_BOOTSTRAP_EMAILS: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;
let cachedWarnings: string[] = [];

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in browser code.");
  }
  if (cachedEnv) return cachedEnv;

  const resolvedMovieBox = resolveProviderEndpoint(
    "moviebox",
    process.env.MOVIEBOX_API_BASE_URL
  );
  const resolvedJsMovieBox = resolveProviderEndpoint(
    "jsmoviebox",
    process.env.JSMOVIEBOX_API_BASE_URL
  );
  cachedWarnings = [
    ...(resolvedJsMovieBox.warning ? [resolvedJsMovieBox.warning] : []),
    ...(resolvedMovieBox.warning ? [resolvedMovieBox.warning] : []),
  ];

  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    APP_BASE_URL: process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    MOVIEBOX_API_BASE_URL: resolvedMovieBox.url,
    JSMOVIEBOX_API_BASE_URL: resolvedJsMovieBox.url,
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
  cachedWarnings = [];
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
 * Returns non-sensitive readiness flags and sanitized provider host metadata for /api/health.
 */
export function getSafeEnvDiagnostics() {
  const env = getServerEnv();
  const sb = getResolvedSupabaseConfig();
  return {
    environment: env.NODE_ENV,
    primaryProviderConfigured: Boolean(env.JSMOVIEBOX_API_BASE_URL),
    fallbackProviderConfigured: Boolean(env.MOVIEBOX_API_BASE_URL),
    jsmovieboxHost: new URL(env.JSMOVIEBOX_API_BASE_URL).origin,
    movieboxHost: new URL(env.MOVIEBOX_API_BASE_URL).origin,
    configWarnings: [...cachedWarnings],
    supabaseConfigured: sb.configured,
    supabaseServiceRoleConfigured: sb.hasServiceRoleKey,
  };
}
