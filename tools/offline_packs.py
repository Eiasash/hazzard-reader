"""Build the transport packs and their index from the reader's canonical offline paths.

The PC that makes a release builds them. offline-packs/ is not in the repository: ext_write.py sends the packs to a
GitHub release before it pushes the branch, and the Pages run reads them from there (read_pack)."""
from collections import defaultdict
import gzip
import hashlib
import http.client
import io
import json
import os
import struct
import tempfile
import time
import urllib.request
from pathlib import Path
import re

from served_source import served_bytes

SHELL_DATA = {'abbreviations', 'changelog', 'home-first', 'home-question-summary', 'reader-manifest',
              'reader-question-index', 'reader-wordings', 'reader-archive', 'drug-lookup',
              'flashcard-due-index', 'cram-key-numbers', 'id-aliases', 'topics', 'collections'}


def group_for(path, chapters):
    p = Path(path)
    chapter = chapters.get(path)
    # The question bank generates both the reference and stem indexes.
    # Keep them in the references pack so a question edit can reuse the books.
    if path.startswith(('data/mark-units/', 'data/chapter-layout/', 'data/memory-aids/')):
        chapter = p.stem if p.stem == 'articles' else p.stem.removesuffix('s')
    if chapter and chapter.isdigit():
        start = (int(chapter) - 1) // 4 * 4 + 1
        return f'chapters-{start:03d}-{start+3:03d}', chapter
    if chapter in {'law', 'articles'} or p.stem in {'law-cards', 'law-card-layout'}:
        return 'law-articles', 'law'
    if path.startswith(('js/', 'css/', 'icons/', 'fonts/')) or '/' not in path or p.stem in SHELL_DATA:
        return 'shell', None
    if path.startswith('data/mcq/chunks/'):
        return f'questions-chunks-{int(p.stem, 16)//64}', None
    if path.startswith('data/mcq/images/'):
        # Stable partition even when images are added or removed.
        bucket = hashlib.sha256(p.name.encode()).digest()[0] // 64
        return f'questions-images-{bucket}', None
    if path.startswith(('data/mcq/', 'data/flashcard-text/')) or p.stem == 'redo-history':
        return 'questions-index', None
    if path.startswith('data/drug-details/'):
        return 'drugs', None
    if path.startswith('chapters/'):
        return 'chapter-art', None  # Art linked directly from the shell.
    return ('search' if path.startswith('data/search/') else 'references'), None


def replace_generated(path, payload):
    if path.is_file() and path.read_bytes() == payload:
        return
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
            temp = Path(file.name)
            file.write(payload)
        temp.replace(path)
    finally:
        if temp:
            temp.unlink(missing_ok=True)


def build(root, paths, chapters):
    groups = defaultdict(list)
    members = defaultdict(set)
    for path in sorted(paths):
        group, chapter = group_for(path, chapters)
        groups[group].append(path)
        if chapter:
            members[group].add(chapter)
    directory = root / 'offline-packs'
    directory.mkdir(exist_ok=True)
    files, packs = [], []
    for group, entries in sorted(groups.items()):
        raw = bytearray()
        index = []
        for path in entries:
            data = served_bytes(path, (root / path).read_bytes())
            url = './' + path
            digest = hashlib.sha256(data).hexdigest()
            files.append({'url': url, 'sha256': digest, 'bytes': len(data), 'pack': group})
            index.append([url, len(raw), len(data), digest])
            raw.extend(data)
        # The hash covers the index as well as the contents. Offsets start at the first payload byte.
        header = json.dumps(index, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        archive = struct.pack('<I', len(header)) + header + raw
        compressed = io.BytesIO()
        with gzip.GzipFile(filename='', mode='wb', fileobj=compressed, compresslevel=6, mtime=0) as out:
            out.write(archive)
        payload = compressed.getvalue()
        encoding = 'gzip'
        if len(payload) >= len(archive)*0.98:
            encoding, payload = 'identity', archive
        sha = hashlib.sha256(payload).hexdigest()
        dest = directory / f'{group}.{sha}.bin'
        replace_generated(dest, payload)
        packs.append({'id': group, 'url': './offline-packs/'+dest.name, 'sha256': sha,
                      'bytes': len(payload), 'encoding': encoding, 'chapters': ['law', 'articles'] if group == 'law-articles' else sorted(members[group])})
    return sorted(files, key=lambda f: f['url']), packs


def remove_replaced(root, previous_packs, packs):
    # The new manifest is already committed to disk before old generated names are removed.
    directory = root / 'offline-packs'
    current = {p['url'] for p in packs}
    for old in previous_packs:
        name = old['url']
        if name not in current and re.fullmatch(r'\./offline-packs/[\w-]+\.[0-9a-f]{64}\.bin', name):
            (directory / Path(name).name).unlink(missing_ok=True)
    # A merge can bring in another branch's packs that were never in the previous list: drop every generated name not in this one.
    for stale in directory.glob('*.bin'):
        if './offline-packs/' + stale.name not in current and re.fullmatch(r'[\w-]+\.[0-9a-f]{64}\.bin', stale.name):
            stale.unlink()


def release_tag(version):
    """The GitHub release that holds a version's packs, one for every ten versions: packs-v1000 holds v1000 to v1009.
    A version lists about 40 packs and changes 10 to 30 of them, far below the 1,000 files GitHub allows in a release."""
    return f'packs-v{int(version[1:]) // 10 * 10}'


def read_pack(root, pack, version):
    """A listed pack for the Pages run: the checkout's own file when the commit holds it, otherwise from the GitHub release.
    The caller checks size and SHA-256. A pack that cannot be had raises, and the version that is live stays live."""
    name = pack['url'].rsplit('/', 1)[-1]
    held = root / 'offline-packs' / name
    if held.is_file():
        return held.read_bytes()
    address = '/'.join((os.environ['GITHUB_SERVER_URL'], os.environ['GITHUB_REPOSITORY'],
                        'releases/download', release_tag(version), name))
    for wait in (2, 5, 15, None):
        try:
            with urllib.request.urlopen(address, timeout=60) as response:
                return response.read()
        except (OSError, http.client.HTTPException) as error:
            if wait is None:
                raise RuntimeError(f'Missing pack: {name} is not in the GitHub release {release_tag(version)} ({error})') from error
        time.sleep(wait)


def verify_pack_entries(pack, wire, entries):
    """Verify the original URLs covered by a baseline pack in the release checker."""
    raw = gzip.decompress(wire) if pack['encoding'] == 'gzip' else wire
    header_size, = struct.unpack_from('<I', raw)
    start = 4 + header_size
    index = json.loads(raw[4:start])
    offset = 0
    if len(index) != len(entries):
        raise ValueError('Wrong offline pack entry count')
    for record, file in zip(index, entries):
        length = file['bytes']
        if record != [file['url'], offset, length, file['sha256']]:
            raise ValueError('Offline pack index mismatch: ' + file['url'])
        if hashlib.sha256(memoryview(raw)[start+offset:start+offset+length]).hexdigest() != file['sha256']:
            raise ValueError('Offline entry hash mismatch: ' + file['url'])
        offset += length
    if start + offset != len(raw):
        raise ValueError('Wrong offline pack length')
    return {f['url'].removeprefix('./') for f in entries}
