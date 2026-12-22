import { zoro } from "@/rules/cleric";
import { expect, expectLeft, logIn, said, test, use } from "./helpers";

test("works with only a keyboard, and you can see where you are", async ({ page, context }, info) => {
  test.skip(info.project.name === "phone", "phones have no Tab key");
  await logIn(context);
  await page.goto("/");
  await expectLeft(page, "Level 1", 1);
  const order: string[] = [];
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    const now = await page.evaluate(() => {
      const e = document.activeElement!;
      const style = getComputedStyle(e);
      return { name: e.getAttribute("aria-label") ?? (e.id === "notes" ? "Notes" : e.textContent!), outline: parseFloat(style.outlineWidth) };
    });
    order.push(now.name.replace(/^Use |, \d+ left$|(?<=rest).*/g, ""));
    expect(now.outline, now.name).toBeGreaterThanOrEqual(2);
  }
  expect(order).toEqual([
    "Edit", "Account", "Level 1", "Level 2", "Level 3", "Level 4", "Channel Divinity", "Hit dice",
    "Harness Divine Power", "Steps of Night", "Eyes of Night", "Notes", "Undo", "Short rest", "Long rest",
  ]);
  await use(page, "Level 2").focus();
  await page.keyboard.press("Enter");
  await said(page, "Used a level 2 slot, 1 left");
  await expect(use(page, "Level 2")).toBeFocused();
});

test("nothing moves when the device asks for less motion", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await logIn(context);
  await page.goto("/");
  await use(page, "Level 2").click();
  await expectLeft(page, "Level 2", 1);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("a tapped button doesn't stay lit on a touch screen", async ({ page, context }, info) => {
  test.skip(info.project.name !== "phone", "only touch screens");
  await logIn(context);
  await page.goto("/");
  const button = use(page, "Level 2");
  const before = await button.evaluate((e) => getComputedStyle(e).backgroundColor);
  await button.tap();
  await expectLeft(page, "Level 2", 1);
  await page.waitForTimeout(250);
  expect(await button.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(before);
});

test("two rows of slots don't touch at high levels", async ({ page, context }, info) => {
  test.skip(info.project.name === "phone", "one slot per row there");
  await logIn(context, { ...zoro(), level: 17 });
  await page.goto("/");
  const above = (await use(page, "Level 1").boundingBox())!;
  const below = (await page.getByRole("heading", { name: "Level 6" }).boundingBox())!;
  expect(below.y - (above.y + above.height)).toBeGreaterThanOrEqual(16);
});

test("moons and Use buttons line up at every window size", async ({ page, context }, info) => {
  test.skip(info.project.name === "phone", "one slot per row there");
  // Level 9 has the most columns that fit on one line, and nine hit dice.
  await logIn(context, { ...zoro(), level: 9 });
  await page.goto("/");
  await expectLeft(page, "Level 5", 1);
  for (const width of [641, 700, 760, 981, 1009, 1100, 1200, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 });
    const uneven = await page.evaluate(() => {
      const lines = (nodes: Iterable<Element>) => new Set([...nodes].map((e) => Math.round(e.getBoundingClientRect().top))).size;
      const problems = [...document.querySelectorAll(".pips")].filter((p) => lines(p.querySelectorAll("svg")) > 1).length;
      return { rowsThatWrap: problems, buttonHeights: lines(document.querySelectorAll(".slot .use")) };
    });
    expect(uneven, `${width} px wide`).toEqual({ rowsThatWrap: 0, buttonHeights: 1 });
  }
});
