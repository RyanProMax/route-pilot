"""Persist credential deadlines locally, and close expired transports before any cloud request."""
import json
from pathlib import Path
import re
import time
from devices.provision import apply_xray, xray_config
from devices.client_pair import QUIC_CONFIG, write_config, restart_quic

ID = re.compile(r'[a-f0-9]{24}')

def init(db):
    db.execute('''CREATE TABLE IF NOT EXISTS credential_expiry (
        parent TEXT PRIMARY KEY, at INTEGER NOT NULL, targets TEXT NOT NULL)''')

def schedule(registry, parent, targets, deadline, *, creating=False, now=None):
    now = int(time.time()) if now is None else now
    if (not isinstance(parent, str) or not ID.fullmatch(parent) or not isinstance(targets, list)
        or not 1 <= len(targets) <= 3 or not all(isinstance(x,str) and ID.fullmatch(x) for x in targets)
        or len(set(targets)) != len(targets) or
        (deadline is not None and (type(deadline) is not int or deadline <= now or deadline > now+10*366*86400))):
        raise ValueError('Invalid credential expiry')
    with registry.administration(), registry.connect() as db:
        init(db)
        existing = db.execute('SELECT at FROM credential_expiry WHERE parent=?',(parent,)).fetchone()
        if existing and existing['at'] <= now:
            raise ValueError('Credential already expired')
        if not creating:
            active = {r['id'] for r in db.execute('SELECT id FROM devices WHERE revoked=0')}
            if not set(targets).issubset(active):
                raise ValueError('Credential no longer active')
        if deadline is None:
            db.execute('DELETE FROM credential_expiry WHERE parent=?',(parent,))
        else:
            db.execute('''INSERT INTO credential_expiry(parent,at,targets) VALUES(?,?,?)
              ON CONFLICT(parent) DO UPDATE SET at=excluded.at,targets=excluded.targets''',
              (parent,deadline,json.dumps(targets)))

def _deactivate(registry, settings, ids):
    active = registry.devices()
    remaining = [d for d in active if d['id'] not in ids]
    changed = len(remaining) != len(active)
    if changed:
        xray = Path(settings['xray_config'])
        candidate = xray_config(json.loads(xray.read_text()),remaining,int(settings.get('stats_port',10085)))
        # Restart instead of only dropping the auth record, so existing sessions close too.
        apply_xray(candidate,xray,settings['xray_service'])
    if QUIC_CONFIG.is_file():
        config = json.loads(QUIC_CONFIG.read_text())
        auth = config['auth']
        if auth['type'] != 'userpass': raise ValueError('Expected QUIC userpass authentication')
        excluded = ids.intersection(auth['userpass'])
        if excluded:
            for identity in excluded: del auth['userpass'][identity]
            write_config(QUIC_CONFIG,(json.dumps(config,indent=2)+'\n').encode())
            # Keep the denied config on disk even if restarting fails, and retry on the next sweep.
            restart_quic(config)
        elif changed:
            # Prior attempt may have written the deny list but failed to restart.
            restart_quic(config)
    with registry.connect() as db:
        db.executemany('UPDATE devices SET revoked=1 WHERE id=?',((i,) for i in ids))


def deactivate(registry, settings, targets):
    if (not isinstance(targets,list) or not 1 <= len(targets) <= 3 or
        not all(isinstance(x,str) and ID.fullmatch(x) for x in targets) or len(set(targets))!=len(targets)):
        raise ValueError('Invalid credential targets')
    with registry.administration():
        _deactivate(registry,settings,set(targets))


def sweep(registry, settings, now=None):
    now = int(time.time()) if now is None else now
    with registry.administration():
        with registry.connect() as db:
            init(db)
            due = db.execute('SELECT parent,targets FROM credential_expiry WHERE at<=?',(now,)).fetchall()
        if not due: return 0
        ids = set(x for row in due for x in json.loads(row['targets']))
        _deactivate(registry,settings,ids)
        with registry.connect() as db:
            db.executemany('DELETE FROM credential_expiry WHERE parent=?',((d['parent'],) for d in due))
        return len(due)
