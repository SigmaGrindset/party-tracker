import { randomUUID } from "node:crypto";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { zoro } from "@/rules/cleric";
import type { Sheet } from "@/rules/sheet";
import { addCharacter } from "@/server/characters";
import { loginCookies } from "./login";

/** Fails any test whose page logs an error, unless the test cuts the connection itself. */
export const test = base.extend<{ allowErrors: boolean; noErrors: void }>({
  allowErrors: [false, { option: true }],
  // Logging in is limited to a few tries per address, so every test comes from its own.
  extraHTTPHeaders: async ({}, run) => {
    const part = () => Math.floor(Math.random() * 254) + 1;
    await run({ "x-forwarded-for": `10.${part()}.${part()}.${part()}` });
  },
  noErrors: [
    async ({ page, allowErrors }, run) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      await run();
      if (!allowErrors) expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Logs a new player in. Each test gets its own, so tests can run side by side. */
export async function logIn(context: BrowserContext, sheet: Sheet | null = zoro()): Promise<string> {
  const email = `player-${randomUUID().slice(0, 8)}@example.com`;
  if (sheet) await addCharacter(email, sheet);
  await context.addCookies(await loginCookies(email));
  return email;
}

export async function expectNoSidewaysScroll(page: Page) {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(content).toBeLessThanOrEqual(screen);
}

/** Checks how many uses a row shows, by its Use button. */
export const expectLeft = (page: Page, name: string, left: number) =>
  expect(
    page.getByRole("button", { name: left ? `Use ${name}, ${left} left` : `${name}: None left`, exact: true }),
  ).toBeVisible();

export const use = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^(Use ${name},|${name}: None left)`) });

export const said = (page: Page, text: string) => expect(page.getByRole("status")).toHaveText(text);

/** Waits until everything tapped so far is on the server. */
export const expectSaved = (page: Page) => expect(page.locator(".saved")).toHaveText("Saved");
