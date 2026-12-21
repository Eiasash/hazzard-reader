"""Precompile Hebrew block direction and inline bidi markup from the canonical chapter files."""
import json
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

QUESTION_ID = re.compile(r"\b(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})\b")


def retired_links(manifest):
    """Retired questions each chapter's text or cards still link to, so its Asked links leave them out."""
    retired = {q["id"] for q in json.loads((ROOT / "data/mcq/all.json").read_text(encoding="utf-8")) if q.get("retired")}
    found = {}
    for chapter in manifest["chapters"]:
        if not chapter.get("file"):
            continue
        id_ = str(chapter["number"])
        text = (ROOT / "chapters" / chapter["file"]).read_text(encoding="utf-8")
        if id_ in ("laws", "articles"):
            text += (ROOT / "data/law-cards.json").read_text(encoding="utf-8")
        ids = sorted(retired.intersection(QUESTION_ID.findall(text)))
        if ids:
            found[id_] = ids
    return found


def build(manifest):
    out = ROOT / "data/chapter-layout"
    out.mkdir(exist_ok=True)
    files = set()
    sources = [(str(c["number"]), (ROOT / "chapters" / c["file"]).read_text(encoding="utf-8"))
               for c in manifest["chapters"] if c.get("file")]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        try:
            renderer = browser.new_page()
            for file in ("js/reader-text-key.js", "js/marked.min.js", "js/reader-markdown.js", "js/chapter-content.js", "tools/chapter-layout-compiler.js"):
                renderer.add_script_tag(path=str(ROOT / file))
            # Keep each call bounded even on the longest chapters.
            compiled = {}
            for start in range(0, len(sources), 8):
                rows = renderer.evaluate("""rows => rows.map(([id, markdown])=>{
                  const root=document.createElement('article');
                  root.innerHTML=HazzardChapterContent.renderMarkdown(markdown,id);
                  const layout=compileChapterLayout(root,id);
                  // Large bilingual chapters would otherwise require both the text
                  // and a second file repeating its fragments, then hundreds of DOM edits.
                  // Pre-format only static text. Marking, sources and controls remain live.
                  if((id==='law'||id==='laws')&&!root.querySelector('img')){
                    HazzardChapterContent.prepareChapterText(root,id,layout);
                    const check=document.createElement('article');
                    check.innerHTML=root.innerHTML;
                    if(check.innerHTML!==root.innerHTML||check.textContent!==root.textContent)throw Error('Unstable HTML: '+id);
                    return [id,{html:root.innerHTML}];
                  }
                  return [id,layout];
                })""", sources[start:start+8])
                compiled.update(rows)
        finally:
            browser.close()
    retired = retired_links(manifest)
    for chapter in manifest["chapters"]:
        id_ = str(chapter["number"])
        patches = compiled.get(id_, {})
        if patches.get("html"):
            chapter["preparedText"] = True
        else:
            chapter.pop("preparedText", None)
        if id_ in retired:
            patches = {"dir": [], "runs": [], **patches, "retired": retired[id_]}
        file = out / (id_ + ".json")
        if not any(patches.get(key) for key in ("dir", "runs", "retired", "html")):
            chapter.pop("textLayout", None)
            if file.is_file():
                file.unlink()
            continue
        name = file.relative_to(ROOT).as_posix()
        chapter["textLayout"] = name
        files.add(name)
        content = json.dumps(patches, ensure_ascii=False, separators=(",", ":")) + "\n"
        if not file.is_file() or file.read_text(encoding="utf-8") != content:
            file.write_text(content, encoding="utf-8", newline="\n")
    return files
