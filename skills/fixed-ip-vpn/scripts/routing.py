"""Provider-neutral split routing: local services direct, sensitive egress pinned."""
from copy import deepcopy

PINNED = ['binance.com','binance.us','binance.org','binance.info','binance.vision','bnbstatic.com','binanceapi.com','ifconfig.me','ipify.org','icanhazip.com','ipinfo.io']
FUTU = [
    'futunn.com','futu5.com','futuhk.com','futuhk1.com','futuhk2.com','futuhongkong.com',
    'futufin.com','futustatic.com','futuholdings.com','futusg.com','futuau.com','futuca.com',
    'futujp.com','futumy.com','futuopen.com','futuimg.com','futucdn.com','futu.cn','futu.hk',
    'futu.com','futu.link','futu0.com','futu1.com','futu2.com','futu3.com','futu4.com',
    'futu6.com','futu7.com','futu8.com','futu9.com','futuhn.com','futuinc.com','futuniuniu.com',
    'futubull.cn','futuchain.com','futuesop.com','ftesop.com','futuhkapp.com','fututrade.com',
    'fututrustee.com','futuoa.com','futubos.com','futuie.com','futuhainan.com','ftnn.com',
    'moomoo.com','moomooimg.com','moomooapp.com','moomoocn.com','moomoo.com.hk',
    'moomoobull.com','moomooequity.com','moomootrustee.com','moomoo.sg','moomoo.us',
    'moomoo.jp','moomoo.com.au','moomoo.ca','moomoo.my',
]
FUTU_EXACT = ['collect.us.moomoocrypto.com']
FUTU_REJECT_DOMAINS = [
    'conncn.webtcp.futunn.com', 'conncn.platform.futunn.com',
    'qquote.futunn.com', 'cdnquote.futunn.com',
    'openquotenew-1251001049.cos.ap-guangzhou.myqcloud.com',
    'report.futunn.com', 'www.futuhainan.com', 'futu.cn', 'www.futu.cn',
]
FUTU_CN_REJECT_CIDRS = [
    '1.14.242.0/23','1.15.158.0/24','14.152.91.0/24','42.193.128.0/24','42.194.152.0/24',
    '42.194.153.46/32','43.142.232.0/24','43.145.30.0/24','43.145.32.151/32','49.234.241.0/24',
    '81.71.250.219/32','101.33.192.94/32','106.55.66.0/23','106.55.175.86/32','106.55.219.21/32',
    '111.230.119.0/24','111.230.214.0/24','114.132.29.193/32','119.29.48.0/23','119.91.244.0/23',
    '119.147.110.0/24','121.5.97.0/24','122.188.44.139/32','124.95.136.140/32','159.75.57.7/32',
    '159.75.57.118/32','162.14.10.0/24','175.178.207.0/24','183.60.225.0/24','193.112.84.0/24',
    '193.112.225.66/32','193.112.234.0/24','193.112.239.142/32',
]
FUTU_OVERSEAS_CIDRS = [
    '119.28.37.0/24','119.28.38.0/24','43.162.186.0/24','43.162.187.0/24','43.162.190.0/24','43.153.233.0/24',
    '124.156.233.0/24','43.153.191.0/24','101.32.198.0/24','47.243.118.180/32','47.243.107.98/32',
    '8.218.30.161/32','18.166.204.203/32','18.162.38.24/32','18.163.254.94/32','47.57.180.81/32',
    '34.226.76.162/32','54.172.233.156/32','43.152.182.46/32','119.28.218.0/23','38.65.217.0/24',
    '43.130.30.0/24','43.130.170.0/24','43.132.105.206/32','43.132.107.0/24','43.135.64.0/24','43.135.82.0/24',
    '43.160.156.0/24','49.51.78.0/23','119.28.141.0/24','119.28.183.0/24','124.156.124.0/24',
    '124.156.234.0/24','129.226.79.0/24','129.226.111.0/24','170.106.48.0/23','170.106.62.0/24',
    '43.134.158.106/32','43.132.138.0/24','119.28.201.30/32','49.51.77.113/32','43.153.234.0/24',
    '43.153.249.33/32','43.163.17.229/32','170.106.201.0/24','43.132.106.6/32','43.132.106.8/32',
    '124.156.236.0/24','43.153.165.37/32',
]
FUTU_PROCESSES = ['Futu_OpenD','Futubull','FutuNiuniu','FTNN','moomoo']
CLASH_REJECT_RULES = ['AND,((NETWORK,UDP),(DST-PORT,7844)),REJECT']
EXTRA_PROXY = ['cursor.sh','cursor.com','cursorvm.com','oaistatic.com','oaiusercontent.com','x.ai','perplexity.ai','t3.codes','t3coderelay.com','openrouter.ai','huggingface.co','ghcr.io','okx.com','bybit.com','coinbase.com','kraken.com','bitget.com','interactivebrokers.com','ibkr.com','tradingview.com','wise.com','stripe.com']
DOMESTIC = ['qq.com','qpic.cn','qlogo.cn','weixin.com','wechat.com','weixin.qq.com','tenpay.com','gtimg.com','idqqimg.com','tencent.com','wechatpay.cn','duolingo.cn','baidustatic.com','mmstat.com','tanx.com','effirst.com','cmpassport.com','getui.com','miaozhen.com','shujupie.com','fengkongcloud.com','snssdk.com','amemv.com']
# Keep the .com exceptions exact; other Duolingo hosts retain the imported policy.
DIRECT_EXACT = ['duolingo.com','www.duolingo.com','zh-cn.duolingo.com','api.duolingo.com',
                'api2.duolingo.com','ios-api-2.duolingo.com','android-api.duolingo.com','gs-loc-cn.apple.com']
APPLE_SHADOWED_PROXY = {
    'domain-suffix,aaplimg.com','domain-suffix,apple.co','domain-suffix,apple.com',
    'domain-suffix,apple-cloudkit.com','domain-suffix,appstore.com','domain-suffix,cdn-apple.com',
    'domain-suffix,icloud.com','domain-suffix,icloud-content.com','domain-suffix,me.com',
    'domain-suffix,mzstatic.com','domain,www-cdn.icloud.com.akadns.net',
}
PRIVATE4 = ['127.0.0.0/8','10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','169.254.0.0/16']
PRIVATE6 = ['::1/128','fc00::/7','fe80::/10']
BUILTIN = {'DIRECT','REJECT','REJECT-DROP','PASS'}
CN_PROVIDER = 'routepilot-cn'
CN_MRS = 'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/cn.mrs'
CN_SHADOWROCKET = 'https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Shadowrocket/ChinaMax/ChinaMax_Domain.list'
# Explicit international services must precede the broad domestic community set.
INTERNATIONAL = ['bilibili.tv','biliintl.com','hoyoverse.com','hoyolab.com','hoyo.link','genshinimpact.com','honkaiimpact3.com','honkaistarrail.com','starrails.com','themisweeps.com','n0vadesktop.com','tiktok.com','tiktokv.com','tiktokv.us','tiktokcdn.com','tiktokcdn-us.com','tiktokd.com','tiktokd.net','tiktokd.org','tiktokmusic.app','tik-tokapi.com','byteoversea.com','bytegecko-i18n.com','byteintlapi.com','ibytedtos.com','ibyteimg.com','ipstatp.com','isnssdk.com','muscdn.com','musical.ly','sgpstatp.com']
DOMESTIC_DNS = ['https://223.5.5.5/dns-query','https://1.12.12.12/dns-query']
SHADOWROCKET_DOMESTIC_DNS = ['https://dns.alidns.com/dns-query','https://doh.pub/dns-query']
FOREIGN_DNS = ['https://1.1.1.1/dns-query','https://8.8.8.8/dns-query']
FAKE_IP_FILTER = [
    '*.lan','*.local','localhost','+.qq.com','+.qpic.cn','+.qlogo.cn','+.weixin.com','+.wechat.com',
    'time.*.com','ntp.*.com','+.ntp.org.cn','+.msftconnecttest.com','+.msftncsi.com',
    'captive.apple.com','+.push.apple.com','+.stun.*.*','+.stun.*.*.*',
]
SUPPORTED = {'RULE-SET','DOMAIN','DOMAIN-SUFFIX','DOMAIN-KEYWORD','IP-CIDR','IP-CIDR6','GEOIP','PROCESS-NAME','PROCESS-PATH','DST-PORT','SRC-PORT','NETWORK','MATCH'}

def normalize(source, group):
    """Keep order and built-in actions, map named proxy policies to one exit."""
    result=[]
    for rule in source:
        parts=rule.strip().split(',')
        if not parts or parts[0] not in SUPPORTED:
            raise ValueError('Unsupported imported rule; review dependencies before use')
        index=-2 if parts[-1]=='no-resolve' else -1
        if len(parts)<(2 if parts[0]=='MATCH' else 3):raise ValueError('Malformed rule')
        if parts[0]=='RULE-SET' and (len(parts)!=3 or parts[1]!=CN_PROVIDER or parts[2]!='DIRECT'):
            raise ValueError('Unknown external rule dependency')
        if parts[index] not in BUILTIN:parts[index]=group
        result.append(','.join(parts))
    return result

def _clean_base(base, group):
    """Strip catch-alls, stale Futu DIRECT rules, and Apple proxy rules shadowed by DIRECT."""
    stripped = [r for r in base if r not in ('GEOIP,CN,DIRECT','GEOIP,CN,DIRECT,no-resolve',
                                            f'RULE-SET,{CN_PROVIDER},DIRECT') and not r.startswith('MATCH,')]
    direct_keys = {','.join(r.split(',')[:2]).lower() for r in stripped if len(r.split(',')) >= 3 and r.split(',')[2] == 'DIRECT'}
    stale_futu_keys = {f'domain-suffix,{d}' for d in FUTU} | {f'domain,{d}' for d in FUTU_EXACT + FUTU_REJECT_DOMAINS}
    cleaned = []
    for r in stripped:
        parts = r.split(',')
        key = ','.join(parts[:2]).lower() if len(parts) >= 2 else ''
        if group != 'DIRECT' and key in stale_futu_keys and len(parts) >= 3 and parts[2].upper() == 'DIRECT':
            continue
        if len(parts) >= 3 and parts[2] == group and key in APPLE_SHADOWED_PROXY and key in direct_keys:
            continue
        cleaned.append(r)
    return cleaned

def rules(group, source=None, include_process=True):
    prefix = list(CLASH_REJECT_RULES) if include_process else []
    prefix += [f'DOMAIN-SUFFIX,{d},{group}' for d in PINNED]
    prefix += [f'DOMAIN,{d},REJECT' for d in FUTU_REJECT_DOMAINS]
    prefix += [f'DOMAIN-SUFFIX,{d},{group}' for d in FUTU]
    prefix += [f'DOMAIN,{d},{group}' for d in FUTU_EXACT]
    prefix += [f'IP-CIDR,{ip},DIRECT,no-resolve' for ip in PRIVATE4]
    prefix += [f'IP-CIDR6,{ip},DIRECT,no-resolve' for ip in PRIVATE6]
    prefix += [f'IP-CIDR,{ip},REJECT,no-resolve' for ip in FUTU_CN_REJECT_CIDRS]
    prefix += [f'IP-CIDR,{ip},{group},no-resolve' for ip in FUTU_OVERSEAS_CIDRS]
    if include_process:
        prefix += [f'PROCESS-NAME,{p},{group}' for p in FUTU_PROCESSES]
    prefix += [f'DOMAIN-SUFFIX,{d},{group}' for d in INTERNATIONAL + EXTRA_PROXY]
    prefix += [f'DOMAIN-SUFFIX,{d},DIRECT' for d in DOMESTIC]
    prefix += [f'DOMAIN,{d},DIRECT' for d in DIRECT_EXACT]
    if source:
        normalized_raw = normalize(source, group)
        if not any(r.startswith('MATCH,') for r in normalized_raw): normalized_raw += ['MATCH,'+group]
        if sum(r.startswith('MATCH,') for r in normalized_raw)!=1 or not normalized_raw[-1].startswith('MATCH,'):
            raise ValueError('Imported routing must have exactly one final MATCH rule')
        base = _clean_base(normalized_raw, group)
    else:
        base = [f'DOMAIN-SUFFIX,{d},DIRECT' for d in DOMESTIC]
    return list(dict.fromkeys(prefix+base+[
        f'RULE-SET,{CN_PROVIDER},DIRECT','GEOIP,CN,DIRECT','MATCH,'+group]))


def dns_policies(compiled_rules):
    """Ordered domain-only runs preserve route precedence, including keywords.

    A broad .cn trie entry can beat a more important provider. Inline classical
    runs make every policy an ordered matcher instead of a combined suffix trie.
    """
    policy={}; providers={}; previous=None
    for rule in compiled_rules:
        parts=rule.split(',')
        if parts[0]=='RULE-SET':
            policy['rule-set:'+parts[1]]=DOMESTIC_DNS
            previous=None
        elif parts[0] in ('DOMAIN','DOMAIN-SUFFIX','DOMAIN-KEYWORD'):
            action=parts[2]
            # Rejected traffic is never dialled; do not send its DNS domestically.
            direct=action=='DIRECT'
            if previous is None or previous[0]!=direct:
                name='routepilot-dns-'+str(len(providers))
                providers[name]={'type':'inline','behavior':'classical','payload':[]}
                policy['rule-set:'+name]=DOMESTIC_DNS if direct else FOREIGN_DNS
                previous=(direct,name)
            providers[previous[1]]['payload'].append(','.join(parts[:2]))
    return policy,providers


def dns(existing, compiled_rules):
    result=deepcopy(existing or {})
    domestic=DOMESTIC_DNS
    policy,_=dns_policies(compiled_rules)
    result.update({'enable':True,'ipv6':False,'enhanced-mode':'fake-ip','fake-ip-range':'198.18.0.1/16',
        'respect-rules':True,'default-nameserver':['223.5.5.5','119.29.29.29'],
        'proxy-server-nameserver':domestic,'direct-nameserver':domestic,'direct-nameserver-follow-policy':True,
        'nameserver':['https://1.1.1.1/dns-query','https://8.8.8.8/dns-query'],'nameserver-policy':policy})
    result['fake-ip-filter']=list(dict.fromkeys(FAKE_IP_FILTER+result.get('fake-ip-filter',[])))
    result.pop('fallback',None);result.pop('fallback-filter',None)
    if 'skip-cert-verify' in str(result):raise ValueError('DNS certificate verification must not be bypassed')
    return result

def apply(profile, source=None):
    result=deepcopy(profile)
    groups=result.get('proxy-groups',[])
    if len(groups)!=1:raise ValueError('Expected a standalone single-group profile')
    result['rules']=rules(groups[0]['name'],source)
    result['dns']=dns(result.get('dns'),result['rules'])
    _,providers=dns_policies(result['rules'])
    result['rule-providers']={CN_PROVIDER:{'type':'http','behavior':'domain','format':'mrs',
        'url':CN_MRS,'path':'./rule-providers/routepilot-cn.mrs','interval':86400,
        'proxy':groups[0]['name']},**providers}
    result['mode']='rule'
    result.update({'unified-delay':True,'tcp-concurrent':True,'keep-alive-idle':15,'keep-alive-interval':15})
    result['sniffer']={'enable':True,'force-dns-mapping':True,'parse-pure-ip':True,'override-destination':False,
        'sniff':{'HTTP':{'ports':[80,'8080-8880']},'TLS':{'ports':[443,8443]},'QUIC':{'ports':[443,8443]}},
        'skip-domain':['Mijia Cloud','+.push.apple.com']}
    if isinstance(result.get('tun'), dict) and result['tun'].get('stack') == 'gvisor':
        result['tun']['stack'] = 'mixed'
    return result

def shadowrocket(source=None):
    converted=[]
    for rule in rules('PROXY',source,include_process=False):
        parts=rule.split(',')
        if parts[0]=='RULE-SET':
            converted.append('DOMAIN-SET,'+CN_SHADOWROCKET+',DIRECT')
        elif parts[0]=='MATCH':converted.append('FINAL,PROXY')
        elif parts[0] in ('PROCESS-NAME','PROCESS-PATH','SRC-PORT','NETWORK') or parts[-1] in ('PASS','REJECT-DROP'):
            raise ValueError('Imported rule has no verified Shadowrocket equivalent')
        else:converted.append(rule)
    return ('# Independent node; Proxy Via: None. Use configuration mode.\n'
        '# Refresh this configuration separately from the node subscription.\n'
        '[General]\nipv6 = true\n'
        'dns-server = https://1.1.1.1/dns-query#proxy, https://8.8.8.8/dns-query#proxy\n'
        'direct-dns-server = '+', '.join(SHADOWROCKET_DOMESTIC_DNS)+'\n'
        'dns-direct-system = false\ndns-direct-fallback-proxy = false\ndns-fallback-system = false\n'
        '\n[Rule]\n'+'\n'.join(converted)+'\n')
