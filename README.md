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
- 可选环境变量：`CACHE_TTL`、`ALLOWED_HOST`、`RSS_MODE`、`UPSTREAM_TIMEOUT`（上游请求超时，默认 15000ms）。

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

本地启动 API 服务：

```bash
npm install
npm run dev
```

接口回归测试（默认测本地，也可传入线上地址）：

```bash
npm test
node test/check.mjs https://hotapi.287563.xyz
```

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