/**
 * Shared limits and storage configuration for the listings module.
 *
 * These values are used by client validation, server validation and the
 * browser upload service, so they live in one place instead of drifting apart.
 */

export const LISTING_TITLE_MIN_LENGTH = 3
export const LISTING_TITLE_MAX_LENGTH = 120
export const LISTING_DESCRIPTION_MAX_LENGTH = 5000
export const LISTING_NEIGHBORHOOD_MAX_LENGTH = 80
export const LISTING_PRICE_MAX = 9_999_999_999.99

export const LISTING_IMAGE_BUCKET = "product-images"
export const LISTING_IMAGE_MAX_COUNT = 8
export const LISTING_IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const LISTING_IMAGE_MAX_ALT_LENGTH = 200
/**
 * Largest side of a listing image, in pixels.
 *
 * 8_192 covers the widest side of current phone sensors (8K stills are
 * ~8_000 px wide) while keeping absurd values out: the header parser only
 * reads dimensions, so the cap is a sanity bound, not a memory guard — the
 * 5 MB file cap is what bounds the bytes actually read. The catalog never
 * renders wider than ~1_200 px, so anything above this is downscaled
 * before it is useful anyway.
 */
export const LISTING_IMAGE_MAX_DIMENSION = 8_192
/**
 * Maximum pixel count of a listing image.
 *
 * 64_000_000 covers 50 MP sensors (~8_064 x 6_048) with headroom and rejects
 * the 100 MP+ files whose dimensions exist only to inflate the header.
 * Together with the 5 MB file cap this keeps uploads in the range a phone
 * photo plausibly occupies.
 */
export const LISTING_IMAGE_MAX_PIXELS = 64_000_000

/**
 * How long an unreferenced Storage object is kept before the orphan sweep
 * may delete it. 24 hours is long enough for a seller to retry a failed
 * create/edit (createListing deliberately keeps uploaded files so a retry
 * can reuse them) and short enough that abandoned uploads do not
 * accumulate indefinitely.
 */
export const LISTING_ORPHAN_GRACE_HOURS = 24
/** Maximum objects removed in a single Storage `remove` call. */
export const LISTING_ORPHAN_BATCH_SIZE = 100
/** Maximum objects the orphan sweep deletes in one run. */
export const LISTING_ORPHAN_MAX_DELETED_PER_RUN = 1_000
/** Attempts for a best-effort Storage removal before it is left to the sweep. */
export const LISTING_STORAGE_REMOVE_ATTEMPTS = 3

export const LISTING_IMAGE_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
] as const

export const LISTING_IMAGE_ALLOWED_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
] as const

export type ListingImageMimeType =
  (typeof LISTING_IMAGE_ALLOWED_MIME_TYPES)[number]

export const LISTING_IMAGE_ACCEPT = LISTING_IMAGE_ALLOWED_MIME_TYPES.join(",")

export const LISTING_IMAGE_HELP_TEXT =
  "Até 8 imagens em JPG, PNG ou WebP, com no máximo 5 MB cada."
