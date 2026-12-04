// Precedência canônica das chaves públicas do Supabase (ver README.md
// passo 4 e .env.example): NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY é a forma
// preferida; NEXT_PUBLIC_SUPABASE_ANON_KEY e NEXT_PUBLIC_SUPABASE_KEY são
// aliases legadas, aceitas apenas como fallback. Defina apenas uma delas.
export function getSupabaseKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_KEY
  );
}

export function hasSupabaseEnv() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && getSupabaseKey());
}
