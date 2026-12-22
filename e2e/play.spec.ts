import { randomUUID } from "node:crypto";
import { zoro } from "@/rules/cleric";
import type { Sheet } from "@/rules/sheet";
import { saveOp } from "@/server/characters";
import { expect, expectLeft, expectNoSidewaysScroll, expectSaved, logIn, said, test, use } from "./helpers";

const spent = (by: Record<string, number>, level = 8): Sheet => {
  const sheet = zoro();
  return { ...sheet, level, trackers: sheet.trackers.map((t) => ({ ...t, spent: by[t.key] ?? 0 })) };
};

test("shows everything Zoro has at level 8", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Zoro" })).toBeVisible();
  await expect(page.getByText("Level 8 cleric, Twilight Domain")).toBeVisible();
  const rows: [string, number][] = [
    ["Level 1", 1], ["Level 2", 2], ["Level 3", 1], ["Level 4", 2], ["Channel Divinity", 2], ["Hit dice", 2],
    ["Harness Divine Power", 2], ["Steps of Night", 3], ["Eyes of Night", 1],
  ];
  for (const [name, left] of rows) await expectLeft(page, name, left);
  await expect(page.getByRole("button", { name: /^Use / })).toHaveCount(rows.length);
  await expect(page.getByText("Level 5")).toHaveCount(0);
  const missingPictures = await page.evaluate(() =>
    [...document.querySelectorAll("use")].map((use) => use.getAttribute("href")!).filter((name) => !document.querySelector(name)),
  );
  expect(missingPictures).toEqual([]);
  await expectNoSidewaysScroll(page);
});

test("using a slot is still used after a reload", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await use(page, "Level 1").click();
  await said(page, "Used a level 1 slot, 0 left");
  await expect(use(page, "Level 1")).toHaveText("None left");
  await expectSaved(page);
  await page.reload();
  await expectLeft(page, "Level 1", 0);
});

test("a double click on the last one uses it once", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await use(page, "Level 1").dblclick();
  await said(page, "Level 1: none left");
  await expectLeft(page, "Level 1", 0);
  await expectSaved(page);
  await page.reload();
  await expectLeft(page, "Level 1", 0);
  await page.getByRole("button", { name: "Undo" }).click();
  await said(page, "Nothing to undo");
});

test("Harness Divine Power asks which slot you want back", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await use(page, "Harness Divine Power").click();
  await said(page, "Which slot do you want back?");
  await expect(page.getByRole("button", { name: /^Level \d$/ })).toHaveText(["Level 1", "Level 2"]);
  await page.getByRole("button", { name: "Level 2", exact: true }).click();
  await said(page, "Used a Channel Divinity and got a level 2 slot back");
  await expect(page.getByRole("button", { name: /^Level \d$/ })).toHaveCount(0);
  await expectLeft(page, "Harness Divine Power", 1);
  await expectLeft(page, "Channel Divinity", 1);
  await expectLeft(page, "Level 2", 3);
  await expect(use(page, "Harness Divine Power")).toBeFocused();
});

test("Harness Divine Power doesn't ask when there's one choice, and the question goes away", async ({ page, context }) => {
  await logIn(context, spent({ s1: 1, s2: 1 }));
  await page.goto("/");
  await use(page, "Harness Divine Power").click();
  await said(page, "Which slot do you want back?");
  await use(page, "Eyes of Night").click();
  await said(page, "Used Eyes of Night, 0 left");
  await expect(page.getByRole("button", { name: /^Level \d$/ })).toHaveCount(0);
  await use(page, "Harness Divine Power").click();
  await page.getByRole("button", { name: "Level 1", exact: true }).click();
  await use(page, "Harness Divine Power").click();
  await said(page, "Used a Channel Divinity and got a level 2 slot back");
  await expectLeft(page, "Level 2", 3);
});

test("rests and undo", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  await use(page, "Channel Divinity").click();
  await page.getByRole("button", { name: /^Short rest/ }).click();
  await said(page, "Short rest done");
  await expectLeft(page, "Channel Divinity", 2);
  await expectLeft(page, "Level 1", 1);

  await page.getByRole("button", { name: /^Long rest/ }).click();
  await said(page, "Long rest done");
  await expectLeft(page, "Level 1", 4);
  await expectLeft(page, "Level 3", 3);
  await expectLeft(page, "Hit dice", 6);

  await page.getByRole("button", { name: "Undo" }).click();
  await said(page, "Undone");
  await expectLeft(page, "Level 1", 1);
  await expectLeft(page, "Hit dice", 2);
  await expectSaved(page);
  await page.reload();
  await expectLeft(page, "Level 1", 1);
  await expectLeft(page, "Hit dice", 2);
});

test("a tap on one device shows on the other when you go back to it", async ({ page, context, browser, baseURL }) => {
  await logIn(context);
  const other = await browser.newContext({ baseURL });
  await other.addCookies(await context.cookies());
  const phone = await other.newPage();
  await Promise.all([page.goto("/"), phone.goto("/")]);
  await use(page, "Hit dice").click();
  await expectSaved(page);
  await expectLeft(phone, "Hit dice", 2);
  await phone.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expectLeft(phone, "Hit dice", 1);
  await other.close();
});

test("undoing a long rest keeps what the other device used in the meantime", async ({ page, context }) => {
  const email = await logIn(context);
  await page.goto("/");
  await expectLeft(page, "Channel Divinity", 2);
  // This page doesn't know about it, since you haven't left it.
  await saveOp(email, { id: randomUUID(), type: "use", key: "cd" });
  await page.getByRole("button", { name: /^Long rest/ }).click();
  await expectLeft(page, "Level 2", 3);
  await expectSaved(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expectLeft(page, "Channel Divinity", 1);
  await expectSaved(page);
  await page.reload();
  await expectLeft(page, "Channel Divinity", 1);
  await expectLeft(page, "Level 2", 2);
});

test.describe("without a connection", () => {
  test.use({ allowErrors: true });

  test("taps wait and are saved when it's back", async ({ page, context }) => {
    await logIn(context);
    await page.goto("/");
    await expectLeft(page, "Level 2", 2);
    await context.setOffline(true);
    await use(page, "Level 2").click();
    await expectLeft(page, "Level 2", 1);
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await context.setOffline(false);
    await expectSaved(page);
    await page.reload();
    await expectLeft(page, "Level 2", 1);
  });

  test("taps survive closing the app", async ({ page, context }) => {
    await logIn(context);
    await page.goto("/");
    await expectLeft(page, "Level 2", 2);
    await context.setOffline(true);
    await use(page, "Level 2").click();
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await page.close();
    await context.setOffline(false);
    const again = await context.newPage();
    await again.goto("/");
    await expectLeft(again, "Level 2", 1);
    await expectSaved(again);
    await again.evaluate(() => localStorage.clear());
    await again.reload();
    await expectLeft(again, "Level 2", 1);
  });

  test("says when the newest numbers can't be loaded, and gets them when it can", async ({ page, context }) => {
    const email = await logIn(context);
    await page.goto("/");
    await expectLeft(page, "Level 2", 2);
    await saveOp(email, { id: randomUUID(), type: "use", key: "s2" });
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Numbers may be old")).toBeVisible();
    await context.setOffline(false);
    await expectLeft(page, "Level 2", 1);
    await expect(page.getByText("Numbers may be old")).toBeHidden();
  });

  test("logged out in the meantime, it offers to log in and keeps the tap", async ({ page, context }) => {
    await logIn(context);
    await page.goto("/");
    await expectLeft(page, "Level 2", 2);
    const cookies = await context.cookies();
    await context.clearCookies();
    await use(page, "Level 2").click();
    await said(page, "Log in again to save");
    await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForURL("https://accounts.google.com/**");
    await context.addCookies(cookies);
    await page.goto("/");
    await expectLeft(page, "Level 2", 1);
    await expectSaved(page);
  });
});

test("the account menu", async ({ page, context }) => {
  const email = await logIn(context);
  await page.goto("/");
  const account = page.getByRole("button", { name: "Account" });
  await account.click();
  await expect(page.getByText(email)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText(email)).toBeHidden();
  await expect(account).toBeFocused();
  await account.click();
  await page.getByRole("heading", { name: "Zoro" }).click();
  await expect(page.getByText(email)).toBeHidden();
  await account.click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Log in with Google" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Log in with Google" })).toBeVisible();
});

for (const level of [8, 9, 20]) {
  test(`everything fits at level ${level}`, async ({ page, context }, info) => {
    const sheet = spent({}, level);
    const staff = { ...sheet.trackers.find((t) => t.key === "ey")!, key: "x1", name: "Staff of the Woodlands charges", byLevel: null, typed: 20 };
    await logIn(context, { ...sheet, trackers: [...sheet.trackers, staff] });
    await page.goto("/");
    await expectLeft(page, "Staff of the Woodlands charges", 20);
    await expectNoSidewaysScroll(page);

    // No text or picture may run into a button.
    const clashes = await page.evaluate(() => {
      const problems: string[] = [];
      for (const button of document.querySelectorAll(".use")) {
        const b = button.getBoundingClientRect();
        for (const part of button.parentElement!.querySelectorAll("h2, h3, .big, .count, .pips svg")) {
          const p = part.getBoundingClientRect();
          const apart = p.right <= b.left + 0.5 || p.left >= b.right - 0.5 || p.bottom <= b.top + 0.5 || p.top >= b.bottom - 0.5;
          if (!apart || p.right > window.innerWidth) problems.push(`${button.getAttribute("aria-label")} / ${part.textContent || part.className}`);
        }
      }
      return problems;
    });
    expect(clashes).toEqual([]);

    const screen = page.viewportSize()!;
    for (const name of ["Undo", "Short rest", "Long rest"]) {
      const box = (await page.getByRole("button", { name: new RegExp(`^${name}`) }).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    if (info.project.name === "phone") {
      for (const button of await page.locator(".use").all()) {
        const box = (await button.boundingBox())!;
        expect(box.x + box.width).toBeGreaterThan(screen.width - 50);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    }
  });
}
