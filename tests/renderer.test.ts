import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { renderFactoryMemes, CaptionLayoutError } from "../lib/factory/render";
test("the original Checked renderer preserves dimensions and creates five lossless WebP memes", async () => {
  const image = await sharp({
    create: { width: 800, height: 600, channels: 3, background: "#b0c7a6" },
  })
    .jpeg()
    .toBuffer();
  const captions = [
    "Budget said no",
    "Inbox has witnesses",
    "Meeting survived me",
    "Delusion got promoted",
    "The group project",
  ];
  const result = await renderFactoryMemes(
    `data:image/jpeg;base64,${image.toString("base64")}`,
    captions,
  );
  assert.equal(result.length, 5);
  for (const bytes of result) {
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.width, 800);
    assert.equal(meta.height, 600);
    assert.equal(meta.format, "webp");
  }
  await assert.rejects(
    renderFactoryMemes(`data:image/jpeg;base64,${image.toString("base64")}`, [
      "This caption is far too long and it simply cannot ever fit inside a fixed two line bottom caption box",
    ]),
    CaptionLayoutError,
  );
});
