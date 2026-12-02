import { describe, expect, it } from "vitest";

import { formatProfileDate, getInitials } from "./profile-view";

describe("getInitials", () => {
  it.each([
    [null, "U"],
    ["", "U"],
    ["Ana", "A"],
    ["Ana Maria", "AM"],
    ["ana maria", "AM"],
    ["Ana  Maria", "AM"],
    [" ", ""],
    ["Álvaro", "Á"],
  ] as const)("formats %j as %j", (name, expected) => {
    expect(getInitials(name)).toBe(expected);
  });
});

describe("formatProfileDate", () => {
  it("formats an ISO date using the pt-BR locale", () => {
    const isoDate = new Date(2024, 0, 15, 12).toISOString();

    expect(formatProfileDate(isoDate)).toBe("15/01/2024");
  });
});
