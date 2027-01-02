"""Rebuild navigation metadata from the checked alias catalog and built book text.

Run with Python 3 and Node (the reader's vendored marked is reused). This does not
edit chapters, questions, answers or highlight identities.
"""
from collections import Counter, defaultdict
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


RAISED = {'sup': str.maketrans('0123456789+-−abcdefgh', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻ᵃᵇᶜᵈᵉᶠᵍʰ'), 'sub': str.maketrans('0123456789+-−', '₀₁₂₃₄₅₆₇₈₉₊₋₋')}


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
        # 10<sup>9</sup>/L is not 109/L, and the mark of a footnote is no letter of the word before it.
        if self.current.tag in RAISED and re.fullmatch(r'[\d+−-]+|[a-h](?:, ?[a-h])*', text):
            text = text.translate(RAISED[self.current.tag])
        self.current.children.append(text)



PAGE_ANCHOR = re.compile(r'p(\d+)$')
PAGE_REFS = re.compile(r'\b(?:pp?\.?|pages?)\s*(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?((?:\s*,\s*\d{1,4}(?:\s*[-–—]\s*\d{1,4})?)*)', re.I)
EDITOR_NOTE = re.compile(r'⟨[^⟩]*⟩|\[(?:sic\b|editor(?:ial)? note\b|reader note\b)(?:[^\[\]]|\[[^\[\]]*\])*\]', re.I)
PAGE_LABEL = re.compile(r'\[\s*p(?:age)?\.?\s*\d+\s*\]', re.I)
SKIP_SECTION = re.compile(r'^(?:References and source notes|What the exams asked|Exam-cited book images|Sources and scope)\s*$', re.I)
BIBLIOGRAPHY = re.compile(r'^(?:Further Reading|References|Selected Readings|Selected References|Bibliography)\s*$',re.I)
EXAM_ADDENDUM = re.compile(r'^(?:20\d\d\s+exam\b|(?:exam(?:ination)?|past.paper)[ -](?:questions?|items?|pearls?|links?|references?|notes?)\b|related exam(?:ination)? teaching|chapter method\b|audit trail|source notes)',re.I)
SKIP_START = re.compile(r'^(?:Current practice \(not the book\)|Status[.:]|Source and method[.:]|Lane.reviewed|Fast build from|Reader summary [—-]|Source audit[.:]|Not verified[.:]|Reconstructed from|Verify against|Study summary of Chapter|Chapter \d+ Study:)', re.I)
BLOCKS = {'p','li','tr','h1','h2','h3','h4','h5','h6','figcaption','caption','summary','dt','dd'}
HEADINGS = {'h1','h2','h3','h4','h5','h6'}


def plain(value):
    return re.sub(r'\s+', ' ', value).strip()


def parted(value):
    """The printed text, and each note of the page with its place in that text."""
    value=value.replace('\x07',' ')
    notes,text=[],''
    marks=EDITOR_NOTE.findall(value)
    for i,piece in enumerate(EDITOR_NOTE.split(value)):
        piece=re.sub(r'\s+',' ',PAGE_LABEL.sub(' ',piece))
        if i:text=text.rstrip() if re.match(r'\s*[,;:.)]',piece) else text.rstrip()+' '
        text+=piece.lstrip() if text=='' or text[-1]==' ' or i and re.match(r'\s*[,;:.)]',piece) else piece
        if i<len(marks):notes.append((len(text.strip()),marks[i]))
    return text.strip(),notes


def clean(value):
    return parted(value)[0]


def bank_text(value):
    value=re.sub(r'\[([^\]]+)]\((?:https?://|\?)[^)]*\)',r'\1',value)
    value=re.sub(r'https?://\S+',' ',value)
    value=re.sub(r'</?[A-Za-z][\w:-]*(?:\s[^<>]*?)?\s*/?>',' ',value)
    return plain(re.sub(r'\*{1,2}','',value))


def listed(node):
    """Stands in a list."""
    while node is not None and node.tag!='li':node=node.parent
    return node is not None


def within(node):
    """What the list items around a nested item say of it: "Thyrotropin level 4.5–6.9 mU/L:" holds for every line below it."""
    said=[]
    while node is not None and node.parent is not None:
        node,inner=node.parent,node
        if node.tag!='li':continue
        before=node.children[:next(i for i,c in enumerate(node.children) if c is inner)]
        text=clean(''.join(c if isinstance(c,str) else '' if c.tag in ('ul','ol','table','details') else c.text()+' ' for c in before))
        # A full sentence above stands for itself, a label or an opening is the condition of what follows.
        if text and not re.search(r'[.!?][)”"’]*$',text):
            text=text[sentences(text)[-1][0]:].strip()
            said.insert(0,text if re.search(r'[:;,–—]$',text) else text+':')
    return ' '.join(said)


DROP_FOOTNOTES = str.maketrans('', '', 'ᵃᵇᶜᵈᵉᶠᵍʰ')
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


def run_in(owner):
    """The bold title that the book sets in front of the first sentence of a paragraph."""
    first=next((c for c in owner.children if isinstance(c,Node) or c.strip()),None) if owner is not None and owner.tag=='p' else None
    return clean(first.text()) if isinstance(first,Node) and first.tag in ('strong','b') else ''


def blocks_for(entry,html,bounds,anchors=None,root=None):
    """Walk source order. A page break inside a paragraph changes only later words."""
    ch = entry['number']
    study = ch.endswith('s')
    start, end = bounds.get(ch.rstrip('s'), (None, None))   # a page of the app's own has no pages in the book
    page = None if study else start
    heading, anchor = entry['title'], 'copy'
    above = {}
    table, rows = '', None
    stopped = bibliography = 0
    pieces = []
    owner = None
    output = []

    def section():
        # "Treatment" alone does not say of what.
        level=max(above,default=0)
        parent=next((above[n] for n in sorted(above,reverse=True) if 1<n<level and not GENERAL.fullmatch(above[n])),'')
        return parent+' · '+heading if parent and GENERAL.fullmatch(heading) else heading

    def flush():
        nonlocal table,rows
        if pieces:
            joined=''.join(pieces)
            raw=plain(joined.replace('\x1f',' '))
            printed=[parted(part) for part in joined.split('\x1f')]
            pieces.clear()
            text,cells,notes,spans='',[],[],[]
            for cell,marks in printed:
                start=len(text)+(1 if text and cell else 0)
                notes+=[(start+at,mark) for at,mark in marks]
                spans.append((start,start+len(cell)))
                if cell:
                    text=text+' '+cell if text else cell
                    cells.append(cell)
            row=None
            tag=owner.tag if owner is not None else ''
            if tag=='tr':
                spans=spans[1:];values=[text[a:b] for a,b in spans]
                filled=[v for v in values if v]
                strong=[plain(''.join(n.text() for n in c.walk() if n.tag in ('strong','b')))==plain(c.text())
                        for c in owner.children if isinstance(c,Node) and plain(c.text())]
                bold=all(strong)
                if rows is None:rows={'heads':[],'group':'','label':''}
                if any(isinstance(c,Node) and c.tag=='th' for c in owner.children) or bold and len(filled)>1:
                    rows={'heads':values,'group':'','label':''}
                elif len(filled)==1 and len(values)>1 and values[0] and (bold or len(values[0].split())<7):
                    rows={**rows,'group':filled[0],'label':''}
                elif filled:
                    # "**5-Alpha Reductase Inhibitor** | | Inhibits ...": the name of the rows below it, with a word of its own.
                    if values[0] and strong[0] and not bold and len(values)>2 and not values[1]:rows={**rows,'group':''}
                    first=next(c for c in owner.children if isinstance(c,Node) and c.tag in ('td','th'))
                    rows={**rows,'label':clean((cell_lines(first) or [''])[0]) or rows['label']}
                    row={**rows,'cells':spans}
                    if values[0] and strong[0] and not bold and len(values)>2 and not values[1]:rows={**rows,'group':rows['label']}
            else:
                rows=None
                named=re.match(r'(Table \d+[-–.]\d+[a-z]?)\b',text,re.I)
                if named and tag!='li' and (len(text.split())<40 or re.search(r'\b(?:foot)?notes?\b',text[:60],re.I)):
                    table=named[1].capitalize()
                elif tag in ('p','figcaption') and text and text!=table:
                    table='' if not re.fullmatch(r'[^.]{0,90}',text) else table
            if text and not SKIP_START.search(text) and not re.fullmatch(r'(?:Answer|Show answer|\d+\.)',text,re.I):
                output.append({'chapter':ch,'kind':'study' if study else 'chapter','anchor':anchor if study else 'p'+str(page),
                               'section':table if table and (tag=='tr' or tag=='li' and table) else section(),'heading':heading,'page':page,'text':text,'raw':raw,'ordinal':len(output),
                               'tag':tag,'opens':run_in(owner),'notes':notes,'row':row,'within':within(owner) if tag in ('p','li') else '','item':listed(owner),
                               'termText':'\x1f'.join(cells),
                               'sourceType':'bibliography' if bibliography else 'prose','searchable':owner is not None and owner.tag!='tr' and not any(c is not owner and c.tag in {'p','li','td','th','details','h1','h2','h3','h4'} for c in owner.walk())})

    def aside(node,after):
        # A note in a box or a line of its own speaks of the text above it.
        for part in [n for n in node.walk() if n.tag in ('p','li')] or [node]:
            text=plain(part.text())
            if text.startswith('Current practice (not the book):'):
                asides.append({'after':after,'kind':'practice','text':text})
            elif marks:=parted(text)[1]:
                asides.extend({'after':after,'kind':'note','mark':mark} for _,mark in marks)
            elif re.match(r'(?:US drug information|Table (?:and|against) text|Note\b|Route correction)',text):
                asides.append({'after':after,'kind':'note','text':text})

    def visit(node, block=None):
        nonlocal owner,page,heading,anchor,stopped,bibliography,table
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
        if 'section-sources' in attrs.get('class','').split():
            # The sources of a section name medicines in their titles. They are no passage on them.
            return
        if node.tag in {'blockquote','div'} and (node.tag=='blockquote' or 'note' in attrs.get('class','').split()):
            # Notes in the reader are editorial; the source text stays separate.
            if not stopped and not study:
                aside(node,len(output)+bool(pieces))
            return
        if node.tag in HEADINGS:
            flush()
            level=int(node.tag[1])
            if stopped and level<=stopped:
                stopped=0
            if bibliography and level<=bibliography:
                bibliography=0
            heading=clean(node.text())
            table=''
            for deeper in [n for n in above if n>=level]:del above[deeper]
            above[level]=heading
            if SKIP_SECTION.fullmatch(heading) or (not study and EXAM_ADDENDUM.search(heading)):
                stopped=level
            if BIBLIOGRAPHY.fullmatch(heading):
                bibliography=level
            if attrs.get('id'):
                anchor=attrs['id']
        if node.tag in BLOCKS and (block is None or block.tag!='tr'):
            flush();block=node
            if node.tag=='p' and not study and not stopped and not parted(node.text())[0] and not any(n.tag=='img' or PAGE_ANCHOR.fullmatch(n.attrs.get('id','')) for n in node.walk()):
                aside(node,len(output));return
        if node.tag in {'td','th'}:
            pieces.append('\x1f')
        for child in node.children:
            visit(child,block)
        if node is block:
            flush();owner=None

    asides = []
    if root is None:root=Tree(html).root
    visit(root);flush()
    paragraphs(output,asides)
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
    corrected(blocks)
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


@cache
def sentences(text):
    """The sentences of a passage, as places in it."""
    breaks=[0]
    # "blockers 1. Offer one of ... 2. Do not combine": the number belongs to the item behind it. "below 2." is no item.
    items=set()
    for m in re.finditer(r'(?:^|(?<=\s))(\d{1,2})\.(?=\s+[A-Z])',text):
        if int(m[1])==len(items)+1 and not re.search(r'\b(?:of|to|than|is|was|and|or|by|at|from|below|above|age|type|stage|grade|class|phase|table|figure|chapter|day|week|month|year)\s+$',text[:m.start()],re.I):
            items.add(m.end())
            if m.start():breaks.append(m.start())
    for m in re.finditer(r'(?<=[.!?])[”"’)]*\s+',text):
        # The book prints a full stop inside a sentence ("denosumab treatment.
        # lowers the risk"). A word in small letters goes on with it.
        if m.start() in items or re.match(r'[a-z]{2,}(?=[\s,;])',text[m.end():]):
            continue
        prefix=text[max(0,m.start()-20):m.start()]
        if re.search(r'\b(?:p|pp|fig|eq|vol|vs|no|st|dr|mr|mrs|e\.g|i\.e|et al)\.$',prefix,re.I):
            continue
        if text[m.end():]:breaks.append(m.end())
    breaks=sorted(set(breaks))
    return list(zip(breaks,breaks[1:]+[len(text)]))


def sentence_excerpt(text,hit):
    """The complete source sentence containing the matched drug or class."""
    found=sentences(text)
    left=next(a for a,b in reversed(found) if a<=hit[0])
    right=next((b for a,b in found if b>=hit[1]),len(text))
    return text[left:right].strip()


# A card is read without its page. A sentence that leans on its neighbours takes them along: one that opens with They,
# This agent or However needs the one before it, one that the next sentence limits needs that one too.
GENERAL=re.compile(r'(?:(?:medical|drug|pharmacologic(?:al)?|nonpharmacologic(?:al)?|initial|acute|general|surgical|clinical)\s+)?(?:treatments?|therapy|therapies|management|diagnosis|evaluation|approach|prevention|prognosis|epidemiology|etiology|pathophysiology|presentation|features|complications|overview|introduction|summary|assessment|screening|medications?|interventions?|considerations|pharmacotherapy|risk factors|follow-up|monitoring|side effects|adverse effects|clinical presentation|laboratory evaluation)(?:\s+(?:and|of|&)\s+(?:treatments?|therapy|management|diagnosis|evaluation|prevention|prognosis|follow-up))?',re.I)
KIND=r'(?:agents?|drugs?|medications?|medicines?|conditions?|disorders?|patients?|individuals|persons|people|cases?|settings?|situations?|circumstances|scenarios?|cohort|groups?|populations?|class(?:es)?|regimens?|approach(?:es)?|therap(?:y|ies)|treatments?|trials?|stud(?:y|ies)|effects?|complications?|reasons?|criteria|doses?|dosages?|combinations?|options?|interventions?|procedures?|measures|recommendations?|products?|preparations?|formulations?|compounds?|antibodies|infections?|syndromes?|diseases?|inhibitors?|symptoms?|findings|changes)'
LEAD=r'(?:(?:Overall|In addition|Additionally|Moreover|Furthermore|Therefore|Thus|Hence|Consequently|Also|Indeed|Notably|Of note|In general|Generally|Typically|Usually|Finally|Currently|Unfortunately|Importantly|As such|Fortunately|Because of this|For this reason|When used alone|Used alone|Like [^,.]{3,60}|Unlike [^,.]{3,60}),?\s+)?'
LEANS=re.compile(LEAD+r'(?:(?:They|Them|Their|Its|These|Those(?! (?:who|whom|whose|with|without|in|aged|taking|receiving|on|at|older|younger|patients who)\b)|This|Such|(?:Both|Neither|Each|Either)(?! [^,.]{2,60}? (?:and|or|nor) )|The (?:former|latter|others?|same|(?:drug|agent|medication|dose|effect)(?! of))|Here|(?:The |These )?(?:side |adverse )?(?:effects?|response|benefits?|results?) (?:are|is|were|was|include)|(?:Patients|Individuals|Those) who (?:do not|did not|fail|cannot|respond|are not))\b'
    r'|It\b(?! (?:is|was|has been|may be|remains|should be|seems|appears|would be)\s+(?!(?:approved|licensed|used|given|taken|available|indicated|contraindicated|effective|prescribed|excreted|metabolized|administered)\b)(?:\w+\s+){0,3}(?:to|that|whether|if|for|how|why|when)\b| (?:seems|appears) )'
    r'|(?:In|For|Under|With|At|After|During|By|From|To|Among|Of) (?:this|these|such|those(?! (?:who|whom|whose|with|without|in|aged|taking|receiving|on|at|older|younger|patients who)\b)|that)\b|If (?:this|these|so|not|they|it|neither|either)\b|When (?:this|these|they|it)\b'
    r')',re.I)
JOINS=re.compile(r'(?:(?:Patients|Participants|Subjects) were (?:randomi[sz]ed|assigned|followed)|All (?:patients|participants|subjects) (?:received|were)|The (?:study|trial|investigators|authors|results|findings|primary (?:outcome|end ?point))(?! of)|There (?:was|were) no|(?:A |In )?(?:subgroup|secondary|post[ -]?hoc) analys[ei]s|However|But|Yet|Another|Others?|Nevertheless|Nonetheless|Conversely|Otherwise|Instead|Alternatively|Similarly|Likewise|In contrast(?! to)|On the other hand|In comparison(?! (?:to|with))|Even so|Still|Rather(?! than)|Then|Subsequently|Thereafter|For example|For instance|Specifically|In particular|In fact|As a result|Accordingly)\b',re.I)
WITHIN=re.compile(r'\b(?:this|these|such|the (?:former|latter|above)) (?:\w+ )?'+KIND+r'\b|\bthe same (?:cohort|trial|study|patients|condition|group|population)\b|\b(?:prior to|before|after|following) (?:the )?(?:treatment|procedure)\b',re.I)
LIMITS=re.compile(r'(?:However|But|Although|Though|Except|Unless|Nevertheless|Nonetheless|Yet|Conversely|On the other hand|Otherwise|Exceptions?|Caution|That said|Even so|Contraindications?|In (?:more )?severe)\b')
FORBIDS=re.compile(LEAD+r'(?:They|It|This|These|Its|Their|The (?:drug|agent|dose|medication)s?)\b[^.]*\b(?:not be|avoid(?:ed)?|contraindicated|not recommended|caution(?:ed)?|discontinued|only (?:if|in|for|when|after))\b',re.I)
STUDY=re.compile(r'\b(?:this|these|the same) (?:cohort|trial|study|analysis|studies|trials)\b',re.I)
STUDIED=re.compile(r'\b(?:trials?|stud(?:y|ies)|cohorts?|analys[ie]s|randomi[sz]ed|investigat\w+)\b',re.I)
WARNS=re.compile(r'\b(?:avoid(?:ed)?|contraindicat\w+|(?:should|must|may|can) not\b(?! only)|not recommended|not (?:be )?(?:use|exceed)\w*|reserved? (?:for|to)|restricted to|(?:with|extreme|exercise|use) (?:\w+ )?caution|cautio(?:n|us)\w*|only (?:if|in|for|when|after|with|under)|torsades|(?:black |boxed )?warning|toxicity|monitor(?:ed|ing)?)\b',re.I)
RESTRICTS=re.compile(r'\b(?:us|giv|prescrib|consider|recommend|indicat|approv)\w*\W+(?:\w+\W+){0,4}only\b|\bonly\W+(?:be\W+)?(?:us|giv|prescrib|consider|recommend|indicat|approv)\w*|\breserved? (?:for|to)\b|\brestricted to\b|\bcontraindicated\b',re.I)
DOSE=re.compile(r'\d\s?(?:mg|g|mcg|μg|µg|units?|mEq|mmol|mL|IU)\b',re.I)
NAMELESS=re.compile(r'condition|\bcases?\b|cohort|setting|scenario|treatment|procedure',re.I)
LONGEST=110
# The opening of a list that only says a list is coming holds no condition for its items.
ANNOUNCES=re.compile(r'(?:Table \d+[-–.]\d+ (?:footnotes|represents)\b|We propose\b|However, [^.]* summarized here)',re.I)


def whole_sentence(text):
    # A key to abbreviations ("IV, intravenous; LP, lumbar puncture") or the credit of a figure teaches nothing away from it.
    if re.match(r'(?i:(?:figure|table)\s+\d)|\(?(?:Data from|Reproduced|Adapted|Courtesy|Redrawn|Modified from)\b',text) or len(re.findall(r'(?:^|; )[\w/α-ω-]{2,12}, [^;]{4,60}(?=;|\.$)',text))>2 or len(text.split())<3:return False
    return bool(re.match(r'[“"‘(\[]*(?:[A-Zα-ωβ]|\d|[a-z]?[A-Z]|\d+[-‐–])',text) and re.search(r'[.!?][)”"’]*$',text))


def window(paragraph,hit):
    """The sentence of a hit and what it needs, as a place in its paragraph. None when it has to stay on the page."""
    text=paragraph['text'];found=sentences(text)
    own=first=next(i for i in reversed(range(len(found))) if found[i][0]<=hit[0])
    last=next((i for i in range(len(found)) if found[i][1]>=hit[1]),len(found)-1)
    def words_of(i,j):return len(text[found[i][0]:found[j][1]].split())
    def leans(i):
        """Cannot be read without the one before it."""
        sentence=text[found[i][0]:found[i][1]].strip().lstrip('(“"')
        joined=JOINS.match(sentence)
        # "when these two DOACs are used": the sentence before names them.
        if LEANS.match(sentence) or re.search(r'\bthese (?:two|three|four) ',sentence) or joined and LEANS.match(sentence[joined.end():].lstrip(' ,')):return True
        shown=text[found[i][0]:found[last][1]]
        return shown.count('”')>shown.count('“') or shown.count(')')>shown.count('(')+len(re.findall(r'(?:^|\s)\(?\w{1,2}\)',shown))
    def joins(i):
        """Is better read with the one before it."""
        sentence=text[found[i][0]:found[i][1]].strip().lstrip('(“"')
        inner=WITHIN.search(sentence)
        # Seven words ("Vancomycin prophylaxis is also effective.") seldom say of what.
        return bool(JOINS.match(sentence) or i and i==own and len(sentence.split())<8 or inner and (len(sentence[:inner.start()].split())<14 or NAMELESS.search(inner[0]))
            or first<last and STUDY.search(text[found[last][0]:found[last][1]]) and not STUDIED.search(text[found[i][0]:found[last][0]]))
    lead=''
    while leans(first) or joins(first):
        if first==0:
            lead=paragraph.get('lead','')
            short=not lead and leans(first)
        else:short=words_of(first-1,last)>LONGEST and leans(first)
        if short:
            # What it joins on to is out of reach. A sentence that only joins can stand alone, one that leans cannot.
            if leans(own):return None
            first=own
            break
        if first==0 or words_of(first-1,last)>LONGEST:break
        first-=1
    # "Use only in severely agitated patients. Initial dosing: ...": whom the dose is for goes with the dose.
    while first and DOSE.search(text[found[first][0]:found[last][1]]) and RESTRICTS.search(text[found[first-1][0]:found[first-1][1]]):
        if words_of(first-1,last)>LONGEST+60:return None
        first-=1
    while last+1<len(found):
        after=text[found[last+1][0]:found[last+1][1]].strip()
        # A remark in brackets belongs to the sentence before it, and a dose never stands without the warning that follows it.
        bracket=re.match(r'[(\[](?!\w{1,2}[)\]])(?![^)\]]*\b(?:see|figure|fig|table|chapter|data from|reproduced|adapted|courtesy|evidence level)\b).*[.!?][)\]]?$',after,re.I)
        warns=WARNS.search(after) and DOSE.search(text[found[first][0]:found[last][1]])
        if not (bracket or warns or LIMITS.match(after) or FORBIDS.match(after)):break
        if words_of(first,last+1)>LONGEST+(60 if warns or bracket else 0):
            # Too long to take along. Without a warning the passage still holds, with one it stays on its page.
            if warns or bracket:return None
            break
        last+=1
    if first<own and not whole_sentence(text[found[first][0]:found[last][1]].strip()) and not leans(own):first=own
    start,end=found[first][0],found[last][1]
    # The number of a list item says nothing away from its list.
    if number:=re.match(r'(?:\(?\d{1,2}[.)]|[•▪])\s+(?=\S)',text[start:end]):start+=number.end()
    return (start,end,lead) if whole_sentence(text[start:end].strip()) else None


def told(block,start,end):
    """The text between two places with its misprints corrected, and the notes that stand there."""
    text=block['text'];shown,notes=text[start:end],[]
    for note in block['notes']:
        if not start<note['at']<=end and not (note['at']==start==0):continue
        fix=note.get('fix')
        if fix and start<=fix['start'] and fix['end']<=end:continue
        if note['text'] not in notes:notes.append(note['text'])
    # Two corrections of the same words (a dose list and a note) count once, the longer one.
    fixes=[]
    for fix in sorted((n['fix'] for n in block['notes'] if n.get('fix')),key=lambda f:f['start']-f['end']):
        if not any(fix['start']<other['end'] and other['start']<fix['end'] for other in fixes):fixes.append(fix)
    for fix in sorted(fixes,key=lambda f:-f['start']):
        if start<=fix['start'] and fix['end']<=end:
            shown=shown[:fix['start']-start]+fix['shown']+shown[fix['end']-start:]
    return shown.strip(),notes


def paragraphs(blocks,asides):
    """Join what a printed page break cut in two, and lay each note beside the sentence it speaks of."""
    previous=lead=None
    for b in blocks:
        b['notes']=[{'at':at,'mark':mark} for at,mark in b['notes']]
        if b['tag'] not in ('p','li'):continue
        if b['tag']=='p' and previous and previous['heading']==b['heading'] and re.match(r'[a-z(]',b['text']) and not re.search(r'[.!?:;][)”"’]*$',previous['text']):
            whole=previous['paragraph'];at=len(whole['text'])+1
            whole['text']+=' '+b['text'];whole['blocks'].append(b)
            b['paragraph'],b['at']=whole,at
        else:
            b['paragraph'],b['at']={'text':b['text'],'blocks':[b]},0
            above=[lead['text'][sentences(lead['text'])[-1][0]:].strip()] if b['item'] and lead and lead['heading']==b['heading'] else []
            if above or b['within']:b['paragraph']['lead']=' '.join(filter(None,above+[b['within']]))
        if b['tag']=='p':
            if len(b['text'].split())>7 and not re.match(r'(?:table|figure)\s+\d',b['text'],re.I):previous=b
            if not b['item']:lead=b if b['text'].endswith(':') else None
    for note in asides:
        words_of=lambda text:{w for w in re.findall(r'[a-z]{4,}|\d[\d.,/–-]*\d|\d',norm(text)) if w not in COMMON}
        said=note.get('text') or note['mark']
        about=said.removeprefix('Current practice (not the book):')
        subject=words_of(re.split(r'\b[Nn]ow:',about)[0])
        places=[]
        back=0
        for far,b in enumerate(reversed(blocks[:note['after']])):
            # A table between two paragraphs does not part them.
            if far>40 or back>6:break
            parts=[(0,len(b['text']))] if b['tag']=='tr' else sentences(b['text'])
            for start,end in parts:
                shared=subject&words_of(b['text'][start:end])
                places.append((sum(1+(len(w)>6) for w in shared)-min(back,3)*.5,len(shared),b,end))
            back+=b['tag']!='tr'
        if not places:continue
        best=max(places,key=lambda v:v[0])
        whole=words_of(about)
        need=3 if len(subject)>5 else 2
        if best[1]<need:continue
        for score,shared,b,end in places:
            # "Hold warfarin 48 hours ... Before an emergency operation: concentrate": one line can answer two sentences.
            own=words_of(b['text'][next(s for s,e in reversed(sentences(b['text'])) if s<end):end]) if note['kind']=='practice' and b['tag']!='tr' else set()
            if (score,end)==(best[0],best[3]) and b is best[2] or len(own&whole)>1 and len(own&whole)>=.6*len(own) or len(own&whole)>3 and len(own&whole)>=.2*len(own) and (len(own&subject)>1 or sum(len(w)>6 for w in own&whole)>2) or shared>=need and score>=best[0]*.75 and b['tag']=='tr'==best[2]['tag'] and note['kind']=='note':
                b['notes'].append({'at':len(b['text'][:end].rstrip()),**({'mark':note['mark']} if 'mark' in note else {'text':said}),'kind':note['kind']})


COMMON=set('about above after also among another because been before being between both does during each either exam from give given gives have into less like more most much must need note often only other over printed rather same should some such than that their them then there these they this those through under used uses using very what when where which while will with within without would book table text year years treatment therapy patients patient older adults'.split())


def corrected(blocks):
    """Read each note as the Book page reads it: one that names the right word replaces the printed one."""
    doses={k:v for entry in json.loads((ROOT/'data/reading-material.json').read_bytes()).values() for k,v in entry.get('doseNotes',{}).items()}
    marked=[(b,n) for b in blocks for n in b.get('notes',()) if 'mark' in n]
    rows=[[b['text'],n['at'],n['mark'],b['chapter'],n.get('kind','')] for b,n in marked]
    script="const fs=require('fs'),m=require('./js/reader-markdown.js');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(([text,at,mark,chapter,kind])=>{const body=m.noteBody(mark);return [body,kind?null:m.printedWord(text.slice(0,at)+' '+mark,at,mark,body,chapter,{clinicalNote:m.clinicalNote(body)}),m.misprintNote(body)&&!/\\d/.test(body)?'spelling':''];})));"
    read=json.loads(subprocess.run(['node','-e',script],cwd=ROOT,input=json.dumps(rows),capture_output=True,text=True,encoding='utf-8',check=True).stdout) if rows else []
    for (b,n),(body,fix,kind) in zip(marked,read):
        n['text']=(body[:1].upper()+body[1:] if re.match(r'[a-z][a-z]* ',body) else body)+('' if re.search(r'[.!?)]$',body) else '.') if body and kind!='spelling' else ''
        if fix:n['fix']=fix
    for b in blocks:
        for record in doses.get(b['chapter'],[]):
            for rule in record['corrections']:
                start=b['text'].find(rule['printed'])
                if start>=0 and norm(rule.get('context','')) in norm(b['text']):
                    b.setdefault('notes',[]).append({'at':start+len(rule['printed']),'text':'','fix':{'start':start,'end':start+len(rule['printed']),'shown':rule['shown']}})
        if b.get('notes'):b['notes']=sorted((n for n in b['notes'] if n['text'] or n.get('fix')),key=lambda n:n['at'])
    for b in blocks:
        whole=b.get('paragraph')
        if whole and b is whole['blocks'][0]:
            whole['notes']=[{**n,'at':n['at']+part['at'],**({'fix':{**n['fix'],'start':n['fix']['start']+part['at'],'end':n['fix']['end']+part['at']}} if n.get('fix') else {})}
                            for part in whole['blocks'] for n in part.get('notes',())]


def passage_of(block,hit,line=False):
    """What a card shows of a block: whole sentences, or the cell of a table with its row and its column."""
    row=block.get('row')
    if row:
        column=next((i for i,(a,b) in enumerate(row['cells']) if a<=hit[0]<b),0)
        a,b=row['cells'][column]
        # Two drugs in one row, each with a dose of its own: only the table shows which belongs to which.
        if any(len(re.findall(r'•',block['text'][x:y]))>1 or len(block['text'][x:y].split())<25 and re.search(r'\bOR\b',block['text'][x:y]) for x,y in row['cells'][:2]) and len(row['cells'])>1:return None
        if line and any(row['heads']) and len(block['text'].split())<=55:
            # The whole row, each cell under the name of its column.
            parts=[(row['heads'][i] if i<len(row['heads']) else '',told(block,x,y)[0]) for i,(x,y) in enumerate(row['cells'])]
            text=' · '.join(filter(None,[row['group'],'' if parts[0][1] else row['label'],*(f'{head}: {cell}' if head and i else cell for i,(head,cell) in enumerate(parts) if cell)]))
            return {'text':text,'notes':[n['text'] for n in block['notes'] if n['text'] and not n.get('fix')],'key':(id(block),0,len(block['text']))}
        if not any(whole_sentence(block['text'][a+x:a+y].strip()) for x,y in sentences(block['text'][a:b]) if x<=hit[0]-a<y):return None
        if len(block['text'][a:b].split())>55:
            part=window({'text':block['text'][a:b]},(hit[0]-a,hit[1]-a))
            if not part:return None
            a,b=a+part[0],a+part[1]
        text,notes=told(block,a,b)
        # A note under the table speaks of the whole row.
        notes=list(dict.fromkeys(notes+[n['text'] for n in block['notes'] if n['text'] and n.get('kind')]))
        group,label,head=(row['group'],row['label'],row['heads'][column] if column<len(row['heads']) else '') if column else ('','','')
        return {'text':' · '.join(filter(None,(group,label)))+(' · '+head if head else '')+(': ' if column else '')+text,'notes':notes,'key':(id(block),a,b),'same':text}
    if block.get('sourceType')=='bibliography':
        return {'text':block['text'],'notes':[],'key':(id(block),0,len(block['text']))} if whole_sentence(block['text']) else None
    whole=block.get('paragraph')
    if not whole:return None
    found=window(whole,(hit[0]+block['at'],hit[1]+block['at']))
    if not found and line and not re.match(r'Table \d',whole['text'],re.I) and len(whole['text'].split())<=30 and not LEANS.match(whole['text']):found=(0,len(whole['text']),whole.get('lead',''))
    if not found:return None
    text,notes=told(whole,found[0],found[1])
    # The opening of the list is the condition of its items. One too long to repeat keeps the passage on its page.
    lead=found[2] or ('' if ANNOUNCES.match(whole.get('lead','')) else whole.get('lead',''))
    if len(lead.split())>60:return None
    return {'text':(lead+' ' if lead else '')+text,'notes':notes,'key':(id(whole),found[0],found[1])}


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


ROUTE_WORDS={'PER OS':'oral','ORAL':'oral','I.V':'IV','I.V.':'IV','I.M':'IM','S.C':'SC','I.V. INFUSION':'IV','I.V INJECTION':'IV','OCULAR':'eye','OTIC':'ear','TOPICAL- SCALP':'scalp','INHALATION WITH NEBULISER':'nebuliser','NASAL SPRAY':'nasal','TOPICAL ANNAL':'rectal','INTRAVAGINAL':'vaginal','DERMAL':'skin','CUTANEOUS':'skin','EXTERNAL':'skin','TOPICAL':'topical','ORAL TRANSMUCOSAL':'oromucosal','MUCOSAL':'oromucosal','LOCAL ORAL':'mouth'}
ROUTES=(('Under the tongue or in the cheek',r'SUBLINGUAL|BUCCAL|OROMUCOSAL|TRANSMUCOSAL'),('Oral',r'^(?:PER OS|ORAL)$'),('Injection or infusion',r'^I\.[VM]|^S\.C|INTRA-?\s?(?!VAG|VES|RECT|PERIOD)|EPIDURAL|SPINAL|DENTAL|INFILTRATION|BLOCK|PERINEURAL|CAUDAL|SACRAL|SUBMUCOSAL|PERIARTICULAR|EXTRACORPOREAL|CYST AND|PARACERVICAL|PUDENTAL'),
        ('Patch or gel through the skin',r'TRANSDERMAL'),('Inhaled',r'INHALATION'),('Nasal',r'NASAL'),('Eye',r'OCULAR'),('Ear',r'OTIC'),('Rectal',r'RECTAL|ANNAL|PERIANAL'),('Vaginal',r'VAGINAL'),('Renal pelvis and calyces',r'PYELO'),('Bladder or urethra',r'VESICAL|URETHRAL'),('Into the bowel',r'INTESTINAL'),('On the skin or mucosa',r''))


def brand_view(brand):
    """A brand with its form and its route in words, and the route it stands under."""
    forms=dict.fromkeys(r['form'] for r in brand['registrations'] if r.get('form'))
    routes=list(dict.fromkeys(r for reg in brand['registrations'] for r in reg.get('routes',[])))
    first=next((name for name,pattern in ROUTES for route in [*forms,*routes][:len(forms) if name.startswith('Under') else None] if name.startswith('Under') and re.search(pattern,route)),None)
    under=first or next((name for route in routes for name,pattern in ROUTES if re.search(pattern,route)),'Other')
    shown=[re.sub(r'\bINJ/INF\b','INJECTION/INFUSION',re.sub(r'^CAPSULE, (\w+)$',r'\1 CAPSULE',re.sub(r'^(TABLETS|CAPSULES) (?!SOLUBLE|IN|FOR)(.+)$',r'\2 \1',form))).lower() for form in forms]
    words=list(dict.fromkeys(ROUTE_WORDS.get(route,route.lower()) for route in routes))
    if under.startswith('Under'):words=[w for w in words if w!='oral']
    words=[w for w in words if w not in ' '.join(shown)]
    return {**brand,'route':under,'form':' · '.join(filter(None,[', '.join(shown),', '.join(words)]))}


def brands_by_route(brands):
    order=[name for name,_ in ROUTES]
    return sorted(map(brand_view,brands),key=lambda b:(('Oral',*order).index(b['route']) if b['route'] in order else 99,bool(b.get('use'))))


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
                    clips=[]
                    for a,b in spans:
                        clip=snippet(text,(indexes[a],indexes[b]),180)
                        if clip not in clips:
                            clips.append(clip)
                    citation=bool(re.search(r'\b(?:19|20)\d\d;\s*\d+[\w()]*:\s*\d+',text))
                    output[identity].append({'chapter':ch,'page':page,'block':block_no,
                                             'type':'bibliography' if bibliography or citation else 'print-only','clips':clips})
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
    supplements=defaultdict(dict)
    for identity,passages in physical.items():
        for p in passages:
            if (identity,p['page'],p['block']) in covered:
                continue
            for clip in p['clips']:
                if not clip:
                    continue
                bucket=supplements[(p['chapter'],p['page'],p['block'],p['type'])]
                bucket.setdefault(clip,set()).add(identity)
    rows=[]
    for (ch,page,block,kind),quotes in supplements.items():
        for text,matches in quotes.items():
            # A printed excerpt is limited to this passage. Store each once
            # even if it names several entries, and never ship the source PDF.
            rows.append({'chapter':ch,'page':page,'block':block,'type':kind,'text':text,'entries':sorted(matches)})
    checked=sum(len(v) for v in physical.values())
    with Path(path).open('rb') as verified:
        digest=sha256()
        for chunk in iter(lambda:verified.read(1024*1024),b''):
            digest.update(chunk)
    return {'schema':1,'source':'Hazzard 8e, marked 1824-page copy (printed page + 34)',
            'sourceSha256':digest.hexdigest(),
            'signature':evidence_signature(entries,blocks),'checkedPdfEntryBlocks':checked,
            'coveredPdfEntryBlocks':len(covered),'deviations':deviations,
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
    for index,r in enumerate(result['supplemental']):
        ch,page=r['chapter'],r['page']
        found=set(names.matches(folded(r['text'])[0],page))
        if not set(r['entries']).issubset(found):
            raise ValueError(f'Printed excerpt lost a matched term on p{page}: {set(r["entries"])-found}')
        blocks.append({'chapter':ch,'kind':'chapter','section':'Further reading' if r['type']=='bibliography' else 'Printed passage',
                       'anchor':anchors.get((ch,page),''),'page':page,'text':r['text'],'raw':r['text'],
                       'ordinal':'print-'+str(index),'sourceType':r['type'],'verifiedEntries':set(r['entries'])})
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
# its rows by the first column. A heading that ends in [A / B] gives each
# of the values, set apart by the same strokes, its own name and line.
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
        # The years a line was asked in stand in grey below it, for every kind of line.
        asked=re.search(r'(?:\s*(?:Asked|Again) in \d{4}(?:(?:, | and )\d{4})*\.)+$',shown_text)
        if asked and asked.start():shown_text=shown_text[:asked.start()]
        else:asked=None
        if pairs:=re.fullmatch(r'(.*?)\s*\[([^\]]+ / [^\]]+)\]',label or ''):
            name,names=pairs[1],pairs[2].split(' / ')
            values,_,rest=shown_text.partition('; ')
            values=values.split(' / ')
            if len(values)!=len(names):raise ValueError(f'Medicines: {label} does not fit {shown_text}')
            shown_text='\n'.join([f'{n}: {v}' for n,v in zip(names,values)]+([rest[0].upper()+rest[1:]] if rest else []))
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
        if asked:line['years']=', '.join(re.findall(r'\d{4}',asked[0]))
        line['topic']=context
        if kind=='key' and re.fullmatch(r'20\d\d(?:,\s*20\d\d)*',context):
            line['years']=context
        if kind in ('row','key') and row:
            line['row']=' '.join(study_words(shown[0] if shown else row)[:5])
        matches.append(line)
    if matches and all({**row,'topic':''}=={**matches[0],'topic':''} for row in matches):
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
        # Two links to one chapter say where in it each of them goes.
        bare=Counter(line['chapter'] for line in chosen if 'label' not in line)
        for line in chosen:
            topic=line.pop('topic')
            if topic and 'label' not in line and bare[line['chapter']]>1:line['label']=topic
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
                    # The PDF cuts a table row into columns. Only its whole row proves it.
                    if not b.get('row') or not any(passage_of(b,(indexes[s],indexes[e])) for s,e in spans):continue
                    page=b['page']
                cited={**b,'page':page,'anchor':anchors.get((b['chapter'],page),'')}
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

    page_art=defaultdict(list)
    for asset in sorted((ROOT/'chapters').iterdir()):
        match=re.fullmatch(r'hazzard8e_ch(\d+)_(table|figure)[^/]*?_p(\d+)\.(?:png|webp|jpg)',asset.name,re.I)
        if match:
            page_art[(match[1],int(match[3]))].append(asset.name)
    for key_art in list(page_art):
        page_art[key_art]=dedup_page_art(page_art[key_art])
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
            elif b['kind']=='chapter' and len(spans)>1:
                found={}
                for sp in spans:
                    if shown:=passage_of(read,sp):found.setdefault(shown['key'],(sp,sp))
                span_pairs=list(found.values()) or [(spans[0],readspans[0])]
            else:
                span_pairs=[(spans[0],readspans[0])]
            for sp_idx,(b_span,r_span) in enumerate(span_pairs):
                shown=passage_of(read,r_span)
                pid=b['chapter']+'-'+str(b['ordinal'])+(f'-{sp_idx+1}' if sp_idx else '')
                passage={'passageId':pid, 'chapter':b['chapter'],'kind':b['kind'],
                         'anchor':b['anchor'],'section':b['section'],'page':read['page']}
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
                    # The link looks for the words of the page itself.
                    passage['target']={'q':b['text'][s:e],'offset':s-offset,'excerpt':selected}
                if shown:
                    passage['excerpt']=display_quote(item,display_passage(shown['text'],read.get('heading',passage['section'])))
                    title=read.get('opens','')
                    if title and len(title)<=80 and re.match(re.escape(title)+r'\s+[A-Z]',passage['excerpt']):passage['title']=title
                    if shown['notes']:passage['notes']=shown['notes']
                    passage['key']=shown['key'];passage['same']=shown.get('same',passage['excerpt'])
                else:
                    passage['sourceLocator']=True
                    # The name of this very medicine can be the misprint (sulfadiazine for sulfasalazine in Table 84-8).
                    wrong=[f'Printed “{fix["printed"]}”. Read “{fix["shown"]}”.' for n in read.get('notes',()) if (fix:=n.get('fix')) and fix.get('printed') and fix['start']<r_span[1] and r_span[0]<fix['end']]
                    if wrong:passage['notes']=wrong
                    plates=page_art.get((read['chapter'],read['page']),[])
                    if passage.get('image'):
                        plates=[Path(passage['image']).name]
                    if plates:passage['pageArt']=plates
                    # A PDF cell can be split into many native blocks. Keep
                    # one route to the verified page and its full-size plates.
                    passage.pop('target',None)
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
                continue
            if passage.get('notes'):
                prior['notes']=list(dict.fromkeys(prior.get('notes',[])+passage['notes']))
            if passage.get('pageArt'):
                prior['pageArt']=dedup_page_art(prior.get('pageArt',[])+passage['pageArt'])
        # Each sentence stands once on a card: in its longest passage, the Book's own before the Summary's.
        windows=sorted((p for p in unique if 'key' in p),key=lambda p:(p['kind']=='study',p['key'][1]-p['key'][2]))
        kept=[];said=set()
        for passage in windows:
            place,start,end=passage.pop('key')
            same=passage.pop('same')
            twice=same in said or any(place==other and left<=start and end<=right for other,left,right in kept)
            if twice and passage['kind']=='chapter':
                passage['twice']=True
            elif twice:
                # The Summary names the same sentence: its link is enough.
                passage.pop('excerpt');passage.pop('notes',None)
            else:
                kept.append((place,start,end));said.add(same)
        passages=[p for p in unique if not p.pop('twice',False)]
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
        stands=[p['excerpt'] for p in passages if p.get('excerpt')]
        def reference(block,quote):
            # A reference shows a whole sentence, or the whole line of a list. A piece of a table stays on its page.
            raw,indexes=folded(block['text']) if block else ('',[])
            at=raw.find(norm(clean(quote)))
            if at<0:return {}
            hits=names.matches(raw,block['page']).get(identity) or []
            end=at+len(norm(clean(quote)))
            hit=next(((a,b) for a,b in hits if at<=a and b<=end),(at,end))
            shown=passage_of(block,(indexes[hit[0]],indexes[hit[1]]),True)
            if not shown or re.search(r'\b(?:same )?as above\b|: Above\b',shown['text']) or len(shown['text'].split())<6 or any(shown['text'] in other or other in shown['text'] for other in stands):return {}
            stands.append(shown['text'])
            return {'quote':display_quote(item,display_passage(shown['text'])),**({'notes':shown['notes']} if shown['notes'] else {})}
        for source in item.get('sources',[]):
            if source.get('printedOnly'):
                verified=print_report.get('printedSourceQuotes',{}).get(quote_key(source))
                typed=next((b for b in by_chapter[source['chapter']] if b['kind']=='chapter' and b['page']==source['page'] and norm(clean(source['quote'])) in b['normalized']),None)
                image=source.get('image') or source.get('source')
                if not verified and not (image and str(image).startswith('chapters/') and (ROOT/image).is_file()):
                    evidence_errors.append((item['name'],source['page'],source['quote'],'printed quote not verified'))
                    continue
                sources.append({'chapter':source['chapter'],'page':source['page'],'anchor':anchors.get((source['chapter'],source['page']),''),
                                **reference(typed,source['quote']),**({'image':image} if image else {})})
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
            sources.append({'chapter':source['chapter'],'anchor':anchors.get((source['chapter'],page),''),'page':page,**reference(b,source['quote']),
                            **({'image':b['image']} if b.get('image') else {})})
        # One link to a page is enough, unless a sentence of its own stands beside it.
        pages=set();once=[]
        for source in sorted(sources,key=lambda s:'quote' not in s):
            place=(source['chapter'],source['page'])
            if 'quote' in source or place not in pages:once.append(source)
            pages.add(place)
        sources=sorted(once,key=sources.index)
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
                                **({'image':published['image']} if published.get('image') else {})})
        if item.get('bankOnly') and not passages and not qlinks[identity] and not item.get('israeliBrands') and not item.get('israeliCombinations'):
            continue
        old_id=re.sub(r'[^a-z0-9]+','-',norm(item.get('formerName') or item['name'])).strip('-')  # a renamed entry still opens from its old link
        records.append({'id':identity,**({'previousId':old_id} if old_id!=identity else {}),'name':item['name'],'kind':item.get('kind','drug'),'class':item['class'],
                        **({'classSource':item['classSource']} if 'classSource' in item else {}),
                        'aliases':item.get('aliases',[]),'israeliBrands':brands_by_route(item.get('israeliBrands',[])),
                        **({'israeliCombinations':[{**c,'brands':brands_by_route(c['brands'])} for c in item['israeliCombinations']]} if item.get('israeliCombinations') else {}),'sources':sources,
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
