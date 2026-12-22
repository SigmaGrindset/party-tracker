import type { Page } from "@playwright/test";
import { expect, expectLeft, expectSaved, logIn, said, test, use } from "./helpers";

const box = (page: Page) => page.getByLabel("Notes");

test("notes are still there after a reload", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await box(page).fill("Aid on the party, about 5 hours left\nŽena <b>x</b>");
  await expect(page.locator(".saved")).toHaveText("Saving");
  await expectSaved(page);
  await page.reload();
  await expect(box(page)).toHaveValue("Aid on the party, about 5 hours left\nŽena <b>x</b>");
});

test("leaving right after typing still saves", async ({ page, context, browser, baseURL }) => {
  await logIn(context);
  await page.goto("/");
  await expectLeft(page, "Level 1", 1);
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/notes") && r.ok(), { timeout: 900 });
  await box(page).fill("quick one");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await saved;
  const other = await browser.newContext({ baseURL });
  await other.addCookies(await context.cookies());
  const phone = await other.newPage();
  await phone.goto("/");
  await expect(box(phone)).toHaveValue("quick one");
  await other.close();
});

test("resting, undoing and editing leave the notes alone", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await box(page).fill("web on the door");
  await use(page, "Level 2").click();
  await page.getByRole("button", { name: /^Long rest/ }).click();
  await said(page, "Long rest done");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(box(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Raise level", exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(box(page)).toHaveValue("web on the door");
  await expectSaved(page);
  await page.reload();
  await expect(box(page)).toHaveValue("web on the door");
});

test.describe("on two devices", () => {
  test.use({ allowErrors: true });

  test("nothing either of them wrote is lost", async ({ page, context, browser, baseURL }) => {
    await logIn(context);
    const other = await browser.newContext({ baseURL });
    await other.addCookies(await context.cookies());
    const phone = await other.newPage();
    await Promise.all([page.goto("/"), phone.goto("/")]);
    await box(phone).fill("from the phone");
    await expect(phone.locator(".saved")).toHaveText("Saving");
    await expectSaved(phone);
    await box(page).fill("from the laptop");
    const both = "from the laptop\n\n--- From your other device ---\nfrom the phone";
    await expect(box(page)).toHaveValue(both);
    await expectSaved(page);
    await phone.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(box(phone)).toHaveValue(both);
    await other.close();
  });

  test("a save whose answer gets lost doesn't show the notes twice", async ({ page, context }) => {
    await logIn(context);
    let lost = 0;
    await page.route("**/api/notes", async (route) => {
      if (lost) return route.continue();
      await route.fetch();
      lost++;
      await route.abort();
    });
    await page.goto("/");
    const box = page.getByRole("textbox", { name: "Notes" });
    await box.fill("Aid on the party");
    await expect.poll(() => lost).toBe(1);
    await box.fill("Aid on the party, 5 hours");
    await expect(page.locator(".saved")).toHaveText("Saved", { timeout: 10_000 });
    await page.reload();
    await expect(box).toHaveValue("Aid on the party, 5 hours");
  });

  test("notes typed without a connection are saved when it's back", async ({ page, context }) => {
    await logIn(context);
    await page.goto("/");
    await expectLeft(page, "Level 1", 1);
    await context.setOffline(true);
    await box(page).fill("in the basement");
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await context.setOffline(false);
    await expectSaved(page);
    await page.reload();
    await expect(box(page)).toHaveValue("in the basement");
  });
});
