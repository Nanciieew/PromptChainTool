import { expect, test } from "@playwright/test";
import { chain } from "./fixture";
test("linear visualization reflects unsaved edits and keyboard reordering", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("tab", { name: "Visualize" }).click();
  await expect(
    page.getByRole("region", { name: "Linear prompt chain visualization" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit step 1: Describe the image" }),
  ).toBeVisible();
  await expect(page.getByText("FIVE MEMES", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Edit step 2: Find the funny angle" })
    .click();
  await expect(page.getByRole("tab", { name: "Edit chain" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page
    .getByLabel("Step name", { exact: true })
    .fill("Make the joke sharper");
  await page
    .getByRole("button", { name: "Move step 2 up", exact: true })
    .click();
  await page.getByRole("tab", { name: "Visualize" }).click();
  await expect(
    page.getByRole("button", { name: "Edit step 1: Make the joke sharper" }),
  ).toBeVisible();
  await expect(
    page.getByText("● UNSAVED CHANGES", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: ".browser-test/visualize-desktop.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("atomic save sends reordered step IDs and all current prompts", async ({
  page,
}) => {
  let saved: unknown;
  await page.route("**/api/chains/*", async (route) => {
    saved = route.request().postDataJSON();
    const body = saved as { document: typeof chain; revision: number };
    await route.fulfill({
      json: { ...chain, ...body.document, revision: body.revision + 1 },
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Move step 2 up", exact: true })
    .click();
  await page.getByRole("button", { name: "Save chain", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("All changes saved.");
  expect(
    (saved as { document: { steps: { id: string }[] } }).document.steps.map(
      (step) => step.id,
    ),
  ).toEqual([chain.steps[1].id, chain.steps[0].id, chain.steps[2].id]);
});
test("existing chains support editing, step changes, reordering, saving and running", async ({
  page,
}) => {
  await page.goto("/?view=builtin");
  let submitted: { document: typeof chain; revision: number } | undefined;
  await page.route("**/api/chains/*", async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({
      json: {
        ...chain,
        ...submitted!.document,
        revision: submitted!.revision + 1,
        managed_by: null,
      },
    });
  });
  await expect(page.getByLabel("Chain name", { exact: true })).toBeEnabled();
  await page
    .getByLabel("Chain name", { exact: true })
    .fill("Edited catalog chain");
  await page
    .getByLabel("Step name", { exact: true })
    .fill("Observe this image");
  await page
    .getByRole("button", { name: "Move step 2 up", exact: true })
    .click();
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete Step 4", exact: true })
    .click();
  await page.getByRole("button", { name: "Save chain", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("All changes saved.");
  expect(submitted!.document.name).toBe("Edited catalog chain");
  expect(submitted!.document.steps.map((step) => step.id)).toEqual([
    chain.steps[1].id,
    chain.steps[0].id,
    chain.steps[2].id,
  ]);
  expect(submitted!.document.steps[1].name).toBe("Observe this image");
  await expect(
    page.getByRole("button", { name: "Copy chain", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Run chain" }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from("browser fixture"),
    });
  await expect(
    page.getByRole("button", { name: "Generate memes" }),
  ).toBeEnabled();
});
test("a new example chain can be visualized before saving", async ({
  page,
}) => {
  await page.goto("/?view=new");
  await page.getByRole("button", { name: "Use the example chain" }).click();
  await page.getByRole("tab", { name: "Visualize" }).click();
  await expect(
    page.getByRole("button", { name: "Edit step 3: Write five captions" }),
  ).toBeVisible();
});
test("system, light, and dark themes work and persist", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const control = page.getByLabel("Appearance", { exact: true }).first();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await control.selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page
    .getByLabel("Appearance", { exact: true })
    .first()
    .selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("tab", { name: "Visualize" }).click();
  await page.screenshot({
    path: ".browser-test/visualize-dark.png",
    fullPage: true,
  });
});
test("mobile visualization is vertical and does not overflow the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("tab", { name: "Visualize" }).click();
  const first = await page
    .getByRole("button", { name: "Edit step 1: Describe the image" })
    .boundingBox();
  const second = await page
    .getByRole("button", { name: "Edit step 2: Find the funny angle" })
    .boundingBox();
  expect(second!.y).toBeGreaterThan(first!.y + first!.height);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: ".browser-test/visualize-mobile.png",
    fullPage: true,
  });
});
test("chain cards match the existing graphic language", async ({ page }) => {
  await page.goto("/?view=list");
  await expect(
    page.getByRole("heading", { name: "PROMPT CHAINS." }),
  ).toBeVisible();
  await expect(page.locator(".chain-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Built-in", exact: true }).click();
  await expect(page.locator(".chain-card")).toHaveCount(1);
  await page.getByRole("button", { name: "All chains", exact: true }).click();
  await page.screenshot({
    path: ".browser-test/collection-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Delete The image-to-punchline chain",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("dialog", { name: "DELETE THIS CHAIN?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Keep it", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".chain-card")).toHaveCount(3);
});
