// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { getSupabaseKey, hasSupabaseEnv } from "./env"

const KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SUPABASE_KEY",
] as const

describe("getSupabaseKey", () => {
  beforeEach(() => {
    for (const key of KEYS) vi.stubEnv(key, "")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("prefers the publishable key over the legacy aliases", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_KEY", "key")

    expect(getSupabaseKey()).toBe("publishable")
  })

  it("falls back to the legacy anon key when no publishable key is set", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_KEY", "key")

    expect(getSupabaseKey()).toBe("anon")
  })

  it("falls back to the legacy key alias when no other key is set", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_KEY", "key")

    expect(getSupabaseKey()).toBe("key")
  })

  it("returns undefined when no key is set", () => {
    for (const key of KEYS) delete process.env[key]

    expect(getSupabaseKey()).toBeUndefined()
  })
})

describe("hasSupabaseEnv", () => {
  beforeEach(() => {
    for (const key of KEYS) vi.stubEnv(key, "")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("is true when the URL and the publishable key from .env.example are set", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://seu-projeto.supabase.co")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "your-supabase-public-key")

    expect(hasSupabaseEnv()).toBe(true)
  })

  it("is false when the key is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://seu-projeto.supabase.co")

    expect(hasSupabaseEnv()).toBe(false)
  })

  it("is false when the URL is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "your-supabase-public-key")

    expect(hasSupabaseEnv()).toBe(false)
  })
})
