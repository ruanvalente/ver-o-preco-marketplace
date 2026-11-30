"use client"

import { useSearchParams } from "next/navigation"

import { FormAlert } from "@/components/ui/form-alert"

import { getAuthNotice } from "../utils/auth-notice"

/**
 * Notices carried over from redirects (for example, an expired link).
 */
export function AuthNotice() {
  const searchParams = useSearchParams()
  const notice = getAuthNotice(searchParams.get("erro"))

  if (!notice) {
    return null
  }

  return <FormAlert tone="error">{notice}</FormAlert>
}
