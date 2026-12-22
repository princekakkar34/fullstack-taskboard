import { expect, test, type Page } from "@playwright/test";

const password = "correct-horse";

async function signUp(page: Page) {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/");
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return email;
}

test("sign up, manage tasks, sign out and back in", async ({ page }) => {
  const card = (column: string) => page.getByRole("region", { name: column }).getByText("Write the README");
  const email = await signUp(page);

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

test("labels, in-place edit, checklist, drag and drop", async ({ page }) => {
  await signUp(page);

  await page.getByLabel("Title", { exact: true }).fill("Plan launch");
  await page.getByLabel("Labels", { exact: true }).fill("Marketing, urgent");
  await page.getByRole("button", { name: "Add task" }).click();
  const chips = page.getByRole("list", { name: "Task labels" });
  await expect(chips.getByText("marketing")).toBeVisible();
  await expect(chips.getByText("urgent")).toBeVisible();

  // edit in place
  await page.getByRole("button", { name: "Edit Plan launch" }).click();
  await page.getByLabel("Edit title").fill("Plan the launch");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Plan the launch" })).toBeVisible();

  // checklist
  await page.getByRole("button", { name: /^Checklist/ }).click();
  await page.getByLabel("New checklist item").fill("Draft announcement");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByRole("checkbox", { name: "Draft announcement" }).check();
  await expect(page.getByRole("button", { name: "Checklist 1/1" })).toBeVisible();

  // drag the card by its handle into "In progress"
  const handle = page.getByRole("button", { name: "Drag Plan the launch" });
  const target = page.getByRole("region", { name: "In progress" });
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 20 });
  await page.mouse.up();
  await expect(target.getByRole("heading", { name: "Plan the launch" })).toBeVisible();

  // everything survives a reload (it's in Postgres, not the browser)
  await page.reload();
  await expect(page.getByRole("region", { name: "In progress" }).getByRole("heading", { name: "Plan the launch" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Checklist 1/1" })).toBeVisible();
});

test("dark mode is remembered", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
});

test("reorder within a column, due dates and search", async ({ page }) => {
  await signUp(page);
  for (const [title, due] of [["Alpha", "2020-01-01"], ["Bravo", ""], ["Charlie", ""]]) {
    await page.getByLabel("Title", { exact: true }).fill(title);
    if (due) await page.getByLabel("Due date", { exact: true }).fill(due);
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  }
  const titles = page.getByRole("region", { name: "To do" }).getByRole("heading", { level: 3 });
  await expect(titles).toHaveText(["Alpha", "Bravo", "Charlie"]);
  await expect(page.getByText(/overdue/)).toBeVisible(); // Alpha's due date is long past

  // arrow buttons (the keyboard-friendly route)
  await page.getByRole("button", { name: "Move Charlie up" }).click();
  await expect(titles).toHaveText(["Alpha", "Charlie", "Bravo"]);

  // drag Bravo to just above Alpha
  const from = (await page.getByRole("button", { name: "Drag Bravo" }).boundingBox())!;
  const alpha = (await page.getByRole("heading", { name: "Alpha" }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(alpha.x + alpha.width / 2, alpha.y - 4, { steps: 20 });
  await page.mouse.up();
  await expect(titles).toHaveText(["Bravo", "Alpha", "Charlie"]);

  // order is stored in Postgres
  await page.reload();
  await expect(titles).toHaveText(["Bravo", "Alpha", "Charlie"]);

  // search filters, lives in the URL, and survives a reload
  await page.getByRole("searchbox", { name: "Search tasks" }).fill("char");
  await expect(titles).toHaveText(["Charlie"]);
  await expect(page.getByText("1 of 3 tasks")).toBeVisible();
  await expect(page).toHaveURL(/\?q=char/);
  await page.reload();
  await expect(titles).toHaveText(["Charlie"]);
  await page.getByRole("searchbox", { name: "Search tasks" }).fill("");
  await expect(titles).toHaveText(["Bravo", "Alpha", "Charlie"]);
});
