import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

test("free student: locked paid content, then works through a free simulation", async ({ page }) => {
  await signInAs(page, "Chidi Okeke");

  // Paid simulation: preview and upgrade, and a direct module URL bounces back
  await page.goto("/simulations/brightcast-social-launch");
  await expect(page.getByText("This simulation is part of the Plus plan.")).toBeVisible();
  await page.goto("/app/sim/brightcast-social-launch/1");
  await expect(page).toHaveURL(/\/simulations\/brightcast-social-launch$/);

  // Free simulation
  await page.goto("/simulations/tolani-last-mile-routing");
  await page.getByRole("button", { name: "Start simulation" }).click();
  await expect(page).toHaveURL(/\/app\/sim\/tolani-last-mile-routing\/1/);

  // Quiz: wrong, then right
  const q = page.locator("fieldset");
  await q.nth(0).getByText("Alphabetical order of street names").click();
  await q.nth(1).getByText("Leave the parcel at the gate").click();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText(/You scored 0%/)).toBeVisible();
  await q.nth(0).getByText("Traffic patterns and delivery time windows").click();
  await q.nth(1).getByText("Call the customer and log the attempt").click();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/Passed!/).first()).toBeVisible();

  // Written answer: draft survives a reload, model answer appears after submitting
  await page.goto("/app/sim/tolani-last-mile-routing/3");
  await page.waitForLoadState("networkidle");
  await page.locator("#text").pressSequentially("Yaba first, Surulere next, Ikeja last after the traffic eases.");
  await expect(page.getByText("Draft saved")).toBeVisible();
  await page.reload();
  await expect(page.locator("#text")).toHaveValue(/Yaba first/);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Model answer", { exact: true })).toBeVisible();
});

test("expired subscriber keeps finished work but unfinished paid work is locked", async ({ page }) => {
  await signInAs(page, "Ifeoma Nwosu");
  await page.goto("/app");
  await expect(page.locator("li", { hasText: "Supply Chain Data Analysis" })).toContainText("Locked");
  await expect(page.locator("li", { hasText: "Social Media Product Launch" })).toContainText("Completed");
});
