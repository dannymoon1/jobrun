import { expect, type Page } from "@playwright/test";

/** Signs in with the dev-only one-click login (seeded @test.jobrun.dev accounts). */
export async function signInAs(page: Page, name: string) {
  await page.context().clearCookies();
  await page.goto("/signin");
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.waitForLoadState("networkidle");
  await expect(page).not.toHaveURL(/\/signin/);
}
