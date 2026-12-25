"""Check the published reader against one trusted release.

Read whole, with exact length and SHA-256: sw.js, asset-list.json, every file and pack whose entry differs from the
list that was live before the deploy (--before), and a tenth of the rest in turn by version number, so each file is
read whole once in ten versions. Every other file is asked for its first byte: the answer must hold that byte and
name the right total size. Without a usable earlier list, or with --all, everything is read whole.

A file that comes back with HTTP 429 or 503, or whose connection drops, is not yet checked: it is retried
4 at a time with growing waits (honouring Retry-After) for up to --budget seconds. Only a size or SHA-256
mismatch, an empty or missing file or another HTTP error fails. Files still refused when the budget runs out end the
run UNFINISHED (exit 0), with the counts, so a Pages throttle does not mark a good deployment as failed."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
import hashlib
import http.client
import json
from pathlib import Path
import re
import ssl
import sys
import threading
import time
from urllib.parse import urlsplit

THROTTLED = {429, 503}


def entries(manifest):
    """{address: whole entry} of every file and pack a list names."""
    return {row['url'].removeprefix('./'): row for group in ('files', 'packs') for row in manifest[group]}


def release_files(root):
    worker = (root / 'sw.js').read_bytes()
    payload = (root / 'asset-list.json').read_bytes()
    manifest = json.loads(payload)
    version = manifest['version']
    if not re.fullmatch(r'v\d+', version) or f"CACHE_VERSION = '{version}'".encode() not in worker:
        raise ValueError('worker and asset list versions differ')
    files = {'sw.js': (len(worker), hashlib.sha256(worker).hexdigest()),
             'asset-list.json': (len(payload), hashlib.sha256(payload).hexdigest())}
    for group in ('files', 'packs'):
        if not manifest[group]:
            raise ValueError(f'empty {group} list')
        for row in manifest[group]:
            path = row['url'].removeprefix('./')
            size, digest = row['bytes'], row['sha256']
            if (path in files or not re.fullmatch(r'[\w./-]+', path, re.ASCII)
                    or any(part in ('', '.', '..') for part in path.split('/'))
                    or type(size) is not int or size < 1 or not re.fullmatch(r'[a-f0-9]{64}', digest)):
                raise ValueError(f'invalid {group} entry {path!r}')
            files[path] = size, digest
    return version, files


def read_whole(manifest, before):
    """(addresses to read whole, why). before: the bytes of the list that was live before this deploy, or None."""
    now = entries(manifest)
    everything = {'sw.js', 'asset-list.json', *now}
    version = int(manifest['version'][1:])
    if before is None:
        return everything, 'everything is read whole'
    try:
        earlier = json.loads(before)
        previous, then = int(re.fullmatch(r'v(\d+)', earlier['version'])[1]), entries(earlier)
    except (ValueError, TypeError, KeyError, AttributeError):
        return everything, 'the list of the version before cannot be read: everything is read whole'
    if previous >= version or not then:
        # The site already served this version when the list was taken, so it cannot show what this deploy changed.
        return everything, f'the list taken before the deploy is v{previous}, not an earlier version: everything is read whole'
    # A skipped version number still gets its turn.
    turns = {number % 10 for number in range(max(previous, version - 10) + 1, version + 1)}
    changed = {path for path, row in now.items() if then.get(path) != row}
    in_turn = {path for path in now if int(hashlib.sha256(path.encode()).hexdigest()[:8], 16) % 10 in turns} - changed
    return ({'sw.js', 'asset-list.json'} | changed | in_turn,
            f'{len(changed)} changed since v{previous}, {len(in_turn)} in turn')


def retry_after(value):
    """Seconds asked for by a Retry-After header (seconds or an HTTP date), or 0."""
    if not value:
        return 0
    value = value.strip()
    if value.isdigit():
        return int(value)
    try:
        return max(0, parsedate_to_datetime(value).timestamp() - time.time())
    except (TypeError, ValueError):
        return 0


def judge(path, size, digest, whole, status, content_range, body):
    """None when the answer proves the file, otherwise what is wrong with it."""
    if not whole and status == 206:
        # A HEAD answer has hidden an empty file before. Only a byte that arrived counts, beside the size of the whole file.
        if len(body) == 1 and content_range == f'bytes 0-0/{size}':
            return None
        return f'{path}: asked for the first byte, got {len(body)} bytes of {content_range!r}, expected a file of {size}'
    if not whole and status == 416:
        return f'{path}: the published file is empty, expected {size} bytes'
    if status != 200:
        return f'{path}: HTTP {status}'
    if len(body) != size:
        return f'{path}: {len(body)} bytes received, expected {size}'
    actual = hashlib.sha256(body).hexdigest()
    return None if actual == digest else f'{path}: SHA-256 {actual}, expected {digest}'


def verify(root, base_url, budget=600, before=None):
    """Return (version, files read whole, all files, checked, failures, unchecked, bytes received)."""
    version, files = release_files(root)
    whole, why = read_whole(json.loads((root / 'asset-list.json').read_bytes()), before)
    url = urlsplit(base_url)
    if url.scheme not in ('https', 'http') or not url.hostname or url.query or url.fragment:
        raise ValueError('expected the Pages site URL')
    prefix = url.path.rstrip('/') + '/'
    context = ssl.create_default_context()
    local = threading.local()
    deadline = time.monotonic() + budget
    rounds = 0

    def fetch(path):
        """('ok'|'fail'|'later', message, seconds the server asked to wait, bytes received)."""
        size, expected = files[path]
        if rounds > 1 and time.monotonic() > deadline:
            return 'later', f'{path}: not reached before the time limit', 0, 0
        conn = getattr(local, 'conn', None)
        wait = 0
        try:
            if conn is None:
                if url.scheme == 'https':
                    conn = http.client.HTTPSConnection(url.hostname, url.port, timeout=20, context=context)
                else:
                    conn = http.client.HTTPConnection(url.hostname, url.port, timeout=20)
                local.conn = conn
            headers = {'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'}
            if path not in whole:
                headers['Range'] = 'bytes=0-0'
            conn.request('GET', prefix + path, headers=headers)
            response = conn.getresponse()
            if response.status in THROTTLED:
                wait = retry_after(response.getheader('Retry-After'))
                response.read()
                return 'later', f'{path}: HTTP {response.status}', wait, 0
            # A server that ignores the range sends the whole file with status 200: it is then judged as a whole file.
            body = response.read(size + 1)
            if response.read(1):  # unread bytes remain on the connection
                conn.close()
                local.conn = None
            fault = judge(path, size, expected, path in whole, response.status, response.getheader('Content-Range'), body)
            return 'fail' if fault else 'ok', fault, 0, len(body)
        except (OSError, http.client.HTTPException) as exc:
            if conn is not None:
                conn.close()
                local.conn = None
            return 'later', f'{path}: {exc}', 0, 0

    # Trust neither Content-Length nor a downloaded manifest for the expected bytes.
    failures, pending, checked, received = [], list(files), 0, 0
    megabytes = sum(files[path][0] for path in whole) / 1e6
    print(f'Checking {len(files)} files for {version}: {len(whole)} whole ({megabytes:.0f} MB; {why}), '
          f'{len(files) - len(whole)} by their first byte', flush=True)
    workers, pause = 16, 0
    while pending:
        rounds += 1
        later, asked = [], 0
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for path, (state, message, wait, size) in zip(pending, pool.map(fetch, pending)):
                received += size
                if state == 'ok':
                    checked += 1
                elif state == 'fail':
                    if len(failures) < 12:
                        print(message, flush=True)
                    failures.append(message)
                else:
                    later.append(path)
                    asked = max(asked, wait)
        pending = later
        if not pending:
            break
        # Growing waits between retry rounds: 5, 10, 20, 40, then 60 s, or longer when the server asks.
        pause = min(60, max(5, pause * 2))
        wait = max(pause, asked)
        left = deadline - time.monotonic()
        if left <= wait:
            break
        print(f'round {rounds}: {len(pending)} not yet checked (throttled); retrying 4 at a time in {wait:.0f} s', flush=True)
        time.sleep(wait)
        workers = 4
    return version, len(whole), len(files), checked, failures, pending, received


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('url')
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--budget', type=int, default=600, help='seconds to keep retrying throttled files')
    parser.add_argument('--before', type=Path, help='the asset-list.json that was live before this deploy')
    parser.add_argument('--all', action='store_true', help='read every file whole')
    args = parser.parse_args()
    try:
        before = None if args.all or not args.before or not args.before.is_file() else args.before.read_bytes()
        version, whole, total, checked, failures, pending, received = verify(args.root, args.url, args.budget, before)
    except Exception as exc:
        print(f'Verification failed: {exc}', file=sys.stderr)
        print('VERDICT FAIL')
        return 1
    assert checked + len(failures) + len(pending) == total
    if whole == total:
        print(f'{version}: {checked}/{total} exact lengths and SHA-256 matches')
    else:
        print(f'{version}: {checked}/{total} files right, {whole} read whole and {total - whole} by first byte and size')
    print(f'Received {received / 1e6:.1f} MB')
    if failures:
        print(f'{version}: {len(failures)} mismatched or missing')
        print('VERDICT FAIL')
        return 1
    if pending:
        print(f'{version}: checked {checked}, mismatched 0, not yet checked {len(pending)} (still throttled)')
        print('VERDICT UNFINISHED')
        return 0
    print('VERDICT PASS')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
