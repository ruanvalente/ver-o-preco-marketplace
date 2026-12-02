import { postUploadFormData } from "@/lib/uploads/client";
import { createClient as createBrowserClient } from "@/lib/supabase/client";

import { AVATAR_BUCKET_NAME } from "../constants";
import { isAvatarPathForUser, validateAvatarFile } from "../schemas/profile.schemas";
import type { ProfileAvatarUploadResult } from "../types/profile.types";
import { updateAvatarAction } from "./profile.actions";

const AVATAR_UPLOAD_ERROR = "Não foi possível fazer upload da imagem.";
const AVATAR_PATH_ERROR = "O Storage retornou um caminho de avatar inválido.";

// Client-side version for uploads from browser
export async function uploadAvatarClient(file: File, userId: string): Promise<{
  success: boolean;
  avatarPath?: string;
  error?: string;
}> {
  try {
    const validationError = validateAvatarFile(file);
    if (validationError) {
      return { success: false, error: validationError };
    }

    const formData = new FormData();
    formData.append("file", file);

    const result = await postUploadFormData<{ avatarPath: string }>(
      "/api/uploads/avatar",
      formData,
      AVATAR_UPLOAD_ERROR
    );

    if (!result.ok) {
      return { success: false, error: result.error };
    }

    if (!isAvatarPathForUser(result.data.avatarPath, userId)) {
      return { success: false, error: AVATAR_PATH_ERROR };
    }

    return { success: true, avatarPath: result.data.avatarPath };
  } catch (error) {
    console.error("Error uploading avatar:", error);
    return { success: false, error: AVATAR_UPLOAD_ERROR };
  }
}

export async function removeObsoleteAvatarsClient(
  userId: string,
  currentAvatarPath: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = createBrowserClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError) {
      console.error("Error verifying avatar cleanup user:", authError);
      return { success: false, error: "O avatar foi atualizado, mas não foi possível remover arquivos antigos." };
    }

    if (
      !authData.user ||
      authData.user.id !== userId ||
      !isAvatarPathForUser(currentAvatarPath, authData.user.id)
    ) {
      return { success: false, error: "O avatar foi atualizado, mas não foi possível remover arquivos antigos." };
    }

    const { data: existingFiles, error: listError } = await supabase.storage
      .from(AVATAR_BUCKET_NAME)
      .list(authData.user.id);

    if (listError) {
      console.error("Error listing existing avatars:", listError);
      return { success: false, error: "O avatar foi atualizado, mas não foi possível remover arquivos antigos." };
    }

    const filesToRemove = existingFiles
      .filter((file) => /^avatar\.(jpg|jpeg|png|webp)$/i.test(file.name))
      .map((file) => `${authData.user.id}/${file.name}`)
      .filter((path) => path !== currentAvatarPath);

    if (filesToRemove.length === 0) {
      return { success: true };
    }

    const { error: removeError } = await supabase.storage
      .from(AVATAR_BUCKET_NAME)
      .remove(filesToRemove);

    if (removeError) {
      console.error("Error cleaning up old avatars:", removeError);
      return { success: false, error: "O avatar foi atualizado, mas não foi possível remover arquivos antigos." };
    }

    return { success: true };
  } catch (error) {
    console.error("Error cleaning up old avatars:", error);
    return { success: false, error: "O avatar foi atualizado, mas não foi possível remover arquivos antigos." };
  }
}

export async function updateAvatarClient(
  file: File,
  userId: string
): Promise<ProfileAvatarUploadResult> {
  try {
    const uploadResult = await uploadAvatarClient(file, userId);

    if (!uploadResult.success || !uploadResult.avatarPath) {
      return {
        success: false,
        error: uploadResult.error || "Erro ao fazer upload da imagem.",
      };
    }

    const actionResult = await updateAvatarAction(uploadResult.avatarPath);

    if (!actionResult.success) {
      return {
        success: false,
        error: actionResult.error || "Erro ao atualizar o perfil.",
      };
    }

    const cleanupResult = await removeObsoleteAvatarsClient(
      userId,
      uploadResult.avatarPath
    );

    const supabase = createBrowserClient();
    const { data } = supabase.storage
      .from(AVATAR_BUCKET_NAME)
      .getPublicUrl(uploadResult.avatarPath);

    return {
      success: true,
      avatarPath: uploadResult.avatarPath,
      avatarUrl: data.publicUrl,
      ...(cleanupResult.success
        ? {}
        : {
            cleanupError:
              cleanupResult.error ||
              "O avatar foi atualizado, mas arquivos antigos permaneceram.",
          }),
    };
  } catch {
    return { success: false, error: "Erro ao fazer upload da imagem." };
  }
}
