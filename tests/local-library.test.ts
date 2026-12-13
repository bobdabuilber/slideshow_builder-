import assert from "node:assert/strict"
import test from "node:test"
import { COLLAGE_SLOTS, LIBRARY_FOLDERS, SLOT_FOLDER, selectReplacement, selectSlideshow, type UsageState } from "../lib/local-library.ts"

const emptyUsage = (): UsageState => ({ counts: {}, lastUsed: [] })

function library(extra: Record<string, string[]> = {}) {
  const files: Record<string, string[]> = {}
  for (const folder of LIBRARY_FOLDERS) {
    const count = folder === "3 pictures" ? 3 : 1
    files[folder] = Array.from({ length: count }, (_, index) => `${folder}/photo-${index + 1}.jpg`)
  }
  return { ...files, ...extra }
}

test("every slideshow slot reads its own folder", () => {
  assert.equal(SLOT_FOLDER.portrait, "male aesthetic")
  assert.equal(SLOT_FOLDER.investing, "investing")
  assert.equal(SLOT_FOLDER.coding, "coding")
  assert.equal(SLOT_FOLDER.content, "content creation")
  assert.equal(SLOT_FOLDER.selling, "selling")
  assert.equal(SLOT_FOLDER.chess, "brain games")
  assert.equal(SLOT_FOLDER.craft, "random skills")
  assert.equal(SLOT_FOLDER.languages, "learning languages")
  assert.equal(SLOT_FOLDER.hermit, "hermit")
  for (const slot of COLLAGE_SLOTS) assert.equal(SLOT_FOLDER[slot], "3 pictures")
})

test("an empty folder names itself and blocks generation", () => {
  const files = library()
  files.investing = []
  assert.throws(() => selectSlideshow(files, emptyUsage()), /the investing folder contains no valid images/)
})

test("the collage folder must contain three different photographs", () => {
  const files = library()
  files["3 pictures"] = ["3 pictures/one.jpg", "3 pictures/two.jpg"]
  assert.throws(() => selectSlideshow(files, emptyUsage()), /3 pictures folder contains 2 valid images/)
})

test("one slideshow never repeats a collage photograph", () => {
  const files = library({ "3 pictures": ["3 pictures/a.jpg", "3 pictures/b.jpg", "3 pictures/c.jpg", "3 pictures/d.jpg"] })
  const { selection } = selectSlideshow(files, emptyUsage(), () => 0)
  const collage = COLLAGE_SLOTS.map((slot) => selection[slot])
  assert.equal(new Set(collage).size, 3)
  for (const file of collage) assert.match(file, /^3 pictures\//)
  assert.match(selection.investing, /^investing\//)
  assert.match(selection.hermit, /^hermit\//)
})

test("the next slideshow avoids the photographs just used when others exist", () => {
  const files = library({
    investing: ["investing/first.jpg", "investing/second.jpg"],
    "3 pictures": ["3 pictures/a.jpg", "3 pictures/b.jpg", "3 pictures/c.jpg"],
  })
  const first = selectSlideshow(files, emptyUsage(), () => 0)
  const second = selectSlideshow(files, first.usage, () => 0)
  assert.notEqual(second.selection.investing, first.selection.investing)
})

test("a slot replacement stays in the same folder and skips the current file", () => {
  const files = ["investing/first.jpg", "investing/second.jpg"]
  const result = selectReplacement("investing", files, emptyUsage(), [], "investing/first.jpg", () => 0)
  assert.equal(result.file, "investing/second.jpg")
  assert.throws(() => selectReplacement("investing", ["investing/only.jpg"], emptyUsage(), [], "investing/only.jpg"), /no other photograph/)
})
