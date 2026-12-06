// Compose from the existing, revocable credential without changing either legacy format.
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const safeHost=/^(?:[a-z0-9.-]{1,253}|\[[a-f0-9:]{2,45}\])$/i;
function proxyLine(value, counts) {
  const uri=new URL(value), p=uri.searchParams, id=uri.username;
  const family=uri.hostname.startsWith('[')?'IPv6':/^\d+(?:\.\d+){3}$/.test(uri.hostname)?'IPv4':uri.hostname;
  const quic=['hysteria2:', 'hy2:'].includes(uri.protocol);
  const base=(quic?'QUIC':'VLESS')+' '+family;
  const count=(counts.get(base)??0)+1;
  counts.set(base,count);
  const name=count===1?base:base+' ('+count+')';
  if (quic) {
    const peer=p.get('sni'), pin=(p.get('pinSHA256')??'').replace(/:/g,'');
    const auth=decodeURIComponent(id)+(uri.password?':'+decodeURIComponent(uri.password):'');
    if (!/^[a-z0-9_-]{1,128}(?::[a-z0-9_-]{1,128})?$/i.test(auth) || !safeHost.test(uri.hostname) ||
        !/^\d{1,5}$/.test(uri.port) || Number(uri.port)<1 || Number(uri.port)>65535 ||
        !/^[a-z0-9.-]{1,253}$/i.test(peer??'') || !/^[a-f0-9]{64}$/i.test(pin) ||
        [...p.keys()].some(k=>!['sni','pinSHA256'].includes(k))) throw Error('Unsupported QUIC node');
    return [`${name}=hysteria2`,uri.hostname,uri.port,`auth=${auth}`,'udp=1',`peer=${peer}`,'alpn=h3',`pinSHA256=${pin}`].join(',');
  }
  if(uri.protocol!=='vless:' || uri.password || !/^[a-f0-9-]{36}$/i.test(id) ||
    !safeHost.test(uri.hostname) || !/^\d{1,5}$/.test(uri.port) || Number(uri.port)<1 || Number(uri.port)>65535 ||
    !['tcp','raw'].includes(p.get('type')??'tcp') || !['none',null].includes(p.get('encryption')) ||
    p.get('security')!=='reality' || !['xtls-rprx-vision',null].includes(p.get('flow'))) throw Error('Unsupported node');
  const peer=p.get('sni'), key=p.get('pbk'), short=p.get('sid')??'', fp=p.get('fp')??'chrome';
  if(!/^[a-z0-9.-]{1,253}$/i.test(peer??'') || !/^[a-z0-9_-]{43}$/i.test(key??'') ||
      !/^(?:[a-f0-9]{2}){0,8}$/i.test(short) || !/^[a-z0-9_-]{1,24}$/i.test(fp)) throw Error('Invalid node');
  return [`${name}=vless`,uri.hostname,uri.port,`password=${id}`,'udp=1','tls=true',
    `peer=${peer}`, ...(p.get('flow')?['xtls=2']:[]), `client-fingerprint=${fp}`,
    `publicKey=${key}`, ...(short?[`shortId=${short}`]:[]),'obfs=none'].join(',');
}
export function composeShadowrocket(nodes, rules) {
  if(nodes.length>16000 || rules.length>200000) throw Error('Oversize input');
  const text=atob(nodes.replace(/\s/g,'')).trim();
  const links=text.split(/\r?\n/);
  if(links.length>16 || !links[0]) throw Error('Missing nodes');
  const source=rules.replace(/\r\n/g,'\n');
  if(!/^\[General\]$/mi.test(source) || !/^\[Rule\]$/mi.test(source) || /^\[Proxy(?: Group)?\]$/mi.test(source)) throw Error('Invalid rule file');
  const counts=new Map();
  const lines=links.map(value=>proxyLine(value,counts));
  const proxies=lines.join('\n');
  const group='RoutePilot = select, '+lines.map(line=>line.slice(0,line.indexOf('='))).join(', ');
  const sections=source.replace(/^(\[Rule\][ \t]*)$/mi,`[Proxy]\n${proxies}\n\n[Proxy Group]\n${group}\n\n$1`);
  // These rules have immutable explicit targets; a client need not select an external default node.
  const profile=sections.replace(/,\s*PROXY(?=\s*(?:,|$))/gmi,',RoutePilot');
  if(!/^FINAL\s*,\s*RoutePilot\s*$/mi.test(profile)) throw Error('Missing fallback');
  return '# Route Pilot · Shadowrocket\n'+profile.trim()+'\n';
}
export async function shadowrocketProfile(request,env) {
  const url=new URL(request.url);
  const match=/^\/profile\/([A-Za-z0-9_-]{43})\/([^/]+)\.conf$/.exec(url.pathname);
  if(!match || url.search || !['GET','HEAD'].includes(request.method)) return new Response(null,{status:404,headers});
  let name;
  try { name=decodeURIComponent(match[2]); } catch { return new Response(null,{status:404,headers}); }
  if(name.length>92 || !/^[\p{L}\p{M}\p{N} _.'()-]+$/u.test(name) || /^[. ]|[. ]$/.test(name)) return new Response(null,{status:404,headers});
  const filename=name==='shadowrocket'?'route-pilot.conf':name+'.conf';
  const fallback=filename.replace(/[^\x20-\x7e]/g,'_');
  const encoded=encodeURIComponent(filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
  const disposition="attachment; filename=\""+fallback+"\"; filename*=UTF-8''"+encoded;
  const forwarded=new Headers();
  const ip=request.headers.get('CF-Connecting-IP');
  if(ip) forwarded.set('CF-Connecting-IP',ip);
  try {
    const replies=await Promise.all(['shadowrocket.txt','rules.conf'].map(file=>
      env.ROUTEPILOT_SERVER.fetch(new Request(new URL('/sub/'+match[1]+'/'+file,url),{redirect:'manual',headers:forwarded}))
    ));
    if(replies.some(r=>!r.ok)) {
      const status=replies.some(r=>r.status===429)?429:replies.some(r=>r.status>=500)?503:404;
      return new Response(null,{status,headers});
    }
    const body=composeShadowrocket(...await Promise.all(replies.map(r=>r.text())));
    return new Response(request.method==='HEAD'?null:body,{headers:{...headers,'Content-Type':'text/plain; charset=utf-8','Content-Disposition':disposition,'profile-update-interval':'24'}});
  } catch { return new Response(null,{status:422,headers}); }
}
