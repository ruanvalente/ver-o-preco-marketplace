// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  cleanupOrphanListingImages,
  findOrphanListingImagePaths,
  listBucketListingImageObjects,
  listReferencedListingImagePaths,
  listReferencedListingImagePathsFor,
  removeListingImagePathsWithRetry,
  type OrphanCleanupClient,
} from "../services/listing-orphan-cleanup.service"

const NOW = new Date("2026-12-03T12:00:00.000Z")
const GRACE_MS = 24 * 3_600_000
const OLD = new Date("2026-12-01T12:00:00.000Z")
const RECENT = new Date("2026-12-03T11:00:00.000Z")

function createBucketMock() {
  return {
    list: vi.fn(),
    remove: vi.fn(),
  }
}

function createClientMock(bucket: ReturnType<typeof createBucketMock>) {
  return {
    storage: { from: vi.fn(() => bucket) },
    from: vi.fn(),
  } as unknown as OrphanCleanupClient
}

describe("findOrphanListingImagePaths", () => {
  it("returns only unreferenced objects older than the grace period", () => {
    const { orphans, skippedRecent } = findOrphanListingImagePaths({
      referencedPaths: ["user-1/kept.png"],
      objects: [
        { path: "user-1/kept.png", createdAt: OLD },
        { path: "user-1/orphan.png", createdAt: OLD },
        { path: "user-1/recent.png", createdAt: RECENT },
        { path: "user-1/unknown-age.png", createdAt: null },
      ],
      now: NOW,
      graceMs: GRACE_MS,
    })

    expect(orphans).toEqual(["user-1/orphan.png"])
    expect(skippedRecent).toBe(2)
  })

  it("never treats external or legacy absolute paths as orphans", () => {
    const { orphans } = findOrphanListingImagePaths({
      referencedPaths: [],
      objects: [
        { path: "https://cdn.example.com/seed.png", createdAt: OLD },
        { path: "/products/seed.png", createdAt: OLD },
      ],
      now: NOW,
      graceMs: GRACE_MS,
    })

    expect(orphans).toEqual([])
  })
})

describe("listReferencedListingImagePaths", () => {
  it("pages through product_images and skips external paths", async () => {
    const client = createClientMock(createBucketMock())
    const range = vi.fn()
    range
      .mockResolvedValueOnce({
        data: [
          { storage_path: "user-1/a.png" },
          { storage_path: "https://cdn.example.com/seed.png" },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: [], error: null })

    ;(client.from as ReturnType<typeof vi.fn>).mockReturnValue({
      select: () => ({ range }),
    })

    await expect(
      listReferencedListingImagePaths(client, 2),
    ).resolves.toEqual(["user-1/a.png"])
    expect(range).toHaveBeenCalledWith(0, 1)
    expect(range).toHaveBeenCalledWith(2, 3)
  })
})

describe("listReferencedListingImagePathsFor", () => {
  it("reads only the given paths and skips external paths", async () => {
    const client = createClientMock(createBucketMock())
    const revalidate = vi.fn().mockResolvedValue({
      data: [
        { storage_path: "user-1/a.png" },
        { storage_path: "https://cdn.example.com/seed.png" },
      ],
      error: null,
    })

    ;(client.from as ReturnType<typeof vi.fn>).mockReturnValue({
      select: () => ({ in: revalidate }),
    })

    await expect(
      listReferencedListingImagePathsFor(client, [
        "user-1/a.png",
        "user-1/b.png",
      ]),
    ).resolves.toEqual(["user-1/a.png"])
    expect(revalidate).toHaveBeenCalledWith("storage_path", [
      "user-1/a.png",
      "user-1/b.png",
    ])
  })
})

describe("listBucketListingImageObjects", () => {
  it("lists user folders and their files", async () => {
    const bucket = createBucketMock()
    bucket.list
      .mockResolvedValueOnce({
        data: [{ name: "user-1", created_at: null }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          { name: "a.png", created_at: "2026-12-01T12:00:00.000Z" },
          { name: "b.png", created_at: null },
        ],
        error: null,
      })

    const client = createClientMock(bucket)

    await expect(listBucketListingImageObjects(client)).resolves.toEqual([
      { path: "user-1/a.png", createdAt: OLD },
      { path: "user-1/b.png", createdAt: null },
    ])
    expect(bucket.list).toHaveBeenCalledWith("", { limit: 100, offset: 0 })
    expect(bucket.list).toHaveBeenCalledWith("user-1", {
      limit: 100,
      offset: 0,
    })
  })
})

describe("removeListingImagePathsWithRetry", () => {
  it("returns on the first success without retrying", async () => {
    const remove = vi
      .fn()
      .mockResolvedValue({ error: null })

    await expect(
      removeListingImagePathsWithRetry(remove, ["user-1/a.png"], {
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toEqual({
      removed: ["user-1/a.png"],
      failed: [],
      attempts: 1,
    })
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it("retries failures and succeeds on a later attempt", async () => {
    const remove = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: "boom" } })
      .mockResolvedValueOnce({ error: null })
    const sleep = vi.fn(() => Promise.resolve())

    const result = await removeListingImagePathsWithRetry(
      remove,
      ["user-1/a.png"],
      { attempts: 3, delayMs: 10, sleep },
    )

    expect(result).toEqual({
      removed: ["user-1/a.png"],
      failed: [],
      attempts: 2,
    })
    expect(sleep).toHaveBeenCalledTimes(1)
  })

  it("gives up after the configured attempts", async () => {
    const remove = vi.fn().mockResolvedValue({ error: { message: "boom" } })
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)

    const result = await removeListingImagePathsWithRetry(
      remove,
      ["user-1/a.png"],
      { attempts: 2, delayMs: 10, sleep: () => Promise.resolve() },
    )

    expect(result).toEqual({
      removed: [],
      failed: ["user-1/a.png"],
      attempts: 2,
    })
    expect(remove).toHaveBeenCalledTimes(2)

    consoleError.mockRestore()
  })

  it("does nothing for an empty list", async () => {
    const remove = vi.fn()

    await expect(
      removeListingImagePathsWithRetry(remove, []),
    ).resolves.toEqual({ removed: [], failed: [], attempts: 0 })
    expect(remove).not.toHaveBeenCalled()
  })
})

describe("cleanupOrphanListingImages", () => {
  const DEFAULT_BUCKET_FILES = [
    { name: "kept.png", created_at: "2026-12-01T12:00:00.000Z" },
    { name: "orphan.png", created_at: "2026-12-01T12:00:00.000Z" },
    { name: "recent.png", created_at: "2026-12-03T11:00:00.000Z" },
  ]

  function setup(bucketFiles = DEFAULT_BUCKET_FILES) {
    const bucket = createBucketMock()
    const client = createClientMock(bucket)
    const range = vi.fn().mockResolvedValue({
      data: [{ storage_path: "user-1/kept.png" }],
      error: null,
    })
    const revalidate = vi.fn().mockResolvedValue({ data: [], error: null })

    ;(client.from as ReturnType<typeof vi.fn>).mockReturnValue({
      select: () => ({ range, in: revalidate }),
    })
    bucket.list
      .mockResolvedValueOnce({
        data: [{ name: "user-1", created_at: null }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: bucketFiles,
        error: null,
      })
    bucket.remove.mockResolvedValue({ data: null, error: null })

    return { bucket, client, revalidate }
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("dry-run reports orphans without removing anything", async () => {
    const { bucket, client } = setup()

    const result = await cleanupOrphanListingImages(client, { now: NOW })

    expect(result).toMatchObject({
      scanned: 3,
      referenced: 1,
      orphans: 1,
      skippedRecent: 1,
      deleted: [],
      failed: [],
      dryRun: true,
    })
    expect(bucket.remove).not.toHaveBeenCalled()
  })

  it("apply removes only the orphans", async () => {
    const { bucket, client } = setup()

    const result = await cleanupOrphanListingImages(client, {
      dryRun: false,
      now: NOW,
      sleep: () => Promise.resolve(),
    })

    expect(result.deleted).toEqual(["user-1/orphan.png"])
    expect(result.failed).toEqual([])
    expect(bucket.remove).toHaveBeenCalledWith(["user-1/orphan.png"])
  })

  it("respects the per-run deletion limit", async () => {
    const { bucket, client } = setup()

    const result = await cleanupOrphanListingImages(client, {
      dryRun: false,
      now: NOW,
      maxDeletedPerRun: 0,
      sleep: () => Promise.resolve(),
    })

    expect(result.deleted).toEqual([])
    expect(bucket.remove).not.toHaveBeenCalled()
  })

  it("does not delete a path referenced again between the snapshot and the removal", async () => {
    const { bucket, client, revalidate } = setup([
      { name: "kept.png", created_at: "2026-12-01T12:00:00.000Z" },
      { name: "orphan.png", created_at: "2026-12-01T12:00:00.000Z" },
      { name: "still-orphan.png", created_at: "2026-12-01T12:00:00.000Z" },
      { name: "recent.png", created_at: "2026-12-03T11:00:00.000Z" },
    ])
    revalidate.mockResolvedValueOnce({
      data: [{ storage_path: "user-1/orphan.png" }],
      error: null,
    })

    const result = await cleanupOrphanListingImages(client, {
      dryRun: false,
      now: NOW,
      sleep: () => Promise.resolve(),
    })

    expect(result.orphans).toBe(2)
    expect(result.deleted).toEqual(["user-1/still-orphan.png"])
    expect(result.revalidatedSkipped).toBe(1)
    expect(bucket.remove).toHaveBeenCalledTimes(1)
    expect(bucket.remove).toHaveBeenCalledWith(["user-1/still-orphan.png"])
    expect(bucket.remove).not.toHaveBeenCalledWith(["user-1/orphan.png"])
    expect(revalidate).toHaveBeenCalledTimes(1)
    expect(revalidate).toHaveBeenCalledWith("storage_path", [
      "user-1/orphan.png",
      "user-1/still-orphan.png",
    ])
  })

  it("aborts the run when the revalidation query fails", async () => {
    const { bucket, client, revalidate } = setup()
    revalidate.mockResolvedValueOnce({
      data: null,
      error: { message: "boom" },
    })

    await expect(
      cleanupOrphanListingImages(client, {
        dryRun: false,
        now: NOW,
        sleep: () => Promise.resolve(),
      }),
    ).rejects.toThrow("Não foi possível revalidar as imagens referenciadas.")
    expect(bucket.remove).not.toHaveBeenCalled()
  })
})
