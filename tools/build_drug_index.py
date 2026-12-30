"""Rebuild navigation metadata from the checked alias catalog and built book text.

Run with Python 3 and Node (the reader's vendored marked is reused). This does not
edit chapters, questions, answers or highlight identities.
"""
from collections import defaultdict
from difflib import SequenceMatcher
from functools import cache
import argparse
from hashlib import blake2s,sha256
from bisect import bisect_right
import json
import re
import subprocess
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Node:
    def __init__(self, tag='', attrs=(), parent=None):
        self.tag, self.attrs, self.parent, self.children = tag, dict(attrs), parent, []

    def text(self):
        return ''.join(c.text() if isinstance(c, Node) else c for c in self.children)

    def walk(self):
        yield self
        for c in self.children:
            if isinstance(c, Node):
                yield from c.walk()


class Tree(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = self.current = Node()
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.current)
        self.current.children.append(n)
        if tag not in {'br', 'img', 'hr', 'input', 'meta', 'link', 'source', 'wbr'}:
            self.current = n
        elif tag == 'br':
            self.current.children.append(' ')

    def handle_endtag(self, tag):
        n = self.current
        while n.parent:
            if n.tag == tag:
                self.current = n.parent
                return
            n = n.parent

    def handle_data(self, text):
        self.current.children.append(text)



PAGE_ANCHOR = re.compile(r'p(\d+)$')
PAGE_REFS = re.compile(r'\b(?:pp?\.?|pages?)\s*(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?((?:\s*,\s*\d{1,4}(?:\s*[-–—]\s*\d{1,4})?)*)', re.I)
EDITOR_NOTE = re.compile(r'⟨[^⟩]*⟩|\[(?:sic\b|editor(?:ial)? note\b|reader note\b)[^\]]*\]', re.I)
PAGE_LABEL = re.compile(r'\[\s*p(?:age)?\.?\s*\d+\s*\]', re.I)
SKIP_SECTION = re.compile(r'^(?:References and source notes|What the exams asked|Exam-cited book images|Sources and scope)\s*$', re.I)
BIBLIOGRAPHY = re.compile(r'^(?:Further Reading|References|Selected Readings|Selected References|Bibliography)\s*$',re.I)
EXAM_ADDENDUM = re.compile(r'^(?:20\d\d\s+exam\b|(?:exam(?:ination)?|past.paper)[ -](?:questions?|items?|pearls?|links?|references?|notes?)\b|related exam(?:ination)? teaching|chapter method\b|audit trail|source notes)',re.I)
SKIP_START = re.compile(r'^(?:Current practice \(not the book\)|Status[.:]|Source and method[.:]|Lane.reviewed|Fast build from|Reader summary [—-]|Source audit[.:]|Not verified[.:]|Reconstructed from|Verify against|Study summary of Chapter|Chapter \d+ Study:)', re.I)
BLOCKS = {'p','li','tr','h1','h2','h3','h4','h5','h6','figcaption','caption','summary','dt','dd'}
HEADINGS = {'h1','h2','h3','h4','h5','h6'}


def plain(value):
    return re.sub(r'\s+', ' ', value).strip()


def clean(value):
    return plain(PAGE_LABEL.sub(' ', EDITOR_NOTE.sub(' ', value.replace('\x07',' '))))


def bank_text(value):
    value=re.sub(r'\[([^\]]+)]\((?:https?://|\?)[^)]*\)',r'\1',value)
    value=re.sub(r'https?://\S+',' ',value)
    value=re.sub(r'</?[A-Za-z][\w:-]*(?:\s[^<>]*?)?\s*/?>',' ',value)
    return plain(re.sub(r'\*{1,2}','',value))


DROP_FOOTNOTES = str.maketrans('', '', 'ᵃᵇᶜᵈᵉᶠ')
DASHES = str.maketrans('‐‑–—−','     ')


def norm(value):
    value = value.translate(DROP_FOOTNOTES)
    return unicodedata.normalize('NFKC', value).translate(DASHES).casefold().replace('-', ' ')


# Cache only the individual characters projected by folded, never full passages.
norm_char = cache(norm)


def folded(value):
    """Character projection for excerpts, including NFKC expansions and Greek names."""
    text, indexes = [], []
    for i, char in enumerate(value):
        normalized = norm_char(char)
        text.append(normalized)
        indexes.extend([i]*len(normalized))
    return ''.join(text), indexes + [len(value)]


def word(char):
    return char == '_' or char.isalnum() or unicodedata.category(char).startswith('M')


def adjoining_word(edge, char):
    # Hebrew conjunctions/prepositions can touch a Latin drug name in the bank.
    if '\u0590' <= edge <= '\u05ff' and char.isascii():
        return False
    return word(edge)


def drug_sense(identity,term,text,start,end,page=None,context=''):
    # These same abbreviations denote a diagnostic test or professional
    # society on real Hazzard pages. Require the pharmacologic sense.
    before=text[max(0,start-40):start]
    after=text[end:min(len(text),end+40)]
    nearby=text[max(0,start-100):end+100]
    if identity=='mineralocorticoid-receptor-antagonists' and term in ('mra','mras'):
        if re.search(r'angiogra|angiogram|magnetic resonance|\bcta\b|\bmri\b|doppler|duplex|vasculature|stenosis',nearby):
            return False
        return bool(re.search(r'mineralocorticoid|aldosterone|spironolactone|eplerenone|finerenone|heart failure|diuretic|\b(?:arni|acei|arbs?|hfpef|hfref)\b|אי ספיקת לב|ספירונולקטון',text+' '+context) or page in {1181,1182,1187,1188})
    if identity=='inhaled-corticosteroid' and term=='ics':
        if re.search(r'continence|cough stress test|\burolog|urodynamic',nearby):
            return False
        return bool(re.search(r'inhal|corticosteroid|bronchodilat|asthma|copd|\b(?:saba|laba|lama)\b|אסתמה|משאף',text+' '+context) or page is not None and 1246<=page<=1254)
    if identity=='aminosalicylic-acid' and re.search(r'(?:^|\W)5\s*$',before):
        return False
    if identity=='adenosine' and (page in {334,336,341,730,945,1170,1515,1657} or re.match(r'\s*(?:triphosphate|diphosphate|monophosphate|a1\b|a2a?\b|receptor)',after)):
        return False
    if identity=='antibiotics' and re.search(r'\bantitumor\s*$',before):
        return False
    if identity=='anticoagulants' and (re.search(r'\b(?:endogenous|natural|lupus)\s*$',before) or (re.search(r'\balternative\s*$',before) and re.search(r'citrate|platelet clumping|blood film',nearby))):
        return False
    if identity=='antivirals' and term=='antiviral' and (re.search(r'\bmitochondrial\s*$',before) or re.match(r'\s*(?:interferon|signaling|,\s*antibacterial)',after)):
        return False
    if identity=='biguanide' and re.search(r'\bpolyhexamethylene\s*$',before):
        return False
    if identity=='calcitonin' and (page in {764,765,1556} or re.match(r'\s*gene\s*related|\s*generelated',after)):
        return False
    if identity=='disulfiram' and re.match(r'\s*like\b',after):
        return False
    if identity=='epinephrine' and page is not None:
        return False
    if identity=='estradiol' and page in {540,552,553,576,1527,1534}:
        return False
    if identity=='glucocorticoids' and (page in {410,580,582,843} or re.match(r'\s*like\b',after)):
        return False
    if identity=='hyaluronic-acid' and (page==20 or re.search(r'\burinary\s*$',before)):
        return False
    if identity=='hydrogen-peroxide' and page in {12,498,681}:
        return False
    if identity=='hypochlorous-acid' and page==498:
        return False
    if identity=='il-1-receptor-antagonist' and page==765:
        return False
    if identity=='insulin' and page in {3,7,8,11,14,15,16,19,77,375,407,410,413,429,558,581,620,625,628,646,647,668,734,737,764,765,781,808,809,813,824,843,845,847,848,850,851,860,894,896,915,1173,1221,1222,1339,1348,1410,1559,1560,1561,1563,1564,1565,1566,1570,1597,1649}:
        return False
    if identity=='lithium' and re.match(r'\s*triborate\b',after):
        return False
    if identity=='melatonin' and re.match(r'\s*receptors?\b',after):
        return False
    if identity=='melphalan' and re.match(r'\s*flufenamide\b',after):
        return False
    if identity=='methyldopa' and re.search(r'\b3\s+o\s*$',before):
        return False
    if identity=='mineralocorticoid' and re.match(r'\s*receptor\s+antagonists?\b',after):
        return False
    if identity=='muscle-relaxants' and re.search(r'\b(?:smooth|detrusor)\s*$',before):
        return False
    if identity=='nitrous-oxide' and page in {647,1323}:
        return False
    if identity=='norepinephrine' and (page is not None or re.search(r'reuptake|serotonin|cortisol',nearby)):
        return False
    if identity=='opioids' and re.match(r'\s*(?:receptor\s+)?antagonists?\b',after):
        return False
    if identity=='polymerase-inhibitor' and (re.search(r'ribose\s*$',before) or 'poly (adp ribose)' in nearby):
        return False
    if identity=='progesterone' and re.match(r'\s*(?:receptor|expression)\b',after):
        return False
    if identity=='protamine' and (page==1579 or re.search(r'\b(?:neutral|lispro|aspart)\s*$',before) or re.match(r'\s*lispro\b',after)):
        return False
    if identity=='proton-pump-inhibitors' and term in ('ppi','ppis') and 'package insert' in nearby:
        return False
    if identity=='salicylic-acid' and (page==1624 or re.search(r'amino\)?\s*$',before)):
        return False
    if identity=='secretagogues' and (re.search(r'\b(?:gh|insulin)\s*$',before) or re.search(r'hypoglycemi|surreptitious insulin',nearby)):
        return False
    if identity=='sorbitol' and page==1565:
        return False
    if identity=='testosterone' and page in {337,713}:
        return False
    if identity=='trastuzumab' and (page==1445 or re.match(r'\s*(?:deruxtecan|emtansine)\b',after)):
        return False
    if identity=='vitamin-k' and re.match(r'\s*(?:antagonists?|dependent)\b',after):
        return False
    return True


def forms(term, is_class):
    base = norm(plain(term))
    forms = {base}
    if is_class:
        # Only inflect the last noun in an evidenced class. Never stem drug names.
        if re.search(r'(?:inhibitor|blocker|agonist|antagonist|antibiotic|opioid|antidepressant|antipsychotic|benzodiazepine|diuretic|bisphosphonate|statin|sulfonylurea|agent|corticosteroid|nsaid|ssri|snri|tca|arb|acei|glitazone|incretin|fibrate|drug|hypnotic|precursor|releaser|gabapentinoid|biguanide|thiazolidinedione|meglitinide|sequestrant|laxative|secretagogue|antimalarial|antiviral|relaxant|narcotic|antiplatelet|macrolide|glucocorticoid|anesthetic|antihistamine|anticonvulsant|fluoroquinolone|cephalosporin|penicillin|analog|muscarinic)s?$',base):
            forms.add(base[:-1] if base.endswith('s') else base+'s')
    for value in tuple(forms):
        for glyph, name in [('α','alpha'),('β','beta')]:
            if glyph in value:
                forms.add(value.replace(glyph,name))
            if name in value:
                forms.add(value.replace(name,glyph))
    # norm() treats equivalent hyphen and space typography consistently.
    # Digit-bearing class names also occur solid, as in SGLT2 inhibitors.
    for value in tuple(forms):
        if is_class:
            forms.add(re.sub(r'(?<=[a-zαβ]) (?=\d)','',value))
    return {norm(v) for v in forms}


class Names:
    """A trie finds all overlapping complete names in a passage in one scan."""
    def __init__(self):
        self.root = {}
        self.brand_terms=defaultdict(set)

    def add(self, term, identity):
        if not term:
            return
        node = self.root
        for char in term:
            node = node.setdefault(char, {})
        node.setdefault('',set()).add(identity)

    def matches(self, text, page=None, context=''):
        hits = defaultdict(list)
        for start, char in enumerate(text):
            node = self.root.get(char)
            if not node or start and adjoining_word(text[start-1],char):
                continue
            if text[max(0,start-4):start] in ('non-','non '):
                continue
            end = start+1
            while node is not None:
                if '' in node and (end==len(text) or not adjoining_word(text[end],text[end-1])):
                    for identity in sorted(node['']):
                        if drug_sense(identity,text[start:end],text,start,end,page,context):
                            hits[identity].append((start,end))
                if end==len(text):
                    break
                node = node.get(text[end])
                end += 1
        # Registered brand families can contain both a single active
        # ingredient and distinct combination products (e.g. BASE / BASE PLUS).
        # Do not attribute the shorter trade name inside that longer product
        # to a different formulation. Literal generic mentions remain valid.
        if len(hits)>1:
            brands=[(owner,a,b) for owner,spans in hits.items() for a,b in spans
                    if text[a:b] in self.brand_terms.get(owner,())]
            if len(brands)>1:
                for owner,a,b in brands:
                    if any(other!=owner and left<=a and b<=right and right-left>b-a for other,left,right in brands):
                        hits[owner].remove((a,b))
                hits={owner:spans for owner,spans in hits.items() if spans}
        return hits


def printed_refs(text):
    result=set()
    for m in PAGE_REFS.finditer(text):
        specs=[(m[1],m[2])] + re.findall(r',\s*(\d+)(?:\s*[-–—]\s*(\d+))?',m[3])
        for a,b in specs:
            left,right=int(a),int(b or a)
            if left <= right < left+100:
                result.update(range(left,right+1))
    return result


READING_TRANSCRIPTION = re.compile(r'(?ms)^<!-- reading-only-table -->[ \t]*\n.*?^<!-- /reading-only-table -->[ \t]*\n')
MEDICINE_SOURCE_PROSE = re.compile(
    r'^<!-- medicine-source-prose: (?P<suffix>[^\n]+) -->[ \t]*\n'
    r'(?P<title>\*\*[^\n]+\*\*)<a [^>\n]+></a>[ \t]*\n\n'
    r'(?P<grid>(?:^\|[^\n]+\|[ \t]*\n)+)',
    re.M,
)


def medicine_source(text):
    # Display transcriptions replace page art. Medicines still uses the
    # checked print locators and the exact source passages behind them.
    def source_list(match):
        rows = []
        for row in match['grid'].splitlines()[2:]:
            label, passage, _ = re.split(r'(?<!\\)\|', row.strip()[1:-1])
            rows.append(f'- {label.strip()} {passage.strip()}')
        return f"{match['title']} {match['suffix']}\n\n" + '\n'.join(rows) + '\n'

    return MEDICINE_SOURCE_PROSE.sub(source_list, READING_TRANSCRIPTION.sub('', text))


def rendered_chapters(include_study=False):
    entries = [e for e in json.loads((ROOT/'manifest.json').read_bytes())['chapters']
               if re.fullmatch(r'\d+s?', e['number']) or include_study and re.fullmatch(r'H\d+s|articles', e['number'])]
    texts = [medicine_source((ROOT/'chapters'/e['file']).read_text(encoding='utf-8')) for e in entries]
    script = "const fs=require('fs'),m=require('./js/reader-markdown.js');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(x=>m.parse(x))));"
    rendered = json.loads(subprocess.run(['node','-e',script],cwd=ROOT,input=json.dumps(texts),capture_output=True,text=True,encoding='utf-8',check=True).stdout)
    for entry, html in zip(entries, rendered):
        used=set()
        def heading(m):
            slug=re.sub(r'[^a-z0-9]+','-',re.sub(r'<[^>]+>','',m[2]).lower()).strip('-') or 'section'
            name=slug;i=2
            while name in used:
                name=f'{slug}-{i}';i+=1
            used.add(name)
            return f'<h{m[1]} id="{name}">{m[2]}</h{m[1]}>'
        yield entry,re.sub(r'<h([123])>([\s\S]*?)</h\1>',heading,html)


def blocks_for(entry,html,bounds,anchors=None,root=None):
    """Walk source order. A page break inside a paragraph changes only later words."""
    ch = entry['number']
    study = ch.endswith('s')
    start, end = bounds.get(ch.rstrip('s'), (None, None))   # a page of the app's own has no pages in the book
    page = None if study else start
    heading, anchor = entry['title'], 'copy'
    stopped = bibliography = 0
    pieces = []
    owner = None
    output = []

    def flush():
        if pieces:
            joined=''.join(pieces)
            raw=plain(joined.replace('\x1f',' '))
            cells=[s for part in joined.split('\x1f') if (s:=clean(part))]
            pieces.clear()
            text = ' '.join(cells)
            if text and not SKIP_START.search(text) and not re.fullmatch(r'(?:Answer|Show answer|\d+\.)',text,re.I):
                output.append({'chapter':ch,'kind':'study' if study else 'chapter','anchor':anchor if study else 'p'+str(page),
                               'section':heading,'page':page,'text':text,'raw':raw,'ordinal':len(output),
                               'termText':'\x1f'.join(cells),
                               'sourceType':'bibliography' if bibliography else 'prose','searchable':owner is not None and owner.tag!='tr' and not any(c is not owner and c.tag in {'p','li','td','th','details','h1','h2','h3','h4'} for c in owner.walk())})

    def visit(node, block=None):
        nonlocal owner,page,heading,anchor,stopped,bibliography
        if not isinstance(node,Node):
            if block is not None and not stopped:
                if owner is not block:
                    flush();owner=block
                pieces.append(node)
            return
        attrs=node.attrs
        marker=PAGE_ANCHOR.fullmatch(attrs.get('id',''))
        if marker and not study:
            flush()
            candidate=int(marker[1])
            if start<=candidate<=end:
                page=candidate
        if attrs.get('data-reader-metadata') or node.tag in {'script','style','template','button'}:
            return
        if node.tag in {'blockquote','div'} and (node.tag=='blockquote' or 'note' in attrs.get('class','').split()):
            # Notes in the reader are editorial; the source text stays separate.
            return
        if node.tag in HEADINGS:
            flush()
            level=int(node.tag[1])
            if stopped and level<=stopped:
                stopped=0
            if bibliography and level<=bibliography:
                bibliography=0
            heading=clean(node.text())
            if SKIP_SECTION.fullmatch(heading) or (not study and EXAM_ADDENDUM.search(heading)):
                stopped=level
            if BIBLIOGRAPHY.fullmatch(heading):
                bibliography=level
            if attrs.get('id'):
                anchor=attrs['id']
        if node.tag in BLOCKS and (block is None or block.tag!='tr'):
            flush();block=node
        if node.tag in {'td','th'}:
            pieces.append('\x1f')
        for child in node.children:
            visit(child,block)
        if node is block:
            flush();owner=None

    if root is None:root=Tree(html).root
    visit(root);flush()
    # Some printed chapter-end pages contain only references and have no anchor.
    page_anchors={n.attrs['id'] for n in root.walk() if PAGE_ANCHOR.fullmatch(n.attrs.get('id',''))}
    if anchors is not None and not study:
        for name in page_anchors:
            anchors[(ch,int(name[1:]))]=name
    headings={n.attrs['id'] for n in root.walk() if n.attrs.get('id')}
    for b in output:
        if b['anchor'] not in (headings if study else page_anchors):
            b['anchor']='copy' if study else ''
    return output


def corpus(anchors=None,study=None):
    toc=json.loads((ROOT/'data/mcq/hazzard8e-toc.json').read_bytes())['chapters']
    bounds={r['chapter']:(r['start'],r['end']) for r in toc}
    blocks=[]
    aids=json.loads((ROOT/'data/memory-aids.json').read_bytes())['chapters'] if study is not None else {}
    for entry,html in rendered_chapters(include_study=study is not None):
        chapter=entry['number']
        root=Tree(html).root
        if study is not None and chapter.endswith('s'):
            for row in study_lines(root):
                study.append((chapter,*row))
            for row in study_hooks(chapter,aids):
                study.append((chapter,*row))
        if re.fullmatch(r'\d+s?',chapter):
            blocks.extend(blocks_for(entry,html,bounds,anchors,root))
    return blocks


def snippet(text,hit,limit=210):
    """Keep complete sentences where practical, otherwise clip between tokens."""
    start,end=hit
    def whole_reference(left,right):
        for citation in PAGE_REFS.finditer(text):
            if citation.start()<left<citation.end():
                left=citation.start()
                if left and text[left-1] in '([':
                    left-=1
            if citation.start()<right<citation.end():
                right=citation.end()
                if right<len(text) and text[right] in ')]':
                    right+=1
        return text[left:right].strip()
    sentences=list(re.finditer(r'(?<=[.!?])\s+(?=[A-Zא-ת0-9])',text))
    boundaries=[0]+[m.end() for m in sentences if not re.search(r'\b(?:p|pp|fig|table|st|e\.g|i\.e)\.$',text[:m.start()],re.I)]+[len(text)]
    index=max(0,bisect_right(boundaries,start)-1)
    a,b=boundaries[index],boundaries[min(index+1,len(boundaries)-1)]
    if b-a<=limit and end<=b:
        return whole_reference(a,b)
    tokens=list(re.finditer(r'(?:\b(?:pages?|pp?\.?)\s*\d+(?:\s*[-–—,]\s*\d+)*)|(?:\S+)',text,re.I))
    i=next((i for i,t in enumerate(tokens) if t.end()>start),0)
    j=next((j for j,t in enumerate(tokens[i:],i) if t.end()>=end),len(tokens)-1)
    while i and tokens[i].start()-tokens[i-1].start()+end-tokens[i].start()<=limit//2:
        i-=1
    while j+1<len(tokens) and tokens[j+1].end()-tokens[i].start()<=limit:
        j+=1
    return whole_reference(tokens[i].start(),tokens[j].end())


def sentence_excerpt(text,hit):
    """The complete source sentence containing the matched drug or class."""
    start,end=hit
    breaks=[0]
    for m in re.finditer(r'(?<=[.!?])\s+',text):
        # The book prints a full stop inside a sentence ("denosumab treatment.
        # lowers the risk"). A word in small letters goes on with it.
        if re.match(r'[a-z]{2,}(?=[\s,;])',text[m.end():]):
            continue
        prefix=text[max(0,m.start()-20):m.start()]
        if re.search(r'\b(?:p|pp|fig|eq|vol|vs|no|st|dr|mr|mrs|e\.g|i\.e|et al)\.$',prefix,re.I):
            continue
        breaks.append(m.end())
    left=breaks[bisect_right(breaks,start)-1]
    right=next((boundary for boundary in breaks if boundary>=end),len(text))
    return text[left:right].strip()


def complete_quote(text,start,end):
    """Expand a previously clipped evidence quote to contain whole tokens."""
    while start and not text[start-1].isspace():
        start-=1
    while end<len(text) and not text[end].isspace():
        end+=1
    for match in PAGE_REFS.finditer(text):
        if match.start()<start<match.end():
            start=match.start()
        if match.start()<end<match.end():
            end=match.end()
    return text[start:end].strip()


def checked_quote(text,quote):
    # Project the match back to the displayed source. Punctuation,
    # discretionary hyphens and extracted table spacing may differ.
    raw, indexes=folded(text)
    needle=norm(clean(quote))
    offset=raw.find(needle)
    if offset>=0:
        return complete_quote(text,indexes[offset],indexes[offset+len(needle)])
    tokens=[(char,indexes[i]) for i,char in enumerate(raw) if word(char)]
    compact=''.join(char for char,_ in tokens)
    needle=''.join(c for c in needle if word(c))
    offset=compact.find(needle)
    if needle and offset>=0:
        return complete_quote(text,tokens[offset][1],tokens[offset+len(needle)-1][1]+1)
    return None


def rid(value):
    readable = norm(value).translate(str.maketrans({'α':'alpha', 'β':'beta', 'μ':'mu'}))
    return re.sub(r'[^a-z0-9]+','-',readable).strip('-')


def words(text):
    return set(re.findall(r'[a-zא-ת0-9]{3,}',norm(text))) - {'and','with','for','the','that','are','patients','may','when','from','has','have','older','chapter','book'}

def stable_key(block):
    material='\n'.join([block['chapter'],str(block['page']),block.get('termText',block['text'])])
    return blake2s(material.encode(),digest_size=10).hexdigest()


def brand_names(item):
    excluded={norm(t) for t in item.get('brandTextExclusions',[])}
    return [name for b in item.get('israeliBrands',[])
            for name in (b['name'],b.get('hebrewName'),*b.get('searchNames',[])) if name and norm(name) not in excluded]


def pdf_paragraphs(layout):
    # A native PDF "block" may consist of several table rows. Treat list
    # starts and separate cells as hard boundaries, while joining prose wraps.
    for block_no,block in enumerate(layout['blocks']):
        lines=[]
        for line in block.get('lines',[]):
            value=''.join(s['text'] for s in line['spans'] if not (s['flags']&1 and re.fullmatch(r'[a-f]',s['text'].strip())))
            if value.strip():
                lines.append((value,line['bbox']))
        simple_list=len(lines)>2 and all(re.fullmatch(r'\s*[A-Z][a-z]+\s*',v) for v,_ in lines)
        group=[]
        part=0
        previous=None
        for value,box in lines:
            new_item=bool(re.match(r'^(?:\s*[•▪]\s*|[\u2002\u2003]+ *\S)',value))
            different_cell=previous and abs(box[1]-previous[1])<2 and abs(box[0]-previous[0])>18
            if group and (simple_list or new_item or different_cell):
                yield f'{block_no}.{part}',group
                part+=1;group=[]
            group.append(value);previous=box
        if group:
            yield f'{block_no}.{part}',group


def display_quote(item,text):
    # A small number of checked tables attach an alphabetical footnote to
    # the generic name even in the PDF's text layer (e.g. Vildagliptina).
    for spelling in item.get('ocrAliases',[]):
        text=re.sub(r'(?<!\w)'+re.escape(spelling)+r'(?!\w)',item['name'],text,flags=re.I)
    return text


def display_passage(text, section=None):
    """Remove the heading run into a sentence by the page text layer."""
    # Subheadings can differ from the parent section, including short forms
    # and multi-word names. Keep the sentence's spelling and punctuation.
    duplicate=re.match(r'^(.+?)\s+(?=\1\b)',text,re.I)
    if duplicate:
        return text[duplicate.end():]
    # A section already appears above the excerpt. Keep it if it also
    # supplies the opening subject of the sentence.
    if section and text.startswith(section+' '):
        body=text[len(section):].lstrip()
        if body.startswith('· '):
            return body[2:]
        if body[:1].isupper():
            return body
    return text


def quote_key(source):
    return blake2s(json.dumps([source['chapter'],source['page'],source['quote']],
                              ensure_ascii=False).encode(),digest_size=10).hexdigest()


def evidence_signature(entries,blocks):
    # Study prose and bank answers can change without invalidating book evidence.
    digest=blake2s()
    items=sorted((e['name'], e.get('kind','drug'), sorted(e.get('aliases',[])),
                  sorted(brand_names(e)),sorted(e.get('ocrAliases',[])),sorted(quote_key(s) for s in e.get('sources',[]) if s.get('printedOnly'))) for e in entries)
    digest.update(json.dumps(items,ensure_ascii=False).encode())
    for b in blocks:
        if b['kind']=='chapter':
            digest.update(stable_key(b).encode())
    return digest.hexdigest()


def comparison_terms(text):
    return re.findall(r'[^\W_]+',norm(text))


def affinity(text, other):
    a,b=comparison_terms(text),comparison_terms(other)
    if not a or not b:
        return 0,0
    matcher=SequenceMatcher(None,a,b,autojunk=False)
    length=max(group.size for group in matcher.get_matching_blocks())
    return length, matcher.ratio()


def printed_content(path,lexicon,entry_ids,toc,sources):
    import pymupdf
    pdf=pymupdf.open(path)
    if len(pdf)!=1824:
        raise ValueError('Use the text-only Hazzard 8e PDF C:/Users/eiasa/tools/hazzard/book/hazzard8e_text_layer.pdf (1,824 pages, no images)')
    output=defaultdict(list)
    checked_quotes={}
    requested=defaultdict(list)
    for source in sources:
        requested[(source['chapter'],source['page'])].append(source)
    for row in toc:
        ch=row['chapter']
        bibliography=False
        for page in range(row['start'],row['end']+1):
            physical=pdf[page+33]
            # Keep native text blocks separate. Joining adjacent table columns can
            # incorrectly associate a dose or class with an unrelated drug.
            layout=physical.get_text('dict',flags=pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES)
            page_blocks=[]
            # Some landscape tables have a second scanned/OCR layer from a
            # different page. Their verified reader plates use the native
            # typeset layer, whose baselines run vertically in PDF coordinates.
            if page in {864,865,912,913,914,1204,1205,1249,1250,1251,1373,1374}:
                for table_block in layout['blocks']:
                    table_block['lines']=[line for line in table_block.get('lines',[]) if line['dir'][1]<-.98]
            for block_no,lines in pdf_paragraphs(layout):
                raw='\n'.join(lines)
                text=clean(re.sub(r'(?<=\w)-\s*\n\s*(?=[a-z])','',raw.replace('\xad','')))
                if not text:
                    continue
                page_blocks.append(text)
                if any(BIBLIOGRAPHY.fullmatch(s.strip().rstrip('.:')) for s in lines):
                    bibliography=True
                normalized,indexes=folded(text)
                for identity,spans in lexicon.matches(normalized,page).items():
                    if identity not in entry_ids:
                        continue
                    # One source passage may name the same drug several times.
                    clips=[];sentences={}
                    for a,b in spans:
                        clip=snippet(text,(indexes[a],indexes[b]),180)
                        sentences[clip]=sentence_excerpt(text,(indexes[a],indexes[b]))
                        if clip not in clips:
                            clips.append(clip)
                    citation=bool(re.search(r'\b(?:19|20)\d\d;\s*\d+[\w()]*:\s*\d+',text))
                    output[identity].append({'chapter':ch,'page':page,'block':block_no,
                                             'type':'bibliography' if bibliography or citation else 'print-only','clips':clips,'sentences':sentences})
            if (ch,page) in requested:
                page_text=' '.join(page_blocks)
                for source in requested[(ch,page)]:
                    excerpt=checked_quote(page_text,source['quote'])
                    if excerpt:
                        checked_quotes[quote_key(source)]=excerpt
    pdf.close()
    return output,checked_quotes


def verify_printed(path, entries, blocks, lexicon, ids, toc):
    sources=[s for e in entries for s in e.get('sources',[]) if s.get('printedOnly')]
    physical,checked_quotes=printed_content(path,lexicon,ids,toc,sources)
    by_page=defaultdict(lambda:defaultdict(list))
    for identity, passages in physical.items():
        for p in passages:
            by_page[identity][p['page']].append(p)
    covered=set()
    deviations={}
    verbatim={}
    for b in blocks:
        if b['kind']!='chapter':
            continue
        normalized,indexes=folded(b.get('termText',b['text']))
        for identity,spans in lexicon.matches(normalized,b['page']).items():
            if identity not in ids:
                continue
            clips=[snippet(b['text'],(indexes[start],indexes[end]),180) for start,end in spans]
            def likely(page, adjacent):
                matched=[]
                for p in by_page[identity].get(page,[]):
                    if p['chapter']!=b['chapter']:
                        continue
                    best=max(affinity(c,other) for c in clips for other in p['clips'])
                    length,ratio=best
                    # An adjacent page needs more than a name in common. On the
                    # declared page accept a short table cell when identical.
                    short_exact=any(norm(c)==norm(other) for c in clips for other in p['clips'])
                    accepted=length>=(7 if adjacent else 5) or (length>=3 and ratio>=(.78 if adjacent else .55)) or (not adjacent and short_exact)
                    if accepted:
                        matched.append((best,p))
                return matched
            matches=likely(b['page'],False)
            if not matches and b.get('image'):
                # Catalogue table text was checked on this actual image. A
                # raster or damaged OCR layer can omit even a clearly legible name.
                continue
            if not matches:
                adjacent=[m for page in (b['page']-1,b['page']+1) for m in likely(page,True)]
                if adjacent:
                    best=max(m[0] for m in adjacent)
                    matches=[m for m in adjacent if m[0]==best]
                    if len({p['page'] for _,p in matches})!=1:
                        matches=[]
                deviations.setdefault(stable_key(b),{})[identity]=matches[0][1]['page'] if matches else None
            for _,p in matches:
                covered.add((identity,p['page'],p['block']))
            if matches:
                best=max(matches,key=lambda pair:pair[0])[1]
                display=max(best['clips'],key=lambda other:affinity(clips[0],other))
                # In the HTML the text may have been shortened or editorially
                # rewritten. Display the actual printed context in that case.
                if norm(clips[0]) != norm(display):
                    verbatim.setdefault(stable_key(b),{})[identity]=best['sentences'][display]
    supplements=defaultdict(dict)
    full_clips={}
    for identity,passages in physical.items():
        for p in passages:
            if (identity,p['page'],p['block']) in covered:
                continue
            for clip in p['clips']:
                if not clip:
                    continue
                bucket=supplements[(p['chapter'],p['page'],p['block'],p['type'])]
                bucket.setdefault(clip,set()).add(identity)
                full_clips[(p['chapter'],p['page'],p['block'],clip)]=p['sentences'][clip]
    rows=[]
    for (ch,page,block,kind),quotes in supplements.items():
        for text,matches in quotes.items():
            # A printed excerpt is limited to this passage. Store each once
            # even if it names several entries, and never ship the source PDF.
            rows.append({'chapter':ch,'page':page,'block':block,'type':kind,'text':text,'sentence':full_clips[(ch,page,block,text)],'entries':sorted(matches)})
    checked=sum(len(v) for v in physical.values())
    with Path(path).open('rb') as verified:
        digest=sha256()
        for chunk in iter(lambda:verified.read(1024*1024),b''):
            digest.update(chunk)
    return {'schema':1,'source':'Hazzard 8e, marked 1824-page copy (printed page + 34)',
            'sourceSha256':digest.hexdigest(),
            'signature':evidence_signature(entries,blocks),'checkedPdfEntryBlocks':checked,
            'coveredPdfEntryBlocks':len(covered),'deviations':deviations,'verbatim':verbatim,
            'supplemental':rows,'printedSourceQuotes':checked_quotes}


def dedup_page_art(assets):
    chosen={}
    order=[]
    for name in assets:
        m=re.search(r'_(table|figure)-?(\d+[-.][\da-z]+)(?:[-_.])',name,re.I)
        if m:
            raw_num=m[2].replace('.','-')
            num='59-7' if raw_num.lower()=='59-x' else raw_num.lower()
            key=(m[1].lower(),num)
        else:
            key=('raw',name.lower())
        rank=(2 if name.lower().endswith('.webp') else 0)+(1 if re.search(r'_(?:table|figure)-\d',name,re.I) else 0)
        if key not in chosen:
            order.append(key)
            chosen[key]=(rank,name)
        elif rank>chosen[key][0]:
            chosen[key]=(rank,name)
    return [chosen[k][1] for k in order]


def checked_blocks(catalog,blocks,names,ids,book,anchors):
    path=ROOT/'data/drug-print-passages.json'
    if book:
        toc=json.loads((ROOT/'data/mcq/hazzard8e-toc.json').read_bytes())['chapters']
        result=verify_printed(book,catalog['entries'],blocks,names,ids,toc)
        path.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8',newline='\n')
    result=json.loads(path.read_bytes())
    current_sig=evidence_signature(catalog['entries'],blocks)
    if result['signature']!=current_sig:
        raise ValueError('The book or checked names changed. Refresh printed evidence with --book before shipping the drug index.')
    for b in blocks:
        if b['kind']=='chapter':
            b['pageChanges']=result['deviations'].get(stable_key(b),{})
            b['printQuotes']=result['verbatim'].get(stable_key(b),{})
    for index,r in enumerate(result['supplemental']):
        ch,page=r['chapter'],r['page']
        found=set(names.matches(folded(r['text'])[0],page))
        if not set(r['entries']).issubset(found):
            raise ValueError(f'Printed excerpt lost a matched term on p{page}: {set(r["entries"])-found}')
        blocks.append({'chapter':ch,'kind':'chapter','section':'Further reading' if r['type']=='bibliography' else 'Printed passage',
                       'anchor':anchors.get((ch,page),''),'page':page,'text':r['text'],'raw':r['text'],
                       'ordinal':'print-'+str(index),'sourceType':r['type'],'sentence':r['sentence'],'verifiedEntries':set(r['entries'])})
    return result


# A study line need not have a matching page in the printed book. Keep it
# separate from page citations. Only complete sentences or labelled rows
# from the Study page itself can appear above the list of links.
def cell_lines(cell):
    # A cell that lists two doses shows them on two lines. Keep them apart.
    lines=['']
    def visit(node):
        for child in node.children:
            if not isinstance(child,Node):
                lines[-1]+=child
            elif child.tag=='br':
                lines.append('')
            elif 'study-source-link' not in child.attrs.get('class','').split():
                visit(child)
    visit(cell)
    return [line for line in map(plain,lines) if line]


def study_lines(root):
    heading = section = ''
    for node in root.walk():
        if node.tag == 'h2':
            section = clean(node.text())
        if node.tag in HEADINGS:
            heading = clean(node.text())
        if (SKIP_SECTION.fullmatch(section) or section in {
                'References', 'Book quirks', 'Past exam questions', 'Past-exam questions',
                'Test yourself', 'Sources', 'Source notes'} or not node.parent):
            continue
        if node.tag not in {'p', 'li', 'tr'}:
            continue
        parent=node.parent
        while parent and not (parent.tag in ('td','th','nav','blockquote','del')
                or parent.tag=='details' and 'memory-hook' not in parent.attrs.get('class','').split()
                or 'data-reader-metadata' in parent.attrs
                or 'note' in parent.attrs.get('class','').split()):
            parent=parent.parent
        if parent or 'study-question-row' in node.attrs.get('class',''):
            continue
        if node.tag=='tr':
            cells=[n for n in node.children if isinstance(n,Node) and n.tag=='td']
            if len(cells)<2:
                continue
            label=plain(cells[0].text())
            if section=='Key numbers':
                years=[plain(span.text()) for cell in cells[2:] for span in cell.walk()
                       if 'exam-chip' in span.attrs.get('class','').split()]
                # Each <br> in a key row separates instructions. Keep a
                # regimen and all of its exceptions together.
                lines=['']
                for child in cells[1].children:
                    if isinstance(child,Node) and child.tag=='br':
                        lines.append('')
                    else:
                        lines[-1]+=child.text() if isinstance(child,Node) else child
                yield 'key',label,[plain(line) for line in lines if line],', '.join(years)
            else:
                table=node.parent
                while table and table.tag!='table':
                    table=table.parent
                if not table:
                    continue
                heads=[clean(h.text()) for h in table.walk() if h.tag=='th']
                for i,cell in enumerate(cells[1:],1):
                    name=heads[i] if i<len(heads) else ''
                    if re.search(r'page|source|asked|reference',name,re.I):
                        continue
                    yield 'row',label,cell_lines(cell),name
        elif not any(n!=node and n.tag in {'li','p','table','details'} for n in node.walk()):
            text=plain(node.text())
            for span in node.walk():
                if 'study-source-link' in span.attrs.get('class','').split():
                    text=text.replace(span.text(),'')
            text=re.sub(r' \(p\. \d+\)(?=\.)', '', text)
            yield 'line','',[text],heading


def study_hooks(chapter, aids):
    for aid in aids.get(chapter,[]):
        if aid.get('mnemonic'):
            yield 'cue',aid['title'],[aid['mnemonic']],''
        for i,group in enumerate(aid.get('groups',[]),1):
            for n,text in enumerate(group['items'],1):
                if f'{i}.{n}' not in aid.get('revisionRepeats',[]):
                    yield 'hook','',[bank_text(text)],aid['title']


# The locator format is [chapter, source type, row name, first words,
# last words, display heading]. Null last words select the entire block.
# Null heading keeps the row name, @ the column name, + keeps both.
# A seventh value names the row by its second cell, where a table groups
# its rows by the first column.
# Always take the text from the actual page. A revised or ambiguous
# source must not silently attach the old regimen to a different row.
def study_words(text):
    return ''.join(ch.lower() if ch.isalpha() or ch.isdecimal() else ' ' for ch in text).split()


def distinctive(records, chapter, words):
    # The link opens the first place that holds these five words.
    page=records.setdefault(('words',chapter),
        [' '.join(['',*study_words(body),'']) for (ch,_),lines in list(records.items()) if ch==chapter for _,body,_ in lines])
    windows=[' '.join(words[i:i+5]) for i in range(max(1,len(words)-4))]
    return next((w for w in windows if sum(f' {w} ' in line for line in page)==1),windows[0])


def selected_line(records, locator):
    chapter,kind,row,first,last,label,*shown=locator
    matches=[]
    for heading,shape,context in records[chapter,kind]:
        if row and not heading.startswith(row):
            continue
        body=shape.replace('\n',' ')
        start=0
        if last is None:
            if not body.startswith(first):continue
            text=body
        else:
            start=body.find(first)
            if start<0:continue
            end=body.find(last,start+len(first)) if last else start+len(first)
            if end<0:continue
            text=body[start:end+len(last)]
        # The page shows its mark "Harrison [p. 2565]" as a citation; a study line shows its words.
        shown_text=re.sub(r'\b(Harrison(?: 22e)?,?) \[(pp?\. [\d–, -]+)\]',r'\1 \2',shape[start:start+len(text)])
        name={None:heading,'@':context,'+':heading+' · '+context}.get(label,label)
        rev=kind in ('key','hook','cue') and re.fullmatch(r'\d+s',chapter)
        # A printed locator is not visible in the study line.
        words=study_words(text.split('): ',1)[-1] if '(p. ' in text else text)
        if not words:continue
        # Prefer a distinctive phrase when a sentence has a very
        # general opening shared by more than one medicine.
        if not row and len(words)>9:
            words=words[4:]
        if kind=='row' and len(words)>7:
            words=words[-7:]
        line={'chapter':chapter,'focus':'revision' if rev else 'full','text':shown_text,
              'cue':distinctive(records,chapter,words) if not row else ' '.join(words[:5])}
        if name:line['label']=name
        if kind=='key' and re.fullmatch(r'20\d\d(?:,\s*20\d\d)*',context):
            line['years']=context
        if kind in ('row','key') and row:
            line['row']=' '.join(study_words(shown[0] if shown else row)[:5])
        matches.append(line)
    if matches and all(row==matches[0] for row in matches):
        return matches[0]


def add_study_lines(source, medicines):
    selections=json.loads((ROOT/'tools/drug-study-selections.json').read_bytes())
    records=defaultdict(list)
    for chapter,kind,heading,lines,context in source:
        if lines:
            records[chapter,kind].append((heading,'\n'.join(lines),context))
    lost=[]
    for identity,locators in selections.items():
        if identity not in medicines:continue
        chosen=[line for ref in locators if (line:=selected_line(records,ref))]
        if chosen:medicines[identity]['studyLines']=chosen
        lost+=[identity+' '+json.dumps(ref,ensure_ascii=False) for ref in locators if not selected_line(records,ref)]
    # A rewritten sentence once took 394 doses and warnings out of Medicines
    # without a word. Name it here, so its line is pointed at the new sentence.
    if lost:raise ValueError(f'Medicines: {len(lost)} study lines are no longer on their page. Point them at the new sentence in '
        'tools/drug-study-selections.json, or take them out if the page no longer says it:\n'+'\n'.join(lost))


def build(destination=None, audit=None, book=None):
    catalog=json.loads((ROOT/'data/drug-aliases.json').read_bytes())
    entries=catalog['entries']
    names=Names()
    ocr_only={}
    class_names={}
    ids=set()
    for item in entries:
        identity=rid(item['name'])
        if identity in ids:
            raise ValueError('Duplicate entry id: '+identity)
        ids.add(identity)
        is_class=item.get('kind')=='class'
        spellings=[item['name'],*item.get('aliases',[]),*brand_names(item)]
        terms=set().union(*(forms(t,is_class) for t in spellings))
        names.brand_terms[identity]={norm(t) for t in brand_names(item)}-{norm(item['name'])}
        for t in terms:
            names.add(t, identity)
            if is_class:
                class_names.setdefault(t,set()).add(identity)
        ocr_only[identity]={norm(t) for t in item.get('ocrAliases',[])}-terms
        for spelling in ocr_only[identity]:
            names.add(spelling,identity)

    members=defaultdict(set)
    for item in entries:
        if item.get('kind')=='class':
            continue
        identity=rid(item['name'])
        for label in item['class'].split(' / '):
            if norm(label).strip() in {'','medication','drug','drug class','unclassified'}:
                continue
            # Named ingredients contribute to their class page. Generic class
            # mentions are not evidence for any particular member drug.
            associated=set().union(*(class_names.get(t,set()) for t in forms(label,True)))
            if not associated:
                key='class:'+norm(label)
                for t in forms(label,True):
                    names.add(t,key)
                associated={key}
            for cls in associated:
                members[cls].add(identity)

    anchors={}
    study=[]
    blocks=corpus(anchors,study)
    by_chapter=defaultdict(list)
    for row in catalog.get('tables',[]):
        page=row.get('page') or int(PAGE_ANCHOR.fullmatch(row['anchor'])[1])
        blocks.append({'chapter':row['chapter'],'kind':'chapter','section':row['section'],
                       'anchor':row['anchor'],'page':page,'text':clean(row['text']),
                       'raw':row['text'],'image':row['source'],'ordinal':row['ordinal'],'sourceType':'table'})
    print_report=checked_blocks(catalog,blocks,names,ids,book,anchors)
    mentions=defaultdict(list)
    printed=defaultdict(lambda:defaultdict(list))
    for b in blocks:
        normalized,indexes=folded(b.get('termText',b['text']))
        b['normalized']=norm(b['text'])
        by_chapter[b['chapter']].append(b)
        matches=names.matches(normalized,b['page'])
        for identity,spans in matches.items():
            if identity not in ids:
                continue
            if 'verifiedEntries' in b and identity not in b['verifiedEntries']:
                continue
            changes=b.get('pageChanges',{})
            cited=b
            if identity in changes:
                page=changes[identity]
                if page is None:
                    continue
                cited={**b,'page':page,'anchor':anchors.get((b['chapter'],page),'')}
            if identity in b.get('printQuotes',{}):
                cited={**cited,'printQuote':b['printQuotes'][identity]}
            hits=[(indexes[start],indexes[end]) for start,end in spans]
            mentions[identity].append((cited,hits))
            if b['kind']=='chapter':
                printed[identity][cited['page']].append((cited,hits))

    bank=json.loads((ROOT/'data/mcq/all.json').read_bytes())
    classes_of=defaultdict(set)
    for cls,children in members.items():
        if cls in ids:
            for child in children:
                classes_of[child].add(cls)
    qlinks=defaultdict(list)
    active_bank={q['id']:q for q in bank if not q.get('retired')}
    retired_ids={q['id'] for q in bank if q.get('retired')}
    for q in bank:
        if q.get('retired'):
            continue
        accepted=set(q.get('accepted') or [q['c']])
        fields=[('stem',q['q'])]+[('correct option', option) for position,option in enumerate(q['o']) if position in accepted]
        # Use the clinical discussion on its own. A rejected option and its
        # accompanying rationale do not make this a tested drug.
        general='\n'.join(part['text'] for part in q.get('explanationParts',[]) if 'text' in part)
        general=re.split(r'(?im)^\s*(?:reference|אסמכתא|key note)\s*[·:]',general)[0]
        if general.strip():
            fields.append(('explanation',general))
        context=norm(' '.join(bank_text(value) for _,value in fields))
        def question_spellings(value):
            written=norm(bank_text(value))
            # The official papers use both "+" and "/" for the same named
            # combination that the book hyphenates. Match both spellings.
            return dict.fromkeys([written,re.sub(r'\s*[/+]\s*',' ',written)])
        distractors=set()
        for position,option in enumerate(q['o']):
            if position not in accepted:
                for spelling in question_spellings(option):
                    distractors.update(names.matches(spelling,context=context))
        info=defaultdict(lambda:defaultdict(set))
        for field,value in ((field,spelling) for field,source in fields for spelling in question_spellings(source)):
            for identity,spans in names.matches(value,context=context).items():
                if field=='explanation' and identity in distractors:
                    continue
                terms={value[start:end] for start,end in spans}
                terms-=ocr_only.get(identity,set())
                if not terms:
                    continue
                if identity in ids:
                    info[identity]['direct'].update(terms)
                    info[identity]['fields'].add(field)
                for parent in classes_of.get(identity,()):
                    info[parent]['member'].update(terms)
                    info[parent]['fields'].add(field)
        for identity,evidence in info.items():
            official=q['kind']=='past'
            result={'id':q['id'],'kind':q['kind'],'label':str(q['t']).replace('-Subspec','')+' · Q'+str(q.get('examNumber')) if official else 'Practice · '+clean(bank_text(q['q'])),
                    'matchFields':sorted(evidence['fields']),'terms':sorted(evidence['direct']|evidence['member']),
                    'match':'name' if evidence['direct'] else 'member'}
            if official:
                result.update(sitting=q['t'].replace('-Subspec',''),number=q.get('examNumber'))
            if evidence['member']:
                result['memberTerms']=sorted(evidence['member'])
            qlinks[identity].append(result)

    reader_pages=defaultdict(list)
    for block in blocks:
        if block['kind']=='chapter' and block.get('searchable') and block['sourceType'] in ('prose','bibliography'):
            reader_pages[(block['chapter'],block['page'])].append(block['text'])
    page_art=defaultdict(list)
    for asset in sorted((ROOT/'chapters').iterdir()):
        match=re.fullmatch(r'hazzard8e_ch(\d+)_(table|figure)[^/]*?_p(\d+)\.(?:png|webp|jpg)',asset.name,re.I)
        if match:
            page_art[(match[1],int(match[3]))].append(asset.name)
    for key_art in list(page_art):
        page_art[key_art]=dedup_page_art(page_art[key_art])
    sentence_cache={}
    def whole_passage(excerpt,chapter,page,source_type='prose'):
        # Check the text within its source paragraph before accepting what
        # appears to be a complete sentence: a clipped tail may also end in a period.
        if source_type=='print-only' and len(excerpt.split())<3:
            return None
        key=(chapter,page,excerpt,source_type)
        if key in sentence_cache:
            return sentence_cache[key]
        near=[p for n in (page,page-1,page+1) for p in reader_pages[(chapter,n)]]
        candidates=set()
        for para in near:
            start=para.find(excerpt)
            if start<0: continue
            full=sentence_excerpt(para,(start,start+len(excerpt)))
            if full and full[0].isupper() and re.search(r'[.!?][)”"]?$',full):
                candidates.add(full)
        if len(candidates)==1:
            full=candidates.pop()
        elif len(excerpt.split())>=4 and excerpt[0].isupper() and re.search(r'[.!?][)”"]?$',excerpt):
            full=excerpt
        else:
            full=None
        # Native table extraction sometimes starts halfway through a drug
        # name, a preceding cell, or a strength. Such fragments are locators.
        if full and re.match(r'^(?:AMA, LABA|aler\);|loxacin;|HCI\b|Class Ic AAD .* and class III$)',full):
            full=None
        sentence_cache[key]=full
        return full
    records=[]
    omissions=defaultdict(list)
    evidence_errors=[]
    for item in entries:
        identity=rid(item['name'])
        passages=[]
        for b,spans in mentions[identity]:
            read=b;readspans=spans
            if b['kind']=='study':
                refs=printed_refs(b['text'])
                same_chapter=b['chapter'].rstrip('s')
                candidates=[v for page in refs for v in printed[identity].get(page,[])
                           if v[0].get('sourceType')!='bibliography' and (v[0]['chapter']==same_chapter or re.search(r'\bCh(?:apter)?\.?\s*'+v[0]['chapter']+r'\b',b['text'],re.I))]
                if not candidates and not refs:
                    # Recover a missing reference only from distinctive verbatim
                    # context including this entry's name, on one printed page.
                    probes=set()
                    for s,e in spans:
                        left=norm(b['text'][:s]).split()[-3:]
                        right=norm(b['text'][e:]).split()[:3]
                        if len(left)+len(right)>=5:
                            probes.add(' '.join([*left,norm(b['text'][s:e]),*right]))
                    for occurrences in printed[identity].values():
                        candidates.extend(v for v in occurrences if v[0]['chapter']==same_chapter and any(p in v[0]['normalized'] for p in probes))
                    if len({v[0]['page'] for v in candidates})!=1:
                        candidates=[]
                if not candidates:
                    omissions[identity].append({'chapter':b['chapter'],'refs':sorted(refs),'text':b['text']})
                    continue
                context=words(b['text'])
                read,readspans=max(candidates,key=lambda v:len(context.intersection(words(v[0]['text']))))
                span_pairs=[(spans[0], max(readspans,key=lambda sp:len(context.intersection(words(sentence_excerpt(read['text'],sp))))))]
            elif b['kind']=='chapter' and len(spans)>1 and not read.get('printQuote') and not read.get('sentence'):
                seen_sents=set()
                span_pairs=[]
                for sp in spans:
                    sent=sentence_excerpt(read['text'],sp)
                    if sent not in seen_sents:
                        seen_sents.add(sent)
                        span_pairs.append((sp,sp))
            else:
                span_pairs=[(spans[0],readspans[0])]
            for sp_idx,(b_span,r_span) in enumerate(span_pairs):
                s,e=r_span;excerpt=display_quote(item,read.get('printQuote') or read.get('sentence') or sentence_excerpt(read['text'],(s,e)))
                pid=b['chapter']+'-'+str(b['ordinal'])+(f'-{sp_idx+1}' if sp_idx else '')
                passage={'passageId':pid, 'chapter':b['chapter'],'kind':b['kind'],
                         'anchor':b['anchor'],'section':b['section'],'page':read['page'],'excerpt':excerpt}
                passage['sourceType']=read.get('sourceType','prose')
                if read.get('image'):
                    passage['image']=read['image']
                if b is not read:
                    passage.update(readChapter=read['chapter'],readAnchor=read['anchor'])
                # Search landings are only emitted for a contiguous substring of the
                # rendered passage. Keep exact text and offsets, including case.
                s,e=b_span;selected=snippet(b['text'],(s,e))
                offset=b['text'].find(selected)
                if offset>=0 and offset<=s<e<=offset+len(selected) and selected in b['raw'] and b.get('searchable'):
                    passage['target']={'q':b['text'][s:e],'offset':s-offset}
                    if selected!=excerpt or b is not read:
                        passage['target']['excerpt']=selected
                if read['kind']=='chapter':
                    complete=whole_passage(excerpt,read['chapter'],read['page'],passage['sourceType'])
                    if complete:
                        passage['excerpt']=display_passage(complete, passage['section'])
                        # Link offsets point into the original page, including its heading.
                        if passage['excerpt']!=excerpt and 'target' in passage:
                            passage['target'].setdefault('excerpt',excerpt)
                    else:
                        passage['sourceLocator']=True
                        plates=page_art.get((read['chapter'],read['page']),[])
                        if passage.get('image'):
                            plates=[Path(passage['image']).name]
                        if plates:passage['pageArt']=plates
                        # A PDF cell can be split into many native blocks. Keep
                        # one route to the verified page and its full-size plates.
                        passage.pop('target',None)
                        passage.pop('excerpt',None)
                        passage.pop('image',None)
                passages.append(passage)
        unique=[]
        locators={}
        for passage in passages:
            if not passage.get('sourceLocator'):
                unique.append(passage)
                continue
            canonical=(passage['chapter'],passage.get('readChapter',passage['chapter']),passage['page'])
            prior=locators.get(canonical)
            if prior is None:
                locators[canonical]=passage
                passage['section']='Printed page'
                unique.append(passage)
            elif passage.get('pageArt'):
                prior['pageArt']=dedup_page_art(prior.get('pageArt',[])+passage['pageArt'])
        seen_print_excerpts=set()
        deduped=[]
        for passage in unique:
            if passage.get('sourceType')=='print-only' and passage.get('excerpt'):
                pkey=(passage['chapter'],passage['kind'],passage['page'],passage['excerpt'])
                if pkey in seen_print_excerpts:
                    continue
                seen_print_excerpts.add(pkey)
            deduped.append(passage)
        passages=deduped
        for chapter_page,table in catalog.get('tableMentions',{}).items():
            if item['name'] not in table['entries']:continue
            chapter,number=chapter_page.split(':');page=int(number)
            if not (ROOT/'chapters'/table['table']).is_file():raise ValueError('Missing verified table: '+table['table'])
            selected={}
            for passage in passages:
                if passage.get('readChapter',passage['chapter'])!=chapter or passage['page']!=page:continue
                # Keep unrelated, complete narrative paragraphs on the same page.
                if not passage.get('sourceLocator') and passage.get('sourceType')not in ('table','print-only'):continue
                passage.pop('target',None)
                raw_tnum=table['table'].split('_table')[-1].split('_')[0]
                passage['section']='Table '+('59-7' if raw_tnum.lower()=='59-x' else raw_tnum)
                passage['sourceType']='table'
                passage['excerpt']=display_passage(table['entries'][item['name']],passage['section'])
                passage['sourceLocator']=True;passage['pageArt']=[table['table']]
                if passage['chapter'] not in selected:selected[passage['chapter']]=passage
                else:passage['_duplicateTableRow']=True
            passages=[p for p in passages if not p.pop('_duplicateTableRow',False)]

        sources=[]
        for source in item.get('sources',[]):
            if source.get('printedOnly'):
                verified=print_report.get('printedSourceQuotes',{}).get(quote_key(source))
                image=source.get('image') or source.get('source')
                if not verified and not (image and str(image).startswith('chapters/') and (ROOT/image).is_file()):
                    evidence_errors.append((item['name'],source['page'],source['quote'],'printed quote not verified'))
                    continue
                sources.append({'chapter':source['chapter'],'page':source['page'],'anchor':anchors.get((source['chapter'],source['page']),''),
                                'quote':display_passage(display_quote(item,verified or clean(source['quote']))),**({'image':image} if image else {})})
                continue
            needle=norm(clean(source['quote']))
            found=[b for b in by_chapter[source['chapter']] if needle in b['normalized'] and b['kind']=='chapter']
            if source.get('page') is not None:
                found=[b for b in found if b['page']==source['page'] or b.get('pageChanges',{}).get(identity)==source['page']]
            if not found or (source.get('page') is None and len({b['page'] for b in found})!=1):
                evidence_errors.append((item['name'],source.get('page'),source['quote'],sorted({b['page'] for b in found})))
                continue
            b=found[0]
            page=source.get('page',b['page'])
            verified=checked_quote(b['text'],source['quote']) or clean(source['quote'])
            sources.append({'chapter':source['chapter'],'anchor':anchors.get((source['chapter'],page),''),'page':page,'quote':display_passage(display_quote(item,verified)),
                            **({'image':b['image']} if b.get('image') else {})})
        bank_sources=[]
        stale_practice_sources=[]
        for source in item.get('bankSources',[]):
            q=active_bank.get(source['id'])
            if q is None:
                if source['id'] in retired_ids:
                    stale_practice_sources.append((item['name'], source['id'],'bank source','not active'))
                else:
                    evidence_errors.append((item['name'], source['id'],'bank source','not active'))
                continue
            label=source['evidenceField'].lower()
            option=re.fullmatch(r'option\[(\d+)\]',label)
            if option:
                i=int(option[1])
                values=q['o'][i:i+1]
            else:
                values=[q['q']] if label in ('stem','q','question') else q['o'] if label in ('option','options','o') else [q.get('explanation','')] if label=='explanation' else []
            quote=clean(bank_text(source['quote']))
            if not quote or not any(norm(quote) in norm(bank_text(v)) for v in values) or identity not in names.matches(norm(quote)):
                if q.get('kind')=='practice' and q.get('content_changed'):
                    stale_practice_sources.append((item['name'], source['id'],source['evidenceField'],'bank quote not found'))
                else:
                    evidence_errors.append((item['name'], source['id'],source['evidenceField'],'bank quote not found'))
                continue
            bank_sources.append({'id':q['id'],'evidenceField':source['evidenceField'],'quote':quote})
        if stale_practice_sources and not sources and not bank_sources:
            evidence_errors.extend(stale_practice_sources)
        if item.get('bankOnly') and not sources:
            published=next((p for p in passages if p['kind']=='chapter' and p.get('excerpt')),None)
            if published:
                sources.append({'chapter':published['chapter'],'page':published['page'],'anchor':published['anchor'],
                                'quote':published['excerpt'],**({'image':published['image']} if published.get('image') else {})})
        if item.get('bankOnly') and not passages and not qlinks[identity] and not item.get('israeliBrands') and not item.get('israeliCombinations'):
            continue
        old_id=re.sub(r'[^a-z0-9]+','-',norm(item['name'])).strip('-')
        records.append({'id':identity,**({'previousId':old_id} if old_id!=identity else {}),'name':item['name'],'kind':item.get('kind','drug'),'class':item['class'],
                        **({'classSource':item['classSource']} if 'classSource' in item else {}),
                        'aliases':item.get('aliases',[]),'israeliBrands':item.get('israeliBrands',[]),
                        **({'israeliCombinations':item['israeliCombinations']} if item.get('israeliCombinations') else {}),'sources':sources,
                        'bankOnly':bool(item.get('bankOnly') and not passages),'bankSources':bank_sources,
                        'passages':sorted(passages,key=lambda v:(int(v['chapter'].rstrip('s')),v['kind']=='study',v['page'])),
                        'questions':sorted(qlinks[identity],key=lambda v:(v['kind']!='past',v.get('sitting',''),v.get('number') or 0,v['id']))})
    # Clinical directory groups with no standalone book entry still have
    # real members and tested questions. Their citations belong to the drugs.
    classes={record['name']:record for record in records if record['kind']=='class'}
    occupied={record['id'] for record in records}
    groups=defaultdict(list)
    for record in records:
        if record['kind']=='drug':groups[record['class']].append(record)
    for label,drugs in groups.items():
        if label in classes: continue
        entry_id='class-'+rid(label)
        if entry_id in occupied:raise ValueError('Duplicate clinical class ID: '+entry_id)
        occupied.add(entry_id)
        questions={}
        for drug in drugs:
            for q in drug['questions']:
                key=q['id']
                if key not in questions:questions[key]={**q,'match':'member','terms':list(q['terms']),'memberTerms':list(q['terms'])}
                else:questions[key]['memberTerms']=list(dict.fromkeys(questions[key]['memberTerms']+q['terms']))
        ordered=sorted(questions.values(),key=lambda q:(q['kind']!='past',q.get('sitting',''),q.get('number') or 0,q['id']))
        records.append({'id':entry_id,'name':label,'kind':'class','class':'Drug class','aliases':[],
                        'israeliBrands':[],'sources':[],'bankOnly':False,'bankSources':[],'passages':[],'questions':ordered})
    for old_name,new_name in [('Anticonvulsants','Antiepileptic drugs'),('Narcotics','Opioids'),('Hyperosmolar laxatives','Osmotic laxatives')]:
        old=classes[old_name];current=classes[new_name]
        current['previousId']=old['id']
        current['aliases']=list(dict.fromkeys(current['aliases']+[old_name]+old['aliases']))
        for field,key in [('questions','id'),('passages','passageId')]:
            merged={v[key]:v for v in current[field]}
            for v in old[field]:merged.setdefault(v[key],v)
            current[field]=list(merged.values())
        for source in old['sources']:
            if source not in current['sources']:current['sources'].append(source)
        records.remove(old)
    # A study line chosen by hand shows also on a card that has neither a book passage nor a question.
    medicines={e['id']:e for e in records if e['kind']=='drug'}
    add_study_lines(study, medicines)
    if audit is not None:
        Path(audit).write_text(json.dumps({'omittedStudy':omissions,'sourceErrors':evidence_errors,'checkedPdfEntryBlocks':print_report['checkedPdfEntryBlocks'],'coveredPdfEntryBlocks':print_report['coveredPdfEntryBlocks']},ensure_ascii=False),encoding='utf-8')
    if evidence_errors and (destination is None or audit is None):
        raise ValueError(f'{len(evidence_errors)} missing or ambiguous printed name/class sources. First: {evidence_errors[:4]}')
    records.sort(key=lambda e:norm(e['name']).replace('α','alpha').replace('β','beta'))
    counts={'drugs':sum(r['kind']=='drug' for r in records),'classes':sum(r['kind']=='class' for r in records),
            'passages':sum(len(r['passages']) for r in records),'questions':sum(len(r['questions']) for r in records)}
    counts.update(bookPassages=sum(p['kind']=='chapter' for r in records for p in r['passages']),
                  studyPassages=sum(p['kind']=='study' for r in records for p in r['passages']),
                  uniqueQuestions=len({q['id'] for r in records for q in r['questions']}),
                  activeBank=sum(not q.get('retired') for q in bank))
    output={'version':2,'edition':'Hazzard 8e','scope':catalog['scope'],'counts':counts,'entries':records}
    path=Path(destination) if destination else ROOT/'data/drug-index.json'
    path.write_text(json.dumps(output,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8',newline='\n')
    print(json.dumps(counts))
    return output


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--book',type=Path,help='Refresh the printed-page evidence from the text-only Hazzard 8e PDF C:/Users/eiasa/tools/hazzard/book/hazzard8e_text_layer.pdf.')
    parser.add_argument('--destination',type=Path,help='Write a separate index for private review.')
    parser.add_argument('--audit',type=Path,help='Write source exceptions and omitted Study items to a private report.')
    args=parser.parse_args()
    build(args.destination,args.audit,args.book)
