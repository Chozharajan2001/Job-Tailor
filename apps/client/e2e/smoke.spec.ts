/**
 * E2E smoke (#11): the core loop end to end through the real UI.
 *
 * login (seeded+verified account; register-submit is covered by the
 * client unit suite and needs SMTP for the verification gate, which
 * the harness deliberately lacks) -> seeded parsed job visible in
 * /jobs -> tailor page generates a resume AI-off (degraded scoring is
 * the designed path) -> create application via the tracker deep link
 * -> keyboard-drag the card, then advance status to Interview via
 * the keyboard-accessible menu.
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

  // Review UX (#18): expand the generated card, dismiss the summary
  // rewrite, and save the reviewed version through the real PUT.
  await page.locator("h4", { hasText: "Senior_Frontend_Engineer_v1" }).click();
  await expect(page.getByText("Review tailored edits")).toBeVisible({
    timeout: 15_000,
  });
  await page
    .getByRole("button", { name: /Dismiss edit: Summary rewritten/ })
    .click();
  const saveResponse = page.waitForResponse(
    (r) => r.url().includes("/resumes/") && r.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "Save reviewed version" }).click();
  await saveResponse;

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

  // Keyboard drag (#12): focus the drag handle, pick the card up with
  // Space, move right with arrow keys (15 x 25px steps crosses one
  // 296px column pitch), drop with Space. The card must land in
  // Applied - proving the keyboard sensor actually moves
  // applications, not just pointer drag.
  const dragHandle = page.getByRole("button", {
    name: new RegExp(`Drag ${E2E_JOB.jobTitle} to reorder`),
  });
  await dragHandle.focus();
  await page.keyboard.press("Space");
  // dnd-kit flips aria-pressed on the activator while dragging.
  await expect(dragHandle).toHaveAttribute("aria-pressed", "true");
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.press("Space");
  const appliedCount = page
    .locator("h3")
    .filter({ hasText: /^Applied$/ })
    .locator("xpath=following-sibling::span")
    .first();
  await expect(appliedCount).toHaveText("1", { timeout: 15_000 });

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
