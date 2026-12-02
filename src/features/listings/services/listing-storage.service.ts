import { postUploadFormData } from "@/lib/uploads/client"
import { createClient } from "@/lib/supabase/client"

import { LISTING_IMAGE_BUCKET } from "../constants"

const UPLOAD_ERROR = "Não foi possível enviar a imagem. Tente novamente."

export type UploadedListingImage = {
  storagePath: string
  url: string
}

export type UploadListingImageResult =
  | { ok: true; data: UploadedListingImage }
  | { ok: false; error: string }

/**
 * Envia uma imagem do navegador para a rota de upload da aplicação.
 *
 * A validação de conteúdo e o caminho são resolvidos no servidor a partir da
 * sessão; o cliente apenas transporta o arquivo. As checagens locais que
 * restarem no fluxo são UX, não fronteira de segurança.
 */
export async function uploadListingImage(
  file: File,
): Promise<UploadListingImageResult> {
  const formData = new FormData()
  formData.append("file", file)

  return postUploadFormData<UploadedListingImage>(
    "/api/uploads/listings",
    formData,
    UPLOAD_ERROR,
  )
}

/**
 * Remove uma imagem recém-enviada que ainda não foi associada a um anúncio.
 *
 * Imagens já persistidas são removidas pelo servidor somente depois que a
 * substituição do conjunto de imagens é confirmada no banco.
 */
export async function deleteListingImage(
  storagePath: string,
): Promise<{ ok: boolean }> {
  try {
    const supabase = createClient()
    const { error } = await supabase.storage
      .from(LISTING_IMAGE_BUCKET)
      .remove([storagePath])

    if (error) {
      console.error("[listings] deleteListingImage", error)
      return { ok: false }
    }

    return { ok: true }
  } catch (error) {
    console.error("[listings] deleteListingImage", error)
    return { ok: false }
  }
}
