import { beforeEach, describe, expect, it, vi } from "vitest"

const { fromMock, createClientMock, getUserMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  createClientMock: vi.fn(),
  getUserMock: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}))

// Outside a Server Component render React's `cache` is a pass-through. A small
// primitive-key memoizer lets this test exercise the request-level contract:
// equivalent ID sets must resolve to a single cached fetch.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>()

  return {
    ...actual,
    cache: <R>(fn: (key: string) => R) => {
      const memo = new Map<string, R>()

      return (key: string): R => {
        if (memo.has(key)) {
          return memo.get(key) as R
        }

        const result = fn(key)
        memo.set(key, result)
        return result
      }
    },
  }
})

import { getFavoriteProductIds } from "../services/favorites.service"

const firstId = "11111111-1111-4111-8111-111111111111"
const secondId = "22222222-2222-4222-8222-222222222222"
const thirdId = "33333333-3333-4333-8333-333333333333"

type FavoriteRow = { product_id: string; user_id: string }

type QueryMock = {
  data: FavoriteRow[]
  error: null
  select: ReturnType<typeof vi.fn>
  eq: ReturnType<typeof vi.fn>
  in: ReturnType<typeof vi.fn>
}

function createQuery(): QueryMock {
  const filters: Record<string, unknown> = {}
  const query = {
    data: [{ product_id: firstId, user_id: firstId }],
    error: null,
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
  } as QueryMock

  query.select.mockReturnValue(query)
  query.eq.mockImplementation((column: string, value: unknown) => {
    filters[column] = value
    return query
  })
  // The fake database applies the filters sent in the query, including the
  // explicit user_id filter. Rows from another user are only in `data`
  // because the test simulates RLS failing to hide them.
  query.in.mockImplementation((column: string, values: unknown[]) => ({
    data: query.data.filter(
      (row) =>
        (filters.user_id === undefined || row.user_id === filters.user_id) &&
        values.includes(row[column as keyof FavoriteRow]),
    ),
    error: null,
  }))

  return query
}

describe("getFavoriteProductIds", () => {
  let query: QueryMock

  beforeEach(() => {
    query = createQuery()
    fromMock.mockReturnValue(query)
    getUserMock.mockResolvedValue({ data: { user: { id: firstId } }, error: null })
    createClientMock.mockResolvedValue({ auth: { getUser: getUserMock }, from: fromMock })
  })

  it("deduplica IDs equivalentes em uma única consulta por request", async () => {
    const [first, second] = await Promise.all([
      getFavoriteProductIds([firstId, secondId]),
      getFavoriteProductIds([secondId, firstId]),
    ])

    expect(first).toEqual({ ok: true, data: [firstId] })
    expect(second).toEqual(first)
    expect(fromMock).toHaveBeenCalledTimes(1)
    expect(query.select).toHaveBeenCalledWith("product_id")
    expect(query.eq).toHaveBeenCalledWith("user_id", firstId)
    expect(query.in).toHaveBeenCalledWith("product_id", [firstId, secondId])
  })

  it("filtra explicitamente pelo usuário da sessão", async () => {
    await getFavoriteProductIds([secondId])

    expect(query.eq).toHaveBeenCalledWith("user_id", firstId)
    expect(query.in).toHaveBeenCalledWith("product_id", [secondId])
  })

  it("não retorna favoritos de outro usuário mesmo com a RLS falhando", async () => {
    // Simula a RLS falhando: o banco devolveria também o favorito de outro
    // usuário. O filtro explícito por user_id é o que impede o vazamento.
    query.data = [
      { product_id: firstId, user_id: firstId },
      { product_id: thirdId, user_id: secondId },
    ]

    await expect(
      getFavoriteProductIds([firstId, thirdId]),
    ).resolves.toEqual({ ok: true, data: [firstId] })
    expect(query.eq).toHaveBeenCalledWith("user_id", firstId)
  })

  it("descarta IDs inválidos e repetidos", async () => {
    await getFavoriteProductIds([firstId, firstId, "not-a-uuid"])

    expect(query.in).toHaveBeenCalledWith("product_id", [firstId])
  })

  it("não consulta o banco quando nenhum ID é válido", async () => {
    await expect(getFavoriteProductIds(["not-a-uuid"])).resolves.toEqual({
      ok: true,
      data: [],
    })

    expect(fromMock).not.toHaveBeenCalled()
  })

  it("não consulta favoritos como visitante anônimo", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null })
    await expect(getFavoriteProductIds([secondId])).resolves.toEqual({
      ok: true,
      data: [],
    })
    expect(fromMock).not.toHaveBeenCalled()
  })
})
