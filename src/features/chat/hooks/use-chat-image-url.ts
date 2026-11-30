import { useCallback, useEffect, useState } from "react"

import { getChatImageUrl } from "../services/chat-storage.service"

type UseChatImageUrlOptions = {
  path: string
  initialUrl: string | null
}

export function useChatImageUrl({
  path,
  initialUrl,
}: UseChatImageUrlOptions) {
  const [imageUrl, setImageUrl] = useState(initialUrl)
  const [attemptedUrl, setAttemptedUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(!initialUrl)
  const [error, setError] = useState<string | null>(null)

  const refreshUrl = useCallback(async () => {
    try {
      const result = await getChatImageUrl(path)

      if (!result.ok) {
        setError(result.error)
        return
      }

      setImageUrl(result.data)
    } catch (requestError) {
      console.error("[chat] refresh image URL", requestError)
      setError("Não foi possível abrir esta imagem.")
    } finally {
      setIsLoading(false)
    }
  }, [path])

  useEffect(() => {
    if (initialUrl) {
      return
    }

    let active = true

    void getChatImageUrl(path)
      .then((result) => {
        if (!active) {
          return
        }

        if (result.ok) {
          setImageUrl(result.data)
        } else {
          setError(result.error)
        }
      })
      .catch((requestError: unknown) => {
        console.error("[chat] load image URL", requestError)
        if (active) {
          setError("Não foi possível abrir esta imagem.")
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [initialUrl, path])

  const handleImageError = useCallback(() => {
    if (imageUrl && attemptedUrl !== imageUrl) {
      setAttemptedUrl(imageUrl)
      setIsLoading(true)
      setError(null)
      void refreshUrl()
      return
    }

    setError("Não foi possível carregar esta imagem.")
  }, [attemptedUrl, imageUrl, refreshUrl])

  const retry = useCallback(() => {
    setAttemptedUrl(null)
    setIsLoading(true)
    setError(null)
    void refreshUrl()
  }, [refreshUrl])

  return {
    imageUrl,
    attemptedUrl,
    isLoading,
    error,
    handleImageError,
    retry,
  }
}
