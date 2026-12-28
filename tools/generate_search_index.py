"""Build All chapters search data with the reader's own renderer.
Called by generate_asset_list.py. Requires Playwright and Chrome.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from generate_recall_cards import publish

ROOT = Path(__file__).resolve().parents[1]

def generate():
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    entries = [
        [str(e["number"]), (ROOT / "chapters" / e["file"]).read_text(encoding="utf-8")]
        for e in manifest["chapters"]
    ]
    law_cards = json.loads((ROOT / "data/law-cards.json").read_text(encoding="utf-8"))
    law_layout = json.loads((ROOT / "data/law-card-layout.json").read_text(encoding="utf-8"))
    javascript = r"""async ([entries, lawCards, lawLayout]) => {
      window.fetch = async url => {
        if (String(url).includes('law-card-layout.json')) return {ok: true, json: async () => lawLayout};
        if (String(url).includes('law-cards.json')) return {ok: true, json: async () => lawCards};
        throw new Error('Unexpected fetch: ' + url);
      };
      const {renderMarkdown, smoothPageMarkers, searchText, searchBlocks} = HazzardChapterContent;
      const out = [];
      for (const [id, markdown] of entries) {
        const root = document.createElement('article');
        root.dataset.chapterId = id;
        root.innerHTML = renderMarkdown(markdown,id);
        const prompts = /^(?:\d+s|laws)$/.test(id) ? HazzardFlashcards.recallBlocks(root,id).map(({answer,prompt,summary,key}) => {
          const norm = s=>s.replace(/[*_]+/g,'').replace(/\s+/g,' ').trim();
          const front = norm(prompt.textContent).replace(/^\d+[.)]\s+/,'');
          const body = answer.cloneNode(true);
          body.querySelector('summary').remove();
          const clean = document.createElement('div');
          clean.innerHTML = marked.parse(body.innerHTML.trim());
          let source = clean.querySelector('a[data-flashcard-source][href^="https://"]');
          // A link to a Study current-practice callout becomes the callout text
          // (the card renderer boxes it) plus a Study reference jump link.
          const notes = [];
          let studyReference = null;
          for (const link of clean.querySelectorAll('a[href^="#current-practice-"]')) {
            const anchor = link.getAttribute('href').slice(1);
            const callout = root.querySelector(`[id="${anchor}"]`)?.closest('blockquote,.note');
            if (!callout) throw new Error(`${key}: no current-practice callout for #${anchor}`);
            studyReference ||= {anchor, label:norm(link.textContent)};
            const block = link.closest('blockquote,.note') || link.parentElement;
            if (norm(block.textContent) === norm(link.textContent)) block.remove();
            notes.push('Current practice: '+norm(callout.textContent).replace(/^Current practice(?:\s*\(not the book\))?:\s*/i,''));
            source ||= callout.querySelector('a[href^="https://"]');
          }
          return {chapter:id.slice(0,-1),key,front,back:[norm(clean.textContent),...notes].join(' '),
                  answerSource:source ? {label:norm(source.textContent), href:source.getAttribute('href')} : null,
                  studyReference,
                  link:clean.querySelector('a[href*="#p"]')?.getAttribute('href')||null};
        }) : [];
        const pages = [...root.querySelectorAll('[id]')].filter(e=>/^p\d+$/.test(e.id)).map(e=>Number(e.id.slice(1)));
        HazzardChapterContent.formatReadEndMatter(root,id);
        HazzardFlashcards.foldRecall(root,id,{});
        if (id === 'laws' || id === 'articles') await HazzardLawCards.decorate(root, '', {});
        smoothPageMarkers(root);
        // Two lines of one cell have no space between them in the markup. Without one, words stood glued and no search found them.
        for(const line of root.querySelectorAll('br'))line.before(' ');
         const blocks=searchBlocks(root), ranges=[], kinds={}, tables=new Map();
        let inTest=false, inNumbers=false;
        for(const [i,block] of blocks.entries()){
          if(block.matches('h1,h2')){
            inTest=/^(?:Test yourself|בדיקה עצמית|בחינה עצמית)$/i.test(searchText(block));
            inNumbers=/^(?:Key numbers|מספרי מפתח)$/i.test(searchText(block));
          }
           const next=block.nextElementSibling;
          const caption=next?.matches('table,.table-wrap,figure:has(img[alt^="Table"])') &&
            (block.matches('h2,h3,h4,.book-caption') || block.matches('p:has(>strong:only-child)') &&
             searchText(block)===searchText(block.firstElementChild));
          if(block.matches('.study-question-row:has(a[href*="chapter=bank"])'))kinds[i]='link';
           else if(block.closest('table')||caption||block.matches('figcaption')&&block.closest('figure')?.querySelector('img[alt^="Table"]')){
             kinds[i]=caption||block.matches('caption,figcaption')?'table-title':'table';
             const table=caption?next:block.closest('table,figure');
             const image=table.querySelector('img[alt^="Table"]');
             const title=table.querySelector('caption,figcaption');
             const number=image?.alt.match(/^Table\s+\d+[-–‑]\w+/i)?.[0]||
               searchText(title||block).match(/^Table\s+\d+[-–‑]\w+/i)?.[0];
             const label=(title?searchText(title):'')||image?.alt||'';
             const record=tables.get(number||table)||{caption:label,anchor:i,blocks:[]};
             if(caption&&(!record.caption||number&&searchText(block).startsWith(number))){
               record.caption=searchText(block);
               record.anchor=i;
             }
             const row=block.closest('tr'),name=row?.cells[0];
             if(name&&!name.contains(block)){
               record.rowNames||={};record.rowNames[i]=searchText(name);
             }
             record.blocks.push(i);
             tables.set(number||table,record);
           }
          else if(block.matches('h1,h2,h3,h4,summary'))kinds[i]='heading';
          else if(inNumbers)kinds[i]='number';
          if(!inTest&&!block.closest('.read-inline-question,details.study-self-check'))continue;
          const last=ranges.at(-1);
          if(last&&last[1]===i-1)last[1]=i;
          else ranges.push([i,i]);
        }
         out.push([id, blocks.map(searchText), prompts, pages, ranges, kinds,[...tables.values()]]);
      }
      return out;
    }"""
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, channel="chrome")
        try:
            page = browser.new_page(offline=True, service_workers="block")
            page.add_script_tag(path=str(ROOT / "js/marked.min.js"))
            page.add_script_tag(path=str(ROOT / "js/reader-markdown.js"))
            page.add_script_tag(path=str(ROOT / "js/chapter-content.js"))
            page.add_script_tag(path=str(ROOT / "js/exam-evidence.js"))
            page.add_script_tag(path=str(ROOT / "js/law-cards.js"))
            page.add_script_tag(path=str(ROOT / "js/flashcard-store.js"))
            page.add_script_tag(path=str(ROOT / "js/flashcard-reading.js"))
            page.add_script_tag(path=str(ROOT / "js/flashcards.js"))
            # Only the trusted renderer runs. Chapter markup is inert, including event handlers.
            page.evaluate("""() => {
              const policy = document.createElement('meta');
              policy.httpEquiv = 'Content-Security-Policy';
              policy.content = "default-src 'none'; base-uri 'none'; form-action 'none'";
              document.head.append(policy);
            }""")
            rows = page.evaluate(javascript, [entries, law_cards, law_layout])
        finally:
            browser.close()
    sections = {chapter: ranges for chapter, _, _, _, ranges, _, _ in rows if ranges}
    # A rejected recall card must leave both chapter search files on the last successful build.
    publish([row for _,_,prompts,_,_,_,_ in rows for row in prompts],
            {chapter: set(pages) for chapter,_,_,pages,_,_,_ in rows if chapter.isdigit()})
    (ROOT / "data/search-sections.json").write_text(
        json.dumps(sections, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    rows = [[chapter, blocks, kinds, tables] for chapter, blocks, _, _, _, kinds, tables in rows]
    output = ROOT / "data/search-index.json"
    text = json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n"
    output.write_text(text, encoding="utf-8", newline="\n")
    if output.read_text(encoding="utf-8") != text:
        raise OSError("Search index read-back mismatch")
    print(f"Search index: {len(rows)} pages, {sum(len(row[1]) for row in rows)} blocks")
    return output

if __name__ == "__main__":
    generate()
