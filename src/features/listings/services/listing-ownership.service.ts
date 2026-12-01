import type { AuthUser } from "@/features/auth/types/auth.types";
import { requireUser } from "@/features/auth/services/session.service";

import { isListingOwnedBy } from "./listing.service";

export type OwnershipResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: "not-owner" | "unavailable" };

/**
 * Garante que o usuário autenticado é o proprietário do anúncio informado.
 *
 * Double-check de propriedade: a autenticação é validada por `requireUser` e a
 * posse do anúncio é conferida contra o `seller_id` do banco. Assim, mesmo se a
 * RLS falhar, a camada de aplicação continua negando acesso com um erro amigável.
 *
 * O motivo da negação volta em `reason`: `not-owner` para anúncio inexistente ou
 * alheio (sem distinguir os dois, para não enumerar anúncios) e `unavailable`
 * para falha transitória de banco, que o chamador traduz em erro com retry.
 */
export async function requireOwnership(
  currentPath: string,
  listingId: string,
): Promise<OwnershipResult> {
  const user = await requireUser(currentPath);

  const result = await isListingOwnedBy(user.id, listingId);

  if (!result.ok) {
    return { ok: false, reason: "unavailable" };
  }

  if (!result.data) {
    return { ok: false, reason: "not-owner" };
  }

  return { ok: true, user };
}
