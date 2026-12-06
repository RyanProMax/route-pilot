import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Alert, Skeleton } from "antd";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { pollVisible } from "./polling";
import { featuredQuotas, quotaKey, quotaSummary, sortAccounts } from "./cloudflare-usage-model.mjs";
import "./cloudflare-usage.css";

type Metric = {
  product: string; title: string; window: "day" | "month" | "calendar" | "size";
  used: number | null; limit: number; unit: string; estimate: boolean;
  projects: { name: string; used: number }[] | null;
};
type Snapshot = { status: "ready"; at: number; dayEnd: number; monthStart: number; monthEnd: number; calendarEnd: number; metrics: Metric[] };
type HistorySample = {at:number; metrics:Pick<Metric,"product"|"title"|"window"|"used"|"limit">[]};
type AccountSnapshot = {name:string; snapshot:Snapshot|null; recent?:HistorySample[]};
type UsageReport = Snapshot & {accounts?:AccountSnapshot[]; recent?:HistorySample[]; nextUpdateAt:number; stale?:boolean};
const percent = new Intl.NumberFormat("zh-CN", {style:"percent", maximumFractionDigits:2});
const number = new Intl.NumberFormat("zh-CN", {maximumFractionDigits:2});
const periodNames = {day:"每日", month:"每月", calendar:"每月", size:"当前占用"};
const metricKey = (m: Metric) => m.product + " · " + m.title;

function share(part: number, total: number) {
  if (total === 0) return "—";
  const value = part / total;
  return value > 0 && value < .0001 ? "<0.01%" : percent.format(value);
}

function quantity(value: number, unit: string) {
  if (unit === "B") {
    const level = Math.min(3, Math.max(0, Math.floor(Math.log10(value || 1) / 3)));
    return number.format(value / 1000 ** level) + " " + ["B","KB","MB","GB"][level];
  }
  const amount = value > 0 && value < .01 ? "<0.01" : number.format(value);
  return amount + " " + unit;
}
function QuotaMeter({value, limit, remaining, label}: {value: number; limit: number; remaining?: boolean; label: string}) {
  const displayed = remaining ? Math.max(0, limit - value) : value;
  const portion = share(displayed, limit);
  return <span className="usage-ratio">
    <meter className="usage-meter" min={0} max={limit} value={Math.min(limit, displayed)}
      data-level={value >= limit ? "full" : value >= .8 * limit ? "warning" : undefined}
      aria-label={label} aria-valuetext={portion}/>
    <span>{portion}</span>
  </span>;
}
function Reveal({id, open, children}: {id: string; open: boolean; children: ReactNode}) {
  return <div id={id} className="usage-reveal" data-open={open} inert={!open} aria-hidden={!open}>
    <div className="usage-reveal-inner">{children}</div>
  </div>;
}
function UsageMetric({metric:m, splitMonth, withProduct = false}: {metric:Metric;splitMonth:boolean;withProduct?:boolean}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const used = m.used;
  const period = splitMonth && m.window === "month" ? "账期" : splitMonth && m.window === "calendar" ? "自然月" : periodNames[m.window];
  const summary = <>
    <span className="usage-metric-name">{withProduct ? metricKey(m) : m.title}</span>
    <span className="usage-period">{period}</span>
    <span className="usage-amount">{used === null ? "—" : (m.estimate && used > 0 ? "≈ " : "") + quantity(used,m.unit)}<small> / {quantity(m.limit,m.unit)}</small></span>
    <span className="usage-left">{used === null
      ? <span className="usage-warning"><TriangleAlert size={14} aria-hidden="true"/>暂不可用</span>
      : <QuotaMeter value={used} limit={m.limit} remaining label={metricKey(m) + "剩余比例"}/>}</span>
  </>;
  if (used === null || !m.projects?.length) {
    return <div className="usage-detail"><div className="usage-summary">{summary}</div></div>;
  }
  return <div className="usage-detail">
    <button type="button" className="usage-summary" aria-expanded={open} aria-controls={panelId} onClick={()=>setOpen(value=>!value)}>
      {summary}<ChevronDown className="usage-chevron" size={15} aria-hidden="true"/>
    </button>
    <Reveal id={panelId} open={open}>
      <div className="usage-breakdown">
        <ul aria-label={metricKey(m) + "各项目占免费额度"}>
          {m.projects.map(project => {
            const amount = quantity(project.used, m.unit);
            return <li key={project.name} title={amount + " / " + quantity(m.limit, m.unit)}>
              <span className="usage-project-name">{project.name}</span>
              <QuotaMeter value={project.used} limit={m.limit} label={project.name + "占免费额度"}/>
            </li>;
          })}
        </ul>
      </div>
    </Reveal>
  </div>;
}

type ProductGroup = { product: string; metrics: Metric[] };
function groupMetrics(metrics: readonly Metric[]): ProductGroup[] {
  const grouped = new Map<string, Metric[]>();
  for (const metric of metrics) {
    if (!grouped.has(metric.product)) grouped.set(metric.product, []);
    grouped.get(metric.product)!.push(metric);
  }
  return Array.from(grouped, ([product, metrics]) => ({ product, metrics }));
}

function UsageGroup({group, splitMonth}: {group: ProductGroup; splitMonth: boolean}) {
  const id = useId();
  return <section className="usage-group" aria-labelledby={id}>
    <div className="usage-group-heading"><h3 id={id}>{group.product}</h3></div>
    {group.metrics.map(metric => <UsageMetric key={metricKey(metric)} metric={metric} splitMonth={splitMonth}/>)}
  </section>;
}

function AccountUsage({account, slot}: {account:AccountSnapshot; slot:number}) {
  const [open,setOpen] = useState(false);
  const [showAll,setShowAll] = useState(false);
  const id=useId(), fullId=useId();
  const report=account.snapshot;
  const {top,warnings}=quotaSummary(report?.metrics);
  const stale=Boolean(report && report.at < slot);
  const pressure=top && top.used !== null ? top.used / top.limit : 0;
  const featured=report ? featuredQuotas(report.metrics,account.recent,Math.max(report.at,slot)) : [];
  const splitMonth=Boolean(report && report.monthEnd !== report.calendarEnd);
  return <section className="usage-account-panel console-panel">
    <button type="button" className="usage-account-row" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <span className="usage-account-name">{account.name}{stale && <small>上次数据</small>}</span>
      {top
        ? <span className="usage-account-quota" data-risk={pressure >= 1 ? "full" : pressure >= .8 ? "warning" : undefined}><span>{metricKey(top)}{warnings > 1 ? <small> +{warnings - 1}</small> : null}</span>
          <QuotaMeter value={top.used ?? 0} limit={top.limit} remaining label={metricKey(top) + "剩余比例"}/></span>
        : <span className="usage-account-quota">暂无数据</span>}
      <ChevronDown className="usage-chevron" size={16} aria-hidden="true"/>
    </button>
    <Reveal id={id} open={open}>
      {!report ? <p className="usage-empty">暂无额度数据</p> : <>
        <div className="usage-columns" aria-hidden="true"><span>指标</span><span>周期</span><span>已用 / 免费上限</span><span>剩余比例</span></div>
        <div hidden={showAll}>
          {featured.map(metric=><UsageMetric key={quotaKey(metric)} metric={metric} splitMonth={splitMonth} withProduct/>)}
          {!featured.length && <p className="usage-empty">暂无用量</p>}
        </div>
        <Reveal id={fullId} open={showAll}>
          {groupMetrics(report.metrics).map(group=><UsageGroup key={group.product} group={group} splitMonth={splitMonth}/>)}
        </Reveal>
        <button type="button" className="usage-more" aria-expanded={showAll} aria-controls={fullId} onClick={()=>setShowAll(value=>!value)}>
          {showAll ? "收起全部额度" : "全部额度"}<ChevronDown size={15} aria-hidden="true"/>
        </button>
      </>}
    </Reveal>
  </section>;
}

export function CloudflareUsage({onExpired}: {onExpired:()=>void}) {
  const [dataReport,setReport] = useState<UsageReport|null>(null);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(true);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  useEffect(() => {
    let nextRead = 0;
    return pollVisible(async signal => {
      if (Date.now() < nextRead) return nextRead - Date.now();
      const res = await fetch("/private/cloudflare-usage", {cache:"no-store", signal});
      if (signal.aborted) return;
      if (res.status === 401 || res.status === 403) { expired.current(); return false; }
      if (!res.ok) throw Error();
      const data = await res.json();
      if (signal.aborted) return;
      setBusy(false);
      if (data.status === "unconfigured") {
        setReport(null);
        setMessage("尚未连接 Cloudflare 账户");
        return false;
      }
      if (!Number.isFinite(data.nextUpdateAt)) throw Error();
      if (data.status === "pending") {
        setReport(null);
        setMessage("等待用量数据");
      } else if (data.status === "ready" && Array.isArray(data.metrics)) {
        setReport(data);
        setMessage("");
      } else throw Error();
      const slot = data.nextUpdateAt - 86_400_000;
      const anyStale = data.stale || (Array.isArray(data.accounts) &&
        data.accounts.some((account:AccountSnapshot) => !account.snapshot || account.snapshot.at < slot));
      const checkAgain = data.refreshing || anyStale || data.status === "pending";
      nextRead = checkAgain ? Date.now() + 120_000 : data.nextUpdateAt + 1500;
      return Math.max(1, nextRead - Date.now());
    }, {onError: () => { setBusy(false); setMessage("暂时无法读取用量，将自动重试"); }});
  },[]);
  const accounts:AccountSnapshot[] = dataReport?.accounts?.length
    ? dataReport.accounts
    : dataReport ? [{name:"Cloudflare",snapshot:dataReport,recent:dataReport.recent}] : [];
  const slot=(dataReport?.nextUpdateAt ?? 0) - 86_400_000;
  return <main className="console-main usage-main">
    <div className="usage-toolbar"><h1>Cloudflare 用量</h1></div>
    {message && <Alert className="console-alert" type="info" showIcon title={message}/>}
    {!dataReport && busy && <Skeleton active paragraph={{rows:5}}/>}
    {accounts.length > 0 && <div className="usage-accounts">
      {sortAccounts(accounts).map(account=><AccountUsage key={account.name} account={account} slot={slot}/>)}
    </div>}
  </main>;
}
