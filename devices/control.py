"""Execute a bounded, declarative credential operation; never accept commands or paths."""
import base64
import json
from pathlib import Path
import re
import secrets
from devices import private, expiry
from devices.client_pair import configure_pair, CLIENTS
from devices.provision import _provision, build_profiles, revoke

ACTIONS={'create','rename','revoke','rotate','publish','set_expiry','delete'}

def describe(device):
    return {**{k:device[k] for k in ('id','label','client','created')},'revoked':bool(device['revoked'])}

def valid_id(value):
    return isinstance(value,str) and re.fullmatch(r'[a-f0-9]{24}', value)


def paired_result(registry,settings,job,payload,tokens):
    members=payload['members']
    group=job.get('credential') or {}
    if (not isinstance(members,dict) or set(members)!=set(CLIENTS) or
        not all(valid_id(i) for i in members.values()) or len(set(members.values()))!=2 or
        group.get('client')!='pair' or group.get('id')!=job['device_id'] or
        group['id'] in members.values() or type(group.get('created')) is not int or group['created']<=0):
        raise ValueError('Invalid client pair')
    action=job['action']
    group={**group,'label':payload['label'] if action in ('create','rename') else group['label'],'revoked':action=='revoke'}
    devices,files=configure_pair(registry,settings,group,members,action)
    result={'ok':True,'credential':describe(group),'members':[describe(devices[k]) for k in CLIENTS]}
    if files is not None:
        files['shadowrocket.txt']=base64.b64encode(files['shadowrocket.txt'].encode()).decode()+'\n'
        token_file=tokens/(group['id']+'.json')
        current=json.loads(private.regular(token_file).read_text()) if token_file.exists() else {}
        if not current or (action=='rotate' and current.get('job')!=job['id']):
            current={'token':secrets.token_urlsafe(32),'job':job['id']}
            private.write(token_file,json.dumps(current))
        result.update(files=files,token=current['token'])
    return result


def apply(registry,settings,state,job):
    if not isinstance(job,dict) or job.get('action') not in ACTIONS or not re.fullmatch(r'[a-f0-9]{32}',job.get('id','')) or not re.fullmatch(r'[a-f0-9]{24}',job.get('device_id','')):
        raise ValueError('Invalid operation')
    payload=job.get('payload',{})
    if not isinstance(payload,dict) or set(payload)-{'label','client','members','expiresAt','targets'}:raise ValueError('Invalid payload')
    if job['action'] in ('create','rename'):
        label=payload.get('label')
        if not isinstance(label,str) or not label.strip() or label!=label.strip() or len(label)>80 or any(ord(c)<32 or ord(c)==127 for c in label):raise ValueError('Invalid label')
    if job['action']=='create' and 'members' not in payload and payload.get('client') not in ('clash','shadowrocket'):raise ValueError('Invalid client')
    state=private.directory(state);results=private.directory(state/'jobs');tokens=private.directory(state/'tokens')
    cached=results/(job['id']+'.json')
    if cached.exists():return json.loads(private.regular(cached).read_text())
    if job['action'] in ('revoke','delete') and 'targets' in payload:
        targets=payload['targets']
        expiry.deactivate(registry,settings,targets)
        # Remove the local re-export token; published profiles are already blocked in D1.
        (tokens/(job['device_id']+'.json')).unlink(missing_ok=True)
        result={'ok':True,'deactivated':targets}
        private.write(cached,json.dumps(result))
        return result
    if job['action']=='delete':
        raise ValueError('Missing deletion targets')
    if job['action']=='set_expiry':
        deadline=payload['expiresAt']
        expiry.schedule(registry,job['device_id'],payload.get('targets'),deadline)
        result={'ok':True,'expiresAt':deadline}
        private.write(cached,json.dumps(result))
        return result
    if job['action']=='create' and payload.get('expiresAt') is not None:
        members=payload.get('members')
        if members is not None and (not isinstance(members,dict) or set(members)!=set(CLIENTS)):
            raise ValueError('Invalid client pair')
        expiry.schedule(registry,job['device_id'],list(members.values()) if members is not None else [job['device_id']],
                        payload['expiresAt'],creating=True)
    if 'members' in payload:
        result=paired_result(registry,settings,job,payload,tokens)
        private.write(cached,json.dumps(result))
        return result
    device=next((d for d in registry.devices(True) if d['id']==job['device_id']),None)
    if job['action']=='revoke':
        if device and not device['revoked']:revoke(registry,settings,device['id'])
        if not device:
            metadata=job.get('credential',{})
            if metadata.get('id')!=job['device_id'] or not {'label','client','created'}<=metadata.keys():return {'ok':False,'error':'unknown_credential'}
            device=metadata
        device['revoked']=1
        result={'ok':True,'credential':describe(device)}
    else:
        with registry.administration():
            device=next((d for d in registry.devices(True) if d['id']==job['device_id']),None)
            if job['action']=='create':
                if device and device['revoked']:return {'ok':False,'error':'unknown_credential'}
                existing=registry.find(payload['label'])
                if existing and existing['id']!=job['device_id']:return {'ok':False,'error':'label_conflict'}
                if not device and (len(registry.devices())>=32 or len(registry.devices(True))>=512):return {'ok':False,'error':'apply_failed'}
                device=_provision(registry,settings,payload['label'],payload['client'],identity=job['device_id'])
            elif not device or device['revoked']:return {'ok':False,'error':'unknown_credential'}
            if job['action']=='rename':
                existing=registry.find(payload['label'])
                if existing and existing['id']!=device['id']:return {'ok':False,'error':'label_conflict'}
                with registry.connect() as db:db.execute('UPDATE devices SET label=? WHERE id=?',(payload['label'],device['id']))
                device['label']=payload['label']
            source=json.loads(Path(settings['xray_config']).read_text())
            files=build_profiles(source,device,settings)
            files['shadowrocket.txt']=base64.b64encode(files['shadowrocket.txt'].encode()).decode()+'\n'
            token_file=tokens/(device['id']+'.json')
            current=json.loads(private.regular(token_file).read_text()) if token_file.exists() else {}
            if not current or (job['action']=='rotate' and current.get('job')!=job['id']):
                current={'token':secrets.token_urlsafe(32),'job':job['id']};private.write(token_file,json.dumps(current))
            result={'ok':True,'credential':describe(device),'files':files,'token':current['token']}
    private.write(cached,json.dumps(result))
    return result
