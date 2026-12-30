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

async function chooseStart(page: Page) {
  await page.getByRole("combobox", { name: "Starting from" }).fill("Shivajinagar");
  await page.getByRole("option", { name: /^Shivajinagar/ }).first().click();
}

/** With `located`, the day starts from the device's position, so no start is chosen. */
async function planTwoPlaces(page: Page, located = false) {
  await page.goto("/");
  if (located) await expect(page.getByText("Starting from your location")).toBeVisible();
  else await chooseStart(page);
  const box = page.getByRole("combobox", { name: "Search places" });
  for (const name of ["Shaniwar Wada", "Aga Khan Palace"]) {
    await box.fill(name);
    await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
  }
  await page.getByLabel("Leave at").fill("10:00");
  // Plan a Saturday well ahead, so the result does not depend on today's date.
  await page.getByLabel("Date").fill("2027-01-09");
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
}

test("plans a day, then saves and reopens it", async ({ page }) => {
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

test("explore adds a place to the plan", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.5308, longitude: 73.8475 });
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
  await planTwoPlaces(page, true);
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

test("the side panel can be dragged wider and remembers it", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones stack the panel under the map.");
  await page.goto("/");
  const width = async () => (await page.locator(".panel").boundingBox())!.width;
  const before = await width();
  const handle = page.getByRole("separator", { name: "Resize the side panel" });
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 164, box.y + 200, { steps: 4 });
  await page.mouse.up();
  expect(await width()).toBeGreaterThan(before + 140);
  await page.reload();
  await expect.poll(width).toBeGreaterThan(before + 140);
  await handle.press("ArrowLeft");
  await noSideScroll(page);
});

test("directions follow the device and notice the arrival", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.5308, longitude: 73.8475, accuracy: 10 });
  await planTwoPlaces(page, true);
  await page.getByRole("button", { name: "Start directions" }).click();
  const first = await page.getByRole("heading", { level: 1 }).innerText();
  await expect(page.getByText(/about \d+ min · there by/)).toBeVisible();
  await expect(page.locator(".me")).toBeVisible();
  await noSideScroll(page);
  const at = first === "Shaniwar Wada" ? { latitude: 18.5196, longitude: 73.8553 } : { latitude: 18.5523, longitude: 73.9015 };
  await context.setGeolocation({ ...at, accuracy: 10 });
  await expect(page.getByRole("status").getByText("You have arrived")).toBeVisible();
  await page.getByRole("button", { name: /^Done, go to/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(first);
  await page.getByRole("button", { name: "End directions" }).click();
  await expect(page.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
});

test("directions still show a route when location is refused", async ({ page }) => {
  await planTwoPlaces(page);
  await page.getByRole("button", { name: "Start directions" }).click();
  await expect(page.getByText(/Live guidance needs your location/)).toBeVisible();
  await expect(page.getByText(/about \d+ min · there by/)).toBeVisible();
  await page.getByText("All steps").click();
  await expect(page.locator(".steps li").last()).toContainText("You have arrived");
});

test("starts from the live position and keeps it out of the link", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.5593, longitude: 73.8078 });
  await planTwoPlaces(page, true);
  const link = new URL(page.url()).searchParams.get("p")!;
  expect(JSON.parse(Buffer.from(link, "base64url").toString()).start.label).toBe("");
  await page.reload();
  await expect(page.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
});

test("asks where to start when location is refused", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("Choose where you start");
  await expect(page.getByRole("combobox", { name: "Starting from" })).toHaveValue("");
  await noSideScroll(page);
});

test("plans and guides a day by metro and bus", async ({ page }) => {
  await page.goto("/");
  await chooseStart(page);
  const box = page.getByRole("combobox", { name: "Search places" });
  for (const name of ["Shaniwar Wada", "Aga Khan Palace"]) {
    await box.fill(name);
    await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
  }
  await page.getByLabel("Date").fill("2027-01-09");
  await page.getByLabel("Leave at").fill("10:00");
  await page.getByText("Trip options").click();
  await page.getByRole("button", { name: "Metro & bus" }).click();
  await noSideScroll(page);
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.locator(".ride").first()).toContainText(/Bus |Line|Walk/);
  await expect(page.getByText(/published timetables, not live positions/)).toBeVisible();
  await noSideScroll(page);
  // Directions use the time now, so late at night there may be no service.
  await page.getByRole("button", { name: "Start directions" }).click();
  await expect(page.getByRole("button", { name: "Metro & bus" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/there by|No bus or metro connects/).first()).toBeVisible();
  errors = errors.filter((e) => !e.includes("404"));
  await page.getByRole("button", { name: "Auto" }).click();
  await expect(page.getByText(/about \d+ min · there by/)).toBeVisible();
  await noSideScroll(page);
});

test("the metro lines can be shown and hidden on the map", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Metro lines" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});

test("resting on a place shows its hours and rating", async ({ page }) => {
  await planTwoPlaces(page);
  const card = page.getByRole("tooltip");
  await page.locator(".timeline div[data-card]", { hasText: "Shaniwar Wada" }).hover();
  await page.waitForTimeout(300);
  await expect(card).toHaveCount(0);
  await expect(card).toContainText("Popularity (estimate)");
  await expect(card.getByRole("img", { name: "5 of 5" })).toBeVisible();
  await expect(card).toContainText(/Open now|Closed/);
  await expect(card).toContainText(/Busiest \d\d:\d\d–\d\d:\d\d \(estimate\)/);
  await expect.poll(() => card.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
  await expect(card.locator("figcaption")).toContainText("CC BY");
  await expect(card).toBeInViewport({ ratio: 1 });
  await noSideScroll(page);
  await page.mouse.move(0, 0);
  await expect(card).toHaveCount(0);
  await page.locator(".pin[data-card]").first().click({ force: true });
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
});

test("a day can start from any place, not just an area", async ({ page }) => {
  await page.goto("/");
  const start = page.getByRole("combobox", { name: "Starting from" });
  await start.click();
  await expect(page.getByRole("button", { name: "College", exact: true })).toBeVisible();
  await start.fill("vit");
  await page.getByRole("option", { name: /Vishwakarma Institute of Technology/ }).first().click();
  await expect(start).toHaveValue(/Vishwakarma Institute/);
  await noSideScroll(page);
});

test("the details box also opens on the explore page", async ({ page }) => {
  await page.goto("/explore");
  await page.locator(".cards li").first().hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await noSideScroll(page);
});

test("places can be reordered and visited in that order", async ({ page }) => {
  await page.goto("/");
  await chooseStart(page);
  const box = page.getByRole("combobox", { name: "Search places" });
  for (const name of ["Shaniwar Wada", "Aga Khan Palace"]) {
    await box.fill(name);
    await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
  }
  const rows = page.locator(".chosen li");
  await page.getByRole("button", { name: "Move Aga Khan Palace", exact: true }).press("ArrowUp");
  await expect(rows.first()).toContainText("Aga Khan Palace");

  // Drag the top row below the second one.
  const grip = (await page.getByRole("button", { name: "Move Aga Khan Palace", exact: true }).boundingBox())!;
  const second = (await rows.nth(1).boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, second.y + second.height - 4, { steps: 8 });
  await page.mouse.up();
  await expect(rows.first()).toContainText("Shaniwar Wada");
  await noSideScroll(page);

  await page.getByRole("button", { name: "Move Aga Khan Palace", exact: true }).press("ArrowUp");
  await page.getByLabel("Visit in this order").check();
  await page.getByLabel("Date").fill("2027-01-09");
  await page.getByLabel("Leave at").fill("10:00");
  const sent = page.waitForRequest("**/api/plan");
  await page.getByRole("button", { name: "Plan my day" }).click();
  expect((await sent).postDataJSON().keepOrder).toBe(true);
  await expect(page.getByRole("heading", { name: /Your day ends at/ })).toBeVisible();
  const day = await page.locator(".timeline").innerText();
  expect(day.indexOf("Aga Khan Palace")).toBeLessThan(day.indexOf("Shaniwar Wada"));
});

test("leaving now fills in today and the current time", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T14:20:00+05:30"));
  await page.goto("/");
  await page.getByLabel("Date").fill("2027-01-09");
  await page.getByRole("button", { name: "Now" }).click();
  await expect(page.getByLabel("Date")).toHaveValue("2026-12-30");
  await expect(page.getByLabel("Leave at")).toHaveValue("14:20");
  await noSideScroll(page);
});
