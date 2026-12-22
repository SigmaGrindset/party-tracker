import { expect, expectNoSidewaysScroll, logIn, test } from "./helpers";

test("logged out, you see the login page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Tiny Hut");
  await expect(page.getByRole("heading", { name: "Tiny Hut" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in with Google" })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("the login page leads to the privacy page and back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await page.waitForURL("**/privacy");
  await expect(page).toHaveTitle("Privacy | Tiny Hut");
  await expect(page.getByRole("heading", { name: "Privacy", exact: true })).toBeVisible();
  for (const kept of ["your email address", "your IP address", "numbers and notes", "Neon database in Frankfurt"]) {
    await expect(page.getByText(kept)).toBeVisible();
  }
  const contact = page.getByRole("link", { name: "open an issue on GitHub" });
  await expect(contact).toHaveAttribute("href", "https://github.com/SigmaGrindset/party-tracker/issues");
  await expectNoSidewaysScroll(page);
  await page.getByRole("link", { name: "Back to Tiny Hut" }).click();
  await expect(page.getByRole("button", { name: "Log in with Google" })).toBeVisible();
});

test("the links on the front pages are easy to tap", async ({ page }) => {
  for (const [path, name] of [["/", "Privacy"], ["/privacy", "Back to Tiny Hut"]]) {
    await page.goto(path);
    const box = await page.getByRole("link", { name }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test("the login button goes to Google and lets you pick an account", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
  await page.goto("/");
  await page.getByRole("button", { name: "Log in with Google" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  const query = new URL(page.url()).searchParams;
  expect(query.get("client_id")).toBe("test-client");
  expect(query.get("redirect_uri")).toBe("http://localhost:3100/api/auth/callback/google");
  expect(query.get("prompt")).toBe("select_account");
  expect(query.get("scope")!.split(" ").sort()).toEqual(["email", "openid", "profile"]);
});

test("when Google sends you back with an error, the page says so", async ({ page }) => {
  await page.goto("/?error=access_denied");
  await expect(page.getByText("The login didn't go through. Try again.")).toBeVisible();
});

test("someone without a character isn't let in", async ({ page, context }) => {
  const email = await logIn(context, null);
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Not invited yet" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole("button", { name: "Use another account" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  await page.unrouteAll();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Log in with Google" })).toBeVisible();
});

test("the castle is behind the page, with the right picture for the screen", async ({ page }, info) => {
  await page.goto("/");
  const picture = page.locator(".scene img");
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const source = await picture.evaluate((img: HTMLImageElement) => img.currentSrc);
  expect(source).toContain(info.project.name === "phone" ? "twilight-tall" : "twilight-wide");
});

test("pressing Back from Google, the login button works again", async ({ page }) => {
  // Stays on the page, so it can be brought back the way a browser does.
  await page.route("**/api/auth/sign-in/social", (route) => route.fulfill({ json: { url: "#google" } }));
  await page.goto("/");
  const button = page.getByRole("button", { name: "Log in with Google" });
  await button.click();
  await expect(page).toHaveURL(/#google$/);
  await expect(button).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect(button).toBeEnabled();
});
