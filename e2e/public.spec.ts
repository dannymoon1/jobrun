import { expect, test } from "@playwright/test";

test("public pages load and private areas need sign-in", async ({ page }) => {
  for (const [path, heading] of [["/", /Try the job/], ["/simulations", /Simulations/], ["/pricing", /monthly plans/], ["/jobs", /Jobs and internships/]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    if (path === "/pricing") await expect(page.getByText("₦5,000").first()).toBeVisible();
  }

  for (const path of ["/app", "/company", "/admin"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/signin\?next=/);
  }
});

test("certificate verification: real and fake codes", async ({ page }) => {
  await page.goto("/verify/JR-DEMO-FREE1");
  await expect(page.getByText(/Verified by JobRun/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Chidi Okeke" })).toBeVisible();
  await page.goto("/verify/JR-FAKE-0000");
  await expect(page.getByRole("heading", { name: "No certificate found" })).toBeVisible();
});

test("health check", async ({ request }) => {
  expect((await request.get("/api/health")).status()).toBe(200);
});
