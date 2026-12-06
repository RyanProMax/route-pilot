# 分流与 DNS

日常客户端默认规则模式：国内服务和局域网直连；需要固定出口的业务域名及出口核验域名先匹配独立 VPS 组。不要把“所有公网流量走代理”当作客户端完整验收。

## 规则顺序

1. 业务固定出口域名和核验域名 → 独立 VPS 组；失效时不得回落 DIRECT。
2. 回环、私网、链路本地地址 → DIRECT。
3. 通讯及媒体 CDN 的明确国内直连规则 → DIRECT。
4. 已验证规则集，保留顺序及 DIRECT/REJECT 动作，只把代理策略映射到独立 VPS 组。
5. GEOIP CN → DIRECT；最后的 MATCH 根据用户选定规则集保留。未明确选择时默认 VPS 出口。

不采用进程级全量直连替代域名规则，否则内嵌浏览器中的固定出口业务可能绕过约束。引用规则集时检查 RULE-SET、GEOSITE 等资源依赖，依赖不全必须报错，不能静默忽略。导入规则集仍是独立配置，不引入其节点、订阅更新地址、代理链或认证信息。

`scripts/routing.py` 提供中立规则编译与 DNS 设置。`render.py` 可读取 inventory 的 `routing_rules_file`（JSON 规则数组），将命名代理策略映射到生成的固定出口组。运行数据及外部规则数组留在私有工作目录，技能只记录规则逻辑，不记录提供者身份或凭据。

## DNS

- 国内直连域名使用国内解析器；直连最终连接通过 direct-nameserver 重新解析，避免使用海外 CDN 地址。
- 节点域名解析独立设置，防止解析依赖代理、代理又依赖解析的循环。
- 保留 TLS 证书验证；不复制私有 DNS URL、认证参数或 skip-cert-verify。
- fake-ip 对通讯域名发生兼容问题时设置明确例外，保留 DNS 劫持和缓存一致性。
- 配置与内核运行时都要检查；只修改磁盘文件不会自动改变已加载内核。

## 验收

备份 → 内核语法校验 → 独立配置落盘 → 通过客户端重新加载 → 查看实际连接规则/链路。至少覆盖国内站点、通讯媒体域名、固定出口查询和固定出口业务；专用 CLI listener 若固定绑定代理组，其行为与日常规则端口不同，不能混用验收。

国内请求命中 DIRECT；固定出口查询仍返回目标 IPv4；业务优先规则不能被 GEOIP CN 或默认直连覆盖。只关闭受影响域名的旧连接以触发重新匹配，不清空所有用户连接。应用内图片需实机重试，公共页面可达不能冒充某张图片已恢复。

参考：[Mihomo DNS](https://wiki.metacubex.one/en/config/dns/)、[规则优先级](https://wiki.metacubex.one/en/config/rules/)。Shadowrocket 原生规则使用 PROXY/FINAL 语法，配置模式和节点选择均需检查；不声称生成即已完成手机实测。

## 社区国内域名（2026-11）

Clash/Mihomo 使用 [MetaCubeX cn.mrs](https://github.com/MetaCubeX/meta-rules-dat/tree/meta/geo/geosite)，来源为 blackmatrix7 ChinaMax_Domain。`routepilot-cn` 是 domain/MRS HTTP provider，经固定出口组下载，间隔 86400 秒，同一个 provider 同时用于 RULE-SET 和 nameserver-policy。MetaCubeX 上游计划每日 UTC 22:30 构建；客户端周期检查是另一件事，二者均不保证内容每天变化。

Shadowrocket 使用 [ChinaMax_Domain.list](https://github.com/blackmatrix7/ios_rule_script/tree/master/rule/Shadowrocket/ChinaMax) 的原生 DOMAIN-SET 引用，不展开名单、不引入第三方完整配置。两端来自同一规则源，但构建时间及去重可能不同，不能保证逐项相同。直连域名使用 direct-dns-server；代理域名保留远端解析，必要的本地解析使用经默认代理的海外 DoH。规则配置必须单独导入/更新并启用配置模式；节点订阅更新不等于规则更新。手机的配置/规则自动更新由应用设置和系统后台刷新控制，不宣称导出已替用户启用或保证每24小时运行。

固定出口规则仍最先，国际 B 站、HoYoverse、TikTok 在宽泛国内规则前。导入规则保留相对顺序和个人策略/拒绝规则，社区集合在导入规则之后；未知域名最终走固定代理，GEOIP CN 使用 no-resolve，避免主动解析未知域名后意外直连。迁移旧订阅时，仅移除已核实错误的四条国内 B 站代理规则（biliapi.com、biliapi.net、bilibili.com、bilivideo.com），保留 bilibili.tv 和其余原有规则。不要把这一步变成通用的自动删除个人规则。

DNS 的显式域名与 keyword 规则按路由顺序编译成连续动作的 inline classical providers，再匹配国内 MRS。这样国际例外不会被旧 .cn 策略或国内 provider 抢先，也保留重叠个人例外的优先级。不增加代理组、不添加 DIRECT 兜底、不关闭证书校验。

隔离真实内核测试：

```sh
python3 tests/verify_mihomo_community.py --mihomo /path/to/mihomo --mrs /private/test/cn.mrs --mmdb /path/to/Country.mmdb
```

本测试只使用回环服务、虚拟代理、公开规则和临时目录，覆盖国内主站/CDN、国际例外、DNS、个人例外/REJECT、冷启动、缓存、HTTP失败、空/HTML/截断MRS、TLS证书拒绝及代理故障不直连。Mihomo v1.19.33 实测传输失败和这些格式错误保留旧缓存；无缓存且下载失败时社区集合为空，固定与未知流量仍代理。合法格式但错误分类的 MRS 仍会被接受；TLS和格式校验不等于内容审查，不承诺每次上游变更经过语义验收。

回滚：在控制 runner 锁内恢复本次备份的 routing.py、render.py 和私有 routing-rules.json，再通过现有管理控制台对相同有效凭证重新发布。客户端刷新配置，必要时恢复已有 provider 缓存；不轮换令牌、UUID、不重启节点。备份与诊断必须私有，不能入库或输出订阅地址。
