"""A virtual subscription owns one independent credential per config format."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
from urllib.request import ProxyHandler, Request, build_opener
from devices.provision import apply_xray, build_profiles, xray_config
from devices.quic_profile import SERVER as QUIC_CONFIG

CLIENTS = ('clash', 'shadowrocket')


def write_config(path, content):
    if path.is_symlink():
        raise ValueError('Invalid QUIC configuration target')
    meta = path.stat()
    stage = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
            stage = Path(f.name)
            f.write(content)
            os.fchmod(f.fileno(), meta.st_mode & 0o777)
            os.fchown(f.fileno(), meta.st_uid, meta.st_gid)
            f.flush()
            os.fsync(f.fileno())
        os.replace(stage, path)
    finally:
        if stage: stage.unlink(missing_ok=True)


def restart_quic(config):
    subprocess.run(['systemctl', 'restart', 'routepilot-quic.service'], check=True, capture_output=True, timeout=15)
    subprocess.run(['systemctl', 'is-active', '--quiet', 'routepilot-quic.service'], check=True, timeout=5)
    stats = config.get('trafficStats', {})
    address = stats.get('listen', '')
    if address.startswith('127.0.0.1:') and stats.get('secret'):
        request = Request('http://' + address + '/traffic', headers={'Authorization':stats['secret']})
        opener = build_opener(ProxyHandler({}))
        for attempt in range(5):
            try:
                with opener.open(request, timeout=1) as response:
                    if isinstance(json.loads(response.read(262144)), dict):
                        return
            except OSError:
                if attempt < 4: time.sleep(.2)
        raise ValueError('QUIC counters did not become ready')


def configure_pair(registry, settings, group, members, action):
    """Either update both transport configs or keep the previous known-good state."""
    revoked = action == 'revoke'
    with registry.administration():
        existing = {d['id']: d for d in registry.devices(True)}
        hidden = set(members.values())
        if group['id'] in existing or len(hidden) != 2 or group['id'] in hidden:
            raise ValueError('Invalid pair ownership')
        missing = sum(i not in existing for i in hidden)
        if missing and action != 'create':
            raise ValueError('Missing client identity')
        if len(registry.devices()) + missing > 32 or len(existing) + missing > 512:
            raise ValueError('Node capacity reached')
        for client, identity in members.items():
            known = existing.get(identity)
            if known and (known['client'] != client or known['label'] != 'Client ' + identity or
                          (known['revoked'] and not revoked)):
                raise ValueError('Client identity conflict')

        xray = Path(settings['xray_config'])
        old_xray = json.loads(xray.read_text())
        old_quic = QUIC_CONFIG.read_bytes() if QUIC_CONFIG.is_file() and action in ('create','revoke') else None
        updated_xray = updated_quic = False
        created = []
        try:
            devices = {}
            for client in CLIENTS:
                identity = members[client]
                if identity in existing:
                    devices[client] = existing[identity]
                else:
                    devices[client] = registry.create('Client ' + identity, client, identity)
                    created.append(identity)
            if action in ('create', 'revoke'):
                # Do not touch the old primary identity or any other customer.
                included = [d for d in registry.devices() if not revoked or d['id'] not in hidden]
                candidate = xray_config(old_xray, included, int(settings.get('stats_port',10085)))
                if candidate != old_xray:
                    apply_xray(candidate, xray, settings['xray_service'])
                    updated_xray = True
                if old_quic is not None:
                    previous = json.loads(old_quic)
                    new_quic = json.loads(old_quic)
                    if new_quic['auth']['type'] != 'userpass':
                        raise ValueError('QUIC userpass is required')
                    users = new_quic['auth']['userpass']
                    for identity in hidden:
                        if revoked: users.pop(identity, None)
                        elif identity not in users: users[identity] = secrets.token_urlsafe(32)
                    if new_quic != previous:
                        write_config(QUIC_CONFIG, (json.dumps(new_quic, indent=2) + '\n').encode())
                        updated_quic = True
                        restart_quic(new_quic)
            if revoked:
                with registry.connect() as db:
                    db.executemany('UPDATE devices SET revoked=1 WHERE id=?', ((i,) for i in hidden))
                for d in devices.values(): d['revoked'] = 1
                return devices, None
            source = json.loads(xray.read_text())
            clash = build_profiles(source, devices['clash'], settings)
            rocket = build_profiles(source, devices['shadowrocket'], settings)
            if QUIC_CONFIG.is_file():
                if not any(p.get('type') == 'hysteria2' for p in json.loads(clash['clash.yaml'])['proxies']):
                    raise ValueError('Missing Clash Verge QUIC node')
                if not any(line.startswith('hysteria2://') for line in rocket['shadowrocket.txt'].splitlines()):
                    raise ValueError('Missing Shadowrocket QUIC node')
            return devices, {'clash.yaml':clash['clash.yaml'],
                             'shadowrocket.txt':rocket['shadowrocket.txt'], 'rules.conf':rocket['rules.conf']}
        except BaseException:
            try:
                if updated_quic:
                    write_config(QUIC_CONFIG, old_quic)
                    restart_quic(json.loads(old_quic))
            finally:
                try:
                    if updated_xray: apply_xray(old_xray, xray, settings['xray_service'])
                finally:
                    if created:
                        with registry.connect() as db:
                            db.executemany('DELETE FROM devices WHERE id=?', ((i,) for i in created))
            raise
