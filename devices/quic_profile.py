"""Render portable, per-device QUIC nodes alongside the existing TCP routes."""
import hashlib
import json
from pathlib import Path
import ssl
from urllib.parse import quote, urlencode, urlsplit

SERVER = Path('/etc/routepilot-quic/server.json')
CERT = Path('/etc/routepilot-quic/cert.pem')
SNI = 'tokyo-quic.routepilot.invalid'


def quic_account(device):
    if device.get('revoked') or not SERVER.is_file():
        return None
    server = json.loads(SERVER.read_text())
    auth = server['auth']
    if auth['type'] != 'userpass' or device['id'] not in auth['userpass']:
        return None
    fingerprint = hashlib.sha256(ssl.PEM_cert_to_DER_cert(CERT.read_text())).hexdigest()
    return server['listen'], auth['userpass'][device['id']], fingerprint


def shadowrocket_nodes(existing, device):
    account = quic_account(device)
    if account is None:
        return existing
    listen, password, fingerprint = account
    identity = quote(device['id'], safe='')
    query = urlencode({'sni': SNI, 'pinSHA256': fingerprint})
    name = quote('东京 QUIC 漫游', safe='')
    uri = f'hysteria2://{identity}:{quote(password, safe="")}@{listen}/?{query}#{name}'
    return uri + '\n' + existing


def clash_profile(existing, device, instance):
    account = quic_account(device)
    if account is None:
        return existing
    listen, password, fingerprint = account
    endpoint = urlsplit('//' + listen)
    config = json.loads(existing)  # The base renderer emits JSON-compatible YAML.
    group_name = instance + '-Fixed-IP'
    groups = config['proxy-groups']
    group = next(g for g in groups if g['name'] == group_name)
    tcp_nodes = list(group['proxies'])
    primary = instance + '-QUIC-IPv6'
    node = {
        'name': primary, 'type': 'hysteria2', 'server': endpoint.hostname,
        'port': endpoint.port, 'ports': '30000-40000', 'hop-interval': 90,
        'password': device['id'] + ':' + password,
        'sni': SNI, 'fingerprint': fingerprint, 'skip-cert-verify': False,
        'up': '30 Mbps', 'down': '100 Mbps',
    }
    paths = [primary, *tcp_nodes]
    fallback = {
        'name': group_name, 'type': 'fallback', 'proxies': paths,
        'url': group['url'], 'interval': 60, 'timeout': 3000, 'max-failed-times': 3, 'lazy': False,
    }
    if instance == 'tokyo':
        display_name = '东京 · 自动切换'
        fallback['name'] = display_name
        for i, rule in enumerate(config['rules']):
            parts = rule.split(',')
            target = -2 if parts[-1] == 'no-resolve' else -1
            if parts[target] == group_name:
                parts[target] = display_name
                config['rules'][i] = ','.join(parts)
        for entry in [*config.get('listeners', []), *config.get('rule-providers', {}).values()]:
            if entry.get('proxy') == group_name:
                entry['proxy'] = display_name
    groups[groups.index(group)] = fallback
    config['proxies'].insert(0, node)
    return json.dumps(config, indent=2) + '\n'
