"""Durable minute sampling, closed 20-minute summaries and bounded replay.

The database is local only. Never synthesize successful samples for absent
minutes, and never rewrite a window after it has closed. No credentials here.
"""
import json
import os
from pathlib import Path
import sqlite3

WIDTH = 1200
RETENTION = 31 * 86400
MAX_WINDOWS = 16


def record(path, start, ts, connections, snapshot):
    """Persist this actual minute once and return closed windows plus upload due.

    `start` is a deployment-controlled future UTC window boundary. Samples
    before it belong to the legacy protocol and must never be counted here.
    All storage updates, including marking a boundary attempted, are atomic.
    """
    if type(start) is not int or start % WIDTH or type(ts) is not int or ts < start:
        raise ValueError('Invalid aggregation boundary')
    path = Path(path)
    if path.is_symlink() or (path.exists() and path.stat().st_nlink != 1):
        raise ValueError('Unsafe aggregate cache')
    if not path.exists():
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        os.close(fd)
    db = sqlite3.connect(path, timeout=5)
    try:
        with db:
            db.executescript('''CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS minutes(minute INTEGER PRIMARY KEY,payload TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS windows(start INTEGER PRIMARY KEY,payload TEXT NOT NULL);
                ''')
            db.execute('INSERT OR IGNORE INTO meta VALUES(?,?)', ('start', start))
            if db.execute("SELECT v FROM meta WHERE k='start'").fetchone()[0] != start:
                raise ValueError('Aggregation start cannot change for an existing cache')
            previous = db.execute("SELECT v FROM meta WHERE k='latest'").fetchone()
            if previous and ts < previous[0]:
                raise ValueError('Clock moved backwards')
            minute = ts // 60
            db.execute('INSERT OR IGNORE INTO minutes VALUES(?,?)', (minute, json.dumps({'connections':connections,'last':snapshot}, separators=(',',':'))))
            boundary = ts // WIDTH * WIDTH
            # Entirely absent windows are explicitly all-missing with last=null.
            rows = db.execute('SELECT minute,payload FROM minutes WHERE minute<? ORDER BY minute', (boundary//60,)).fetchall()
            grouped = {}
            for m, payload in rows:
                grouped.setdefault(m//20*WIDTH, []).append(json.loads(payload))
            closed = db.execute("SELECT v FROM meta WHERE k='closed'").fetchone()
            first = max(start, (ts-RETENTION+WIDTH-1)//WIDTH*WIDTH, closed[0]+WIDTH if closed else start)
            for window in range(first, boundary, WIDTH):
                samples = grouped.get(window, [])
                observed = [sample['connections'] for sample in samples if sample['connections'] is not None]
                devices = [item['device_peak'] for item in observed if item.get('device_peak') is not None]
                out = {'start':window, 'last':samples[-1].get('last') if samples else None,
                       'connections':{'samples':len(observed),'peak':max((item['peak'] for item in observed),default=0),
                                      'device_peak':max(devices) if devices else None}}
                db.execute('INSERT OR IGNORE INTO windows VALUES(?,?)', (window,json.dumps(out,separators=(',',':'))))
            if boundary > start:
                db.execute("INSERT INTO meta VALUES('closed',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (boundary-WIDTH,))
            db.execute('DELETE FROM minutes WHERE minute<?', (boundary//60,))
            db.execute('DELETE FROM windows WHERE start<?', (ts-RETENTION,))
            attempted = db.execute("SELECT v FROM meta WHERE k='attempted'").fetchone()
            due = boundary > start and (attempted is None or boundary > attempted[0])
            if due:
                db.execute("INSERT INTO meta VALUES('attempted',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (boundary,))
            db.execute("INSERT INTO meta VALUES('latest',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (ts,))
            windows = [json.loads(row[0]) for row in db.execute('SELECT payload FROM windows ORDER BY start')]
        return {'windows':windows,'upload_due':due}
    finally:
        db.close()


def pending(windows, last_window):
    if last_window is not None and (type(last_window) is not int or last_window % WIDTH):
        raise ValueError('Invalid server acknowledgement')
    result=[]
    size=0
    for window in windows:
        if last_window is not None and window['start'] <= last_window: continue
        length=len(json.dumps(window,separators=(',',':')).encode())
        if length>480000: raise ValueError('Aggregate window exceeds request limit')
        if len(result)>=MAX_WINDOWS or size+length>480000: break
        result.append(window);size+=length
    return result
