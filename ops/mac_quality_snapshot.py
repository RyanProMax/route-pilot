"""Route Pilot Mac sampler; optionally publish only the aggregate quality history."""
import argparse, json, sqlite3, statistics, subprocess, time, tempfile
from pathlib import Path

PROXY = 'http://127.0.0.1:7897'
BASE = 'https://speed.cloudflare.com'
TRACE = BASE + '/cdn-cgi/trace'
YOUTUBE = 'https://www.youtube.com/robots.txt'
SIZE = 4_000_000

def open_db(path):
    db = sqlite3.connect(path, timeout=5)
    db.execute('CREATE TABLE IF NOT EXISTS samples (slot INTEGER PRIMARY KEY, verified INTEGER NOT NULL, speed REAL, https_ok INTEGER, youtube_ttfb REAL, speed_attempted INTEGER NOT NULL DEFAULT 0)')
    columns = {x[1] for x in db.execute('PRAGMA table_info(samples)')}
    if 'https_ok' not in columns: db.execute('ALTER TABLE samples ADD COLUMN https_ok INTEGER')
    if 'youtube_ttfb' not in columns: db.execute('ALTER TABLE samples ADD COLUMN youtube_ttfb REAL')
    if 'speed_attempted' not in columns: db.execute('ALTER TABLE samples ADD COLUMN speed_attempted INTEGER NOT NULL DEFAULT 0')
    for deprecated in ('latency','ok','yt'):
        if deprecated in columns: db.execute('ALTER TABLE samples DROP COLUMN '+deprecated)
    return db

def fetch(url, cap, keep=False):
    with tempfile.NamedTemporaryFile() as body:
        try:
            r = subprocess.run(['/usr/bin/curl','-q','-fsS','--noproxy','','--proxy',PROXY,'--proto','=https','--connect-timeout','4','--max-time','10',
                '--max-filesize',str(cap),'-o',body.name if keep else '/dev/null','-w','%{time_starttransfer} %{time_total} %{size_download} %{http_code}',url],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=12)
        except (subprocess.TimeoutExpired, OSError):
            return None
        if r.returncode: return None
        first,total,received,code=map(float,r.stdout.split())
        if not 200 <= code < 300 or not 0 <= received <= cap or total <= 0: return None
        body.seek(0)
        return first,total,int(received),body.read(cap).decode('utf-8',errors='replace') if keep else ''

def collect(path, probe_config):
    now = int(time.time()); slot = now // 300 * 300; hour = now // 3600 * 3600
    cfg = json.loads(probe_config.read_text())
    with open_db(path) as db:
        if db.execute('SELECT 1 FROM samples WHERE slot=?',(slot,)).fetchone(): return
        prior_speed = db.execute('SELECT 1 FROM samples WHERE slot>=? AND speed IS NOT NULL LIMIT 1',(hour,)).fetchone()
        trace=fetch(TRACE,4096,True)
        ip=next((l[3:] for l in trace[3].splitlines() if l.startswith('ip=')),'') if trace else ''
        verified=bool(ip and ip in (cfg.get('ipv4'),cfg.get('ipv6')))
        speed=latency=ok=None
        attempted=False
        # Count an attempted outage even if trace could not verify the exit.
        # A mismatched/unknown route with a success is not Tokyo evidence.
        if verified or not trace:
            cf=[x for _ in range(2) if (x:=fetch(BASE+'/__down?bytes=0',4096))]
            if verified or not cf: ok=len(cf)
        if verified:
            yt=[x for _ in range(2) if (x:=fetch(YOUTUBE,65536)) and x[2]>0]
            latency=round(statistics.median(x[0]*1000 for x in yt),1) if yt else None
            # Re-attempt absent hourly speed only in the first two slots of an hour.
            if not prior_speed and (slot-hour < 600 or not db.execute('SELECT 1 FROM samples WHERE verified=1 LIMIT 1').fetchone()):
                attempted=True
                result=fetch(BASE+'/__down?bytes='+str(SIZE),SIZE)
                if result and result[2]==SIZE: speed=round(SIZE*8/result[1]/1_000_000,2)
        db.execute('INSERT OR IGNORE INTO samples (slot,verified,speed,youtube_ttfb,https_ok,speed_attempted) VALUES(?,?,?,?,?,?)',(slot,int(verified),speed,latency,ok,int(attempted)))
        db.execute('DELETE FROM samples WHERE slot<?',(now-32*86400,))
    print(json.dumps({'slot':slot,'route_verified':verified,'speed':speed,'youtube_ttfb_ms':latency,'successes':ok,'attempts':2 if ok is not None else 0}))

def metric(kind, rows):
    speeds=[row[2] for row in rows if row[2] is not None]
    lats=[row[3] for row in rows if row[3] is not None]
    good=[row[4] for row in rows if row[4] is not None]
    if kind=='speed' and speeds: return 'ok',f'{statistics.median(speeds):.1f} Mbps'
    if kind=='delay' and lats:
        v=statistics.median(lats)
        return ('ok' if v<1000 else 'degraded'),f'{v:.0f} ms'
    if kind=='stability' and good:
        v=sum(good)/(2*len(good))
        return ('ok' if v==1 else 'degraded' if v else 'down'),f'{v*100:.1f}%（{sum(good)}/{2*len(good)}）'
    return ('unknown','出口未核验') if rows and not any(row[1] for row in rows) else ('unknown',None)

def extend(bundle, db_path):
    if not db_path.is_file(): return bundle
    with sqlite3.connect(f'file:{db_path}?mode=ro', uri=True, timeout=3) as db:
        for totals in bundle['windows'].values():
            start,width,at=totals['start'],totals['width'],totals['at']
            columns={r[1] for r in db.execute('PRAGMA table_info(samples)')}
            attempted='speed_attempted' if 'speed_attempted' in columns else '0'
            rows=db.execute('SELECT slot,verified,speed,youtube_ttfb,https_ok,'+attempted+' FROM samples WHERE slot>=? AND slot<=? ORDER BY slot',(start,at)).fetchall()
            prior=db.execute('SELECT slot,speed FROM samples WHERE slot<? AND slot>=? AND (speed IS NOT NULL OR '+attempted+'=1) ORDER BY slot DESC LIMIT 1',(start,start-3900)).fetchone()
            bins=[[] for _ in range(72)]
            for row in rows:
                index=(row[0]-start)//width
                if 0<=index<72: bins[index].append(row)
            for kind in ('speed','delay','stability'):
                values=[metric(kind,b) for b in bins]
                actual=values.copy()
                if kind=='speed' and width<3600:
                    previous=prior if prior and prior[1] is not None else None
                    for i, entries in enumerate(bins):
                        tested=[row for row in entries if row[2] is not None or row[5]]
                        if tested:
                            last=tested[-1]
                            previous=(last[0],last[2]) if last[2] is not None else None
                        elif previous and any(row[1] for row in entries) and entries[-1][0]-previous[0]<=3900:
                            values[i]=('ok',f'{previous[1]:.1f} Mbps|{previous[0]}')
                latest=next(((i,status,value) for i,(status,value) in reversed(list(enumerate(actual))) if value is not None and (kind!='speed' or 'Mbps' in value)),None)
                totals['checks'].append({'id':'quality-'+kind,
                    'status': latest[1] if latest else 'unknown',
                    'at': next(row[0] for row in reversed(bins[latest[0]]) if kind!='speed' or row[2] is not None) if latest else None,
                    'latency':None,'rate':None,'value':latest[2] if latest else None,
                    'history':[x[0] for x in values],'values':[x[1] for x in values]})
    return bundle

def publish(path, config):
    now = int(time.time())
    widths = {'24h':1200,'7d':8400,'30d':36000}
    windows={k:dict(start=(now//w-71)*w,width=w,at=now,checks=[]) for k,w in widths.items()}
    history=extend(dict(windows=windows),path)
    if any(len(window['checks']) != 3 for window in windows.values()):
        raise ValueError('No quality samples to publish')
    settings=json.loads(config.read_text())
    endpoint=settings['endpoint']
    if endpoint != 'https://vps.trendbeak.com/quality/tokyo.json':
        raise ValueError('Unexpected publishing destination')
    token=settings['token']
    if len(token)!=64 or any(c not in '0123456789abcdef' for c in token):
        raise ValueError('Invalid publishing credential')
    payload=json.dumps(dict(at=now,**history),ensure_ascii=False,separators=(',',':'))
    with tempfile.NamedTemporaryFile() as body:
        body.write(payload.encode()); body.flush()
        reply=subprocess.run(['/usr/bin/curl','-q','-fsS','--max-time','12','--noproxy','','--proxy',PROXY,
            '--proto','=https','--config','-','-H','Content-Type: application/json','--data-binary','@'+body.name,endpoint],
            input='header = "Authorization: Bearer '+token+'"\n',capture_output=True,text=True,timeout=14)
    if reply.returncode or json.loads(reply.stdout).get('accepted') is not True:
        raise RuntimeError('Quality upload not accepted')
    print(json.dumps({'qualityPublished':True,'at':now}))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('db',type=Path);p.add_argument('probe_config',type=Path)
    p.add_argument('--publish-only',action='store_true')
    a=p.parse_args()
    if not a.publish_only: collect(a.db,a.probe_config)
    config=a.db.with_name('quality-publisher.json')
    if config.is_file(): publish(a.db,config)
