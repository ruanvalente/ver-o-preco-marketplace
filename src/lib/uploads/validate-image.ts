import { detectImageHeader } from "./image-header";
import type {
  UploadImageFamily,
  UploadImageRules,
  UploadResult,
  ValidatedImage,
} from "./types";

const FAMILY_DETAILS: Record<
  UploadImageFamily,
  {
    mimeType: ValidatedImage["mimeType"];
    extension: ValidatedImage["extension"];
  }
> = {
  jpeg: { mimeType: "image/jpeg", extension: "jpg" },
  png: { mimeType: "image/png", extension: "png" },
  webp: { mimeType: "image/webp", extension: "webp" },
};

function familyForMimeType(mimeType: string): UploadImageFamily | null {
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") {
    return "jpeg";
  }

  if (mimeType === "image/png") {
    return "png";
  }

  if (mimeType === "image/webp") {
    return "webp";
  }

  return null;
}

function failure(
  code:
    | "unsupported_type"
    | "signature_mismatch"
    | "empty"
    | "too_large"
    | "corrupt"
    | "invalid_dimensions",
  error: string,
  byteLength?: number,
): UploadResult<ValidatedImage> {
  return { ok: false, code, error, byteLength };
}

/**
 * Validates an uploaded image before any Storage write.
 *
 * Order is fail-closed: declared MIME, declared size, effective bytes, real
 * signature, declared/detected family match and finally dimensions. Client
 * checks remain UX only; this pipeline is the server boundary.
 */
export async function validateUploadImage(
  file: Blob,
  rules: UploadImageRules,
): Promise<UploadResult<ValidatedImage>> {
  const declaredMimeType = (file.type.split(";")[0] ?? "").trim().toLowerCase();

  if (!rules.allowedMimeTypes.includes(declaredMimeType)) {
    return failure("unsupported_type", rules.messages.unsupportedType, file.size);
  }

  if (file.size <= 0) {
    return failure("empty", rules.messages.empty, file.size);
  }

  if (file.size > rules.maxBytes) {
    return failure("too_large", rules.messages.tooLarge, file.size);
  }

  let buffer: ArrayBuffer;

  try {
    buffer = await file.arrayBuffer();
  } catch {
    return failure("corrupt", rules.messages.corrupt, file.size);
  }

  const bytes = new Uint8Array(buffer);

  if (bytes.byteLength <= 0) {
    return failure("empty", rules.messages.empty, bytes.byteLength);
  }

  if (bytes.byteLength > rules.maxBytes) {
    return failure("too_large", rules.messages.tooLarge, bytes.byteLength);
  }

  const header = detectImageHeader(bytes);

  if (!header.ok) {
    return header.reason === "invalid_dimensions"
      ? failure("invalid_dimensions", rules.messages.corrupt, bytes.byteLength)
      : failure("corrupt", rules.messages.corrupt, bytes.byteLength);
  }

  if (familyForMimeType(declaredMimeType) !== header.family) {
    return failure(
      "signature_mismatch",
      rules.messages.unsupportedType,
      bytes.byteLength,
    );
  }

  if (
    header.width < 1 ||
    header.height < 1 ||
    header.width > rules.maxDimension ||
    header.height > rules.maxDimension ||
    header.width * header.height > rules.maxPixels
  ) {
    return failure("invalid_dimensions", rules.messages.corrupt, bytes.byteLength);
  }

  const details = FAMILY_DETAILS[header.family];

  return {
    ok: true,
    data: {
      bytes,
      family: header.family,
      mimeType: details.mimeType,
      extension: details.extension,
      width: header.width,
      height: header.height,
    },
  };
}
