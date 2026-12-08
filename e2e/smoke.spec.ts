import { expect, test } from "@playwright/test";

test("coach sees the dashboard with the next lesson", async ({ page }) => {
  await page.goto("/dashboard?as=coach");
  await expect(page.getByText(/Další lekce/)).toBeVisible();
});

test("client can start a live workout", async ({ page }) => {
  await page.goto("/klient/treninky/p1/start?as=client");
  await page.getByRole("button", { name: /Série hotová/ }).click();
  await expect(page.getByText("Pauza")).toBeVisible();
});
