import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { updateAvatarClient } from "../services/profile-storage.service";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  updateAvatarAction: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../services/profile.actions", () => ({
  updateAvatarAction: mocks.updateAvatarAction,
}));

const getUserMock = vi.fn();
const listMock = vi.fn();
const removeMock = vi.fn();
const getPublicUrlMock = vi.fn();
const fetchMock = vi.fn();

const storageClient = {
  list: listMock,
  remove: removeMock,
  getPublicUrl: getPublicUrlMock,
};

const fakeClient = {
  auth: { getUser: getUserMock },
  storage: { from: vi.fn(() => storageClient) },
};

const userId = "22222222-2222-4222-8222-222222222222";
const avatarPath = `${userId}/avatar.png`;
const publicUrl = `https://cdn.example.com/${avatarPath}`;

function createAvatarFile() {
  return new File(["avatar"], "avatar.png", { type: "image/png" });
}

describe("updateAvatarClient", () => {
  const callOrder: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    callOrder.length = 0;
    vi.stubGlobal("fetch", fetchMock);
    mocks.createClient.mockReturnValue(fakeClient);
    getUserMock.mockResolvedValue({ data: { user: { id: userId } }, error: null });
    fetchMock.mockImplementation(async () => {
      callOrder.push("upload");
      return {
        ok: true,
        json: async () => ({ ok: true, data: { avatarPath } }),
      };
    });
    listMock.mockResolvedValue({ data: [{ name: "avatar.jpg" }], error: null });
    removeMock.mockImplementation(async () => {
      callOrder.push("cleanup");
      return { error: null };
    });
    getPublicUrlMock.mockImplementation(() => {
      callOrder.push("url");
      return { data: { publicUrl } };
    });
    mocks.updateAvatarAction.mockImplementation(async () => {
      callOrder.push("action");
      return { success: true };
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uploads, persists, cleans up and returns the public URL in order", async () => {
    const file = createAvatarFile();

    const result = await updateAvatarClient(file, userId);

    expect(result).toEqual({
      success: true,
      avatarPath,
      avatarUrl: publicUrl,
    });
    expect(mocks.updateAvatarAction).toHaveBeenCalledWith(avatarPath);
    expect(removeMock).toHaveBeenCalledWith([`${userId}/avatar.jpg`]);
    expect(callOrder).toEqual(["upload", "action", "cleanup", "url"]);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/uploads/avatar",
      expect.objectContaining({ method: "POST" }),
    );
    expect(
      (fetchMock.mock.calls[0][1].body as FormData).get("file"),
    ).toBe(file);
  });

  it("stops before the action when the file fails client validation", async () => {
    const invalidFile = new File(["avatar"], "avatar.gif", { type: "image/gif" });

    const result = await updateAvatarClient(invalidFile, userId);

    expect(result).toEqual({
      success: false,
      error: "Formato de imagem não suportado. Use JPG, PNG ou WebP.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.updateAvatarAction).not.toHaveBeenCalled();
    expect(removeMock).not.toHaveBeenCalled();
    expect(getPublicUrlMock).not.toHaveBeenCalled();
    expect(callOrder).toEqual([]);
  });

  it("stops before the action when the upload route rejects the image", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({
        ok: false,
        code: "corrupt",
        error:
          "Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.",
      }),
    });

    const result = await updateAvatarClient(createAvatarFile(), userId);

    expect(result).toEqual({
      success: false,
      error:
        "Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.",
    });
    expect(mocks.updateAvatarAction).not.toHaveBeenCalled();
    expect(removeMock).not.toHaveBeenCalled();
    expect(getPublicUrlMock).not.toHaveBeenCalled();
  });

  it("rejects a path that does not belong to the expected user", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        data: { avatarPath: "99999999-9999-4999-8999-999999999999/avatar.png" },
      }),
    });

    const result = await updateAvatarClient(createAvatarFile(), userId);

    expect(result).toEqual({
      success: false,
      error: "O Storage retornou um caminho de avatar inválido.",
    });
    expect(mocks.updateAvatarAction).not.toHaveBeenCalled();
    expect(removeMock).not.toHaveBeenCalled();
  });

  it("does not clean up or build a URL when persisting the avatar fails", async () => {
    mocks.updateAvatarAction.mockImplementation(async () => {
      callOrder.push("action");
      return { success: false, error: "Não foi possível atualizar o avatar." };
    });

    const result = await updateAvatarClient(createAvatarFile(), userId);

    expect(result).toEqual({
      success: false,
      error: "Não foi possível atualizar o avatar.",
    });
    expect(removeMock).not.toHaveBeenCalled();
    expect(getPublicUrlMock).not.toHaveBeenCalled();
    expect(callOrder).toEqual(["upload", "action"]);
  });

  it("keeps the avatar when only the obsolete-file cleanup fails", async () => {
    removeMock.mockImplementation(async () => {
      callOrder.push("cleanup");
      return { error: { message: "boom" } };
    });

    const result = await updateAvatarClient(createAvatarFile(), userId);

    expect(result).toEqual({
      success: true,
      avatarPath,
      avatarUrl: publicUrl,
      cleanupError:
        "O avatar foi atualizado, mas não foi possível remover arquivos antigos.",
    });
    expect(mocks.updateAvatarAction).toHaveBeenCalledWith(avatarPath);
    expect(callOrder).toEqual(["upload", "action", "cleanup", "url"]);
  });

  it("returns a human-readable error when an unexpected failure occurs", async () => {
    getPublicUrlMock.mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    const result = await updateAvatarClient(createAvatarFile(), userId);

    expect(result).toEqual({
      success: false,
      error: "Erro ao fazer upload da imagem.",
    });
  });
});
