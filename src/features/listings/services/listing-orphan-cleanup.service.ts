import {
  LISTING_IMAGE_BUCKET,
  LISTING_ORPHAN_BATCH_SIZE,
  LISTING_ORPHAN_GRACE_HOURS,
  LISTING_ORPHAN_MAX_DELETED_PER_RUN,
  LISTING_STORAGE_REMOVE_ATTEMPTS,
} from "../constants"

/**
 * Limpeza de arquivos órfãos do bucket `product-images`.
 *
 * Um arquivo é órfão quando existe no Storage e nenhuma linha de
 * `product_images` o referencia. Isso acontece nos três casos de falha
 * parcial documentados em `docs/architecture/listings.md`:
 *
 * - `createListing`: a associação das imagens falha e o rascunho é removido,
 *   mas os arquivos ficam para uma nova tentativa reaproveitá-los;
 * - `updateListing`: a limpeza dos arquivos removidos falha depois que a
 *   troca de imagens já foi confirmada no banco;
 * - `deleteListing`: a limpeza falha depois que a linha do anúncio foi
 *   removida (as imagens somem do banco por cascade).
 *
 * A varredura nunca decide sozinha o que é órfão recente: arquivos sem
 * referência e mais novos que o período de carência são mantidos, para que
 * uma nova tentativa de criação ainda possa reaproveitá-los e para que um
 * upload em andamento não seja apagado no meio do caminho.
 *
 * Antes de remover cada lote, os caminhos do lote são revalidados contra
 * `product_images`: só os ainda não referenciados são removidos. Isso
 * fecha a janela entre a varredura inicial e a deleção, na qual uma nova
 * tentativa de criação poderia reaproveitar um upload antigo. Resta uma
 * janela residual de milissegundos entre a revalidação e a remoção (TOCTOU);
 * o período de carência segue como segunda defesa para uploads recentes.
 *
 * A varredura precisa enxergar o bucket inteiro, o que um cliente de
 * usuário não consegue (as policies de Storage restringem cada usuário à
 * própria pasta). Ela roda com o cliente de service role, somente através
 * do script `scripts/maintenance/cleanup-listing-orphans.ts` — nunca a
 * partir de uma rota pública ou de um Server Action de usuário.
 */

export type StorageObjectEntry = {
  name: string
  created_at: string | null
  updated_at?: string | null
}

type StorageListResult = {
  data: StorageObjectEntry[] | null
  error: unknown
}

export type ListingStorageBucket = {
  list: (
    path: string,
    options?: { limit?: number; offset?: number },
  ) => Promise<StorageListResult>
  remove: (paths: string[]) => Promise<{ data: unknown; error: unknown }>
}

export type ListingDatabase = {
  from: (table: string) => {
    select: (columns: string) => {
      range: (
        from: number,
        to: number,
      ) => PromiseLike<{
        data: { storage_path: string | null }[] | null
        error: unknown
      }>
      in: (
        column: string,
        values: readonly string[],
      ) => PromiseLike<{
        data: { storage_path: string | null }[] | null
        error: unknown
      }>
    }
  }
}

export type OrphanCleanupClient = {
  storage: { from: (bucket: string) => ListingStorageBucket }
  from: ListingDatabase["from"]
}

export type OrphanCandidate = {
  path: string
  createdAt: Date | null
}

const LIST_PAGE_SIZE = 100

function parseDate(value: string | null): Date | null {
  if (!value) {
    return null
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Caminhos que não são objetos do bucket: URLs externas de seed e caminhos
 * absolutos legados. Eles nunca devem ser tratados como órfãos do Storage.
 */
export function isExternalStoragePath(path: string): boolean {
  return (
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    path.startsWith("/")
  )
}

export type FindOrphansInput = {
  referencedPaths: readonly string[]
  objects: readonly OrphanCandidate[]
  now: Date
  graceMs: number
}

export type FindOrphansResult = {
  orphans: string[]
  skippedRecent: number
}

/**
 * Separa os objetos órfãos dos que ainda estão no período de carência.
 *
 * Um objeto sem `createdAt` conhecido nunca é considerado órfão: sem a
 * idade não dá para provar que ele passou da carência.
 */
export function findOrphanListingImagePaths({
  referencedPaths,
  objects,
  now,
  graceMs,
}: FindOrphansInput): FindOrphansResult {
  const referenced = new Set(
    referencedPaths.filter((path) => !isExternalStoragePath(path)),
  )
  const cutoff = now.getTime() - graceMs
  const orphans: string[] = []
  let skippedRecent = 0

  for (const object of objects) {
    // Objetos do bucket nunca são URLs externas ou caminhos absolutos;
    // se um aparecer aqui, é dado estranho e não deve ser removido.
    if (isExternalStoragePath(object.path)) {
      continue
    }

    if (referenced.has(object.path)) {
      continue
    }

    if (!object.createdAt || object.createdAt.getTime() > cutoff) {
      skippedRecent += 1
      continue
    }

    orphans.push(object.path)
  }

  return { orphans, skippedRecent }
}

/**
 * Lê todos os `storage_path` referenciados em `product_images`, em páginas.
 */
export async function listReferencedListingImagePaths(
  client: OrphanCleanupClient,
  pageSize = 1000,
): Promise<string[]> {
  const paths: string[] = []
  let offset = 0

  for (;;) {
    const { data, error } = await client
      .from("product_images")
      .select("storage_path")
      .range(offset, offset + pageSize - 1)

    if (error) {
      throw new Error("Não foi possível listar as imagens referenciadas.", {
        cause: error,
      })
    }

    const rows = data ?? []

    for (const row of rows) {
      if (row.storage_path && !isExternalStoragePath(row.storage_path)) {
        paths.push(row.storage_path)
      }
    }

    if (rows.length < pageSize) {
      break
    }

    offset += pageSize
  }

  return paths
}

/**
 * Releitura dos caminhos de um lote em `product_images`.
 *
 * Usada imediatamente antes de remover um lote, para fechar a janela entre
 * a varredura inicial e a deleção: um caminho referenciado depois do
 * snapshot não pode ser removido. Falha fechada: erro aqui aborta o run
 * em vez de deletar sem revalidar.
 */
export async function listReferencedListingImagePathsFor(
  client: OrphanCleanupClient,
  paths: readonly string[],
): Promise<string[]> {
  if (paths.length === 0) {
    return []
  }

  const { data, error } = await client
    .from("product_images")
    .select("storage_path")
    .in("storage_path", paths)

  if (error) {
    throw new Error("Não foi possível revalidar as imagens referenciadas.", {
      cause: error,
    })
  }

  return (data ?? [])
    .map((row) => row.storage_path)
    .filter((path): path is string => !!path && !isExternalStoragePath(path))
}

/**
 * Lista todos os objetos do bucket `product-images`.
 *
 * Os uploads vivem em `<userId>/<arquivo>`, então a listagem percorre as
 * pastas do nível raiz e depois os arquivos de cada pasta, em páginas.
 * Arquivos soltos na raiz (legado) são incluídos como estão.
 */
export async function listBucketListingImageObjects(
  client: OrphanCleanupClient,
): Promise<OrphanCandidate[]> {
  const bucket = client.storage.from(LISTING_IMAGE_BUCKET)
  const objects: OrphanCandidate[] = []
  let offset = 0

  for (;;) {
    const { data, error } = await bucket.list("", {
      limit: LIST_PAGE_SIZE,
      offset,
    })

    if (error) {
      throw new Error("Não foi possível listar o bucket de imagens.", {
        cause: error,
      })
    }

    const entries = data ?? []

    for (const entry of entries) {
      // Arquivo solto na raiz: pastas de usuário são UUIDs, sem ponto.
      if (entry.name.includes(".")) {
        objects.push({
          path: entry.name,
          createdAt: parseDate(entry.created_at),
        })
        continue
      }

      let fileOffset = 0

      for (;;) {
        const { data: files, error: filesError } = await bucket.list(
          entry.name,
          { limit: LIST_PAGE_SIZE, offset: fileOffset },
        )

        if (filesError) {
          throw new Error("Não foi possível listar a pasta de imagens.", {
            cause: filesError,
          })
        }

        const page = files ?? []

        for (const file of page) {
          objects.push({
            path: `${entry.name}/${file.name}`,
            createdAt: parseDate(file.created_at),
          })
        }

        if (page.length < LIST_PAGE_SIZE) {
          break
        }

        fileOffset += LIST_PAGE_SIZE
      }
    }

    if (entries.length < LIST_PAGE_SIZE) {
      break
    }

    offset += LIST_PAGE_SIZE
  }

  return objects
}

export type RemoveStoragePaths = (
  paths: string[],
) => Promise<{ error: unknown }>

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

export type RemoveWithRetryResult = {
  removed: string[]
  failed: string[]
  attempts: number
}

/**
 * Remove caminhos do Storage com retry.
 *
 * A remoção é idempotente (remover um caminho já removido não falha), então
 * repetir a chamada inteira é seguro. Quem chama continua responsável por
 * decidir o que fazer quando `failed` não está vazio: na criação/edição/
 * exclusão de anúncios a falha é apenas registrada e a varredura de órfãos
 * cobre o resto depois.
 */
export async function removeListingImagePathsWithRetry(
  remove: RemoveStoragePaths,
  paths: string[],
  options: {
    attempts?: number
    delayMs?: number
    sleep?: (ms: number) => Promise<void>
  } = {},
): Promise<RemoveWithRetryResult> {
  if (paths.length === 0) {
    return { removed: [], failed: [], attempts: 0 }
  }

  const attempts = options.attempts ?? LISTING_STORAGE_REMOVE_ATTEMPTS
  const delayMs = options.delayMs ?? 100
  const sleep = options.sleep ?? defaultSleep

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const { error } = await remove(paths)

    if (!error) {
      return { removed: paths, failed: [], attempts: attempt }
    }

    console.error(
      `[listings] removeListingImagePaths attempt ${attempt}/${attempts} failed`,
      error,
    )

    if (attempt < attempts) {
      await sleep(delayMs * attempt)
    }
  }

  return { removed: [], failed: paths, attempts }
}

export type CleanupOrphanListingImagesOptions = {
  /** Quando true (padrão), apenas relata o que seria removido. */
  dryRun?: boolean
  graceHours?: number
  maxDeletedPerRun?: number
  batchSize?: number
  now?: Date
  sleep?: (ms: number) => Promise<void>
}

export type CleanupOrphanListingImagesResult = {
  scanned: number
  referenced: number
  orphans: number
  skippedRecent: number
  revalidatedSkipped: number
  deleted: string[]
  failed: string[]
  dryRun: boolean
}

/**
 * Varre o bucket e remove os órfãos mais velhos que o período de carência.
 *
 * Em `dryRun` (padrão) nada é removido: o retorno lista o que seria
 * apagado, para conferência antes de rodar com `--apply`. Com `--apply`,
 * cada lote é revalidado contra `product_images` imediatamente antes da
 * remoção; se a revalidação falhar, o run é abortado sem remover nada
 * daquele lote em diante.
 */
export async function cleanupOrphanListingImages(
  client: OrphanCleanupClient,
  options: CleanupOrphanListingImagesOptions = {},
): Promise<CleanupOrphanListingImagesResult> {
  const dryRun = options.dryRun ?? true
  const graceMs =
    (options.graceHours ?? LISTING_ORPHAN_GRACE_HOURS) * 3_600_000
  const batchSize = options.batchSize ?? LISTING_ORPHAN_BATCH_SIZE
  const maxDeleted =
    options.maxDeletedPerRun ?? LISTING_ORPHAN_MAX_DELETED_PER_RUN
  const now = options.now ?? new Date()

  const referenced = await listReferencedListingImagePaths(client)
  const objects = await listBucketListingImageObjects(client)
  const { orphans, skippedRecent } = findOrphanListingImagePaths({
    referencedPaths: referenced,
    objects,
    now,
    graceMs,
  })

  const result: CleanupOrphanListingImagesResult = {
    scanned: objects.length,
    referenced: referenced.length,
    orphans: orphans.length,
    skippedRecent,
    revalidatedSkipped: 0,
    deleted: [],
    failed: [],
    dryRun,
  }

  if (dryRun) {
    return result
  }

  const toDelete = orphans.slice(0, maxDeleted)
  const bucket = client.storage.from(LISTING_IMAGE_BUCKET)

  for (let index = 0; index < toDelete.length; index += batchSize) {
    const batch = toDelete.slice(index, index + batchSize)
    const referencedNow = new Set(
      await listReferencedListingImagePathsFor(client, batch),
    )
    const stillOrphan = batch.filter((path) => !referencedNow.has(path))
    result.revalidatedSkipped += batch.length - stillOrphan.length

    if (stillOrphan.length === 0) {
      continue
    }

    const removal = await removeListingImagePathsWithRetry(
      (paths) => bucket.remove(paths),
      stillOrphan,
      { sleep: options.sleep },
    )
    result.deleted.push(...removal.removed)
    result.failed.push(...removal.failed)
  }

  if (orphans.length > maxDeleted) {
    console.error(
      `[listings] orphan cleanup stopped at ${maxDeleted} deletions; ${orphans.length - maxDeleted} orphans left for the next run`,
    )
  }

  return result
}
