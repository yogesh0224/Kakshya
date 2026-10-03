import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("capture desktop, mobile and preflight review images", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/teacher/today");
  await expect(
    page.getByRole("link", { name: "Start class", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("today-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: testInfo.outputPath("today-mobile.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/live/dbms/preflight");
  await expect(
    page.getByRole("heading", { name: "Ready to teach?" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("preflight-desktop.png"),
    fullPage: true,
  });
});

test("teaching position survives resource switching and ends with an honest summary", async ({
  page,
}) => {
  await page.goto("/teacher/today");
  await page.getByRole("link", { name: "Start class", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ready to teach?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Enter demo classroom" }).click();
  await expect(
    page.getByText("Private preview", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "14 / 18" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page.getByRole("button", { name: /ER Diagram.png/ }).click();
  await page.getByRole("button", { name: /Normalization.pdf/ }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "15 / 18" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Present in demo", exact: true })
    .click();
  await expect(page.getByText("Presented in demo · No viewers")).toBeVisible();
  await page.getByRole("button", { name: "End demo", exact: true }).click();
  await page
    .getByRole("button", { name: "End demo session", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Demo session ended" }),
  ).toBeVisible();
  await expect(
    page.getByText("Normalization.pdf · Page 15 of 18"),
  ).toBeVisible();
});

test("keyboard search restores focus and navigates to a result", async ({
  page,
}) => {
  await page.goto("/teacher/today?scenario=loading");
  const search = page.getByRole("button", { name: /Search your workspace/ });
  await search.click();
  const dialog = page.getByRole("dialog", { name: "Search your workspace" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(search).toBeFocused();
  await page.keyboard.press("Control+k");
  await page
    .getByRole("textbox", { name: "Search classes and resources" })
    .fill("Normalization");
  await dialog.getByRole("link", { name: /Normalization.pdf/ }).click();
  await expect(
    page.getByRole("heading", { name: "Normalization.pdf", exact: true }),
  ).toBeVisible();
});

test("mobile navigation and narrow resource rows fit the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/teacher/today");
  await expect(
    page.getByRole("link", { name: "Start class", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("dialog", { name: "Navigation" })
    .getByRole("link", { name: "Library" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Library", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

for (const route of [
  "/teacher/today",
  "/live/dbms/preflight",
  "/live/dbms/session/demo",
]) {
  test(`core accessibility on ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test("permission denial gives actionable recovery", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: () =>
          Promise.reject(new DOMException("Denied", "NotAllowedError")),
      },
    });
  });
  await page.goto("/live/dbms/preflight");
  await page.getByRole("button", { name: "Test camera" }).click();
  await expect(
    page.getByText(/Allow access in your browser’s site settings/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry camera" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Enter demo classroom" }),
  ).toBeEnabled();
});

test("offline blocks starting and online recovery re-enables entry", async ({
  page,
  context,
}) => {
  await page.goto("/live/dbms/preflight");
  const enter = page.getByRole("button", { name: "Enter demo classroom" });
  await expect(enter).toBeEnabled();
  await context.setOffline(true);
  await expect(enter).toBeDisabled();
  await expect(page.getByText("Browser is offline")).toBeVisible();
  await context.setOffline(false);
  await expect(enter).toBeEnabled();
});
