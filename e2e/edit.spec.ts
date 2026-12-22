import type { Page } from "@playwright/test";
import { expect, expectLeft, expectNoSidewaysScroll, expectSaved, logIn, said, test, use } from "./helpers";

const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).click();
async function openEdit(page: Page) {
  await page.goto("/");
  await press(page, "Edit");
  await said(page, "Nothing changes until you press Save");
}
const more = (page: Page, name: string) => press(page, `More about ${name}`);

test("levelling up to 9", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  await press(page, "Raise level");
  await expect(page.getByRole("button", { name: "Raise Level 5 left" })).toBeVisible();
  await press(page, "Save");
  await said(page, "Saved");
  await expect(page.getByText("Level 9 cleric, Twilight Domain")).toBeAttached();
  await expectSaved(page);
  await page.reload();
  for (const [name, left] of [["Level 5", 1], ["Level 4", 3], ["Hit dice", 3], ["Steps of Night", 4], ["Level 1", 1]] as const) {
    await expectLeft(page, name, left);
  }
});

test("fixing a number, and undoing the edit", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  await press(page, "Raise Level 1 left");
  await press(page, "Raise Level 1 left");
  await press(page, "Lower Hit dice left");
  await press(page, "Save");
  await expectLeft(page, "Level 1", 3);
  await expectLeft(page, "Hit dice", 1);
  await press(page, "Undo");
  await said(page, "Undone");
  await expectLeft(page, "Level 1", 1);
  await expectLeft(page, "Hit dice", 2);
  await expectSaved(page);
  await page.reload();
  await expectLeft(page, "Level 1", 1);
});

test("Cancel throws the changes away", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  await press(page, "Raise level");
  await press(page, "Cancel");
  await said(page, "Changes thrown away");
  await expect(page.getByText("Level 5", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit" })).toBeFocused();
});

test("More has the name, the total, when it comes back and Remove", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  await more(page, "Steps of Night");
  await page.getByLabel("Name").first().fill("Night flight");
  await press(page, "Raise Steps of Night total");
  await page.getByLabel("Comes back on").first().selectOption("Short rest");
  await expectNoSidewaysScroll(page);
  await more(page, "Eyes of Night");
  await press(page, "Remove Eyes of Night");
  await said(page, "Removed Eyes of Night");
  await press(page, "Save");
  await expectLeft(page, "Night flight", 4);
  await expect(page.getByText("Eyes of Night")).toHaveCount(0);
  await use(page, "Night flight").click();
  await said(page, "Used Night flight, 3 left");
  await page.getByRole("button", { name: /^Short rest/ }).click();
  await expectLeft(page, "Night flight", 4);
});

test("adding things, with any characters in the name", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  const name = page.getByPlaceholder("Staff charges");
  await press(page, "Add");
  await said(page, "Enter a name first");
  await name.fill("hit dice");
  await press(page, "Add");
  await said(page, "hit dice is already on the list");
  await name.fill("<b>Fly</b>");
  await press(page, "More uses");
  await press(page, "Add");
  await said(page, "Added <b>Fly</b>");
  await expect(name).toHaveValue("");
  await name.fill("Šaptač");
  await name.press("Enter");
  await said(page, "Added Šaptač");
  // Forgetting to press Add doesn't lose it.
  await name.fill("Luck");
  await press(page, "Save");
  await expectLeft(page, "<b>Fly</b>", 2);
  await expectLeft(page, "Šaptač", 1);
  await expectLeft(page, "Luck", 1);
  await expectSaved(page);
  await page.reload();
  await expectLeft(page, "<b>Fly</b>", 2);
});

test("a name that can't be used stops Save and says why", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  await more(page, "Eyes of Night");
  const name = page.getByLabel("Name").first();
  await name.fill("hit dice");
  await press(page, "Save");
  await said(page, "hit dice is already on the list");
  await expect(name).toHaveValue("hit dice");
  await expect(name).toBeFocused();
  await name.fill("Night eyes");
  await press(page, "Save");
  await expectLeft(page, "Night eyes", 1);
});

test.describe("when the other device changed something", () => {
  test.use({ allowErrors: true });

  test("the edit isn't saved over it", async ({ page, context, browser, baseURL }) => {
    await logIn(context);
    const other = await browser.newContext({ baseURL });
    await other.addCookies(await context.cookies());
    const phone = await other.newPage();
    await openEdit(page);
    await press(page, "Raise level");
    await phone.goto("/");
    await use(phone, "Hit dice").click();
    await expectSaved(phone);
    // Coming back to the page loads the new numbers, but leaves the open edit alone.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Raise Level 5 left" })).toBeVisible();
    await press(page, "Save");
    await said(page, "These numbers changed on your other device, so I loaded the new ones. Your edit wasn't saved.");
    await expectLeft(page, "Hit dice", 1);
    await expect(page.getByText("Level 5", { exact: true })).toHaveCount(0);
    await other.close();
  });
});

test("everything fits and is big enough to tap", async ({ page, context }) => {
  await logIn(context);
  await openEdit(page);
  for (const name of ["Level 1", "Hit dice", "Harness Divine Power"]) {
    await more(page, name);
    await expectNoSidewaysScroll(page);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("button, input, select")]
        .map((e) => ({ name: e.getAttribute("aria-label") ?? e.textContent, ...e.getBoundingClientRect().toJSON() }))
        .filter((b) => b.height < 44 || b.width < 44 || b.right > window.innerWidth || b.left < 0)
        .map((b) => b.name),
    );
    expect(small).toEqual([]);
  }
});
