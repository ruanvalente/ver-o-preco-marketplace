// @vitest-environment node

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  fileURLToPath(new URL("../../../../", import.meta.url)),
);
const migrationsDir = path.join(repoRoot, "migrations");

// Columns the app reads from `profiles` through the Data API. These are the
// only columns a public profile is allowed to expose: the seller fields in
// the product and chat embeds, `search_products`, and PROFILE_SELECT in the
// profile service (the public profile page shows `created_at` as "Membro
// desde"). A column added later (a phone number, for example) must not be
// readable until a migration explicitly grants it. See issue #121.
const PUBLIC_PROFILE_COLUMNS = [
  "avatar_path",
  "created_at",
  "display_name",
  "id",
  "location",
  "updated_at",
] as const;

const SENSITIVE_COLUMNS = ["cpf", "email", "phone", "phone_number", "whatsapp"];

function readMigration(fileName: string): string {
  return readFileSync(path.join(migrationsDir, fileName), "utf8");
}

function listMigrations(): string[] {
  return readdirSync(migrationsDir)
    .filter((fileName) => /^\d+_.*\.sql$/.test(fileName))
    .sort();
}

type TableSelectStatement = {
  file: string;
  kind: "GRANT" | "REVOKE";
  roles: string[];
};

function tableSelectStatements(sql: string, file: string): TableSelectStatement[] {
  const statements: TableSelectStatement[] = [];
  const pattern = /(GRANT|REVOKE)\s+SELECT\s+ON\s+TABLE\s+([\s\S]*?);/g;

  for (const match of sql.matchAll(pattern)) {
    const body = match[2];
    if (!body.includes("public.profiles")) {
      continue;
    }
    const rolesMatch = /(?:TO|FROM)\s+([\s\S]*)$/.exec(body);
    const roles = rolesMatch
      ? rolesMatch[1]
          .split(",")
          .map((role) => role.trim())
          .filter(Boolean)
      : [];
    statements.push({ file, kind: match[1] as "GRANT" | "REVOKE", roles });
  }

  return statements;
}

type ColumnGrant = { file: string; columns: string[]; roles: string[] };

function columnGrants(sql: string, file: string): ColumnGrant[] {
  const grants: ColumnGrant[] = [];
  const pattern =
    /GRANT\s+SELECT\s*\(([^)]*)\)\s*ON\s+TABLE\s+public\.profiles\s+TO\s+([^;]+);/g;

  for (const match of sql.matchAll(pattern)) {
    grants.push({
      file,
      columns: match[1]
        .split(",")
        .map((column) => column.trim())
        .filter(Boolean)
        .sort(),
      roles: match[2]
        .split(",")
        .map((role) => role.trim())
        .filter(Boolean),
    });
  }

  return grants;
}

function migration0023(): { file: string; sql: string } {
  const files = listMigrations().filter((fileName) =>
    /^0023_.*\.sql$/.test(fileName),
  );
  expect(files).toHaveLength(1);
  return { file: files[0], sql: readMigration(files[0]) };
}

function requestedProfileColumns(): string[] {
  const requested = new Set<string>();

  const profileService = readFileSync(
    path.join(
      repoRoot,
      "src/features/profile/services/profile.service.ts",
    ),
    "utf8",
  );
  const profileSelect = /const PROFILE_SELECT = "([^"]+)"/.exec(profileService);
  expect(profileSelect, "PROFILE_SELECT not found in profile.service.ts").not
    .toBeNull();
  for (const column of profileSelect![1].split(",")) {
    requested.add(column.trim());
  }

  for (const source of [
    "src/features/products/utils/product-mappers.ts",
    "src/features/chat/services/chat.service.ts",
  ]) {
    const text = readFileSync(path.join(repoRoot, source), "utf8");
    const embedPattern = /profiles![^(]+\(([^)]+)\)/g;
    for (const match of text.matchAll(embedPattern)) {
      for (const column of match[1].split(",")) {
        requested.add(column.trim());
      }
    }
  }

  return [...requested].sort();
}

describe("public profile columns (#121)", () => {
  it("migration 0023 revokes table-level SELECT and grants only the public columns", () => {
    const { file, sql } = migration0023();
    expect(file).toBe("0023_restrict_profiles_select_columns.sql");

    const tableStatements = tableSelectStatements(sql, file);
    expect(tableStatements).toHaveLength(1);
    expect(tableStatements[0].kind).toBe("REVOKE");
    expect(tableStatements[0].roles).toEqual(
      expect.arrayContaining(["anon", "authenticated"]),
    );

    const grants = columnGrants(sql, file);
    expect(grants).toHaveLength(1);
    expect(grants[0].columns).toEqual([...PUBLIC_PROFILE_COLUMNS]);
    expect(grants[0].roles).toEqual(
      expect.arrayContaining(["anon", "authenticated"]),
    );

    // Check the executable statements, not the header comment (which
    // mentions a phone number as an example of a future column).
    const executableSql = sql
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    for (const sensitive of SENSITIVE_COLUMNS) {
      expect(executableSql).not.toContain(sensitive);
    }

    // The protection comes from the grants, not from a new policy: this
    // migration must not create any policy on `profiles`.
    expect(sql).not.toMatch(/CREATE POLICY[^;]*ON public\.profiles/);
    expect(sql).toContain("#121");
  });

  it("no migration reopens table-level SELECT on profiles after 0023", () => {
    const allStatements = listMigrations().flatMap((fileName) =>
      tableSelectStatements(readMigration(fileName), fileName),
    );
    expect(allStatements.length).toBeGreaterThan(0);

    const last = allStatements[allStatements.length - 1];
    expect(last.file).toMatch(/^0023_/);
    expect(last.kind).toBe("REVOKE");
    expect(last.roles).toEqual(
      expect.arrayContaining(["anon", "authenticated"]),
    );

    const allGrants = listMigrations().flatMap((fileName) =>
      columnGrants(readMigration(fileName), fileName),
    );
    for (const grant of allGrants) {
      for (const column of grant.columns) {
        expect(
          PUBLIC_PROFILE_COLUMNS,
          `${grant.file} grants non-public column ${column}`,
        ).toContain(column);
      }
    }
  });

  it("every column the app reads from profiles is in the public set", () => {
    const requested = requestedProfileColumns();
    expect(requested.length).toBeGreaterThan(0);

    for (const column of requested) {
      expect(
        PUBLIC_PROFILE_COLUMNS,
        `app reads profiles.${column}, which is not granted by migration 0023`,
      ).toContain(column);
    }
  });
});
