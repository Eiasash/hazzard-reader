"""Fetch and verify every published reader asset against one trusted release.

A file that comes back with HTTP 429 or 503, or whose connection drops, is not yet checked: it is retried
4 at a time with growing waits (honouring Retry-After) for up to --budget seconds. Only a size or SHA-256
mismatch, a missing file or another HTTP error fails. Files still refused when the budget runs out end the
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


def verify(root, base_url, budget=600):
    """Return (version, total, checked, failures, unchecked)."""
    version, files = release_files(root)
    url = urlsplit(base_url)
    if url.scheme not in ('https', 'http') or not url.hostname or url.query or url.fragment:
        raise ValueError('expected the Pages site URL')
    prefix = url.path.rstrip('/') + '/'
    context = ssl.create_default_context()
    local = threading.local()
    deadline = time.monotonic() + budget
    rounds = 0

    def fetch(path):
        """('ok'|'fail'|'later', message, seconds the server asked to wait)."""
        size, expected = files[path]
        if rounds > 1 and time.monotonic() > deadline:
            return 'later', f'{path}: not reached before the time limit', 0
        conn = getattr(local, 'conn', None)
        wait = 0
        try:
            if conn is None:
                if url.scheme == 'https':
                    conn = http.client.HTTPSConnection(url.hostname, url.port, timeout=20, context=context)
                else:
                    conn = http.client.HTTPConnection(url.hostname, url.port, timeout=20)
                local.conn = conn
            conn.request('GET', prefix + path, headers={'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'})
            response = conn.getresponse()
            if response.status in THROTTLED:
                wait = retry_after(response.getheader('Retry-After'))
                response.read()
                return 'later', f'{path}: HTTP {response.status}', wait
            if response.status != 200:
                response.read()
                return 'fail', f'{path}: HTTP {response.status}', 0
            body = response.read(size + 1)
            if len(body) != size:
                outcome = 'fail', f'{path}: {len(body)} bytes received, expected {size}', 0
            else:
                actual = hashlib.sha256(body).hexdigest()
                outcome = ('ok', '', 0) if actual == expected else ('fail', f'{path}: SHA-256 {actual}, expected {expected}', 0)
            if len(body) > size:  # unread bytes remain on the connection
                conn.close()
                local.conn = None
            return outcome
        except (OSError, http.client.HTTPException) as exc:
            if conn is not None:
                conn.close()
                local.conn = None
            return 'later', f'{path}: {exc}', 0

    # A successful HEAD request can accompany a zero-byte GET. Trust neither
    # Content-Length nor a downloaded manifest for the expected bytes.
    failures, pending, checked = [], list(files), 0
    print(f'Checking {len(files)} GET bodies for {version}', flush=True)
    workers, pause = 16, 0
    while pending:
        rounds += 1
        later, asked = [], 0
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for path, (state, message, wait) in zip(pending, pool.map(fetch, pending)):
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
    return version, len(files), checked, failures, pending


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--budget', type=int, default=600, help='seconds to keep retrying throttled files')
    args = parser.parse_args()
    try:
        version, total, checked, failures, pending = verify(args.root, args.url, args.budget)
    except Exception as exc:
        print(f'Verification failed: {exc}', file=sys.stderr)
        print('VERDICT FAIL')
        return 1
    assert checked + len(failures) + len(pending) == total
    print(f'{version}: {checked}/{total} exact lengths and SHA-256 matches')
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
