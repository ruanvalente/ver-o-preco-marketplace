import { beforeEach, describe, expect, it, vi } from "vitest"

import type {
  ChatServiceResult,
  SellerChatMetrics,
} from "@/features/chat/services/chat.service"
import type {
  ListingServiceResult,
  OwnerListingDashboard,
  OwnerListingFilters,
} from "@/features/listings/types/listing.types"
import type { Profile } from "@/features/profile/types/profile.types"

const serviceMocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  getOwnerListingDashboard: vi.fn(),
  getSellerChatMetrics: vi.fn(),
}))

vi.mock("@/features/profile/services/profile.service", () => ({
  getProfile: serviceMocks.getProfile,
}))

vi.mock("@/features/listings/services/listing.service", () => ({
  getOwnerListingDashboard: serviceMocks.getOwnerListingDashboard,
}))

vi.mock("@/features/chat/services/chat.service", () => ({
  getSellerChatMetrics: serviceMocks.getSellerChatMetrics,
}))

import { getSellerDashboardData } from "../services/dashboard.service"

const sellerId = "22222222-2222-4222-8222-222222222222"

const filters: OwnerListingFilters = {
  status: "all",
  query: "",
  sort: "recent",
  page: 2,
  pageSize: 6,
}

const profile: Profile = {
  id: sellerId,
  displayName: "Ana Souza",
  avatarPath: null,
  avatarUrl: null,
  location: "Belém",
  createdAt: "2026-10-29T12:00:00.000Z",
  updatedAt: "2026-10-30T12:00:00.000Z",
}

const listings: ListingServiceResult<OwnerListingDashboard> = {
  ok: true,
  data: {
    counts: { all: 8, draft: 1, active: 5, paused: 1, sold: 1 },
    page: {
      items: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          title: "Bicicleta urbana",
          price: 600,
          condition: "good",
          status: "active",
          location: {
            city: "Belém",
            neighborhood: null,
            label: "Belém",
          },
          image: null,
          category: {
            id: "33333333-3333-4333-8333-333333333333",
            slug: "bicicletas",
            name: "Bicicletas",
          },
          createdAt: "2026-11-10T12:00:00.000Z",
          updatedAt: "2026-11-10T12:00:00.000Z",
        },
      ],
      total: 8,
      page: 2,
      pageSize: 6,
      totalPages: 2,
    },
  },
}

const chatMetrics: ChatServiceResult<SellerChatMetrics> = {
  ok: true,
  data: {
    conversationCount: 3,
    receivedMessageCount: 12,
    unreadMessageCount: 2,
  },
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })

  return { promise, resolve }
}

describe("getSellerDashboardData", () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it("composes profile, listings, and chat metrics in that key order with the same seller scope", async () => {
    serviceMocks.getProfile.mockResolvedValue(profile)
    serviceMocks.getOwnerListingDashboard.mockResolvedValue(listings)
    serviceMocks.getSellerChatMetrics.mockResolvedValue(chatMetrics)

    const result = await getSellerDashboardData(sellerId, filters)

    expect(serviceMocks.getProfile).toHaveBeenCalledTimes(1)
    expect(serviceMocks.getProfile).toHaveBeenCalledWith(sellerId)
    expect(serviceMocks.getOwnerListingDashboard).toHaveBeenCalledTimes(1)
    expect(serviceMocks.getOwnerListingDashboard).toHaveBeenCalledWith(
      sellerId,
      filters,
    )
    expect(serviceMocks.getSellerChatMetrics).toHaveBeenCalledTimes(1)
    expect(serviceMocks.getSellerChatMetrics).toHaveBeenCalledWith(sellerId)
    expect(Object.keys(result)).toEqual(["profile", "listings", "chatMetrics"])
    expect(result.profile).toBe(profile)
    expect(result.listings).toBe(listings)
    expect(result.chatMetrics).toBe(chatMetrics)
  })

  it("starts every upstream read before waiting for any result", async () => {
    const gates = {
      profile: deferred<null>(),
      listings: deferred<null>(),
      chatMetrics: deferred<null>(),
    }
    serviceMocks.getProfile.mockImplementation(async () => {
      await gates.profile.promise
      return profile
    })
    serviceMocks.getOwnerListingDashboard.mockImplementation(async () => {
      await gates.listings.promise
      return listings
    })
    serviceMocks.getSellerChatMetrics.mockImplementation(async () => {
      await gates.chatMetrics.promise
      return chatMetrics
    })

    const pending = getSellerDashboardData(sellerId, filters)

    expect(serviceMocks.getProfile).toHaveBeenCalledWith(sellerId)
    expect(serviceMocks.getOwnerListingDashboard).toHaveBeenCalledWith(
      sellerId,
      filters,
    )
    expect(serviceMocks.getSellerChatMetrics).toHaveBeenCalledWith(sellerId)

    gates.profile.resolve(null)
    gates.listings.resolve(null)
    gates.chatMetrics.resolve(null)

    await expect(pending).resolves.toEqual({
      profile,
      listings,
      chatMetrics,
    })
  })

  it("keeps empty upstream payloads empty", async () => {
    const emptyListings: ListingServiceResult<OwnerListingDashboard> = {
      ok: true,
      data: {
        counts: { all: 0, draft: 0, active: 0, paused: 0, sold: 0 },
        page: { items: [], total: 0, page: 1, pageSize: 6, totalPages: 0 },
      },
    }
    const emptyChatMetrics: ChatServiceResult<SellerChatMetrics> = {
      ok: true,
      data: {
        conversationCount: 0,
        receivedMessageCount: 0,
        unreadMessageCount: 0,
      },
    }
    serviceMocks.getProfile.mockResolvedValue(null)
    serviceMocks.getOwnerListingDashboard.mockResolvedValue(emptyListings)
    serviceMocks.getSellerChatMetrics.mockResolvedValue(emptyChatMetrics)

    await expect(getSellerDashboardData(sellerId, filters)).resolves.toEqual({
      profile: null,
      listings: emptyListings,
      chatMetrics: emptyChatMetrics,
    })
  })

  it("forwards upstream error results instead of throwing", async () => {
    const failedListings: ListingServiceResult<OwnerListingDashboard> = {
      ok: false,
      error: "Não foi possível carregar os anúncios.",
    }
    const failedChatMetrics: ChatServiceResult<SellerChatMetrics> = {
      ok: false,
      error: "Não foi possível carregar as conversas.",
    }
    serviceMocks.getProfile.mockResolvedValue(null)
    serviceMocks.getOwnerListingDashboard.mockResolvedValue(failedListings)
    serviceMocks.getSellerChatMetrics.mockResolvedValue(failedChatMetrics)

    await expect(getSellerDashboardData(sellerId, filters)).resolves.toEqual({
      profile: null,
      listings: failedListings,
      chatMetrics: failedChatMetrics,
    })
  })

  it("propagates an upstream rejection because the aggregator does not catch it", async () => {
    const failure = new Error("upstream unavailable")
    serviceMocks.getProfile.mockResolvedValue(profile)
    serviceMocks.getOwnerListingDashboard.mockRejectedValue(failure)
    serviceMocks.getSellerChatMetrics.mockResolvedValue(chatMetrics)

    await expect(
      getSellerDashboardData(sellerId, filters),
    ).rejects.toBe(failure)
  })
})
