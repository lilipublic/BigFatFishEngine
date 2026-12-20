"""Resumable multi-connection downloader for ModelScope (domestic CDN).

Usage: python ms_download.py <owner/repo> <filepath-in-repo> <outpath> <total_bytes> [workers]

ModelScope's file API returns a 302 to its CDN; urllib follows it and keeps
the Range header. The tracker is authoritative (the file is pre-truncated, so
its length must never be used to decide what is done).
"""
import concurrent.futures
import json
import os
import sys
import threading
import time
import urllib.parse
import urllib.request

REPO = sys.argv[1]
NAME = sys.argv[2]
OUT = sys.argv[3]
TOTAL = int(sys.argv[4])
WORKERS = int(sys.argv[5]) if len(sys.argv) > 5 else 8
CHUNK = 32 * 1024 * 1024
MS = 'https://modelscope.cn/api/v1/models'


def signed_url():
    q = urllib.parse.quote(NAME, safe='')
    u = f'{MS}/{REPO}/repo?Revision=master&FilePath={q}'
    req = urllib.request.Request(u, headers={'User-Agent': 'curl/8'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.geturl()


def fetch_chunk(idx):
    start = idx * CHUNK
    end = min(TOTAL - 1, start + CHUNK - 1)
    want = end - start + 1
    last_err = None
    for attempt in range(20):
        try:
            url = signed_url()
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
            last_err = e
            time.sleep(min(20, 2 + attempt * 2))
    raise RuntimeError(f'chunk {idx} failed: {last_err}')


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    prog_path = OUT + '.chunks.json'
    n = (TOTAL + CHUNK - 1) // CHUNK
    done = set()
    if os.path.exists(prog_path):
        try:
            done = set(json.load(open(prog_path, encoding='utf-8')))
        except Exception:
            done = set()
    if not os.path.exists(OUT) or os.path.getsize(OUT) != TOTAL:
        with open(OUT, 'wb') as f:
            f.truncate(TOTAL)
        done = set()
    todo = [i for i in range(n) if i not in done]
    print(f'{NAME}: total={TOTAL} chunks={n} todo={len(todo)} workers={WORKERS}', flush=True)
    t0 = time.time()
    got = 0
    last = time.time()
    with concurrent.futures.ThreadPoolExecutor(WORKERS) as ex:
        futs = {ex.submit(fetch_chunk, i): i for i in todo}
        for f in concurrent.futures.as_completed(futs):
            i, b = f.result()
            done.add(i)
            got += b
            with open(prog_path, 'w', encoding='utf-8') as tf:
                json.dump(sorted(done), tf)
            if time.time() - last > 10:
                last = time.time()
                el = max(time.time() - t0, 1e-6)
                rate = got / el / 1048576
                remain = (TOTAL - len(done) * CHUNK) / 1048576
                print(f'  {len(done)}/{n} chunks, {rate:.2f} MB/s, ~{remain / max(rate, 0.01) / 60:.0f} min left', flush=True)
    if len(done) < n:
        raise SystemExit('incomplete')
    print(f'{NAME}: DONE {TOTAL} bytes in {time.time() - t0:.0f}s', flush=True)


main()
