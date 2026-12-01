<div align="center">
<img alt="logo" height="120" src="./public/favicon.png" width="120"/>
<h2>今日热榜</h2>
<p>一个聚合热门数据的 API 接口</p>
</div>

## 🚩 特性

- 极快响应，便于开发
- 支持 RSS 模式和 JSON 模式
- 支持多种部署方式
- 简明的路由目录，便于新增

## 👀 主仓库

本仓库基于 [DailyHotApi](https://github.com/imsyy/DailyHotApi)，用于 `EdgeOne Makers` / `Vercel` 部署，更多信息请前往主仓库。

## ⚙️ EdgeOne Makers 部署

核心逻辑来自 npm 包 `dailyhot-api`，数据抓取依赖 Node.js 运行时，因此使用 **Cloud Functions**，不要使用 Edge Functions。

```
cloud-functions/
├── index.js          # 根路径 /
├── [[default]].js    # 其余全部路径
├── _handler.js       # 共享的入口，负责注入环境变量并加载应用
└── _hotapi/          # 本地覆写的接口（`_` 前缀不会被当成路由暴露）
    ├── app.js        # 请求分发：先走覆写路由，其余交给 dailyhot-api
    ├── user-agent.js # 按需注入 UA（默认不注入，见 UA 一节）
    ├── utils.js      # 统一 UA 的 fetch、TTL 缓存、时间/热度解析
    ├── devalue.js    # Nuxt 3 payload 解码（虎嗅在用）
    └── routes/       # weibo / zhihu / baidu / huxiu / earthquake
edgeone.json          # EdgeOne 构建与函数配置
```

部署步骤：

1. 在 EdgeOne Makers 控制台导入本仓库。
2. 构建配置保持默认即可，`edgeone.json` 已声明 Node.js 版本、静态目录和函数配置。
3. 部署完成后访问 `/`、`/all`、`/weibo` 等接口。

配置说明：

- `cloudFunctions.externalNodeModules` 保留 `dailyhot-api` 为外部依赖，保证其内部 `routes` 目录和动态导入在运行时可用。
- 函数内已关闭文件日志，运行日志请查看 EdgeOne Makers 控制台的日志分析。
- CORS 白名单默认只允许 `https://hot.zghome.top` 跨域读取，可通过环境变量 `ALLOWED_DOMAIN` 覆盖。
- 可选环境变量：`CACHE_TTL`、`ALLOWED_HOST`、`RSS_MODE`、`UPSTREAM_TIMEOUT`（上游请求超时，默认 15000ms）、`UA_ROUTES`（需要注入 UA 的路由，默认空）、`UPSTREAM_UA`（注入时用的 UA）。

## 🩹 上游失效接口的本地修复

`dailyhot-api` 包内的部分数据源已经失效，直接跑会返回 500。本仓库把这几条路由**在本地重写并接管**，其余接口仍然完全交给上游包，升级包版本不会冲突。

| 接口 | 原故障 | 根因 | 修复方式 |
| --- | --- | --- | --- |
| `/weibo` | 500，上游 403 | 包内 axios 没设 UA，微博按 `axios/x.y.z` 拦截 | fetch + 桌面 UA + Referer |
| `/zhihu` | 500，401 AuthenticationError | `www.zhihu.com/api/v3/...` 现在必须登录态 | 换成移动端 `api.zhihu.com/topstory/hot-lists/total` |
| `/baidu` | 200 但只有 1 条空壳 | iPhone UA 拿到移动版布局；`s-data` 从 `cards` 改到 `data.cards`，卡片类型变成 `rankList` | 改用官方 `top.baidu.com/api/board` JSON |
| `/huxiu` | 500，`Cannot read properties of null (reading '1')` | 页面迁到 Nuxt 3，不再有 `window.__INITIAL_STATE__`，正则永远匹配不到 | 读 `/moment/_payload.json` 并用 devalue 解码 |
| `/earthquake` | 500，`Unexpected token '!'` | `/ajax/speedsearch` 已下线，302 到 404.html 返回 HTML | 改用新版静态目录 `/data/data.json`，本地按 type 过滤 |
| `/coolapk` | 500，上游 403 | 需要设备级签名，云函数出口 IP 被风控 | 暂时下线，`/all` 中标注原因，返回 503 JSON 而非 500 |

另外顺手修了包内一个隐蔽 bug：`config.REQUEST_TIMEOUT` 误读了 `CACHE_TTL` 环境变量，默认只有 6 秒。一旦你设置了 `CACHE_TTL=3600`，上游请求超时会被压到 3.6 秒，`v2ex`、`nodeseek` 这类稍慢的站点必然 500。现在统一在加载上游应用前把超时提到 `UPSTREAM_TIMEOUT`（默认 15000ms）。

## 🧭 User-Agent：按需注入，默认不改

上游包内每条路由都自建 axios 实例且没设 UA，Node 下会发 `axios/1.7.x`，微博、虎嗅这类站点会按 UA 直接拦。但"统一补浏览器 UA"并不总是对的。

对包内 34 条在线路由逐条做了 A/B（同一路由，默认 UA 与浏览器 UA 各请求一次，`cache=false`），结果：

- **没有任何一条路由是"只在浏览器 UA 下可用"**；
- `jianshu`、`csdn` 恰好相反 —— 浏览器 UA 下 403 / 521，默认 UA 才通。简书实测 3/3 稳定：默认 UA `200`，注入 UA `500`。

所以这里的策略是**默认不注入**：包内路由完全保持上游原样，不发任何多余的头。真正需要 UA 的 5 个接口已经在自己的覆写实现里写死了 UA（见上一节），不依赖全局注入。

保留一个开关，用于以后上游新增路由被 UA 拦截时临时救急：

| 环境变量 | 作用 | 默认值 |
| --- | --- | --- |
| `UA_ROUTES` | 需要注入 UA 的路由，逗号分隔；`*` 表示全部 | 空（不注入） |
| `UPSTREAM_UA` | 注入时使用的 UA；设为 `off` 关闭 | Chrome 131 / Windows |

用法示例：`UA_ROUTES=weibo,huxiu`。

实现上仍然包装 Node 的 `http.request` / `https.request`，但只有进入 `withUserAgent()` 的请求上下文才生效（基于 `AsyncLocalStorage`），不会串到其他并发请求；调用方显式写的 UA 一律不覆盖。**名单为空时连补丁都不打**，出站请求与原生完全一致。

`test/user-agent.mjs` 用本地 HTTP 服务断言这些规则（默认不注入、仅作用域内注入、显式 UA 不被覆盖、名单解析），不依赖外网。

本地启动 API 服务：

```bash
npm install
npm run dev
```

接口回归测试（默认测本地，也可传入线上地址）：

```bash
npm test
node test/check.mjs https://hotapi.287563.xyz

# 本机网络到不了某些站点时，先排除再看，避免把网络问题当成接口故障
SKIP=v2ex,nodeseek node test/check.mjs
```

判定标准：HTTP 200 + `data` 非空 + 每条都有 `title`。默认并发 4，可用 `CONCURRENCY` 调整。

## ⚙️ Vercel 部署（旧）

仓库仍保留 `vercel.json` 与 `index.js`，可通过下方按钮继续部署到 Vercel。

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/imsyys-projects/clone?repository-url=https%3A%2F%2Fgithub.com%2Fimsyy%2FDailyHotApi-Vercel)

## 📖 接口示例

| 接口 | 说明 |
| --- | --- |
| `/all` | 全部可用接口 |
| `/weibo` | 微博热搜 |
| `/zhihu` | 知乎热榜 |
| `/bilibili` | B站热门 |

通用参数：

- `?limit=10`：限制返回条数
- `?rss=true`：以 RSS 格式返回
- `?cache=false`：跳过缓存

## ⚙️ 自动更新

本仓库使用 GitHub Actions 自动更新拉取最新版本，每天 0:00 更新，可在工作流中手动开启。