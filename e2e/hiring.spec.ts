import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

test("student applies with consent; company moves them to interview; student sees it", async ({ page }) => {
  await signInAs(page, "Amaka Eze");
  await page.goto("/jobs");
  await page.getByText("Junior Frontend Developer").click();
  await page.fill("#coverNote", "I'd love to build fast pages for your clients.");
  await expect(page.locator("input[name=consent]")).toHaveJSProperty("required", true); // can't apply without consent
  await page.check("input[name=consent]");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText(/Application sent/).first()).toBeVisible();

  await signInAs(page, "Brightcast Media Recruiter");
  await page.goto("/company/jobs");
  await page.getByText("Junior Frontend Developer").click();
  const card = page.locator("li", { hasText: "Amaka Eze" });
  await card.locator("select[name=status]").selectOption("INTERVIEW");
  await card.getByRole("button", { name: "Update" }).click();
  await expect(page.getByText(/student has been emailed/)).toBeVisible();

  await signInAs(page, "Amaka Eze");
  await page.goto("/app/jobs");
  await expect(page.locator("li", { hasText: "Junior Frontend Developer" })).toContainText("Interview");
});

test("candidate search only shows students who opted in", async ({ page }) => {
  await signInAs(page, "Ferrow Bank Recruiter");
  await page.goto("/company/candidates");
  await expect(page.getByText("Chidi Okeke")).toBeVisible();
  await expect(page.getByText("Hauwa Musa")).toHaveCount(0); // not opted in, never applied to Ferrow
});
