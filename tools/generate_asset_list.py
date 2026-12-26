"""Run after release edits: python tools/generate_asset_list.py. No site build needed."""
import base64
import hashlib
import json
from collections import Counter
from pathlib import Path
import re
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
from generate_question_data import generate, review_titles
question_files = generate()
from build_drug_index import build as build_drug_index
build_drug_index()
from generate_reading_material import reading_material
material = json.loads(reading_material().read_bytes())
typed_chapter_plates = {
    filename: {'chapter': number.split('-', 1)[0], kind: number}
    for chapter_material in material.values()
    for key, kind in (('typedPhotoFiles', 'table'), ('typedFigureFiles', 'figure'))
    for filename, number in chapter_material.get(key, {}).items()
}
from build_styles import build as build_styles
core_styles, core_sources = build_styles()
# CACHE_VERSION is the release source; refresh release labels before hashing.
version = re.search(r"CACHE_VERSION = '([^']+)'", (ROOT / 'sw.js').read_text(encoding='utf-8')).group(1)
syllabus_path = 'chapters/required_syllabus.md'
has_syllabus = (ROOT / syllabus_path).is_file()
# Accept the repository copy as well as the served one, so a local preview of the tree starts too.
from served_source import served_bytes
boot_source = (ROOT / 'js/reader-app.js').read_bytes()
boot_hash = ' '.join('sha256-' + base64.b64encode(hashlib.sha256(data).digest()).decode('ascii')
                     for data in (served_bytes('js/reader-app.js', boot_source), boot_source.replace(b'\r\n', b'\n')))
for name, pattern, replacement in [
    ('js/reader-status.js', r"const VERSION = '[^']+'", f"const VERSION = '{version}'"),
    ('index.html', r'(<small id="settingsVersion">Version )v\d+', rf'\g<1>{version}'),
    ('index.html', r'(src="js/reader-app\.js\?release=)v\d+" integrity="sha256-[^"]+"', rf'\g<1>{version}" integrity="{boot_hash}"'),
    ('index.html', r'(<a id="practiceSyllabus")(?: hidden)?', r'\g<1>' if has_syllabus else r'\g<1> hidden'),
]:
    path = ROOT / name
    with path.open(encoding='utf-8', newline='') as source:
        original = source.read()
    updated, count = re.subn(pattern, replacement, original)
    if count != 1:
        raise ValueError(f'Expected one release label in {name}, found {count}')
    if updated != original:
        with path.open('w', encoding='utf-8', newline='') as target:
            target.write(updated)
# Reserve image layout from the actual files, including new chapter crops.
image_sizes = {}
# Pictures that carry their own printed caption, each with the title to show when the chapter text gives only the number.
printed_captions = json.loads((ROOT / 'data/printed-captions.json').read_bytes())
for image_path in sorted((ROOT / 'chapters').iterdir()):
    if image_path.name in typed_chapter_plates:
        continue
    if image_path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.gif', '.webp'}:
        with Image.open(image_path) as image:
            dimensions = list(image.size)
            if image_path.name in printed_captions:
                dimensions.append(printed_captions[image_path.name] or 1)
            image_sizes[image_path.name] = dimensions
mcq_image_sizes = {}
mcq_images_dir = ROOT / 'data/mcq/images'
if mcq_images_dir.exists():
    for image_path in sorted(mcq_images_dir.iterdir()):
        if image_path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.gif', '.webp'}:
            with Image.open(image_path) as image:
                mcq_image_sizes[image_path.name] = list(image.size)
dimensions_paths = {
    'js/image-dimensions.js': ('HazzardChapterImages', image_sizes),
    'js/question-images.js': ('HazzardQuestionImages', mcq_image_sizes),
}
for target, (variable, sizes) in dimensions_paths.items():
    (ROOT / target).write_text(
        'window.' + variable + '=' + json.dumps(sizes, ensure_ascii=False, separators=(',', ':')) + ';\n',
        encoding='utf-8', newline='\n')
print(f'Generated dimensions for {len(image_sizes)} chapter images and {len(mcq_image_sizes)} question images')
manifest = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))


# Chapter names belong to the edition. The compact question catalogue omits
# chapterTitle, and only the required chapters have their own Summary.
def harrison_titles():
    # Additional citations with no chapter heading in the reader. Taken from
    # the numbered contents of Harrison's Principles of Internal Medicine.
    names = {
        "22": {
            "5": "Precision Medicine and Clinical Care",
            "8": "The Value of the Physical Examination in Modern Medicine",
            "19": "Neck Pain",
            "33": "Sleep Disorders",
            "71": "Principles of Clinical Pharmacology",
            "95": "Primary and Metastatic Tumors of the Nervous System",
            "99": "Paraneoplastic Neurologic Syndromes and Autoimmune Encephalitis",
            "114": "Hodgkin’s Lymphoma",
            "128": "Principles of Immunization",
            "155": "Diphtheria and Other Corynebacterial Infections",
            "172": "Shigellosis",
            "186": "Antimycobacterial Agents",
            "196": "Antiviral Chemotherapy, Excluding Antiretroviral Drugs",
            "217": "Pathogenesis, Diagnosis, and Treatment of Fungal Infections",
            "226": "Uncommon Disseminated Fungal Infections",
            "228": "Introduction to Parasitic Infections",
            "229": "Agents Used to Treat Parasitic Infections",
            "230": "Amebiasis and Infection with Free-Living Amebae",
            "237": "Introduction to Helminthic Infections",
            "266": "Classification of Cardiomyopathy",
            "310": "Interventional Pulmonary Medicine",
            "346": "Enteral and Parenteral Nutrition",
            "389": "Mechanisms of Hormone Action",
            "414": "Evaluation and Management of Obesity",
            "422": "Disorders of the Parathyroid Gland and Calcium Homeostasis",
            "454": "Concussion and Other Traumatic Brain Injuries",
            "466": "Cannabis and Cannabis Use Disorder",
            "469": "Heavy Metal Poisoning",
            "472": "Ectoparasite Infestations and Arthropod Injuries",
            "476": "Hyperbaric and Diving Medicine",
            "485": "Global Issues in Medicine",
            "491": "Medical Disorders During Pregnancy"
        },
        "21": {
            "17": "Back and Neck Pain",
            "59": "Immunologically Mediated Skin Diseases",
            "106": "Acute Lymphoid Leukemia",
            "298": "Lung Transplantation",
            "422": "Approach to the Patient with Neurologic Disease",
            "447": "Guillain-Barré Syndrome and Other Immune-Mediated Neuropathies",
            "448": "Myasthenia Gravis and Other Diseases of the Neuromuscular Junction"
        }
    }
    for chapter in manifest['chapters']:
        match = re.fullmatch(r'Harrison 22e · Ch (\d+): (.+)', chapter['title'])
        if match:
            names['22'][match[1]] = match[2]
    for card in json.loads((ROOT / 'data/law-cards.json').read_bytes())['cards']:
        match = re.fullmatch(r'Harrison (2[12])e ch\. (\d+) [-–] (.+)', card['title'])
        if match:
            names[match[1]][match[2]] = match[3]
    bank = json.loads((ROOT / 'data/mcq/all.json').read_bytes())
    for question in bank:
        match = re.fullmatch(r'Harrison 22e ch\. (\d+) [-–] (.+)', question.get('chapterTitle') or '')
        if match:
            names['22'][match[1]] = match[2]
    names['22'].update({str(n): title for n, title in review_titles(bank).items()})
    return {ed: dict(sorted(rows.items(), key=lambda row: int(row[0]))) for ed, rows in names.items()}


manifest['harrisonTitles'] = harrison_titles()
references = json.loads((ROOT / 'data/mcq/exam-references.json').read_text(encoding='utf-8'))
collections = json.loads((ROOT / 'data/mcq/collections.json').read_text(encoding='utf-8'))
from build_exam_references import compute_exam_shares
exam_shares, exam_share_order, exam_yield_order = compute_exam_shares(manifest, references, collections)
manifest['examShares'] = exam_shares
manifest['examShareOrder'] = exam_share_order
manifest['examYieldOrder'] = exam_yield_order
paths = {'js/reader-input.js', 'js/chapter-content.js', 'js/reader-debug.js', 'js/reader-whats-new.js', 'css/reader-tools.css', 'data/changelog.json', 'index.html', 'manifest.json', 'js/marked.min.js', 'js/reader-markdown.js', 'js/mcq.js', 'js/mistake-cards.js', 'js/question-search.js', 'js/mcq-review.js', 'js/exam-simulation.js', 'js/reader-storage.js', 'js/reader-status.js', 'css/mcq.css', 'data/mcq/topics.json', 'data/mcq/collections.json', 'data/mcq/id-aliases.json', 'data/mcq/exam-references.json', 'data/mcq/hazzard8e-toc.json', 'js/exam-evidence.js', 'js/law-cards.js', 'css/law-cards.css', 'data/law-cards.json', 'js/memory-aids.js', 'css/memory-aids.css', 'data/memory-aids.json', 'js/drug-index.js', 'css/drug-index.css'}
paths.add('js/reader-debug-export.js')
paths.update({'data/book-table-rows.json','data/reading-material.json'})
paths.update(dimensions_paths)
if has_syllabus:
    paths.add(syllabus_path)
from generate_law_layout import generate as generate_law_layout
paths.add(generate_law_layout())
# Refresh search and the recall deck before deriving the flashcard index and text chunks.
from generate_search_index import generate as generate_search_index
generate_search_index()
paths.update({'css/reader-accessibility.css', 'css/reader-theme.css', 'css/reader-design.css', 'css/home-dashboard.css', 'css/reading-layout.css', 'js/reading-layout.js'})
paths.add('css/reader-fonts.css')
paths.add('css/reader-navigation.css')
paths.update(p.relative_to(ROOT).as_posix() for p in (ROOT/'fonts').iterdir() if p.is_file() and (p.suffix=='.woff2' or p.name.endswith('-OFL.txt')))
paths.update({'app.webmanifest','icons/hazzard-192.png','icons/hazzard-512.png'})
# The picture guide (tools/build_guide.py): a static page and its screenshots.
paths.update({'guide.html', 'js/standalone-display.js'})
paths.update(path.relative_to(ROOT).as_posix() for path in (ROOT / 'guide').glob('*.webp'))
from build_chapter_layout import build as build_chapter_layout
paths.update(build_chapter_layout(manifest))
# The full files remain inputs for the trusted rebuild and local tools.
# Publish the query groups only, including complete stem and option data.
paths.update(question_files.keys() - {'data/mcq/catalog.json', 'data/mcq/search-options.json'})
paths.add('js/question-data.js')
# Only the current chapter's stable highlight IDs are needed at startup.
registry = json.loads((ROOT / 'data/mark-unit-registry.json').read_text(encoding='utf-8'))
manifest['markUnitFiles'] = True
for chapter in manifest['chapters']:
    chapter_id = str(chapter['number'])
    if chapter_id not in registry:
        chapter.pop('markUnits', None)
        continue
    name = f'data/mark-units/{chapter_id}.json'
    path = ROOT / name
    path.parent.mkdir(exist_ok=True)
    text = json.dumps(registry[chapter_id], ensure_ascii=False, separators=(',', ':')) + '\n'
    if not path.is_file() or path.read_bytes() != text.encode('utf-8'): path.write_text(text, encoding='utf-8', newline='\n')
    chapter['markUnits'] = name
    paths.add(name)
paths.add('js/changed-questions.js')
paths.add('data/abbreviations.json')
paths.update({'js/flashcards.js', 'css/flashcards.css'})
paths.add('js/stats.js')
paths.add('js/study-home.js')
paths.add('data/teaching-targets.json')
paths.add('js/answer-passage-aliases.js')
paths.add('data/search-sections.json')
paths.add('data/redo-history.json')
if (ROOT / 'data/mistake-cards.json').exists():
    paths.add('data/mistake-cards.json')
paths.update({'js/reading-companion.js', 'css/reading-companion.css'})
paths.update({'js/reader-sections.js', 'css/reader-sections.css'})
# The bank is the source for question images. There are no per-chapter bank slices.
for question in json.loads((ROOT / 'data/mcq/all.json').read_bytes()):
    paths.update(question['images'])
self_graded_question = re.compile(
    r'^\*\*\d+\.\s+[\s\S]+?\*\*[ \t]*\n+[ \t]*<details><summary>[^<]*</summary>[\s\S]*?</details>',
    re.MULTILINE,
)
# Only show a Questions tab on a Harrison lesson with a study set.
assignments = question_files['data/mcq/reader-chapters.json']
question_chapters = {str(q.get('studyChapter', assignments.get(q['id'], [q.get('chapter')])[0]))
                     for q in question_files['data/mcq/catalog.json'] if not q.get('retired')}
study_refs = json.loads((ROOT/'data/mcq/exam-references.json').read_bytes())['study']
question_chapters.update(ch for ch,record in study_refs.items() if record['ids'])
pack_chapters = {}
for chapter in manifest['chapters']:
    path = 'chapters/' + chapter['file']
    paths.add(path)
    base_chapter = str(chapter['number'])
    if base_chapter != 'articles':
        base_chapter = base_chapter.removesuffix('s')
    pack_chapters[path] = base_chapter
    if base_chapter.isdigit():
        if base_chapter not in question_chapters:
            chapter['hasQuestions'] = False
        else:
            chapter.pop('hasQuestions', None)
    if re.fullmatch(r'H[0-9]+', base_chapter):
        if 'ima-harrison-22e-ch'+base_chapter[1:] in question_chapters:
            chapter['hasQuestions'] = True
        else:
            chapter.pop('hasQuestions', None)
    text = (ROOT / path).read_text(encoding='utf-8')
    if chapter['kind'] == 'study':
        count = (len(re.findall(r'<details\b[^>]*\bdata-check-key=', text))
                 if 'data-study-template="2"' in text else len(self_graded_question.findall(text)))
        if count:
            chapter['drillCount'] = count
        else:
            chapter.pop('drillCount', None)
    for image in re.findall(r'!\[[^\]]*\]\(([^)\s]+\.(?:png|jpe?g|gif|svg|webp))\)', text, re.I) + re.findall(r'<img\b[^>]*\bsrc="([^"?#]+\.(?:png|jpe?g|gif|svg|webp))"', text, re.I):
        image_path = 'chapters/' + image.rsplit('/', 1)[-1]
        paths.add(image_path)
        pack_chapters.setdefault(image_path, base_chapter)
manifest_path = ROOT / 'manifest.json'
manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
if manifest_text != manifest_path.read_text(encoding='utf-8'):
    manifest_path.write_text(manifest_text, encoding='utf-8', newline='\n')
# Build the runtime projections after the canonical chapter metadata is final.
from generate_startup_data import generate as generate_startup_data
generate_startup_data(ROOT, paths, typed_chapter_plates)
html = (ROOT / 'index.html').read_text(encoding='utf-8')
paths.update(re.findall(r'<script\b[^>]*\bsrc="(js/[^"?#]+\.js)"', html, re.I))
paths.update({'js/reader-app.js','js/reader-reading.js'})
paths.update(re.findall(r'<link\b[^>]*\bhref="(css/[^"?#]+\.css)"', html, re.I))
paths.update(re.findall(r'(?:src|data-src)="(chapters/[^"?#]+\.(?:png|jpe?g|gif|svg|webp))"', html, re.I))
# Check the generated bank in Chrome before publishing packs. Push and vet
# independently run the trusted checks on the exact release commit.
# The joined stylesheet replaces its sources on the site. The separate guide page links its own styles.
paths -= core_sources
paths.update(re.findall(r'<link\b[^>]*\bhref="(css/[^"?#]+\.css)"', (ROOT / 'guide.html').read_text(encoding='utf-8')))
# The tracked plate remains in the repository. Only the typed table reaches Pages and offline packs.
paths.difference_update('chapters/' + name for name in typed_chapter_plates)
from site_rules_check import check as check_site, check_rendered_headings
faults = check_site(ROOT, browser=False) or check_rendered_headings(ROOT)
if faults:
    raise ValueError(f'Site rules failed ({len(faults)}):\n' + '\n'.join(faults[:30]))
print('Site rules (source and rendered headings) PASS')
from offline_packs import build as build_offline_packs, remove_replaced, replace_generated
asset_list = ROOT / 'asset-list.json'
previous_packs = json.loads(asset_list.read_bytes()).get('packs', []) if asset_list.exists() else []
files, packs = build_offline_packs(ROOT, paths, pack_chapters)
index = {'version': version, 'firstChapter': manifest['examYieldOrder'][0], 'files': files, 'packs': packs}
replace_generated(asset_list, (json.dumps(index, separators=(',', ':')) + '\n').encode('utf-8'))
remove_replaced(ROOT, previous_packs, packs)
print(f'{version}: {len(files)} files, {len(packs)} packs, {sum(p["bytes"] for p in packs):,} transfer bytes')
