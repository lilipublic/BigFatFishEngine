"""Resumable multi-connection downloader for hf-mirror (follows redirect to Xet CDN).

Usage: python _hfd.py REPO FILENAME OUTPATH TOTAL_BYTES [WORKERS]
The signed CDN URL is fetched fresh on each chunk failure / 403.
"""
import concurrent.futures
import io
import json
import os
import sys
import threading
import time
import urllib.request

REPO = sys.argv[1]
NAME = sys.argv[2]
OUT = sys.argv[3]
TOTAL = int(sys.argv[4])
WORKERS = int(sys.argv[5]) if len(sys.argv) > 5 else 8
CHUNK = 32 * 1024 * 1024
HF = 'https://hf-mirror.com'

_lock = threading.Lock()
_url = {'v': None, 't': 0.0}


def sign(force=False):
    with _lock:
        if not force and _url['v'] and time.time() - _url['t'] < 600:
            return _url['v']
        req = urllib.request.Request(
            f'{HF}/{REPO}/resolve/main/{NAME}',
            method='HEAD', headers={'User-Agent': 'curl/8'})
        with urllib.request.urlopen(req, timeout=60) as r:
            loc = r.headers.get('Location') or r.geturl()
        _url['v'] = loc
        _url['t'] = time.time()
        return loc


def fetch_chunk(idx):
    start = idx * CHUNK
    end = min(TOTAL - 1, start + CHUNK - 1)
    want = end - start + 1
    for attempt in range(20):
        try:
            url = sign(attempt > 0)
            req = urllib.request.Request(url, headers={'Range': f'bytes={start}-{end}', 'User-Agent': 'curl/8'})
            with urllib.request.urlopen(req, timeout=120) as r:
                if r.status not in (200, 206):
                    raise RuntimeError(f'status {r.status}')
                buf = bytearray()
                while len(buf) < want:
                    b = r.read(1024 * 256)
                    if not b:
                        break
                    buf += b
            if len(buf) != want:
                raise RuntimeError(f'short {len(buf)}/{want}')
            with open(OUT, 'r+b') as f:
                f.seek(start)
                f.write(buf)
            return idx, len(buf)
        except Exception as e:
            if attempt in (2, 6, 12):
                sign(True)
            time.sleep(min(20, 2 + attempt * 2))
    raise RuntimeError(f'chunk {idx} failed')


def main():
    have = os.path.getsize(OUT) if os.path.exists(OUT) else 0
    if have > TOTAL:
        raise SystemExit('file larger than total')
    # grow the file to full size (sparse okay)
    with open(OUT, 'ab') as f:
        if have < TOTAL:
            f.truncate(TOTAL)
    prog_path = OUT + '.chunks.json'
    done = set()
    fresh = not os.path.exists(prog_path)
    if not fresh:
        try:
            done = set(json.load(open(prog_path)))
        except Exception:
            fresh = True
    n = (TOTAL + CHUNK - 1) // CHUNK
    # only trust the initial partial file size when no chunk tracker exists:
    # the file is pre-truncated to full size, so its length means nothing afterwards.
    if fresh:
        for i in range(n):
            if (i + 1) * CHUNK <= have:
                done.add(i)
    todo = [i for i in range(n) if i not in done]
    print(f'{NAME}: total={TOTAL} have={have} chunks={n} todo={len(todo)} workers={WORKERS}', flush=True)
    t0 = time.time()
    got_bytes = 0
    last = time.time()
    with concurrent.futures.ThreadPoolExecutor(WORKERS) as ex:
        futs = {ex.submit(fetch_chunk, i): i for i in todo}
        for f in concurrent.futures.as_completed(futs):
            i, b = f.result()
            done.add(i)
            got_bytes += b
            if time.time() - last > 10:
                last = time.time()
                el = time.time() - t0
                rate = got_bytes / max(el, 1e-6) / 1048576
                remaining = (TOTAL - have - got_bytes) / 1048576
                print(f'  {len(done)}/{n} chunks, {rate:.2f} MB/s, ~{remaining / max(rate, 0.01) / 60:.0f} min left', flush=True)
            json.dump(sorted(done), open(prog_path, 'w'))
    # verify
    if len(done) < n:
        raise SystemExit('incomplete')
    if os.path.getsize(OUT) != TOTAL:
        raise SystemExit(f'size mismatch {os.path.getsize(OUT)} != {TOTAL}')
    print(f'{NAME}: DONE {TOTAL} bytes in {time.time() - t0:.0f}s', flush=True)


main()
