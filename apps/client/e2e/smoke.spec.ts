/**
 * E2E smoke (#11): the core loop end to end through the real UI.
 *
 * login (seeded+verified account; register-submit is covered by the
 * client unit suite and needs SMTP for the verification gate, which
 * the harness deliberately lacks) -> seeded parsed job visible in
 * /jobs -> tailor page generates a resume AI-off (degraded scoring is
 * the designed path) -> create application via the tracker deep link
 * -> advance status to Interview via the keyboard-accessible menu.
 */
import { test, expect } from "@playwright/test";
import { E2E_JOB, E2E_USER } from "./support/constants.js";

test("core loop: login -> job -> tailor -> application -> interview", async ({
  page,
}) => {
  // Login (seeded account, verified by the harness).
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_USER.email);
  await page.getByLabel("Password").fill(E2E_USER.password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByText(/Welcome back/)).toBeVisible();

  // Seeded parsed job is visible on the jobs page.
  await page.goto("/jobs");
  await expect(page.getByText(E2E_JOB.jobTitle).first()).toBeVisible({
    timeout: 30_000,
  });

  // Tailor: pick the job, generate (AI-off degraded path is expected to work).
  await page.goto("/tailor");
  const jobSelect = page.getByRole("combobox").first();
  await jobSelect.selectOption({
    label: `${E2E_JOB.jobTitle} at ${E2E_JOB.companyName}`,
  });
  await page.getByRole("button", { name: /Generate Tailored Resume/ }).click();
  await expect(page.getByText(/ATS:\s*\d+\/100/).first()).toBeVisible({
    timeout: 60_000,
  });

  // Tracker deep link from the tailor page auto-opens create-application.
  await page
    .getByRole("link", { name: /Create Application & Track Progress/ })
    .click();
  await page.waitForURL("**/tracker**");
  const createButton = page
    .getByRole("button", { name: "Create Application" })
    .last();
  await expect(createButton).toBeVisible();
  await createButton.click();

  // Card lands on the board (default Saved column).
  await expect(page.getByText(E2E_JOB.jobTitle).first()).toBeVisible({
    timeout: 30_000,
  });

  // Advance status via the accessible status menu.
  await page
    .getByRole("button", {
      name: new RegExp(`Change status for ${E2E_JOB.jobTitle}`),
    })
    .click();
  await page.getByRole("menuitem", { name: "Move to Interview" }).click();

  // The Interview column count badge increments to 1.
  const interviewCount = page
    .locator("h3")
    .filter({ hasText: /^Interview$/ })
    .locator("xpath=following-sibling::span")
    .first();
  await expect(interviewCount).toHaveText("1", { timeout: 15_000 });
});
