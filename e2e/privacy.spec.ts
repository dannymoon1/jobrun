import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

test("a student downloads their data, then deletes their account", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signInAs(page, "Hauwa Musa");
  await page.goto("/account/privacy");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download (JSON)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^jobrun-data-.*\.json$/);

  await page.fill("#confirm", "DELETE");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/\?deleted=1/);
  await expect(page.getByText("Your account and personal data have been deleted.")).toBeVisible();

  await page.goto("/signin");
  await expect(page.getByRole("button", { name: /Hauwa Musa/ })).toHaveCount(0);
});
