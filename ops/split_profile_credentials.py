"""Change connection identities, not route settings, formats, or share URLs."""
import base64
import copy
import json
import re
from urllib.parse import quote, unquote, urlsplit, urlunsplit


def split_profiles(files, parent, identities):
    legacy = json.loads(files['clash.yaml'])
    cv = identities['clash']
    sr = identities['shadowrocket']
    assert len({parent, cv['id'], sr['id']}) == 3
    for identity in (cv, sr):
        assert re.fullmatch(r'[a-f0-9]{24}', identity['id'])
        assert re.fullmatch(r'[0-9a-f-]{36}', identity['uuid'])
        assert re.fullmatch(r'[A-Za-z0-9_-]{43}', identity['quic'])
    assert cv['uuid'] != sr['uuid'] and cv['quic'] != sr['quic']
    updated = copy.deepcopy(legacy)
    prior_vless = {p['uuid'] for p in legacy['proxies'] if p['type']=='vless'}
    prior_quic = {p['password'] for p in legacy['proxies'] if p['type']=='hysteria2'}
    assert len(prior_vless)==len(prior_quic)==1
    assert cv['uuid'] not in prior_vless and sr['uuid'] not in prior_vless
    assert next(iter(prior_quic)).startswith(parent+':')
    assert sorted(p['type'] for p in updated['proxies'])==['hysteria2','vless','vless']
    for p in updated['proxies']:
        if p['type']=='vless': p['uuid']=cv['uuid']
        else: p['password']=cv['id']+':'+cv['quic']
    nodes = base64.b64decode(files['shadowrocket.txt'].strip(), validate=True).decode().splitlines()
    assert sorted(urlsplit(line).scheme for line in nodes)==['hysteria2','vless','vless']
    out=[]
    for node in nodes:
        p=urlsplit(node)
        hostinfo=p.netloc.rsplit('@',1)[1]
        if p.scheme=='vless':
            assert unquote(p.username) in prior_vless and p.password is None
            userinfo=sr['uuid']
        else:
            assert unquote(p.username)+':'+unquote(p.password) in prior_quic
            userinfo=quote(sr['id'],safe='')+':'+quote(sr['quic'],safe='')
        out.append(urlunsplit(p._replace(netloc=userinfo+'@'+hostinfo)))
    return {**files,
      'clash.yaml':json.dumps(updated,ensure_ascii=False,indent=2)+'\n',
      'shadowrocket.txt':base64.b64encode(('\n'.join(out)+'\n').encode()).decode()+'\n'}
