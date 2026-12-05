/**
 * Varredura de arquivos órfãos do bucket `product-images`.
 *
 * Uso:
 *   bun scripts/maintenance/cleanup-listing-orphans.ts [--apply] [--grace-hours 24] [--limit 1000]
 *
 * Sem `--apply` o script roda em dry-run: lista o que seria removido e não
 * apaga nada. Com `--apply`, remove os órfãos mais velhos que o período de
 * carência, em lotes, com retry.
 *
 * O script usa a service role porque a varredura precisa enxergar o bucket
 * inteiro — um cliente de usuário só enxerga a própria pasta. Rode somente
 * em ambiente controlado (máquina do operador ou job agendado), nunca a
 * partir de uma rota pública. Requer:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient } from "@supabase/supabase-js"

import {
  cleanupOrphanListingImages,
  type OrphanCleanupClient,
} from "../../src/features/listings/services/listing-orphan-cleanup.service"

function parseArgs(argv: string[]): {
  apply: boolean
  graceHours: number | undefined
  limit: number | undefined
} {
  let apply = false
  let graceHours: number | undefined
  let limit: number | undefined

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]

    if (arg === "--apply") {
      apply = true
    } else if (arg === "--grace-hours") {
      graceHours = Number(argv[index + 1])
      index += 1
    } else if (arg === "--limit") {
      limit = Number(argv[index + 1])
      index += 1
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun scripts/maintenance/cleanup-listing-orphans.ts [--apply] [--grace-hours <hours>] [--limit <max>]",
      )
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (graceHours !== undefined && (!Number.isFinite(graceHours) || graceHours < 0)) {
    throw new Error("--grace-hours must be a non-negative number")
  }

  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error("--limit must be a positive integer")
  }

  return { apply, graceHours, limit }
}

async function main(): Promise<void> {
  const { apply, graceHours, limit } = parseArgs(process.argv.slice(2))

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY",
    )
  }

  const supabase = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  })

  const result = await cleanupOrphanListingImages(
    supabase as unknown as OrphanCleanupClient,
    {
      dryRun: !apply,
      graceHours,
      maxDeletedPerRun: limit,
    },
  )

  console.log(
    JSON.stringify(
      {
        mode: result.dryRun ? "dry-run" : "apply",
        scanned: result.scanned,
        referenced: result.referenced,
        orphans: result.orphans,
        skippedRecent: result.skippedRecent,
        revalidatedSkipped: result.revalidatedSkipped,
        deleted: result.deleted,
        failed: result.failed,
      },
      null,
      2,
    ),
  )

  if (result.failed.length > 0) {
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error("[listings] orphan cleanup failed", error)
  process.exit(1)
})
