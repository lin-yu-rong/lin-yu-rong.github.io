import assert from "node:assert/strict"
import test from "node:test"
import { createExactSearch } from "./exact-search.js"

const { search } = createExactSearch()

test("matches a contiguous Chinese term and counts all documents", () => {
  const index = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [`document-${i}`, { content: "七号楼 七号楼" }]),
  )
  index.partial = { content: "七号的另一栋楼" }
  index.title = { title: "七号楼" }
  const result = search(index, { query: "七号楼", tags: [] })
  assert.equal(result.matches.length, 13)
  assert.equal(result.total, 25)
  assert.equal(result.matches[0].slug, "title")
  assert.deepEqual(result.matches[1].counts, [2])
})

test("requires all terms across title and paragraphs and respects tag filters", () => {
  const index = {
    both: { title: "彭真", content: "第一段\n高岗和高岗", tags: ["人物"] },
    missing: { title: "彭真", content: "高处的山岗", tags: ["人物"] },
    other: { title: "彭真", content: "高岗", tags: ["回忆"] },
  }
  const result = search(index, { query: "彭真　高岗", tags: ["人物"] })
  assert.deepEqual(
    result.matches.map(({ slug }) => slug),
    ["both"],
  )
  assert.deepEqual(result.matches[0].counts, [1, 2])
  assert.equal(result.total, 3)
})

test("matches case-insensitive mixed text literally and rejects partial matches", () => {
  const index = {
    mixed: { content: "档案AbC.1959，ABC.1959" },
    near: { content: "档案abcX1959" },
  }
  const result = search(index, { query: "档案abc.1959", tags: [] })
  assert.deepEqual(
    result.matches.map(({ slug }) => slug),
    ["mixed"],
  )
  assert.equal(result.total, 1)
  assert.equal(search(index, { query: "七号楼", tags: [] }).total, 0)
})
