import { expect, test } from "@playwright/test";

test("sign up, manage tasks, sign out and back in", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  const password = "correct-horse";
  const card = (column: string) => page.getByRole("region", { name: column }).getByText("Write the README");

  await page.goto("/");
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await page.getByLabel("Title", { exact: true }).fill("Write the README");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(card("To do")).toBeVisible();

  await page.getByLabel("Status for Write the README").selectOption("DONE");
  await expect(card("Done")).toBeVisible();

  // Data and session really live on the server: sign out, sign in, it's still there.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(card("Done")).toBeVisible();

  await page.getByRole("button", { name: "Delete Write the README" }).click();
  await expect(page.getByText("Write the README")).toHaveCount(0);
});
