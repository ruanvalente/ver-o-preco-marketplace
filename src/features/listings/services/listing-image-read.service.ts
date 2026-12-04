import { createClient } from "@/lib/supabase/server"
import { LISTING_IMAGE_BUCKET } from "../constants"
import { isListingImageExtensionAllowed } from "../schemas/listing.schemas"

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function isListingImageObjectPath(path: string): boolean {
  const [folder, name, ...rest] = path.split("/")

  return (
    path.length <= 512 &&
    UUID_PATTERN.test(folder) &&
    !!name &&
    rest.length === 0 &&
    name.includes(".") &&
    !name.includes("\\") &&
    [...name].every((character) => {
      const code = character.charCodeAt(0)
      return code >= 32 && code !== 127
    }) &&
    isListingImageExtensionAllowed(name)
  )
}

export async function downloadListingImage(path: string, signal: AbortSignal) {
  const supabase = await createClient()
  const encodedPath = path.split("/").map(encodeURIComponent).join("/")

  return supabase.storage
    .from(LISTING_IMAGE_BUCKET)
    .download(encodedPath, { cacheNonce: crypto.randomUUID() }, { cache: "no-store", signal })
}
