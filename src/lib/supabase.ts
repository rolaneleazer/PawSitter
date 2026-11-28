import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let supabaseAdminClient: SupabaseClient | null = null;

function resolveSupabaseUrl(): string | undefined {
  return (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    undefined
  );
}

function resolveSupabasePublicKey(): string | undefined {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    undefined
  );
}

function resolveSupabaseServerKey(): string | undefined {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    resolveSupabasePublicKey()
  );
}

export function isSupabaseSdkConfigured(): boolean {
  return Boolean(resolveSupabaseUrl() && resolveSupabaseServerKey());
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = resolveSupabaseUrl();
  const key = resolveSupabaseServerKey();
  if (!url || !key) {
    return null;
  }
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseAdminClient;
}

export function getSupabaseConfigSummary() {
  const url = resolveSupabaseUrl();
  const publicKey = resolveSupabasePublicKey();
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  return {
    urlConfigured: Boolean(url),
    publicKeyConfigured: Boolean(publicKey),
    secretKeyConfigured: Boolean(secretKey),
    sdkReady: Boolean(url && (secretKey || publicKey)),
    urlPreview: url || null,
  };
}
