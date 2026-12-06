"""Opt-in real-core isolation test; dummy proxy, loopback DNS/HTTP, public MRS.
Usage: python3 tests/verify_mihomo_community.py --mihomo PATH --mrs PATH --mmdb PATH
No production identity, system proxy or TUN changes.
"""
import ssl
import argparse,hashlib,json,os,socket,socketserver,struct,subprocess,sys,tempfile,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'skills/fixed-ip-vpn/scripts'))
import routing

class DNS(socketserver.BaseRequestHandler):
    def handle(self):
        packet,sock=self.request;off=12;labels=[]
        while packet[off]:
            n=packet[off];labels.append(packet[off+1:off+1+n].decode());off+=n+1
        host='.'.join(labels);self.server.queries.append(host)
        question=packet[12:off+5]
        sock.sendto(packet[:2]+b'\x81\x80\x00\x01\x00\x01\x00\x00\x00\x00'+question+b'\xc0\x0c\x00\x01\x00\x01\x00\x00\x00\x01\x00\x04\x7f\x00\x00\x01',self.client_address)

class Hold(socketserver.BaseRequestHandler):
    def handle(self):
        self.request.settimeout(5)
        try:
            if self.server.socks:
                head=self.request.recv(2);self.request.recv(head[1]);self.request.sendall(b'\x05\x00')
                head=self.request.recv(4)
                if head[3]==3:self.request.recv(self.request.recv(1)[0])
                elif head[3]==1:self.request.recv(4)
                else:self.request.recv(16)
                self.request.recv(2);self.request.sendall(b'\x05\x00\x00\x01\x7f\x00\x00\x01\x00\x00')
            while self.request.recv(4096):pass
        except (OSError,IndexError):pass

class Download(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(self.server.status);self.end_headers();self.wfile.write(self.server.body)
    def log_message(self,*args):pass

def serve(cls,handler):
    s=cls(('127.0.0.1',0),handler);s.daemon_threads=True
    threading.Thread(target=s.serve_forever,daemon=True).start();return s

def main():
    p=argparse.ArgumentParser();p.add_argument('--mihomo',required=True);p.add_argument('--mrs',required=True,type=Path);p.add_argument('--mmdb',required=True,type=Path);a=p.parse_args()
    os.umask(0o077)
    domestic=serve(socketserver.ThreadingUDPServer,DNS);foreign=serve(socketserver.ThreadingUDPServer,DNS)
    domestic.queries=[];foreign.queries=[]
    direct=serve(socketserver.ThreadingTCPServer,Hold);direct.socks=False
    proxy=serve(socketserver.ThreadingTCPServer,Hold);proxy.socks=True
    download=serve(ThreadingHTTPServer,Download);download.body=a.mrs.read_bytes();download.status=200
    report={};proc=None
    with tempfile.TemporaryDirectory(prefix='routepilot-core-') as tmp:
        root=Path(tmp);sock=root/'api.sock';(root/'Country.mmdb').write_bytes(a.mmdb.read_bytes())
        cfg=routing.apply({'proxy-groups':[{'name':'Fixed','type':'select','proxies':['Dummy']}],
            'proxies':[{'name':'Dummy','type':'socks5','server':'127.0.0.1','port':proxy.server_address[1]}]},
            ['DOMAIN,allow.example.cn,DIRECT','DOMAIN-SUFFIX,example.cn,REJECT',
             'DOMAIN-SUFFIX,personal.example,Foreign','MATCH,Fixed'])
        cfg.update({'mixed-port':0,'external-controller-unix':str(sock),'log-level':'silent','ipv6':False,'tun':{'enable':False}})
        with socket.socket() as temp:temp.bind(('127.0.0.1',0));port=temp.getsockname()[1]
        cfg['mixed-port']=port
        cn=cfg['rule-providers'][routing.CN_PROVIDER]
        cn.update({'url':'http://127.0.0.1:'+str(download.server_port)+'/cn.mrs','proxy':'DIRECT'})
        for key,servers in cfg['dns']['nameserver-policy'].items():
            target=domestic if servers==routing.DOMESTIC_DNS else foreign
            cfg['dns']['nameserver-policy'][key]=['udp://127.0.0.1:'+str(target.server_address[1])]
        for key,target in [('nameserver',foreign),('direct-nameserver',domestic),('proxy-server-nameserver',domestic),('default-nameserver',domestic)]:
            cfg['dns'][key]=['udp://127.0.0.1:'+str(target.server_address[1])]
        cfg['dns'].update({'listen':'127.0.0.1:0','enhanced-mode':'redir-host'})
        path=root/'config.json';path.write_text(json.dumps(cfg))
        def api(endpoint,method='GET'):
            r=subprocess.run(['curl','-sS','--max-time','8','--unix-socket',str(sock),'-X',method,'http://localhost'+endpoint],capture_output=True,text=True)
            return json.loads(r.stdout) if r.stdout else {}
        def start():
            nonlocal proc
            proc=subprocess.Popen([a.mihomo,'-d',str(root),'-f',str(path)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            for _ in range(80):
                if sock.exists():return
                if proc.poll() is not None:raise AssertionError('Core startup failed')
                time.sleep(.1)
            raise AssertionError('Controller unavailable')
        def stop():
            proc.terminate();proc.wait(timeout=8);sock.unlink(missing_ok=True)
        def count():return api('/providers/rules').get('providers',{}).get(routing.CN_PROVIDER,{}).get('ruleCount',0)
        def match(host,action,dns_kind=None):
            domestic.queries.clear();foreign.queries.clear()
            connection=socket.create_connection(('127.0.0.1',port),timeout=3)
            connection.sendall(f'CONNECT {host}:{direct.server_address[1]} HTTP/1.1\r\nHost: {host}\r\n\r\n'.encode())
            connection.recv(4096);connection.sendall(b'test')
            found=None
            for _ in range(30):
                found=next((c for c in (api('/connections').get('connections') or []) if c.get('metadata',{}).get('host')==host),None)
                if found:break
                time.sleep(.05)
            connection.close()
            if action=='REJECT':assert found is None;return
            assert found is not None,(host,'connection missing')
            isdirect='DIRECT' in found['chains'];assert isdirect==(action=='DIRECT'),(host,found['rule'],found['chains'])
            if dns_kind:
                # Query through the actual resolver API, also for remotely-resolved proxy hosts.
                api('/dns/query?name='+host+'&type=A')
                expected=domestic if dns_kind=='domestic' else foreign
                assert host in expected.queries,(host,dns_kind,domestic.queries,foreign.queries)
            return {'host':host,'rule':found['rule'],'direct':isdirect}
        try:
            start()
            for _ in range(80):
                if count()>100000:break
                time.sleep(.1)
            assert count()>100000,api('/providers/rules');report['cold_download_count']=count()
            report['routes']=[]
            for host in ['webstatic.mihoyo.com','miyoushe.com','douyin.com','douyinvod.com','douyinpic.com','douyinstatic.com','byteimg.com','bytegoofy.com','bilibili.com','biliapi.com','biliapi.net','bilivideo.com','hdslb.com','b23.tv']:
                report['routes'].append(match(host,'DIRECT','domestic'))
            for host in ['bilibili.tv','api.hoyoverse.com','hoyolab.com','tiktok.com','api.ipify.org','binance.com','unclassified.example']:
                report['routes'].append(match(host,'PROXY','foreign'))
            match('allow.example.cn','DIRECT','domestic');match('ads.example.cn','REJECT');match('personal.example','PROXY','foreign')
            report['personal_and_reject']=True
            cache=root/'rule-providers/routepilot-cn.mrs';before=hashlib.sha256(cache.read_bytes()).hexdigest();n=count()
            report['update_failures']={}
            for name,status,body in [('http500',500,b'failed'),('empty',200,b''),('html',200,b'<html>error</html>'),('truncated_mrs',200,a.mrs.read_bytes()[:100])]:
                download.status=status;download.body=body;api('/providers/rules/'+routing.CN_PROVIDER,'PUT')
                preserved=count()==n and hashlib.sha256(cache.read_bytes()).hexdigest()==before
                assert preserved,name;report['update_failures'][name]='previous cache and count retained'
            stop();start();assert count()==n;report['cached_restart_when_download_fails']=True
            stop();cache.unlink();download.status=500;start();time.sleep(.5)
            assert count()==0;match('api.ipify.org','PROXY');match('unclassified.example','PROXY')
            report['cold_download_failure']='zero community rules; fixed and unknown stay proxy'
            # Valid MRS is not a semantic guarantee: an empty valid set may be accepted.
            (root/'empty.txt').write_text('')
            r=subprocess.run([a.mihomo,'convert-ruleset','domain','text',str(root/'empty.txt'),str(root/'empty.mrs')],capture_output=True)
            report['empty_mrs_conversion_rejected']=r.returncode!=0
            (root/'empty.txt').write_text('+.classified-wrong.example\n')
            r=subprocess.run([a.mihomo,'convert-ruleset','domain','text',str(root/'empty.txt'),str(root/'empty.mrs')],capture_output=True)
            assert r.returncode==0
            download.status=200;download.body=a.mrs.read_bytes();api('/providers/rules/'+routing.CN_PROVIDER,'PUT');assert count()==n
            download.body=(root/'empty.mrs').read_bytes();api('/providers/rules/'+routing.CN_PROVIDER,'PUT')
            report['valid_but_wrong_mrs_count']=count();assert count()==1
            download.body=a.mrs.read_bytes();api('/providers/rules/'+routing.CN_PROVIDER,'PUT');assert count()==n
            report['valid_update_recovered']=True
            # An untrusted HTTPS certificate must not replace a good cache.
            cert=root/'cert.pem';key=root/'key.pem'
            subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=localhost'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            tls=ThreadingHTTPServer(('127.0.0.1',0),Download);tls.status=200;tls.body=a.mrs.read_bytes()
            context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key)
            tls.socket=context.wrap_socket(tls.socket,server_side=True)
            threading.Thread(target=tls.serve_forever,daemon=True).start()
            try:
                stop();cn['url']='https://127.0.0.1:'+str(tls.server_port)+'/cn.mrs'
                path.write_text(json.dumps(cfg));start()
                error=api('/providers/rules/'+routing.CN_PROVIDER,'PUT')
                assert count()==n and 'certificate' in json.dumps(error).lower(),error
                report['untrusted_tls_rejected']=True
            finally:tls.shutdown();tls.server_close()
            proxy.shutdown();proxy.server_close()
            # A missing proxy does not silently become a direct connection.
            match('api.ipify.org','REJECT');report['proxy_failure_no_direct']=True
            print(json.dumps(report,ensure_ascii=False,indent=2))
        finally:
            if proc and proc.poll() is None:stop()
            for server in [domestic,foreign,direct,download]:server.shutdown();server.server_close()
if __name__=='__main__':main()
