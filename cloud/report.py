#!/usr/bin/python3
"""Send a snapshot or bounded closed summaries; sender remains read-only."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import subprocess
import time
from urllib.parse import urlsplit
from routepilot_aggregate import pending


def transmit(payload, header, url_option, timeout=9):
    # The credential remains in the private credential file, never argv/stdout.
    # Endpoint and request body also stay out of argv; curl parses stdin config.
    result = subprocess.run(["/usr/bin/curl", "--disable", "--ipv4", "--noproxy", "*",
        "--proto", "=https", "--silent", "--fail", "--connect-timeout", "3", "--max-time", str(timeout),
        "--header", "@"+str(header), "--header", "Content-Type: application/json", "--config", "-"],
        input=('url = '+json.dumps(url_option)+'\ndata-binary = '+json.dumps(json.dumps(payload,separators=(',',':')))+'\n').encode(),
        capture_output=True, timeout=timeout+2)
    if result.returncode: raise ValueError('HTTPS report failed')
    response = json.loads(result.stdout)
    if response.get('accepted') is not True: raise ValueError('Report rejected')
    return response


def send(payload, send_request, deadline=None):
    if payload.get('schema') != 2:
        return send_request(payload)
    if not payload.get('_upload_due'): return None
    current = {k:v for k,v in payload.items() if not k.startswith('_')}
    ack = send_request({**current,'ackOnly':True})
    cursor = ack.get('last_window')
    # Four small ordered batches per scheduled upload. The cloud acknowledges
    # durable rows; retries never advance beyond unacknowledged older windows.
    for _ in range(4):
        if deadline is not None and time.monotonic() >= deadline: break
        windows = pending(payload['_windows'], cursor)
        if not windows: break
        response = send_request({**current,'windows':windows})
        received = response.get('last_window')
        if type(received) is not int or received < windows[-1]['start']:
            raise ValueError('Incomplete history acknowledgement')
        cursor = received
    return {'accepted':True,'last_window':cursor}


def main():
    snapshot = Path('/var/lib/routepilot/snapshot/latest.json')
    payload = json.loads(snapshot.read_text())
    if payload.get('schema') == 2 and not payload.get('_upload_due'): return
    header = Path(os.environ['CREDENTIALS_DIRECTORY'])/'auth-header'
    token = header.read_text().strip().removeprefix('Authorization: Bearer ')
    route = hmac.new(token.encode(),b'routepilot-report-route-v1',hashlib.sha256).hexdigest()
    settings = json.loads((Path(os.environ['CREDENTIALS_DIRECTORY'])/'config.json').read_text())
    base = settings['base_url'].rstrip('/')
    parsed = urlsplit(base)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.query or parsed.fragment or parsed.path:
        raise ValueError('Invalid reporting base URL')
    endpoint = base+'/i/'+route
    deadline = time.monotonic()+24
    def request(body):
        remaining = deadline-time.monotonic()
        if remaining < 2: raise ValueError('Report time budget exhausted')
        return transmit(body,header,endpoint,timeout=min(9,max(1,int(remaining)-1)))
    # The persisted cache is unchanged by this unprivileged process. A failed
    # upload is retried at the next 20-minute boundary, not every minute.
    for attempt in range(2 if payload.get('schema')==1 else 1):
        try:
            send(payload,request,deadline)
            return
        except (ValueError,subprocess.SubprocessError):
            if attempt == 0 and payload.get('schema')==1: time.sleep(2)
            else: raise

if __name__ == '__main__':
    try: main()
    except Exception:
        raise SystemExit('route-pilot HTTPS report failed')
