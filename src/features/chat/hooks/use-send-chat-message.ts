import { useCallback, useEffect, useRef, useState } from "react"

import { validateChatImageFile } from "../schemas/chat.schemas"
import {
  sendChatImageAction,
  sendChatTextAction,
} from "../services/chat.actions"
import {
  deleteChatImage,
  uploadChatImage,
} from "../services/chat-storage.service"
import type { ChatMessage } from "../types/chat.types"

type UseSendChatMessageOptions = {
  conversationId: string
  userId: string
  onMessageSent: (message: ChatMessage) => void
  onStopTyping: () => void
  onImageCleared?: () => void
}

export function useSendChatMessage({
  conversationId,
  userId,
  onMessageSent,
  onStopTyping,
  onImageCleared,
}: UseSendChatMessageOptions) {
  const [text, setText] = useState("")
  const [image, setImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const previewUrlRef = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
    }
  }, [])

  const clearImageSelection = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }

    setPreviewUrl(null)
    setImage(null)
    onImageCleared?.()
  }, [onImageCleared])

  const selectImage = useCallback((file: File) => {
    const validation = validateChatImageFile(file)

    if (!validation.ok) {
      setError(validation.error)
      return false
    }

    setError(null)
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
    }
    const url = URL.createObjectURL(file)
    previewUrlRef.current = url
    setPreviewUrl(url)
    setImage(file)
    return true
  }, [])

  const handleTextChange = useCallback((value: string) => {
    setText(value)
  }, [])

  const sendMessage = useCallback(async () => {
    const content = text.trim()

    if ((!content && !image) || isSending) {
      return false
    }

    setIsSending(true)
    setError(null)
    onStopTyping()
    let uploadedPath: string | null = null

    try {
      if (image) {
        const upload = await uploadChatImage(conversationId, userId, image)

        if (!upload.ok) {
          setError(upload.error)
          return false
        }
        uploadedPath = upload.data

        const sentImage = await sendChatImageAction(
          conversationId,
          upload.data,
        )

        if (!sentImage.ok) {
          const cleanup = await deleteChatImage(upload.data)
          if (cleanup.ok) {
            uploadedPath = null
          }
          setError(
            cleanup.ok
              ? sentImage.error
              : `${sentImage.error} A imagem poderá permanecer armazenada temporariamente.`,
          )
          return false
        }

        uploadedPath = null
        onMessageSent(sentImage.data)
        clearImageSelection()
      }

      if (content) {
        const sentText = await sendChatTextAction(conversationId, content)

        if (!sentText.ok) {
          setError(sentText.error)
          return false
        }

        onMessageSent(sentText.data)
        setText("")
        return true
      }

      return false
    } catch (sendError) {
      console.error("[chat] send message", sendError)
      if (uploadedPath) {
        const cleanup = await deleteChatImage(uploadedPath)
        setError(
          cleanup.ok
            ? "Não foi possível enviar a mensagem. Tente novamente."
            : "Não foi possível enviar a mensagem e a imagem poderá permanecer armazenada temporariamente.",
        )
      } else {
        setError("Não foi possível enviar a mensagem. Tente novamente.")
      }
      return false
    } finally {
      setIsSending(false)
    }
  }, [
    clearImageSelection,
    conversationId,
    image,
    isSending,
    onMessageSent,
    onStopTyping,
    text,
    userId,
  ])

  return {
    text,
    handleTextChange,
    image,
    previewUrl,
    error,
    isSending,
    selectImage,
    clearImageSelection,
    sendMessage,
  }
}
