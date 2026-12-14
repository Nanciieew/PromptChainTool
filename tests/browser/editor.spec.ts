import { expect, test } from "@playwright/test";
import { chain } from "./fixture";
import type { ChainDocument } from "../../lib/types";

test("Visualize appears only with multiple steps and hidden tabs are skipped by the keyboard", async ({
  page,
}) => {
  await page.goto("/?view=new");
  const visualize = page.getByRole("tab", { name: "Visualize", exact: true });
  const picture = page.getByRole("button", { name: "See the whole picture" });
  await expect(visualize).toHaveCount(0);
  await expect(picture).toHaveCount(0);
  await page.getByRole("tab", { name: "Edit chain" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Run chain" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("button", { name: "Add a blank step" }).click();
  await expect(visualize).toHaveCount(0);
  await expect(picture).toHaveCount(0);
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await expect(visualize).toBeVisible();
  await expect(picture).toBeVisible();
  await visualize.click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(visualize).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Edit chain" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("button", { name: "Add a blank step" }),
  ).toBeVisible();
});

test("removing steps hides Visualize when only one remains", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Delete Describe the image", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: "Visualize" })).toBeVisible();
  await page
    .getByRole("button", { name: "Delete Find the funny angle", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: "Visualize" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "See the whole picture" }),
  ).toHaveCount(0);
});

test("dragging visualization cards autosaves the draft and keeps Edit chain in sync during saving", async ({
  page,
}) => {
  type Submission = { revision: number; document: ChainDocument };
  const submissions: Submission[] = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/chains/${chain.id}`, async (route) => {
    const body = route.request().postDataJSON() as Submission;
    submissions.push(body);
    if (submissions.length === 1) await pending;
    await route.fulfill({
      json: { ...chain, ...body.document, revision: body.revision + 1 },
    });
  });
  await page.goto("/");
  await page.getByLabel("Step name", { exact: true }).fill("Observe the photo");
  await page.getByRole("tab", { name: "Visualize" }).click();
  await page
    .locator(".flow-card")
    .nth(0)
    .dragTo(page.locator(".flow-card").nth(1));
  await expect(page.getByText("● SAVING…", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Move step 1 later", exact: true }),
  ).toBeDisabled();
  await page.getByRole("tab", { name: "Edit chain" }).click();
  await expect(page.locator(".step-list-select strong")).toHaveText([
    "Find the funny angle",
    "Observe the photo",
    "Write five captions",
  ]);
  await expect(page.getByLabel("Step name", { exact: true })).toBeDisabled();
  release();
  await expect(page.getByRole("status")).toHaveText(
    "Step order saved automatically.",
  );
  expect(submissions[0].revision).toBe(1);
  expect(submissions[0].document.steps.map((step) => step.id)).toEqual([
    chain.steps[1].id,
    chain.steps[0].id,
    chain.steps[2].id,
  ]);
  expect(submissions[0].document.steps[1].name).toBe("Observe the photo");
  await expect(page.getByLabel("Step name", { exact: true })).toHaveValue(
    "Observe the photo",
  );
  await expect(
    page.getByRole("button", { name: "Save chain", exact: true }),
  ).toBeDisabled();
  await page.getByRole("tab", { name: "Visualize" }).click();
  await page
    .getByRole("button", { name: "Move step 2 earlier", exact: true })
    .click();
  await expect.poll(() => submissions.length).toBe(2);
  await expect(page.getByRole("status")).toHaveText(
    "Step order saved automatically.",
  );
  expect(submissions[1].revision).toBe(2);
  expect(submissions[1].document.steps.map((step) => step.id)).toEqual(
    chain.steps.map((step) => step.id),
  );
});

test("keyboard reordering creates and saves a new chain automatically", async ({
  page,
}) => {
  let submitted: ChainDocument | undefined;
  await page.route("**/api/chains", async (route) => {
    expect(route.request().method()).toBe("POST");
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { ...chain, ...submitted } });
  });
  await page.goto("/?view=new");
  await page.getByRole("button", { name: "Use the example chain" }).click();
  await page.getByRole("tab", { name: "Visualize" }).click();
  await page
    .getByRole("button", { name: "Drag step 2 to reorder", exact: true })
    .focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("status")).toHaveText(
    "Step order saved automatically.",
  );
  expect(submitted!.steps.map((step) => step.name)).toEqual([
    "Find the funny angle",
    "Describe the image",
    "Write five captions",
  ]);
  await page.getByRole("tab", { name: "Edit chain" }).click();
  await expect(page.locator(".step-list-select strong")).toHaveText(
    submitted!.steps.map((step) => step.name),
  );
});

test("a failed autosave retains the reordered draft and supports a manual retry", async ({
  page,
}) => {
  let attempts = 0;
  await page.route(`**/api/chains/${chain.id}`, async (route) => {
    attempts++;
    if (attempts === 1) {
      await route.fulfill({
        status: 503,
        json: { error: "Temporarily unavailable." },
      });
      return;
    }
    const body = route.request().postDataJSON() as {
      document: ChainDocument;
      revision: number;
    };
    expect(body.revision).toBe(1);
    expect(body.document.steps[0].id).toBe(chain.steps[1].id);
    await route.fulfill({ json: { ...chain, ...body.document, revision: 2 } });
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "Visualize" }).click();
  await page
    .getByRole("button", { name: "Move step 2 earlier", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Order not saved.");
  await expect(
    page.getByText("● UNSAVED CHANGES", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Edit chain" }).click();
  await expect(page.locator(".step-list-select strong").first()).toHaveText(
    "Find the funny angle",
  );
  await page.getByRole("button", { name: "Save chain", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("All changes saved.");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(attempts).toBe(2);
});

test("invalid drafts keep their new order and report why autosave could not complete", async ({
  page,
}) => {
  let requests = 0;
  await page.route(`**/api/chains/${chain.id}`, async (route) => {
    requests++;
    await route.abort();
  });
  await page.goto("/");
  await page.getByLabel("Chain name", { exact: true }).fill("");
  await page.getByRole("tab", { name: "Visualize" }).click();
  await page
    .getByRole("button", { name: "Move step 2 earlier", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Order not saved. Give your chain a name.",
  );
  await page.getByRole("tab", { name: "Edit chain" }).click();
  await expect(page.locator(".step-list-select strong").first()).toHaveText(
    "Find the funny angle",
  );
  expect(requests).toBe(0);
});

test("touch users can drag steps using the visualization handle", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let submitted: ChainDocument | undefined;
  await page.route(`**/api/chains/${chain.id}`, async (route) => {
    const body = route.request().postDataJSON();
    submitted = body.document;
    await route.fulfill({ json: { ...chain, ...submitted, revision: 2 } });
  });
  await page.goto("http://127.0.0.1:3013/");
  await page.getByRole("tab", { name: "Visualize" }).click();
  const target = page.locator(".flow-card").nth(1);
  await target.scrollIntoViewIfNeeded();
  const handle = await page
    .getByRole("button", { name: "Drag step 1 to reorder", exact: true })
    .boundingBox();
  const card = await target.boundingBox();
  expect(handle!.y).toBeGreaterThan(0);
  const session = await context.newCDPSession(page);
  const from = {
    x: handle!.x + handle!.width / 2,
    y: handle!.y + handle!.height / 2,
  };
  const to = { x: card!.x + card!.width / 2, y: card!.y + 50 };
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [from],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [to],
  });
  await expect(target).toHaveClass(/is-drop-target/);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.getByRole("status")).toHaveText(
    "Step order saved automatically.",
  );
  expect(submitted!.steps.map((step) => step.id)).toEqual([
    chain.steps[1].id,
    chain.steps[0].id,
    chain.steps[2].id,
  ]);
  expect(errors).toEqual([]);
  await context.close();
});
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
  await page.locator('input[type="file"]').setInputFiles({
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
test("all chains share one collection with editable and deletable cards", async ({
  page,
}) => {
  await page.goto("/?view=list");
  await expect(
    page.getByRole("heading", { name: "PROMPT CHAINS." }),
  ).toBeVisible();
  await expect(page.locator(".chain-card")).toHaveCount(3);
  await expect(page.getByText("ALL CHAINS", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Built-in", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Created here", exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .locator(".chain-card")
      .nth(0)
      .getByRole("button", {
        name: "Delete The image-to-punchline chain",
        exact: true,
      }),
  ).toBeVisible();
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
  await expect(page.getByRole("dialog").getByText(/“The image-to-punchline chain”/)).toHaveCount(0);
  await expect(page.getByRole("dialog").getByText(/Completed runs and media/)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Keep it", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".chain-card")).toHaveCount(3);
});
