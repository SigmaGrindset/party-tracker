import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";
import { loadCharacter } from "@/server/characters";
import { getPool } from "@/server/db";

afterAll(() => getPool().end());

/** Runs the script the way Vercel does. undefined removes a value. */
async function run(more: Record<string, string | undefined>) {
  const env = { ...process.env, VERCEL_ENV: "production", ...more };
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/setup-online.ts"], { env: env as NodeJS.ProcessEnv });
  let output = "";
  child.stdout.on("data", (text) => (output += text));
  child.stderr.on("data", (text) => (output += text));
  const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
  return { code, output };
}

test("creates the character online, can run again, and never prints the email", async () => {
  const email = `owner-${randomUUID().slice(0, 8)}@example.com`;
  const first = await run({ OWNER_EMAIL: email });
  expect(first.output).toContain("Database ready");
  expect(first.code).toBe(0);
  expect((await loadCharacter(email))?.sheet.name).toBe("Zoro");
  expect((await run({ OWNER_EMAIL: email })).code).toBe(0);
  expect(first.output).not.toContain(email);
}, 20_000);

test.each(["OWNER_EMAIL", "DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"])(
  "stops the deploy when %s is missing",
  async (name) => {
    const { code, output } = await run({ [name]: undefined });
    expect(output).toContain(`Missing in Vercel's settings: ${name}`);
    expect(code).toBe(1);
  },
  20_000,
);

test("stops the deploy when the database can't be reached", async () => {
  const { code, output } = await run({ DATABASE_URL: "postgres://postgres:hidden-word@127.0.0.1:9/postgres" });
  expect(output).toContain("Database setup failed");
  expect(output).not.toContain("hidden-word");
  expect(code).toBe(1);
}, 20_000);

test("leaves the database alone in a preview", async () => {
  const { code, output } = await run({ VERCEL_ENV: "preview", OWNER_EMAIL: undefined, DATABASE_URL: undefined });
  expect(output).toContain("Not the live app, so the database stays as it is");
  expect(code).toBe(0);
}, 20_000);
