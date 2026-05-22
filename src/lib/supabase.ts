import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string) || "";
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || "";

export const isConfigured = !!supabaseUrl && !!supabaseAnonKey;

export const supabase = isConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : (null as any);

export const FUNCTIONS_URL = supabaseUrl ? `${supabaseUrl}/functions/v1` : "";
export const ANON_KEY = supabaseAnonKey;

export async function callEdgeFunction<T>(
  slug: string,
  body: Record<string, unknown>
): Promise<T> {
  const res = await fetch(`${FUNCTIONS_URL}/${slug}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${ANON_KEY}`,
      Apikey: ANON_KEY,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(err.error ?? err.message ?? "Edge function error");
  }

  return res.json();
}
