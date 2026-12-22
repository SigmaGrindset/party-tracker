import type { Page } from "@playwright/test";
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
  await expect.poll(() => button.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(before);
});

/** Every button and link that doesn't change clearly while it's pressed, with how much it changes: 0 is nothing, 255 is black to white. */
async function weakButtons(page: Page, selector = "button, select, a.quiet, a.fine") {
  // Tall enough to show the whole page, so two pictures are enough for all buttons.
  await page.setViewportSize({ width: 360, height: 3600 });
  const all = page.locator(selector);
  await expect(all.first()).toBeVisible();
  const boxes = await all.evaluateAll((list) =>
    list.map((e) => ({ name: e.getAttribute("aria-label") ?? e.textContent!, box: e.getBoundingClientRect().toJSON() as DOMRect })),
  );
  // A pretend finger that stays down doesn't press anything in the test browser, so the state is switched on directly.
  const inspector = await page.context().newCDPSession(page);
  await inspector.send("DOM.enable");
  await inspector.send("CSS.enable");
  const { root } = await inspector.send("DOM.getDocument");
  const { nodeIds } = await inspector.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
  const before = await page.screenshot({ animations: "disabled" });
  for (const nodeId of nodeIds) await inspector.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["active"] });
  const during = await page.screenshot({ animations: "disabled" });
  await inspector.detach();
  const changes = await page.evaluate(
    async ({ pictures, boxes }) => {
      const [a, b] = await Promise.all(
        pictures.map(async (picture) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))]));
          const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
          canvas.drawImage(image, 0, 0);
          return canvas;
        }),
      );
      return boxes.map(({ box }) => {
        const [before, during] = [a, b].map((c) => c.getImageData(box.x, box.y, box.width, box.height).data);
        let sum = 0;
        for (let i = 0; i < before.length; i += 4) sum += Math.max(...[0, 1, 2].map((c) => Math.abs(before[i + c] - during[i + c])));
        return Math.round(sum / (before.length / 4));
      });
    },
    { pictures: [before.toString("base64"), during.toString("base64")], boxes },
  );
  return boxes.map(({ name }, i) => ({ name, change: changes[i] })).filter(({ change }) => change < 30);
}

test("a press on the very edge of a button counts", async ({ page, context }) => {
  await logIn(context);
  await page.goto("/");
  const box = (await use(page, "Level 2").boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expectLeft(page, "Level 2", 1);
});

test("every button on the play screen lights up while pressed", async ({ page, context }, info) => {
  test.skip(info.project.name !== "phone", "same styles on both");
  const sheet = zoro();
  sheet.trackers[0].spent = 4;
  await logIn(context, sheet);
  await page.goto("/");
  await expectLeft(page, "Level 1", 0);
  expect(await weakButtons(page)).toEqual([]);
  await page.getByRole("button", { name: "Account" }).tap();
  expect(await weakButtons(page, ".menu button")).toEqual([]);
});

test("every button on the edit screen lights up while pressed", async ({ page, context }, info) => {
  test.skip(info.project.name !== "phone", "same styles on both");
  await logIn(context);
  await page.goto("/");
  await page.getByRole("button", { name: "Edit" }).tap();
  await page.getByRole("button", { name: "More about Channel Divinity" }).tap();
  expect(await weakButtons(page)).toEqual([]);
});

test("every button on the front pages lights up while pressed", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "same styles on both");
  for (const path of ["/", "/privacy"]) {
    await page.goto(path);
    expect(await weakButtons(page), path).toEqual([]);
  }
});

test("a quick tap lights up at once and fades slowly, so your finger doesn't hide it", async ({ page, context }, info) => {
  test.skip(info.project.name !== "phone", "only touch screens");
  await logIn(context);
  await page.goto("/");
  const button = use(page, "Level 2");
  await button.evaluate((e) => {
    e.addEventListener("transitionrun", (event) => {
      if ((event as TransitionEvent).propertyName !== "background-color") return;
      const fade = e.getAnimations().find((a) => (a as CSSTransition).transitionProperty === "background-color");
      document.body.dataset.fades = `${document.body.dataset.fades ?? ""}${e.matches(":active") ? "in" : "out"} ${fade?.effect?.getTiming().duration} `;
    });
  });
  await button.tap();
  await expectLeft(page, "Level 2", 1);
  await expect(page.locator("body")).toHaveAttribute("data-fades", "out 450 ");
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
