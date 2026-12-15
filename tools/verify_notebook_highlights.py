"""Check a real exported notebook on a local reader. Output contains counts and failure IDs."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse
import json
import re

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


# Older releases expand the quote. In the chapter archive the full saved words
# are already in the link. Open its group and inspect the removal menu without deleting.
ROWS = r"""(rows, saved) => {
  const seen=new Set(), errors=[], changed=[], links={}, archived={};
  for(const row of rows){
    const id=row.dataset.notebookMark||row.dataset.answerHighlight;
    const link=row.querySelector('a.nb-quote');
    if(seen.has(id)||!Object.hasOwn(saved,id)||!row.querySelector('.nb-quote-text')?.textContent.trim()){
      errors.push(id);continue;
    }
    seen.add(id);
    if(link){
      const url=new URL(link.href);
      if(row.dataset.notebookMark ? decodeURIComponent(url.hash)!=='#hl-'+id :
        url.searchParams.get('answerHighlight')!==id)errors.push(id);
      links[id]=link.href;
    }else{
      const archive=row.closest('details.nb-originals');
      if(archive&&!archive.open)archive.querySelector(':scope > summary').click();
      const heading=archive?.querySelector(':scope > summary .nb-heading')||row.closest('ul').previousElementSibling;
      const button=row.querySelector('button.nb-quote');
      const place=row.querySelector('a.nb-original-place[data-original-place]');
      const menu=row.querySelector('button.nb-row-actions[aria-haspopup="dialog"]');
      if(heading?.textContent!=='Saved text from an earlier version'||
          !place?.innerText.trim()||!place.getClientRects().length||
          (archive?!menu?.getClientRects().length:!button?.getClientRects().length||!row.querySelector('.nb-quiet-remove'))){
        errors.push(id);continue;
      }
      const url=new URL(place.href);
      if(url.origin!==location.origin || (row.dataset.notebookMark ?
          url.searchParams.get('chapter')!==row.closest('[data-notebook-view]')?.dataset.notebookView :
          url.searchParams.get('q')!==saved[id].questionId)){
        errors.push(id);continue;
      }
      archived[id]=url.href;
      if(archive){
        const original=place.querySelector('.nb-quote-text');
        if(original?.textContent!==saved[id].text || !original.getClientRects().length ||
            archive.parentElement.lastElementChild!==archive ||
            getComputedStyle(original).whiteSpace==='nowrap')errors.push(id);
        menu.click();
        const sheet=document.getElementById(menu.getAttribute('aria-controls'));
        if(!sheet?.open||!sheet.querySelector('[data-remove]')?.getClientRects().length)errors.push(id);
        sheet?.close();
        changed.push(id);
        continue;
      }
      if(!button.hasAttribute('aria-expanded')){
        errors.push(id);continue;
      }
      if(button.getAttribute('aria-expanded')!=='true')button.click();
      const original=button.querySelector('.nb-quote-text');
      if(original.textContent!==saved[id].text || !original.getClientRects().length ||
          button.getAttribute('aria-expanded')!=='true')errors.push(id);
      button.click();
      changed.push(id);
    }
  }
  return {errors:[...errors,...Object.keys(saved).filter(id=>!seen.has(id))],changed,links,archived};
}"""


def reading_coverage(page, records):
    # Compare the prose only. Point numbers and hidden metadata are controls.
    return page.evaluate(r"""records=>{
      const clean=s=>s.replace(/\s+/gu,' ').trim();
      const proseOf=p=>{
        const copy=p.cloneNode(true);
        copy.querySelectorAll('[data-reader-metadata],.exam-page-badge').forEach(m=>m.remove());
        return copy.textContent;
      };
      const words=s=>s.toLowerCase().match(/[\p{L}\p{N}%]+/gu)||[];
      const figures=s=>s.replace(/\bone[ -]third\b/gi,'1/3').match(/[<>≤≥±+%−]|\d+(?:[.:,\/-]\d+)*/gu)?.join(' ')||'';
      const tableMatch=(m,text,parts)=>{
        const row=parts[0].closest('tr');
        if(!row||!parts.every(p=>row.contains(p)))return false;
        const cells=[...row.cells].map(c=>clean(proseOf(c))).join(' ');
        const rules=document.querySelector('#copy')._passageAliases||[];
        return rules.some(r=>r.fromText===m.text.trim().replace(/[.,;:]+$/u,'')&&
          cells.startsWith(r.anchor)&&text.replace(/\s+/gu,'')===r.toText.replace(/\s+/gu,''));
      };
      const samePassage=(quote,text)=>{
        const plain=s=>s.replace(/[\s\p{P}\p{Cf}]/gu,'');
        if(figures(quote)!==figures(text))return false;
        if(plain(quote)===plain(text))return true;
        const from=words(quote),to=words(text);
        if(from.length<5||to.length>Math.ceil(1.25*from.length)+2)return false;
        let previous=new Uint16Array(to.length+1);
        for(const w of from){
          const row=new Uint16Array(to.length+1);
          for(let i=0;i<to.length;i++)row[i+1]=w===to[i]?previous[i]+1:Math.max(previous[i+1],row[i]);
          previous=row;
        }
        return previous[to.length]>=Math.ceil(.8*from.length);
      };
      const exact=[],relocated=[],missing=[],errors=[];
      for(const [id,m] of Object.entries(records)){
        const parts=[...document.querySelectorAll('#copy [data-range="'+CSS.escape(id)+'"],#copy [data-saved-unit="'+CSS.escape(id)+'"]')];
        if(!parts.length){missing.push(id);continue;}
        const prose=parts.map(proseOf);
        const readings=['',' '].map(sep=>clean(prose.join(sep)));
        if(readings.includes(clean(m.text)))exact.push(id);
        else if(readings.some(text=>samePassage(m.text,text)||tableMatch(m,text,parts)))relocated.push(id);
        else errors.push(id);
      }
      return {exact,relocated,missing,errors};
    }""",records)


def check(notebook, root, output):
    storage = json.loads(notebook.read_text(encoding="utf-8"))["storage"]
    chapters = {key.split(":")[1]: json.loads(raw)
                for key, raw in storage.items() if re.fullmatch(r"stage-a-highlights-v1:(?:\d+s?|H\d+s|laws?|articles)", key)}
    marks = json.loads(storage.get("hazzard-answer-highlights-v1", '{"items":{}}'))["items"]
    active = {key: mark for key, mark in marks.items() if not mark["removed"]}
    report = {"chapters": {}, "answers": {}, "failures": []}
    # Missing attachment is acceptable only when the original is actually
    # readable in the notebook with a working route to its former location.
    def follow(rows, chapter=None, question=None):
        for url in set(rows):
            page.evaluate("url=>HazzardRouter.go(url)", url)
            page.evaluate("()=>HazzardRouter.settled()")
            if chapter:
                page.locator(f'#copy[data-chapter-id="{chapter}"] h1').first.wait_for(state="attached")
            else:
                page.locator(f'[data-bank-id="{question}"] .mcq-explanation').first.wait_for(state="visible")

    handler = partial(QuietHandler, directory=str(root))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        server.daemon_threads = True
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = pw.chromium.launch(channel="chrome")
        try:
            ctx = browser.new_context(service_workers="block", viewport={"width": 412, "height": 915}, has_touch=True)
            ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
            page = ctx.new_page()
            page.goto(origin + "/?tab=settings")
            page.wait_for_function("!!window.HazzardPrepareUpdate")
            page.locator("#notebookBackupFile").set_input_files(notebook)
            page.wait_for_function("(/merged|already saved/i).test(document.querySelector('#backupStatus').textContent)")
            for chapter, saved in chapters.items():
                records = {**saved.get("marks", {}), **saved.get("ranges", {})}
                if not records:
                    continue
                page.evaluate("id=>HazzardRouter.go('?chapter='+id)", chapter)
                page.evaluate("()=>HazzardRouter.settled()")
                page.locator(f'#copy[data-chapter-id="{chapter}"] h1').first.wait_for(state="attached")
                coverage = reading_coverage(page, records)
                page.evaluate("()=>HazzardRouter.go('?tab=notebook')")
                page.evaluate("()=>HazzardRouter.settled()")
                base_ch = chapter.removesuffix("s") if re.fullmatch(r"(?:[0-9]+|law)s", chapter) else chapter
                current = page.locator(f'details[data-notebook-chapter="{base_ch}"]')
                if not current.evaluate("group=>group.open"):
                    current.locator(":scope > summary").click()
                rows = current.locator(f'[data-notebook-view="{chapter}"] [data-notebook-mark]')
                rows.first.wait_for(state="attached")
                notebook_rows = rows.evaluate_all(ROWS, records)
                changed = set(notebook_rows["changed"])
                failures = (set(coverage["errors"]) | set(notebook_rows["errors"]) |
                            (changed ^ set(coverage["missing"])))
                archived = notebook_rows["archived"]
                failures.update(set(archived) ^ set(coverage["missing"]))
                follow(archived.values(), chapter=chapter)
                report["chapters"][chapter] = {
                    "total": len(records), "exact": len(coverage["exact"]),
                    "relocated": len(coverage["relocated"]), "textChanged": len(changed),
                    "attached": len(coverage["exact"])+len(coverage["relocated"]), "originals": len(archived)
                }
                report["failures"].extend(f"{chapter}/{key}" for key in sorted(failures))
            if active:
                page.evaluate("()=>HazzardRouter.go('?tab=notebook')")
                page.evaluate("()=>HazzardRouter.settled()")
                page.evaluate("""()=>document.querySelectorAll('#notebookChapterList details[data-highlight-count]')
                    .forEach(box=>{if(Number(box.dataset.highlightCount))box.open=true;})""")
                rows = page.locator('#notebookChapterList .nb-answer-highlight')
                page.wait_for_function("""n=>document.querySelectorAll(
                    '#notebookChapterList .nb-answer-highlight').length>=n""", arg=len(active))
                notebook_rows = rows.evaluate_all(ROWS, active)
                placed = page.evaluate("()=>HazzardAnswerHighlights.notebookItems()")
                by_id = {item["id"]: item for item in placed}
                changed = set(notebook_rows["changed"])
                reported = {key for key, item in by_id.items() if item["unplaced"]}
                errors = (set(notebook_rows["errors"]) | (changed ^ reported) |
                          (set(active) ^ set(by_id)))
                report["failures"].extend(f"notebook/{key}" for key in sorted(errors))
                for question in sorted({m["questionId"] for m in active.values()}):
                    ids = [key for key, m in active.items() if m["questionId"] == question]
                    archived = {key: notebook_rows["archived"][key] for key in ids if key in notebook_rows["archived"]}
                    follow(archived.values(), question=question)
                    links = [key for key in ids if key in notebook_rows["links"]]
                    missing = []
                    if links:
                        page.evaluate("u=>HazzardRouter.go(u)", notebook_rows["links"][links[0]])
                        page.evaluate("()=>HazzardRouter.settled()")
                        page.locator(f'[data-bank-id="{question}"] .mcq-explanation').wait_for()
                        missing = page.evaluate("""ids=>ids.filter(id=>{
                          const spans=[...document.querySelectorAll('.mcq-explanation [data-answer-highlight="'+CSS.escape(id)+'"]')];
                          return !spans.some(e=>!e.closest('[data-prior-excerpt]')&&e.textContent.trim());
                        })""", links)
                    lost = set(ids) - (set(links) - set(missing)) - set(archived)
                    report["answers"][question] = {
                        "active": len(ids), "attached": len(links)-len(missing),
                        "placedInNotebook": len(links) + len(archived), "originals": len(archived),
                        "textChanged": len(changed.intersection(ids))
                    }
                    report["failures"].extend(f"{question}/{key}" for key in sorted(lost))
            unchanged = page.evaluate("""source=>Object.keys(source).filter(k=>
                (k.startsWith('stage-a-highlights-v1:')||k==='hazzard-answer-highlights-v1')&&localStorage.getItem(k)!==source[k])""", storage)
            report["changedHighlightStores"] = unchanged
        finally:
            browser.close()
            server.shutdown()
    for name, field in (("chapters", "total"), ("answers", "active")):
        total, attached, originals = (sum(row[key] for row in report[name].values())
                                      for key in (field, "attached", "originals"))
        if attached + originals != total:
            report["failures"].append(f"{name} coverage")
        print(f"{name} marks {total}, attached {attached}, originals in Notebook {originals}")
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return bool(report["failures"] or report["changedHighlightStores"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("notebook", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    try:
        failed = check(args.notebook, args.root, args.output)
    except Exception:
        print("FAIL")
        raise
    print("FAIL" if failed else "PASS")
    raise SystemExit(int(failed))
