import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { zoro } from "@/rules/cleric";
import { addCharacter } from "@/server/characters";
import { getPool } from "@/server/db";
import { getAuth } from "@/server/auth";
import { ownerEmail } from "@/server/owner";
import { loginCookies } from "../../../e2e/login";
import * as notes from "./notes/route";
import * as sheet from "./sheet/route";

const me = "player@example.com";
const as: Record<string, string> = {};
const url = "http://localhost:3100/api/x";
const save = (text: unknown, more = {}) => ({ id: randomUUID(), notes: text, base: 1, tried: [], ...more });
const use = () => ({ id: randomUUID(), type: "use", key: "s2" });

const header = async (email: string, verified = true) =>
  (await loginCookies(email, verified)).map((c) => `${c.name}=${c.value}`).join("; ");
const send = (method: string, cookie: string, body?: unknown) =>
  new Request(url, { method, headers: { cookie }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });

const getSheet = (cookie: string) => sheet.GET(send("GET", cookie));
const postSheet = (cookie: string, body: unknown) => sheet.POST(send("POST", cookie, body));
const putNotes = (cookie: string, body: unknown) => notes.PUT(send("PUT", cookie, body));

beforeAll(async () => {
  as.me = await header(me);
  as.stranger = await header("stranger@example.com");
  as.unverified = await header("unverified@example.com", false);
  as.nobody = "";
});
beforeEach(async () => {
  await getPool().query("delete from characters where owner_email = any($1)", [[me, "unverified@example.com"]]);
  await addCharacter(me, zoro());
  await addCharacter("unverified@example.com", zoro());
});
afterAll(() => getPool().end());

test("the owner loads the character", async () => {
  const reply = await getSheet(as.me);
  expect(reply.status).toBe(200);
  expect(reply.headers.get("cache-control")).toContain("no-store");
  expect(await reply.json()).toMatchObject({ version: 1, sheet: zoro(), notes: "", notesVersion: 1 });
});

test("the owner saves a use, and is told when it can't be used", async () => {
  const saved = await postSheet(as.me, use());
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({ version: 2, sheet: { name: "Zoro" } });

  const refused = await postSheet(as.me, { id: randomUUID(), type: "use", key: "s5" });
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ reason: "Level 5: none left", version: 3, sheet: { name: "Zoro" } });
});

test("the owner saves notes, and gets the newer ones back on a conflict", async () => {
  const saved = await putNotes(as.me, save("Aid"));
  expect([saved.status, await saved.json()]).toEqual([200, { notes: "Aid", notesVersion: 2 }]);
  const conflict = await putNotes(as.me, save("Bless"));
  expect([conflict.status, await conflict.json()]).toEqual([409, { notes: "Aid", notesVersion: 2 }]);
});

describe("everyone else is kept out", () => {
  test.each([
    ["nobody", 401],
    ["unverified", 401],
    ["stranger", 403],
  ])("%s gets %i", async (who, status) => {
    const replies = [await getSheet(as[who]), await postSheet(as[who], use()), await putNotes(as[who], save("hi"))];
    expect(replies.map((r) => r.status)).toEqual([status, status, status]);
    for (const reply of replies) expect(await reply.text()).not.toContain("Zoro");
  });
});

test.each<[string, unknown]>([
  ["not JSON", "{"],
  ["an unknown change", { id: randomUUID(), type: "cheat" }],
  ["nothing", ""],
])("a bad change is refused: %s", async (_, body) => {
  expect((await postSheet(as.me, body)).status).toBe(400);
});

test.each<[string, unknown]>([
  ["too long", save("x".repeat(50_001))],
  ["no version", save("hi", { base: undefined })],
  ["no id", save("hi", { id: undefined })],
  ["not text", save(5)],
])("bad notes are refused: %s", async (_, body) => {
  expect((await putNotes(as.me, body)).status).toBe(400);
});

test("a login that took too long ends on our own page, not the login library's", async () => {
  const reply = await getAuth().handler(new Request("http://localhost:3100/api/auth/callback/google?code=x&state=forgotten"));
  expect(reply.status).toBe(302);
  expect(reply.headers.get("location")).toMatch(/^(http:\/\/localhost:3100)?\/\?error=/);
});

test("using the app keeps you logged in for another 90 days", async () => {
  const cookie = await header(me);
  const token = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
  await getPool().query(`update session set "expiresAt" = now() + interval '88 days' where token = $1`, [token]);

  // Opening the page can't renew the cookie, and mustn't stop the next save from doing it.
  expect(await ownerEmail(new Headers({ cookie }))).toBe(me);
  const reply = await getSheet(cookie);
  expect(reply.headers.get("set-cookie")).toContain(`Max-Age=${90 * 24 * 60 * 60}`);
});
