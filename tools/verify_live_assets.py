"""Fetch and verify every published reader asset against one trusted release."""
import argparse
from concurrent.futures import ThreadPoolExecutor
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


def verify(root, base_url):
    version, files = release_files(root)
    url = urlsplit(base_url)
    if url.scheme not in ('https', 'http') or not url.hostname or url.query or url.fragment:
        raise ValueError('expected the Pages site URL')
    prefix = url.path.rstrip('/') + '/'
    context = ssl.create_default_context()
    local = threading.local()

    def fetch(path):
        size, expected = files[path]
        for attempt in range(3):
            conn = getattr(local, 'conn', None)
            try:
                if conn is None:
                    if url.scheme == 'https':
                        conn = http.client.HTTPSConnection(url.hostname, url.port, timeout=20, context=context)
                    else:
                        conn = http.client.HTTPConnection(url.hostname, url.port, timeout=20)
                    local.conn = conn
                conn.request('GET', prefix + path, headers={'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'})
                response = conn.getresponse()
                if response.status != 200:
                    reason = f'HTTP {response.status}'
                else:
                    body = response.read(size + 1)
                    if len(body) != size:
                        reason = f'{len(body)} bytes received, expected {size}'
                    else:
                        actual = hashlib.sha256(body).hexdigest()
                        if actual == expected:
                            return None
                        reason = f'SHA-256 {actual}, expected {expected}'
            except (OSError, http.client.HTTPException) as exc:
                reason = str(exc)
            if conn is not None:
                conn.close()
                local.conn = None
            if attempt < 2:
                time.sleep(1 + attempt)
        return f'{path}: {reason}'

    # A successful HEAD request can accompany a zero-byte GET. Trust neither
    # Content-Length nor a downloaded manifest for the expected bytes.
    failures = []
    print(f'Checking {len(files)} GET bodies for {version}', flush=True)
    with ThreadPoolExecutor(max_workers=16) as pool:
        for error in pool.map(fetch, files):
            if error:
                if len(failures) < 12:
                    print(error, flush=True)
                failures.append(error)
    print(f'{version}: {len(files) - len(failures)}/{len(files)} exact lengths and SHA-256 matches')
    return not failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    try:
        ok = verify(args.root, args.url)
    except Exception as exc:
        print(f'Verification failed: {exc}', file=sys.stderr)
        ok = False
    print('VERDICT PASS' if ok else 'VERDICT FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
