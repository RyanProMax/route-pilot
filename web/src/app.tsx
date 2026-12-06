import {
  Alert,
  App as AntApp,
  Button,
  ConfigProvider,
  Dropdown,
  Empty,
  Flex,
  Form,
  type FormInstance,
  Input,
  Layout,
  Radio,
  Select,
  Skeleton,
  Table,
  Tag,
  theme,
  Tooltip,
} from "antd";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion, useReducedMotion } from "motion/react";
import {
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  LogOut,
  Plus,
  Search,
  Moon,
  Sun,
} from "lucide-react";
import zhCN from "antd/locale/zh_CN";
import { componentTheme } from "./theme";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./beui/tabs";
import { SPRING_LAYOUT } from "./beui/ease";
import { StatusOverview } from "./status";
import type { InitialData } from "./data";
import { pollVisible } from "./polling";
import type { HostLoad } from "./load";
import mark from "./assets/routepilot-mark.svg";
import { LoginOptions } from "./login-options";
import { RouteDrawer, useRouteDrawer, type DrawerEntry } from "./route-drawer";
import "./status.css";
import "./app.css";

type SubscriptionAddresses = { clash: string; shadowrocket: string };
type SubscriptionRead = { key: string; urls: SubscriptionAddresses } | { key: string; failed: true };
const ADDRESS_REUSE_MS = 60_000;

type CredentialForm = { label?: string; expiryMode: "permanent" | "deadline"; deadline?: string };
function subscriptionURL(value: unknown, filename: "clash.yaml" | "shadowrocket.txt") {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.origin !== location.origin || url.username || url.password || url.search || url.hash ||
        !/^\/sub\/[A-Za-z0-9_-]{43}\/(clash\.yaml|shadowrocket\.txt)$/.test(url.pathname) ||
        !url.pathname.endsWith("/" + filename)) return null;
    return url.href;
  } catch { return null; }
}

function localDateTime(seconds: number) {
  const date=new Date(seconds*1000);
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

function ExpiryFields({form}: {form:FormInstance<CredentialForm>}) {
  const mode = Form.useWatch("expiryMode",form);
  const { token } = theme.useToken();
  return <>
    <Form.Item name="expiryMode" label="有效期" initialValue="permanent">
      <Radio.Group className="choice-buttons" optionType="button" buttonStyle="solid" options={[{value:"permanent",label:"永久"},{value:"deadline",label:"自定义"}]} />
    </Form.Item>
    {mode === "deadline" && <Form.Item name="deadline" label="到期时间" rules={[{
      validator:(_, value) => value && new Date(value).getTime() >= Date.now()+60000
        ? Promise.resolve() : Promise.reject(new Error("请选择至少一分钟后的到期时间")),
    }]}><Input className="credential-deadline" type="datetime-local" style={{ height: token.controlHeight }} /></Form.Item>}
  </>;
}
const formExpiry = (values:CredentialForm) =>
  values.expiryMode === "deadline" ? Math.floor(new Date(values.deadline!).getTime()/1000) : null;

type Page = "overview" | "credentials" | "activity" | "cloudflare";
const CloudflareUsage = lazy(() => import("./cloudflare-usage").then(m => ({default:m.CloudflareUsage})));
const clientLabels = { shadowrocket: "Shadowrocket", clash: "Clash Verge" } as const;
type ClientUsage = { client: keyof typeof clientLabels; at: number | null; uplink: number | null; downlink: number | null; gaps: number };
type Credential = {
  clientUsage?: ClientUsage[];
  id: string;
  label: string;
  client: string;
  created: number;
  updated: number;
  revoked: boolean;
  expires_at?: number | null;
  expired?: boolean;
  online: boolean | null;
  has_subscription: boolean;
  download_revoked: boolean;
  uplink: number | null;
  downlink: number | null;
  at: number | null;
  gaps?: number;
  since?: number;
};
type Job = {
  id: string;
  action: string;
  device_id: string;
  state: string;
  created: number;
  finished: number | null;
  error: string | null;
  payload: { label?: string };
};
type Event = { at: number; action: string; device_id: string; outcome: string };
type ConsoleData = {
  at: number;
  month: string;
  account: { email: string; role: string };
  instance: { id: string; name: string; country: string };
  reportedAt: number | null;
  freshFor?: number;
  serviceHealthy: boolean;
  load: HostLoad | null;
  connections: number | null;
  controlReady: boolean;
  controlSeen: number | null;
  credentials: Credential[];
  jobs: Job[];
  events: Event[];
};
function addressVersion(data: ConsoleData | null, id: string, now: number) {
  const row = data?.credentials.find(item => item.id === id);
  if (data?.account.role !== "admin" || !row?.has_subscription || row.revoked || row.download_revoked ||
      row.expired || (row.expires_at && now >= row.expires_at)) return "";
  const job = data.jobs.find(item => item.device_id === id && ["rotate", "publish"].includes(item.action));
  if (job?.state === "queued" || job?.state === "running") return "";
  return JSON.stringify([data.account.email, id, row.updated, row.expires_at, job?.id, job?.state]);
}
const titles: Record<Page, string> = {
  overview: "运行概览",
  credentials: "凭证管理",
  activity: "操作记录",
  cloudflare: "Cloudflare 用量",
};
const actionNames: Record<string, string> = {
  create: "创建凭证",
  rename: "修改名称",
  revoke: "停用凭证",
  delete: "删除凭证",
  rotate: "重置订阅地址",
  publish: "生成订阅",
  access: "查看订阅",
  set_expiry: "设置有效期",
};
const stateNames: Record<string, string> = {
  queued: "等待执行",
  running: "执行中",
  done: "已完成",
  failed: "失败",
};
const errorNames: Record<string, string> = {
  label_conflict: "名称已存在",
  unknown_credential: "凭证不存在或已撤销",
  apply_failed: "节点执行失败",
  agent_timeout: "节点响应超时",
};
const bytes = (n: number | null) => {
  if (n === null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1000 && i < 4) {
    n /= 1000;
    i++;
  }
  return (
    new Intl.NumberFormat("zh-CN", { maximumFractionDigits: i ? 2 : 0 }).format(
      n,
    ) +
    " " +
    units[i]
  );
};
const time = (n: number | null) =>
  n
    ? new Intl.DateTimeFormat("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(n * 1000)
    : "—";
const pageFromURL = (): Page => {
  const v = new URLSearchParams(location.search).get("view");
  return v === "credentials" || v === "activity" || v === "cloudflare" ? v : "overview";
};
const requestId = () => crypto.randomUUID().replaceAll("-", "");
const msg: Record<string, string> = {
  "Name already exists": "这个名称已被使用",
  "Operation in progress": "该凭证有未完成的操作",
  "Credential unavailable": "凭证不存在或已失效",
  "Invalid expiry": "请选择至少一分钟后的到期时间",
  "Control agent unavailable": "节点尚未连接管理服务",
  "Operation conflict": "操作冲突，请刷新后重试",
  "Publish subscription first": "请先生成订阅地址",
  "Credential limit reached": "已达到凭证数量上限",
};
function Brand({ onHome }: { onHome: () => void }) {
  return (
    <a href="/" className="console-brand" aria-label="Route Pilot 状态首页" onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onHome();
    }}>
      <img src={mark} width={32} height={32} alt="" />
      <span>Route Pilot</span>
    </a>
  );
}

const navigationPages = ["overview", "credentials", "cloudflare"] as const;
type NavigationPage = (typeof navigationPages)[number];

function AdminNavigation({ current, navigate }: { current: NavigationPage; navigate: (value: Page) => void }) {
  const reduceMotion = useReducedMotion();
  return <nav className="app-navigation" aria-label="管理导航">
    <motion.span className="app-navigation-pill" aria-hidden="true" layout={!reduceMotion}
      transition={{ layout: SPRING_LAYOUT }} style={{ gridColumn: navigationPages.indexOf(current) + 1, borderRadius: 999 }}/>
    {navigationPages.map((item, index) => (
      <a key={item} href={item === "overview" ? "/" : "/?view=" + item} style={{ gridColumn: index + 1 }}
        aria-current={item === current ? "page" : undefined}
        onKeyDown={event => {
          const links = event.currentTarget.parentElement!.querySelectorAll("a");
          const next = event.key === "ArrowRight" ? (index + 1) % links.length
            : event.key === "ArrowLeft" ? (index + links.length - 1) % links.length : undefined;
          if (next !== undefined) { event.preventDefault(); links[next].focus(); }
        }}
        onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigate(item);
        }}>{item === "overview" ? "首页" : titles[item]}</a>
    ))}
  </nav>;
}

function RoutePilotApp({ initial, startup, initialAuth, light, toggleTheme }: { initial: InitialData; startup?: Promise<InitialData>; initialAuth: boolean | null; light: boolean; toggleTheme: () => void }) {
  const { message, modal } = AntApp.useApp();
  const [data, setData] = useState<ConsoleData | null>(null),
    [auth, setAuth] = useState(initialAuth),
    [ready, setReady] = useState<boolean | null | "unreachable">(null);
  const [page, setPage] = useState<Page>(pageFromURL),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const [manageForm] = Form.useForm<CredentialForm>();
  const [form] = Form.useForm<CredentialForm>(),
    [saving, setSaving] = useState(false),
    [accessResult, setAccessResult] = useState<SubscriptionRead | null>(null),
    [accessAttempt, setAccessAttempt] = useState(0),
    [copyKey, setCopyKey] = useState("");
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const { entry: drawer, openDrawer, closeDrawer, resetDrawer, skipExitMotion } =
    useRouteDrawer(auth === true, !saving);
  const initializedForm = useRef<DrawerEntry | null>(null);
  const lastFormEdit = useRef<Credential | null>(null);
  const lastFormKind = useRef<"create" | "rename">("create");
  const formOpen = drawer?.kind === "create" || drawer?.kind === "rename";
  const formKind = !drawer || drawer.kind === "subscription" ? lastFormKind.current : drawer.kind;
  const currentEdit = drawer?.kind === "rename" ? data?.credentials.find(row => row.id === drawer.id) : null;
  const editing = formOpen ? currentEdit : lastFormEdit.current;
  const accessId = drawer?.kind === "subscription" ? drawer.id : null;
  const accessRow = data?.credentials.find(row => row.id === accessId);
  const access = accessRow ? { row: accessRow } : null;
  const accessExpired = Boolean(accessRow?.expired || accessRow?.expires_at && now>=accessRow.expires_at);
  const canAccess = Boolean(accessRow?.has_subscription && !accessRow.revoked && !accessRow.download_revoked && !accessExpired);
  const version = accessId ? addressVersion(data, accessId, now) : "";
  const accessKey = version ? JSON.stringify([version, accessAttempt]) : "";
  const addressCache = useRef<{ id: string; version: string; urls: SubscriptionAddresses; until: number } | null>(null);
  const currentAccessResult = accessResult?.key === accessKey ? accessResult : null;
  const addresses = currentAccessResult && "urls" in currentAccessResult ? currentAccessResult.urls : null;
  const addressError = currentAccessResult && "failed" in currentAccessResult;
  const deadline = accessRow?.expires_at;
  const [loginError, setLoginError] = useState(() => {
    const value = new URLSearchParams(location.search).get("login");
    return (
      (
        {
          denied: "该 Google 账号没有管理员权限",
          expired: "登录已过期，请重新登录",
          failed: "登录未完成，请重试",
          cancelled: "已取消登录",
          unavailable: "Google 登录尚未配置",
        } as Record<string, string>
      )[value ?? ""] ?? ""
    );
  });
  const [loginOpen, setLoginOpen] = useState(() => new URLSearchParams(location.search).has("login") || (initialAuth === false && pageFromURL() !== "overview"));
  const sessionEpoch = useRef(0);
  const wasAuthenticated = useRef(initialAuth === true);
  const confirmation = useRef<ReturnType<typeof modal.confirm> | null>(null);
  function forgetSession(prompt = false) {
    sessionEpoch.current++;
    addressCache.current = null;
    if (wasAuthenticated.current && formOpen) form.resetFields();
    wasAuthenticated.current = false;
    setAuth(false); setData(null); resetDrawer(); setAccessResult(null);
    setSearch(""); setFilter("all"); setCopyKey("");
    confirmation.current?.destroy(); confirmation.current = null;
    setPage("overview"); history.replaceState(null, "", "/");
    if (prompt) { setLoginError("登录已过期，请重新登录"); setLoginOpen(true); }
  }
  useEffect(() => {
    const update = () => setNow(Date.now() / 1000);
    const timer = setInterval(update, 15_000);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', update); window.removeEventListener('offline', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("login")) history.replaceState(null, "", "/");
    const pop = () => setPage(pageFromURL());
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    if (!loginOpen) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function metadata() {
      try {
        const response = await fetch("/private/auth", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const next = await response.json();
        if (next.provider !== "google") throw Error();
        if (!controller.signal.aborted) setReady(next.ready === true);
      } catch {
        if (!controller.signal.aborted) {
          setReady("unreachable");
          timer = setTimeout(metadata, 15000);
        }
      }
    }
    void metadata();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [loginOpen]);
  useEffect(() => pollVisible(async signal => {
    const epoch = sessionEpoch.current;
    const response = await fetch("/private/console", { cache: "no-store", signal });
    if (signal.aborted || epoch !== sessionEpoch.current) return false;
    if (response.status === 401 || response.status === 403) {
      const prompt = wasAuthenticated.current;
      const requested = pageFromURL();
      forgetSession(prompt);
      if (requested !== "overview" && !prompt) {
        setPage(requested);
        history.replaceState(null, "", "/?view=" + requested);
        setLoginOpen(true);
      }
      return false;
    }
    if (!response.ok) throw Error();
    const next = await response.json();
    if (signal.aborted || epoch !== sessionEpoch.current) return false;
    if (next.account?.role !== "admin") { forgetSession(); return false; }
    wasAuthenticated.current = true;
    setData(next); setAuth(true); setError(""); setLoginOpen(false);
    return next.jobs.some((job: Job) => ["queued", "running"].includes(job.state)) ? 5000 : 30000;
  }, { onError: () => setError("暂时无法读取管理数据，请稍后重试") }), [revision]);
  async function api(path: string, body?: unknown, signal?: AbortSignal) {
    const epoch = sessionEpoch.current;
    const r = await fetch(path, {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    if (signal?.aborted || epoch !== sessionEpoch.current) throw Error("登录状态已变化");
    if (r.status === 401 || r.status === 403) {
      forgetSession(true);
      throw Error("登录已过期，请重新登录");
    }
    const next = await r.json();
    if (signal?.aborted || epoch !== sessionEpoch.current) throw Error("登录状态已变化");
    if (!r.ok) throw Error(msg[next.error] ?? "操作未完成，请重试");
    return next;
  }
  async function login() {
    setBusy(true);
    setLoginError("");
    try {
      const response = await fetch("/private/auth/google/start", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw Error();
      const r = await response.json();
      const u = new URL(r.authorizationUrl);
      if (
        u.origin !== "https://accounts.google.com" ||
        u.pathname !== "/o/oauth2/v2/auth"
      )
        throw Error();
      location.assign(u.href);
    } catch {
      setLoginError("暂时无法发起 Google 登录，请重试");
      setBusy(false);
    }
  }
  async function loginLocally() {
    setBusy(true);
    setLoginError("");
    try {
      const response = await fetch("/__dev/session", { method: "POST", cache: "no-store" });
      if (!response.ok) throw Error();
      setRevision(value => value + 1);
    } catch {
      setLoginError("本地登录失败，请重试");
    } finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    sessionEpoch.current++;
    try {
      const r = await fetch("/private/session", {
        method: "DELETE",
        cache: "no-store",
      });
      if (!r.ok) throw Error();
      forgetSession();
      setLoginOpen(false);
    } catch {
      message.error("退出失败，请重试");
    } finally {
      setBusy(false);
      setRevision((x) => x + 1);
    }
  }
  function navigate(value: Page) {
    if (value === page) return;
    setPage(value);
    history.pushState(
      null,
      "",
      value === "overview" ? "/" : "/?view=" + value,
    );
  }
  function openForm(row: Credential | null) {
    openDrawer(row ? { kind: "rename", id: row.id } : { kind: "create" });
  }
  useEffect(() => {
    if (!formOpen) {
      initializedForm.current = null;
      return;
    }
    if (drawer === initializedForm.current || (formKind !== "create" && !currentEdit)) return;
    initializedForm.current = drawer;
    lastFormEdit.current = currentEdit ?? null;
    lastFormKind.current = formKind;
    form.resetFields();
    form.setFieldsValue({label:currentEdit?.label ?? "",expiryMode:currentEdit?.expires_at ? "deadline" : "permanent",
      deadline:currentEdit?.expires_at ? localDateTime(currentEdit.expires_at) : undefined});
  }, [drawer, formOpen, formKind, currentEdit, form]);
  async function submit(values: CredentialForm) {
    setSaving(true);
    try {
      await api("/private/credentials", {
        requestId: requestId(),
        action: formKind,
        deviceId: editing?.id,
        label: values.label?.trim(),
        ...(formKind === "create" ? {expiresAt:formExpiry(values)} : {}),
      });
      closeDrawer(drawer);
      setRevision((x) => x + 1);
      message.success("已提交，等待节点执行");
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    if (!accessId) return;
    manageForm.setFieldsValue({expiryMode:deadline ? "deadline" : "permanent",deadline:deadline ? localDateTime(deadline) : undefined});
  }, [accessId,deadline,manageForm]);
  async function saveExpiry(values:CredentialForm) {
    if (!accessId) return;
    setSaving(true);
    try {
      await api("/private/credentials", {requestId:requestId(),action:"set_expiry",deviceId:accessId,expiresAt:formExpiry(values)});
      if (addressCache.current?.id === accessId) addressCache.current = null;
      setRevision(x=>x+1);
      message.success("已提交");
    } catch (e) {
      message.error((e as Error).message);
    } finally {setSaving(false);}
  }
  function operation(row: Credential, action: string) {
    const details: Record<string, string> = {
      revoke: "停用后无法恢复，订阅地址和已导入的配置都将失效。",
      delete: "删除后无法恢复，订阅地址和已导入的配置都将失效。",
      rotate:
        "旧订阅地址将在执行完成后失效，需要在客户端更新订阅地址。已导入的节点仍可连接。",
      publish: "为当前凭证生成客户端订阅，保留已有节点身份。",
    };
    confirmation.current = modal.confirm({
      title: actionNames[action],
      content: (
        <>
          <strong>{row.label}</strong>
          <p>{details[action]}</p>
        </>
      ),
      okText: action === "delete" ? "确认删除" : action === "revoke" ? "确认停用" : "确认",
      cancelText: "取消",
      okButtonProps: { danger: action === "revoke" || action === "delete" },
      async onOk() {
        try {
          const id = requestId();
          await api("/private/credentials", { requestId: id, action, deviceId: row.id });
          if (addressCache.current?.id === row.id) addressCache.current = null;
          if (action === "rotate" || action === "publish") {
            setAccessResult(null);
            setData(current => current && {...current, jobs: [{ id, action, device_id: row.id,
              state: "queued", created: Math.floor(Date.now() / 1000), finished: null, error: null, payload: {} },
              ...current.jobs.filter(job => job.id !== id)]});
          }
          if (action === "delete") closeDrawer(drawer);
          if (action === "revoke" || action === "delete") {
            // The server disables downloads when the job is accepted, before the list polls.
            setData(current => current && {...current, credentials: current.credentials.map(item =>
              item.id === row.id ? {...item, download_revoked: true} : item)});
            setAccessResult(null);
          }
          setRevision((x) => x + 1);
          message.success("操作已提交");
        } catch (e) {
          message.error((e as Error).message);
          throw e;
        }
      },
    });
  }
  function showAccess(row: Credential) {
    openDrawer({ kind: "subscription", id: row.id });
  }
  useEffect(() => {
    const cached = addressCache.current;
    if (cached && (auth !== true || Date.now() >= cached.until ||
        addressVersion(data, cached.id, Date.now() / 1000) !== cached.version)) addressCache.current = null;
  }, [auth, data, now]);
  useEffect(() => {
    setCopyKey("");
    const cached = addressCache.current;
    if (auth !== true || !accessId || !version) { setAccessResult(null); return; }
    if (cached?.id === accessId && cached.version === version && Date.now() < cached.until) {
      setAccessResult({ key: accessKey, urls: cached.urls });
      return;
    }
    setAccessResult(null);
    const request = new AbortController();
    // Only ask for the selected credential; the list never contains bearer URLs.
    void api("/private/credentials/" + accessId + "/access", undefined, request.signal).then(result => {
      const clash = subscriptionURL(result?.urls?.["clash.yaml"], "clash.yaml");
      const shadowrocket = subscriptionURL(result?.urls?.["shadowrocket.txt"], "shadowrocket.txt");
      if (!clash || !shadowrocket) throw Error();
      if (!request.signal.aborted) {
        const urls = { clash, shadowrocket };
        addressCache.current = { id: accessId, version, urls, until: Date.now() + ADDRESS_REUSE_MS };
        setAccessResult({ key: accessKey, urls });
      }
    }).catch(() => {
      if (!request.signal.aborted) setAccessResult({ key: accessKey, failed: true });
    });
    return () => request.abort();
  }, [accessId, auth, version, accessKey]);
  async function copy(name: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyKey(name);
      setTimeout(() => setCopyKey(""), 1800);
    } catch {
      message.error("复制失败，请手动选择地址");
    }
  }
  const controlFresh = !!data?.controlSeen && data.at - data.controlSeen <= 150;
  const jobFor = (id: string) => data?.jobs.find((j) => j.device_id === id);
  const pending = (id: string) =>
    ["queued", "running"].includes(jobFor(id)?.state ?? "");
  const isExpired = (row:Credential) => Boolean(row.expired || row.expires_at && now>=row.expires_at);
  function status(row: Credential) {
    if (isExpired(row)) return <Tag>已到期</Tag>;
    const job = jobFor(row.id);
    if (pending(row.id))
      return (
        <Tag color="processing">
          {job?.state === "running" ? "执行中" : "待同步"}
        </Tag>
      );
    if (job?.state === "failed")
      return (
        <Tooltip title={errorNames[job.error ?? ""] ?? "操作失败"}>
          <Tag color="error">操作失败</Tag>
        </Tooltip>
      );
    if (row.revoked) return <Tag>已停用</Tag>;
    if (row.download_revoked) return <Tag color="warning">订阅已停用</Tag>;
    return <Tag color="success">有效</Tag>;
  }
  const rows = (data?.credentials ?? []).filter(
    (r) =>
      (!search || r.label.toLowerCase().includes(search.toLowerCase())) &&
      (filter === "all" ||
        (filter === "active" && !r.revoked && !isExpired(r)) ||
        (filter === "expired" && isExpired(r)) || (filter === "revoked" && r.revoked && !isExpired(r))),
  );
  const hasClientUsage = rows.some(row => Boolean(row.clientUsage?.length));
  function credentialActions(row:Credential) {
    return <Flex justify="flex-end" onClick={event=>event.stopPropagation()}>
      <Button type="text" size="small" aria-label={"管理 "+row.label} onClick={()=>showAccess(row)}>管理</Button>
    </Flex>;
  }
  const columns = [
    {
      title: "凭证",
      key: "name",
      render: (_: unknown, r: Credential) => (
        <div className="credential-name">
          <span className="credential-icon">
            <KeyRound size={17} />
          </span>
          <div>
            <strong>{r.label}</strong>
            {!r.clientUsage && r.client !== "pair" && <small>{clientLabels[r.client === "clash" ? "clash" : "shadowrocket"]}</small>}
          </div>
        </div>
      ),
    },
    {
      title: "状态",
      key: "status",
      width: 115,
      render: (_: unknown, r: Credential) => status(r),
    },
    {
      title: "本月用量",
      key: "usage",
      width: 160,
      render: (_: unknown, r: Credential) => (
        <Tooltip
          title={
            r.at
              ? `上行 ${bytes(r.uplink)} · 下行 ${bytes(r.downlink)}${r.gaps ? " · 重启前存在未采样区间" : ""}`
              : undefined
          }
        >
          <span className="number">
            {r.at ? bytes((r.uplink ?? 0) + (r.downlink ?? 0)) : "—"}
            {r.gaps ? " *" : ""}
          </span>
        </Tooltip>
      ),
    },
    { title:"有效期", key:"expiry", width:150, render:(_:unknown,r:Credential) => r.expires_at ? time(r.expires_at) : "永久" },
    { title: "创建时间", dataIndex: "created", width: 150, render: time },
    {
      title: "",
      key: "action",
      width: 150,
      render: (_: unknown, r: Credential) => credentialActions(r),
    },
  ];
  const subscriptionField = (key:string, name:string, url:string | null) => (
    <section key={key}>
      <h4>{name}</h4>
      <div className="subscription-address">
        <Input.TextArea value={url ?? ""} readOnly disabled={!url} autoSize={{minRows:2,maxRows:3}} aria-label={name + "订阅地址"} />
        <Tooltip title={copyKey === key ? "已复制" : "复制地址"}>
          <Button type="text" icon={copyKey === key ? <Check size={15}/> : <Copy size={15}/>}
            disabled={!url} onClick={() => url && void copy(key,url)} aria-label={"复制" + name + "地址"} />
        </Tooltip>
      </div>
    </section>
  );
  function fullShadowrocketURL(legacy:string, label:string) {
    const url = new URL(legacy);
    const name = label.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} _.'()-]/gu, "_")
      .replace(/^[. ]+|[. ]+$/g, "").replace(/ +/g, "-");
    const filename = name ? "Route-Pilot-" + name + ".conf" : "Route-Pilot.conf";
    url.pathname=url.pathname.replace(/^\/sub\/([A-Za-z0-9_-]{43})\/shadowrocket\.txt$/, (_, token) => "/profile/" + token + "/" + encodeURIComponent(filename));
    return url.toString();
  }
  const isAdmin = auth === true;
  const checkingSession = auth === null;
  const activePage = isAdmin || checkingSession ? page : "overview";
  const localLogin = ready === false && import.meta.env.DEV && import.meta.env.ROUTEPILOT_LOCAL_LOGIN;
  const loginNotice = loginError || (ready === "unreachable" ? "暂时无法连接登录服务，正在重试"
    : ready === false && !localLogin ? "Google 登录尚未配置" : "");
  return (
    <Layout className="site-layout">
      <Layout className="site-body status-page">
        <header className="site-header app-header">
          <Brand onHome={() => navigate("overview")} />
          {isAdmin && <AdminNavigation current={activePage === "activity" ? "credentials" : activePage} navigate={navigate}/>}
          <div className="header-actions">
          <Button shape="circle" type="text" className="theme-button" onClick={toggleTheme}
            aria-label={light ? "切换到深色主题" : "切换到浅色主题"} title={light ? "切换到深色主题" : "切换到浅色主题"}
            icon={light ? <Moon size={17} /> : <Sun size={18} />} />
          {checkingSession ? <span className="session-placeholder" role="status" aria-label={error ? "暂时无法确认登录状态，正在重试" : "正在确认登录状态"} /> : isAdmin ? <Dropdown
            trigger={["click"]}
            menu={{
              items: [
                ...(data ? [{ key: "account", label: data.account.email, disabled: true }] : []),
                {
                  key: "logout",
                  icon: <LogOut size={15} />,
                  label: "退出登录",
                },
              ],
              onClick: ({ key }) => { if (key === "logout") void logout(); },
            }}
          >
            <Button type="text" className="account-button" aria-label="用户菜单" loading={busy}>
              <span>管理员</span>
              <ChevronDown size={13} strokeWidth={1.65} aria-hidden="true" />
            </Button>
          </Dropdown> : <LoginOptions open={loginOpen} local={Boolean(localLogin)} busy={busy}
            available={ready === true || Boolean(localLogin)} notice={loginNotice}
            onOpenChange={open => { setLoginOpen(open); if (!open) setLoginError(""); }}
            onLogin={localLogin ? loginLocally : login} />}
          </div>
        </header>
        <StatusOverview initial={initial} pending={startup} privateNode={isAdmin ? data : null} hidden={activePage !== 'overview'} />
        {checkingSession && activePage !== 'overview' && <main className="console-main" aria-busy={!error}>
          <h1>{titles[activePage]}</h1>
          {error ? <Alert className="console-alert" title={error} type="warning" showIcon /> :
            <div className="console-loading"><Skeleton active paragraph={{ rows: 4 }} /></div>}
        </main>}
        {isAdmin && activePage === 'cloudflare' && <Suspense fallback={<main className="console-main"><Skeleton active /></main>}>
          <CloudflareUsage onExpired={() => forgetSession(true)} />
        </Suspense>}
        {isAdmin && (activePage === 'credentials' || activePage === 'activity') && <main className="console-main">
          <h1>{titles[page]}</h1>
          {error && !data && (
            <Alert
              className="console-alert"
              title={error}
              type="warning"
              showIcon
            />
          )}
          {data && (error || !navigator.onLine || now - data.at > 150) && <div className="snapshot-note" role="status">上次数据 · {time(data.at)}</div>}
          {!data ? (
            <div className="console-loading">
              <Skeleton active paragraph={{ rows: 3 }} />
              <Skeleton active paragraph={{ rows: 6 }} />
            </div>
          ) : (
            <Tabs value={page} onValueChange={key => navigate(key as Page)}>
              <div className="credential-tabs">
                <TabsList wrapperClassName="pill-group" className="pill-list" aria-label="凭证视图">
                  <TabsTrigger value="credentials">全部凭证</TabsTrigger>
                  <TabsTrigger value="activity">操作记录</TabsTrigger>
                </TabsList>
                {page === 'credentials' && <Button type="primary" icon={<Plus size={17} />}
                  disabled={!data.controlReady} onClick={() => openForm(null)}>创建凭证</Button>}
              </div>
              <TabsContent value="credentials">{page === "credentials" && (
                <section className="console-panel credentials-panel">
                  {!controlFresh && (
                    <Alert
                      title="节点管理任务尚未连接，提交的操作将等待执行。"
                      type="warning"
                      showIcon
                    />
                  )}
                  <div className="table-toolbar">
                    <Input
                      prefix={<Search size={16} />}
                      placeholder="搜索凭证名称"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      allowClear
                      aria-label="搜索凭证"
                    />
                    <Select
                      value={filter}
                      onChange={setFilter}
                      aria-label="筛选凭证状态"
                      options={[
                        { value: "all", label: "全部状态" },
                        { value: "active", label: "有效凭证" },
                        { value: "expired", label: "已到期" },
                        { value: "revoked", label: "已停用" },
                      ]}
                    />
                    <span>{rows.length} 个凭证</span>
                  </div>
                  <Table<Credential>
                    rowKey="id"
                    columns={columns}
                    dataSource={rows}
                    rowClassName={row => row.clientUsage?.length ? "credential-expandable-row" : ""}
                    expandable={hasClientUsage ? {
                      expandRowByClick: true,
                      rowExpandable: row => Boolean(row.clientUsage?.length),
                      expandedRowRender: row => <div className="device-usage-details">
                        <div className="device-usage-grid device-usage-head"><span>客户端</span><span>上行</span><span>下行</span><span>本月合计</span></div>
                        {row.clientUsage?.map(usage => <div className="device-usage-grid" key={usage.client}>
                          <strong>{clientLabels[usage.client]}</strong>
                          <span>{usage.at != null ? bytes(usage.uplink) : "—"}</span>
                          <span>{usage.at != null ? bytes(usage.downlink) : "—"}</span>
                          <span title={usage.gaps ? "重启前存在未采样区间" : undefined}>{usage.at != null ? bytes((usage.uplink ?? 0) + (usage.downlink ?? 0)) : "—"}{usage.gaps ? " *" : ""}</span>
                        </div>)}
                      </div>,
                    } : undefined}
                    scroll={{ x: 910 }}
                    pagination={{
                      pageSize: 10,
                      hideOnSinglePage: true,
                      showSizeChanger: false,
                    }}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description={search ? "没有匹配的凭证" : "还没有凭证"}
                        />
                      ),
                    }}
                  />
                </section>
              )}</TabsContent>
              <TabsContent value="activity">{page === "activity" && (
                <section className="console-panel activity-panel">
                  <Table<Job>
                    rowKey="id"
                    dataSource={[
                      ...data.jobs,
                      ...data.events
                        .filter((e) => e.action === "access")
                        .map((e, i) => ({
                          id: "access-" + e.at + "-" + i,
                          action: e.action,
                          device_id: e.device_id,
                          state: "done",
                          created: e.at,
                          finished: e.at,
                          error: null,
                          payload: {},
                        })),
                    ].sort((a, b) => b.created - a.created)}
                    scroll={{ x: 720 }}
                    pagination={{
                      pageSize: 12,
                      hideOnSinglePage: true,
                      showSizeChanger: false,
                    }}
                    columns={[
                      {
                        title: "操作",
                        dataIndex: "action",
                        render: (v: string) => actionNames[v],
                      },
                      {
                        title: "凭证",
                        render: (_, r) =>
                          data.credentials.find((c) => c.id === r.device_id)
                            ?.label ??
                          r.payload.label ??
                          "凭证",
                      },
                      {
                        title: "状态",
                        dataIndex: "state",
                        render: (v: string) => (
                          <Tag
                            color={
                              v === "failed"
                                ? "error"
                                : v === "done"
                                  ? "success"
                                  : "processing"
                            }
                          >
                            {stateNames[v]}
                          </Tag>
                        ),
                      },
                      { title: "提交时间", dataIndex: "created", render: time },
                      {
                        title: "完成时间",
                        dataIndex: "finished",
                        render: time,
                      },
                      {
                        title: "结果",
                        render: (_, r) =>
                          r.error
                            ? (errorNames[r.error] ?? "执行失败")
                            : r.state === "done"
                              ? "已生效"
                              : "等待节点确认",
                      },
                    ]}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="暂无操作记录"
                        />
                      ),
                    }}
                  />
                </section>
              )}</TabsContent>
            </Tabs>
          )}
        </main>}
      </Layout>
      <RouteDrawer
        title={formKind === "rename" ? "修改凭证名称" : "创建凭证"}
        open={isAdmin && formOpen && (formKind === "create" || !!currentEdit)}
        onClose={() => !saving && closeDrawer()}
        skipExitMotion={skipExitMotion}
        size={440}
        footer={
          <div className="credential-drawer-footer">
            <Button disabled={saving} onClick={() => closeDrawer()}>
              取消
            </Button>
            <Button
              type="primary"
              loading={saving}
              onClick={() => form.submit()}
            >
              {formKind === "create" ? "创建凭证" : "保存"}
            </Button>
          </div>
        }
      >
        <Form form={form} layout="vertical" onFinish={submit}>
          <Form.Item
            name="label"
            label="凭证名称"
            rules={[
              { required: true, whitespace: true, message: "请输入凭证名称" },
              { max: 80, message: "最多 80 个字符" },
            ]}
          >
            <Input
              placeholder="输入凭证名称"
              maxLength={80}
              autoComplete="off"
            />
          </Form.Item>
          {formKind === "create" && <ExpiryFields form={form}/>}
        </Form>
      </RouteDrawer>
      <RouteDrawer
        title={access?.row.label ?? "管理凭证"}
        open={isAdmin && !!access}
        onClose={() => !saving && closeDrawer()}
        skipExitMotion={skipExitMotion}
        rootClassName="subscription-drawer"
        size={520}
        footer={access && <div className="credential-drawer-footer credential-drawer-footer--manage">
          {(!access.row.clientUsage || access.row.client === "pair") && <>
            <Button disabled={saving || access.row.revoked || accessExpired || pending(access.row.id)} onClick={()=>openForm(access.row)}>改名</Button>
            <Button disabled={saving || !canAccess || pending(access.row.id)} onClick={()=>operation(access.row,"rotate")}>重置地址</Button>
          </>}
          <Button danger disabled={saving || access.row.revoked || accessExpired || pending(access.row.id)} onClick={()=>operation(access.row,"revoke")}>停用</Button>
          <Button danger disabled={saving || pending(access.row.id)} onClick={()=>operation(access.row,"delete")}>删除</Button>
          {!access.row.revoked && !accessExpired && <Button type="primary" loading={saving} disabled={pending(access.row.id)} onClick={()=>manageForm.submit()}>保存</Button>}
        </div>}
      >
        {access && <>
          <section className="credential-drawer-section" aria-label="订阅地址">
            <h3>订阅地址</h3>
            {canAccess ?
              <>
                <div className="subscription-links" aria-busy={!addresses && !addressError}>
                  {subscriptionField("clash.yaml", "Clash Verge", addresses?.clash ?? null)}
                  {subscriptionField("shadowrocket.conf", "Shadowrocket", addresses ? fullShadowrocketURL(addresses.shadowrocket, access.row.label) : null)}
                </div>
                {addressError && <Button onClick={() => setAccessAttempt(n => n + 1)}>重试读取地址</Button>}
              </>
            : access.row.revoked || accessExpired || access.row.download_revoked ? status(access.row)
              : <Button disabled={pending(access.row.id) || Boolean(access.row.clientUsage && access.row.client !== "pair")} onClick={()=>operation(access.row,"publish")}>生成订阅</Button>}
          </section>
          <Form form={manageForm} layout="vertical" onFinish={saveExpiry} disabled={access.row.revoked || accessExpired || pending(access.row.id)}>
            <ExpiryFields form={manageForm}/>
          </Form>
        </>}
      </RouteDrawer>
    </Layout>
  );
}
function ThemedApp({ initial, startup, initialAuth }: { initial: InitialData; startup?: Promise<InitialData>; initialAuth: boolean | null }) {
  const [light, setLight] = useState(document.documentElement.dataset.theme === 'light');
  const theme = useMemo(() => componentTheme(light), [light]);
  function toggleTheme() {
    const next = light ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('routepilot-theme', next); } catch { /* Storage is optional. */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'light' ? '#ffffff' : '#000000');
    setLight(!light);
  }
  return <ConfigProvider theme={theme} locale={zhCN} tag={{ variant: "outlined" }}>
      <AntApp><RoutePilotApp initial={initial} startup={startup} initialAuth={initialAuth} light={light} toggleTheme={toggleTheme} /></AntApp>
    </ConfigProvider>;
}
export function mount(initial: InitialData, startup?: Promise<InitialData>) {
  const root = document.getElementById("root")!;
  const session = root.dataset.session;
  createRoot(root).render(<ThemedApp initial={initial} startup={startup} initialAuth={session === "admin" ? true : session === "guest" ? false : null} />);
}
