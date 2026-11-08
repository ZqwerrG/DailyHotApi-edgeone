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
└── _handler.js       # 共享的 Hono 应用入口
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
- 可选环境变量：`CACHE_TTL`、`ALLOWED_HOST`、`RSS_MODE`。

本地启动 API 服务：

```bash
npm install
npm run dev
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