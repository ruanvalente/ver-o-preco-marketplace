import { isListingImageMimeType } from "@/features/listings/schemas/listing.schemas"
import {
  downloadListingImage,
  isListingImageObjectPath,
} from "@/features/listings/services/listing-image-read.service"

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
}

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path")
  if (!path || !isListingImageObjectPath(path)) {
    return new Response(null, { status: 404, headers })
  }

  try {
    const { data, error } = await downloadListingImage(path, request.signal)

    if (error && (error.status ?? 500) >= 500) {
      return new Response(null, { status: 502, headers })
    }

    if (!data || !isListingImageMimeType(data.type)) {
      return new Response(null, { status: 404, headers })
    }

    return new Response(data, {
      headers: { ...headers, "Content-Type": data.type },
    })
  } catch {
    return new Response(null, { status: 502, headers })
  }
}
