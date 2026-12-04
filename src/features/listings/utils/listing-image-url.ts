export const LISTING_IMAGE_ROUTE = "/api/listing-images"

export function getListingImageUrl(storagePath: string): string {
  if (!storagePath || storagePath.startsWith("/") || /^https?:\/\//i.test(storagePath)) {
    return storagePath
  }

  return `${LISTING_IMAGE_ROUTE}?path=${encodeURIComponent(storagePath)}`
}
