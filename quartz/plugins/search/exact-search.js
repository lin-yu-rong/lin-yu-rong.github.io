// This self-contained factory runs in the browser as part of Search.afterDOMLoaded
// and can also be imported by the unit tests.
export function createExactSearch() {
  const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const patternFor = (terms) => new RegExp(terms.map(escapeRegex).join("|"), "giu")

  function search(index, { query, tags }, scope = "all") {
    const terms = [
      ...new Map(
        query
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((term) => [term.toLowerCase(), term]),
      ).values(),
    ]
    const patterns = terms.map((term) => patternFor([term]))
    const tagNames = tags.map((tag) => tag.toLowerCase())
    const matches = []
    let total = 0
    for (const [slug, entry] of Object.entries(index)) {
      const entryTags = (entry.tags ?? []).map((tag) => tag.toLowerCase())
      if (!tagNames.every((tag) => entryTags.includes(tag))) continue

      const title = entry.title ?? ""
      const content = entry.content ?? ""
      const count = (text, pattern) => [...text.matchAll(pattern)].length
      const titleCounts = patterns.map((pattern) =>
        scope === "content" ? 0 : count(title, pattern),
      )
      const bodyCounts = patterns.map((pattern) =>
        scope === "title" ? 0 : count(content, pattern),
      )
      const counts = titleCounts.map((titleCount, i) => titleCount + bodyCounts[i])
      if (!counts.every(Boolean)) continue

      const occurrences = counts.reduce((sum, value) => sum + value, 0)
      const titleMatches = titleCounts.filter(Boolean).length
      matches.push({ slug, title, content, tags: entry.tags, counts, occurrences, titleMatches })
      total += occurrences
    }
    matches.sort((a, b) => b.titleMatches - a.titleMatches || b.occurrences - a.occurrences)
    return { terms, matches, total }
  }

  function appendHighlighted(parent, text, terms) {
    if (!terms.length) {
      parent.append(text)
      return
    }
    const pattern = patternFor([...terms].sort((a, b) => b.length - a.length))
    let offset = 0
    for (const match of text.matchAll(pattern)) {
      parent.append(text.slice(offset, match.index))
      const mark = document.createElement("span")
      mark.className = "highlight"
      mark.textContent = match[0]
      parent.append(mark)
      offset = match.index + match[0].length
    }
    parent.append(text.slice(offset))
  }

  function excerpt(content, terms) {
    const hit = patternFor(terms).exec(content)
    const begin = Math.max(0, (hit?.index ?? 0) - 45)
    const end = Math.min(content.length, (hit ? hit.index + hit[0].length : begin) + 95)
    return (begin ? "…" : "") + content.slice(begin, end) + (end < content.length ? "…" : "")
  }

  function findParagraphs(blocks, content, terms) {
    const blockSelector = "p, li, blockquote, td, th, pre, h1, h2, h3, h4, h5, h6, div, section"
    const paragraphs = []
    for (const root of blocks) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
      let previousBlock
      let text = ""
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const isBreak = node.nodeName === "BR"
        if (!isBreak && node.nodeType !== Node.TEXT_NODE) continue
        if (node.parentElement?.closest("script, style")) continue
        const block = node.parentElement?.closest(blockSelector) ?? root
        if (block !== previousBlock && text.trim()) {
          paragraphs.push(text.trim())
          text = ""
        }
        previousBlock = block
        text += isBreak ? "\n" : node.nodeValue
      }
      if (text.trim()) paragraphs.push(text.trim())
    }
    const pattern = patternFor(terms)
    const candidates = paragraphs.length ? paragraphs : content.split(/\r?\n/)
    return candidates.filter((paragraph) => paragraph.search(pattern) !== -1)
  }

  function appendResult(container, link, match, terms, fetchPreview) {
    const title = link.querySelector(".card-title")
    title.replaceChildren()
    appendHighlighted(title, match.title, terms)
    const snippet = link.querySelector(".card-description")
    snippet.replaceChildren()
    appendHighlighted(snippet, excerpt(match.content, terms), terms)

    const counts = document.createElement("p")
    counts.className = "search-match-counts"
    counts.textContent = terms.map((term, i) => `${term}：${match.counts[i]} 次`).join(" · ")
    link.append(counts)

    const details = document.createElement("details")
    details.className = "search-match-paragraphs"
    const summary = document.createElement("summary")
    summary.textContent = "展开全部匹配段落"
    details.append(summary)
    let loaded = false
    details.addEventListener("toggle", async () => {
      summary.textContent = details.open ? "收起匹配段落" : "展开全部匹配段落"
      if (!details.open || loaded) return
      loaded = true
      const status = document.createElement("p")
      status.textContent = "正在加载匹配段落…"
      details.append(status)
      const paragraphs = findParagraphs(await fetchPreview(match.slug), match.content, terms)
      if (!paragraphs.length) {
        status.textContent = "正文中没有匹配段落"
        return
      }
      for (const paragraph of paragraphs) {
        const line = document.createElement("p")
        appendHighlighted(line, paragraph, terms)
        details.append(line)
      }
      status.remove()
    })
    container.append(details)
  }

  function totals(result) {
    const summary = document.createElement("p")
    summary.className = "search-match-totals"
    summary.setAttribute("role", "status")
    summary.textContent = `匹配 ${result.matches.length} 篇文献，关键词共出现 ${result.total} 次`
    return summary
  }

  return { search, appendResult, totals }
}

export const exactSearchStyles = `
.search-match-totals, .search-match-counts, .search-match-paragraphs {
  color: var(--darkgray);
  font-size: 0.85rem;
}
.search-match-totals, .search-match-paragraphs {
  padding: 0.35rem 1rem;
}
.search-match-totals {
  margin: 0;
}
.search-match-paragraphs {
  border-bottom: 1px solid var(--lightgray);
}
.search-match-paragraphs summary {
  cursor: pointer;
  color: var(--secondary);
}
.search-match-paragraphs p {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.search-match-paragraphs .highlight {
  background: var(--textHighlight);
  color: var(--dark);
}
`
