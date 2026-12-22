import { expect, test, type Page } from "@playwright/test";

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("openfreemap")) errors.push(m.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

async function planTwoPlaces(page: Page) {
  await page.goto("/");
  await page.getByLabel("Describe your day").fill("Shaniwar Wada and Aga Khan Palace, lunch, start at 10, back by 8pm");
  await page.getByRole("button", { name: "Fill in" }).click();
  // Plan a Saturday well ahead, so the result does not depend on today's date.
  await page.getByLabel("Date").fill("2027-01-09");
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
}

test("plans a day from a sentence, then saves and reopens it", async ({ page }) => {
  await planTwoPlaces(page);
  await expect(page.getByRole("list").getByText("Shaniwar Wada", { exact: true })).toBeVisible();
  await expect(page.getByText(/Lunch at /)).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("button", { name: "Save" }).click();
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: /Shaniwar Wada|Aga Khan/ })).toBeVisible();
});

test("a shared link rebuilds the plan", async ({ page, context }) => {
  await planTwoPlaces(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
});

test("explore adds a place to the plan", async ({ page }) => {
  await page.goto("/explore");
  await page.getByRole("button", { name: "I am visiting" }).click();
  await page.getByRole("button", { name: "Add to plan" }).first().click();
  await noSideScroll(page);
  await page.getByRole("link", { name: "Plan 1 place" }).click();
  await expect(page.getByRole("button", { name: "Plan my day" })).toBeEnabled();
});

test("re-plans from the current location", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.5593, longitude: 73.8078 });
  await planTwoPlaces(page);
  const sent = page.waitForRequest("**/api/plan");
  await page.getByRole("button", { name: "Re-plan from here" }).click();
  expect((await sent).postDataJSON().start.label).toBe("My location");
});

test("shows a clear message when the request is invalid", async ({ page }) => {
  await planTwoPlaces(page);
  await page.getByRole("button", { name: "Change the plan" }).click();
  await page.getByLabel("Finish by").fill("08:00");
  errors = [];
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.locator("p.error")).toHaveText("The end time must be after the start time.");
  // The browser logs the expected 400 response.
  errors = errors.filter((e) => !e.includes("400"));
});

test("suggests places while typing and plans around one", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "Search places" });
  await box.fill("phoenix market");
  await expect(page.getByRole("option").first()).toContainText(/Phoenix/i);
  await noSideScroll(page);
  await box.press("Enter");
  await expect(page.getByRole("button", { name: /^Remove .*Phoenix/i })).toBeVisible();

  const start = page.getByRole("combobox", { name: "Starting from" });
  await start.fill("kothrud");
  await page.getByRole("option").first().click();
  await expect(start).toHaveValue(/Kothrud/i);

  await page.getByLabel("Date").fill("2027-01-09");
  await page.getByLabel("Leave at").fill("11:00");
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
});
