import { config } from "dailyhot-api/dist/config.js";

import { installUserAgent, resolveRoutes, resolveUserAgent, withUserAgent } from "./user-agent.js";
import weibo from "./routes/weibo.js";
import zhihu from "./routes/zhihu.js";
import baidu from "./routes/baidu.js";
import huxiu from "./routes/huxiu.js";
import earthquake from "./routes/earthquake.js";

/**
 * 修包内的一个隐蔽 bug：config.REQUEST_TIMEOUT 误用了 `CACHE_TTL` 这个环境变量名，
 * 默认只有 6 秒；一旦部署时设置了 CACHE_TTL=3600 之类，请求超时会被压到 3.6 秒，
 * 于是 v2ex / nodeseek 这类稍慢的站点必然超时 500。
 * 必须在 import 上游应用之前改，axios 实例是模块初始化时就创建好的。
 */
const upstreamTimeout = Number(process.env.UPSTREAM_TIMEOUT) || 15000;
config.REQUEST_TIMEOUT = upstreamTimeout;

/**
 * 按需注入上游 UA。默认名单为空 —— 默认 UA 能跑的接口一律不动，
 * 只有实测被站点按 UA 拦掉的接口才写进 `UA_ROUTES`。
 * 详见 user-agent.js 顶部说明（简书这类站点注入浏览器 UA 反而会被拦）。
 */
export const uaRoutes = resolveRoutes();
export const userAgent = resolveUserAgent();
export const userAgentEnabled = installUserAgent(uaRoutes, userAgent);

/** 是否命中需要注入 UA 的路由（`*` 表示全部） */
const needUserAgent = (name) => uaRoutes.has("*") || uaRoutes.has(name);

const pkgApp = (await import("dailyhot-api/dist/app.js")).default;

/**
 * 覆写路由表：只接管上游已经失效的接口，
 * 其余路由（以及静态资源、首页、404 页）全部交给 dailyhot-api 自带的应用处理。
 */
export const overrides = { weibo, zhihu, baidu, huxiu, earthquake };

/** 上游彻底不可用、需要从路由表下线的接口（返回明确原因，而不是 500 HTML） */
export const offlineRoutes = {
  coolapk: "酷安接口要求设备级签名，云函数出口 IP 被风控拦截（403），暂时下线",
};

const routeNames = new Set(Object.keys(overrides));

function corsHeaders(request) {
  const origin = request.headers.get("origin") || "";
  const allowedHost = config.ALLOWED_HOST;
  const allowOrigin = allowedHost && origin.endsWith(allowedHost) ? origin : config.ALLOWED_DOMAIN || "*";
  const headers = new Headers({
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "X-Custom-Header, Upgrade-Insecure-Requests",
    Vary: "Origin",
  });
  if (allowOrigin !== "*") headers.set("Vary", "Origin");
  return headers;
}

function jsonResponse(request, body, status = 200) {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body, null, 2), { status, headers });
}

async function buildPayload(route, query, request) {
  const noCache = query.get("cache") === "false";
  const { fromCache, data, updateTime, message } = await route.load(query, noCache);
  const payload = {
    code: 200,
    name: route.name,
    title: route.title,
    type: route.type,
  };
  if (route.description) payload.description = route.description;
  if (route.params) payload.params = route.params;
  payload.link = route.link;
  payload.total = data.length;
  payload.updateTime = updateTime;
  payload.fromCache = fromCache;
  payload.data = data;
  if (message) payload.message = message;

  const limitRaw = query.get("limit");
  const limit = Number.parseInt(limitRaw ?? "", 10);
  if (Number.isFinite(limit) && limit >= 0 && payload.data.length > limit) {
    payload.data = payload.data.slice(0, limit);
    payload.total = limit;
  }

  const wantRss = query.get("rss") === "true" || config.RSS_MODE;
  if (wantRss) {
    try {
      const { default: getRSS } = await import("dailyhot-api/dist/utils/getRSS.js");
      const rss = getRSS(payload);
      if (typeof rss === "string") {
        const headers = corsHeaders(request);
        headers.set("Content-Type", "application/xml; charset=utf-8");
        return new Response(rss, { status: 200, headers });
      }
    } catch {
      /* RSS 不可用时降级为 JSON */
    }
  }

  return jsonResponse(request, payload, 200);
}

/** /all 以包内结果为基础，补上被我们下线的接口，保证路由表始终与代码同步 */
async function handleAll(request) {
  const fallback = { code: 200, count: 0, routes: [] };
  let body = fallback;
  try {
    const res = await pkgApp.request(new Request(new URL("/all", request.url), { method: "GET" }));
    body = await res.json();
  } catch {
    body = fallback;
  }
  const routes = (body.routes || []).map((item) => {
    if (offlineRoutes[item.name]) {
      return { name: item.name, path: null, message: offlineRoutes[item.name] };
    }
    return item;
  });
  for (const name of Object.keys(offlineRoutes)) {
    if (!routes.some((item) => item.name === name)) {
      routes.push({ name, path: null, message: offlineRoutes[name] });
    }
  }
  return jsonResponse(request, { ...body, count: routes.length, routes }, 200);
}

async function handle(request) {
  const url = new URL(request.url);
  const segments = url.pathname.split("/").filter(Boolean);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (segments.length === 1) {
    const [name] = segments;

    if (name === "all") return handleAll(request);

    if (offlineRoutes[name]) {
      return jsonResponse(
        request,
        { code: 503, name, title: name, message: offlineRoutes[name], total: 0, data: [] },
        503,
      );
    }

    if (routeNames.has(name)) {
      const route = overrides[name];
      try {
        return await buildPayload(route, url.searchParams, request);
      } catch (error) {
        return jsonResponse(
          request,
          {
            code: 500,
            name,
            title: route.title,
            message: `数据获取失败：${error?.message || error}`,
            total: 0,
            data: [],
          },
          500,
        );
      }
    }
  }

  // 其余请求（含尾部斜杠、静态资源、首页、404）交给上游应用
  if (segments.length >= 1 && needUserAgent(segments[0])) {
    // 仅名单内的路由注入 UA，其余保持上游默认（axios/x.y.z），不做任何修改
    return withUserAgent(() => pkgApp.fetch(request), userAgent);
  }
  return pkgApp.fetch(request);
}

export default { fetch: handle };
