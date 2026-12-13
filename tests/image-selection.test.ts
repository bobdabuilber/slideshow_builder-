import assert from "node:assert/strict"
import test from "node:test"
import fs from "fs"
import os from "os"
import path from "path"
import { imageSpec, IMAGE_REGISTRY } from "../lib/image-registry.ts"
import {
  assertSameSlot,
  eligibleCacheRows,
  eligibleCategoryRows,
  isDemoDataset,
  mapIndexed,
  passesSemantic,
  pickEligible,
  pinImageCandidates,
  queriesToTry,
  searchPlan,
  weightedScore,
  type ScoredCandidate,
} from "../lib/image-selection.ts"
import { listHermitAssets, pickHermitAsset, saveHermitUpload } from "../lib/hermit-assets.ts"

test("every quadrant label maps to its own queries and subject", () => {
  const investing = imageSpec("investing")
  const coding = imageSpec("coding")
  assert.equal(investing.id, "slide-02-investing")
  assert.equal(coding.id, "slide-02-coding-ai")
  assert.notEqual(investing.category, coding.category)
  assert.ok(investing.queries.includes("investing aesthetic"))
  assert.equal(imageSpec("papers").queries[0], "messy academic research papers aesthetic")
  assert.equal(searchPlan({ slotKey: "papers", queries: ["papers", "messy study desk with papers"], broader: ["textbooks and notebooks on a desk"], retryLimit: 4 }).some((step) => step.query === "papers"), false)
  assert.equal(coding.queries[0], "coding programming setup aesthetic")
  assert.equal(imageSpec("portrait").queries[0], "male aesthetic")
  assert.equal(imageSpec("hermit").source, "hermit")
  assert.equal(imageSpec("hermit").queries.length, 0)
  const ids = new Set(IMAGE_REGISTRY.map((spec) => spec.id))
  assert.equal(ids.size, IMAGE_REGISTRY.length)
})

test("a beautiful unrelated photo fails subject relevance", () => {
  const bird = {
    subjectMatch: false,
    relevanceScore: 96,
    aestheticScore: 99,
    qualityScore: 95,
    cropScore: 90,
    detectedSubject: "bird",
    rejectionReason: "No investing activity",
  }
  assert.equal(passesSemantic(bird, 85), false)
  const scored: ScoredCandidate<string> = { ...bird, item: "bird.jpg", category: "investing", query: "investing aesthetic" }
  assert.equal(pickEligible([scored], 85), null)
})

test("a related photo at 72 passes the default 70 bar and a landscape does not", () => {
  assert.equal(passesSemantic({ subjectMatch: true, relevanceScore: 72, aestheticScore: 40, qualityScore: 40, cropScore: 40, detectedSubject: "study desk", rejectionReason: null }, 70), true)
  assert.equal(passesSemantic({ subjectMatch: false, relevanceScore: 90, aestheticScore: 99, qualityScore: 99, cropScore: 99, detectedSubject: "forest", rejectionReason: "landscape" }, 70), false)
})

test("previously validated images can be reused inside the same category only", () => {
  const rows = [row("academic-papers", "messy academic research papers aesthetic", true, 74), row("investing", "investing aesthetic", true, 90)]
  assert.equal(eligibleCategoryRows(rows, "academic-papers", 70).length, 1)
  assert.equal(eligibleCategoryRows(rows, "investing", 70).length, 1)
})

test("pin image urls prefer the original file over a thumbnail", () => {
  assert.deepEqual(pinImageCandidates("https://i.pinimg.com/236x/aa/bb/cc/photo.jpg"), [
    "https://i.pinimg.com/originals/aa/bb/cc/photo.jpg",
    "https://i.pinimg.com/236x/aa/bb/cc/photo.jpg",
  ])
})

test("relevance below 85 cannot be rescued by aesthetic", () => {
  const weak = {
    subjectMatch: true,
    relevanceScore: 70,
    aestheticScore: 100,
    qualityScore: 100,
    cropScore: 100,
    detectedSubject: "laptop",
    rejectionReason: null,
  }
  assert.equal(passesSemantic(weak, 85), false)
  assert.ok(weightedScore({ ...weak, relevanceScore: 90 }) > weightedScore(weak))
})

test("retry uses the next query only after the current one is exhausted", () => {
  const queries = queriesToTry(["Investing aesthetic", "investing aesthetic", "stock trading aesthetic", "extra"], 2)
  assert.deepEqual(queries, ["investing aesthetic", "stock trading aesthetic"])
})

test("cache rows stay inside their category", () => {
  const rows = [
    row("investing", "investing aesthetic", true, 90),
    row("gym", "gym aesthetic", true, 95),
    row("investing", "investing aesthetic", null, null),
  ]
  const eligible = eligibleCacheRows(rows, "investing", "investing aesthetic", 85)
  assert.equal(eligible.length, 1)
  assert.equal(eligible[0].category, "investing")
})

test("concurrent slot work keeps each result on its own slot", async () => {
  const slots = [
    { slotId: "slide-02-investing", category: "investing" },
    { slotId: "slide-02-coding-ai", category: "coding" },
    { slotId: "slide-05-running", category: "running" },
  ]
  const results = await mapIndexed(slots, 2, async (slot) => {
    await new Promise((resolve) => setTimeout(resolve, slot.category === "coding" ? 20 : 1))
    return { slotId: slot.slotId, category: slot.category }
  })
  results.forEach((result, index) => assertSameSlot(slots[index], result))
})

test("a demo Apify payload is not a photograph", () => {
  assert.equal(isDemoDataset([{ demo: true }, { demo: true }]), true)
  assert.equal(isDemoDataset([{ image: "https://i.pinimg.com/originals/aa/bb/cc/photo.jpg" }]), false)
})

test("an empty Hermit folder cannot be replaced with another photo", () => {
  assert.throws(() => pickHermitAsset([], "random"), /Hermit screenshot/)
})

test("Hermit selection stays inside the local folder and can pick a specific file", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hermit-assets-"))
  fs.mkdirSync(path.join(root, "screenshots"))
  fs.mkdirSync(path.join(root, "lifestyle"))
  saveHermitUpload(Buffer.from("png"), "desk.png", "screenshots", root)
  saveHermitUpload(Buffer.from("jpg"), "phone.jpg", "lifestyle", root)
  const assets = listHermitAssets(root)
  assert.equal(assets.length, 2)
  const chosen = pickHermitAsset(assets, "lifestyle/phone.jpg")
  assert.equal(chosen.relativePath, "lifestyle/phone.jpg")
  const random = pickHermitAsset(assets, "random", () => 0)
  assert.equal(random.relativePath, assets[0].relativePath)
  fs.rmSync(root, { recursive: true, force: true })
})

function row(category: string, query: string, subjectMatch: boolean | null, relevanceScore: number | null) {
  return {
    category,
    query,
    remoteUrl: `${category}-url`,
    subjectMatch,
    relevanceScore,
    aestheticScore: 80,
    qualityScore: 80,
    cropScore: 80,
    approved: subjectMatch === true,
  }
}
