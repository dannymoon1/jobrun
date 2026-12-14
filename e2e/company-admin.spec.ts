import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

test("company builds and submits a simulation; admin approves it with a tier override", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signInAs(page, "Ferrow Bank Recruiter");
  await page.goto("/company/simulations/new");
  await page.fill("#title", "E2E Treasury Reconciliation");
  await page.fill("#summary", "Match trades to the statement and explain the breaks.");
  await page.fill("#overview", "You've joined the treasury back office. Reconcile one day's trades and report the breaks.");
  await page.fill("#skills", "Reconciliation, Excel");
  await page.selectOption("#proposedTier", "PLUS");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/company\/simulations\/[a-z0-9]{20,}$/);
  const simUrl = page.url();

  await page.fill("#newModuleTitle", "Find the breaks");
  await page.getByRole("button", { name: "Add module" }).click();
  await expect(page).toHaveURL(/\/modules\//);
  await page.fill("#briefing", "Here is today's blotter and the statement. Find every break and say why.");
  await page.getByRole("button", { name: "Save briefing" }).click();
  await expect(page.getByText("Module saved.")).toBeVisible();
  await page.fill("#prompt", "List each break with the trade ID and likely cause.");
  await page.fill("#modelAnswer", "Three breaks: a missing fee, a value-date mismatch and a duplicate.");
  await page.getByRole("button", { name: "Save task" }).click();
  await expect(page.getByText("Task saved.")).toBeVisible();
  await page.fill("#newCritTitle", "Accuracy");
  await page.getByRole("button", { name: "Add criterion" }).click();
  await expect(page.getByText("Criterion added.")).toBeVisible();

  await page.goto(simUrl);
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText(/Our team is reviewing it/)).toBeVisible();

  await signInAs(page, "Ada Admin");
  await page.goto("/admin/simulations");
  await page.getByText("E2E Treasury Reconciliation").click();
  await page.selectOption("select[name=tier]", "PRO");
  await page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByText(/Add a short reason/)).toBeVisible();
  await page.fill("#reason", "Advanced work; fits Pro.");
  await page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByText(/Current tier/)).toBeVisible();
  await expect(page.locator("aside")).toContainText("Plus → Pro");

  await signInAs(page, "Ferrow Bank Recruiter");
  await page.goto("/company/simulations");
  await expect(page.locator("a", { hasText: "E2E Treasury Reconciliation" })).toContainText("Live");
});
