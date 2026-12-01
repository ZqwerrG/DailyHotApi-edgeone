/**
 * 按需注入上游 User-Agent
 *
 * 背景：`dailyhot-api` 包内路由都走自建 axios 实例，该实例没设 UA，
 * Node 下 axios 会写入自己的默认 UA（`axios/1.7.x`）。部分站点（微博、虎嗅等）
 * 会直接按 UA 拦截，表现为 403 / WAF 页 / 接口 500。
 *
 * 但统一改 UA 并非没有代价：简书这类站点反爬逻辑相反——「有浏览器 UA 但缺完整指纹」
 * 直接判爬虫（实测稳定 403），反而是 axios 默认 UA 能过。
 *
 * 所以这里默认不注入，只对 `UA_ROUTES` 里显式列出的路由生效：
 *   - 未配置（默认）：不改任何请求，完全保持上游行为；
 *   - UA_ROUTES=weibo,huxiu：只在这两个路由的请求上下文里注入；
 *   - UA_ROUTES=*：全部路由注入（不推荐，会踩简书这类站点）。
 *
 * 覆写路由（weibo / zhihu / baidu / huxiu / earthquake）自带 UA，不依赖这里。
 */

import { createRequire } from "node:module";
import { AsyncLocalStorage } from "node:async_hooks";

const require = createRequire(import.meta.url);

export const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** 注入作用域：只有进入 withUserAgent() 的异步上下文才会改 UA */
const uaScope = new AsyncLocalStorage();

/** 在给定上下文里启用 UA 注入 */
export function withUserAgent(fn, ua = resolveUserAgent()) {
  return uaScope.run({ inject: true, ua }, fn);
}

const DISABLED_VALUES = new Set(["off", "disable", "disabled", "none", "false", "0"]);

/** 解析最终生效的 UA；返回空字符串表示不注入 */
export function resolveUserAgent() {
  const custom = (process.env.UPSTREAM_UA || "").trim();
  if (!custom) return DEFAULT_UA;
  if (DISABLED_VALUES.has(custom.toLowerCase())) return "";
  return custom;
}

/** 解析需要注入 UA 的路由名单，默认空（即不注入） */
export function resolveRoutes(raw = process.env.UA_ROUTES) {
  return new Set(
    String(raw || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

const PATCH_FLAG = Symbol.for("dailyhot.uaPatched");

const isAxiosDefault = (value) => /^axios\/\d/i.test(String(value || "").trim());

const mergeUA = (options, ua) => {
  if (!options || typeof options !== "object") return options;
  const headers = options.headers;
  // headers 可能是数组（[name, value, ...]），这种少见形式直接跳过，避免破坏
  if (Array.isArray(headers)) return options;

  const next = { ...(headers || {}) };
  const key = Object.keys(next).find((name) => name.toLowerCase() === "user-agent");
  const current = key ? next[key] : "";
  if (key && !isAxiosDefault(current)) return options; // 调用方指定的 UA，不覆盖
  next[key || "User-Agent"] = ua;
  return { ...options, headers: next };
};

/**
 * 安装 UA 注入（幂等）。名单为空时直接返回 false，不会给 http 模块打任何补丁。
 * @param {Set<string>} routes 需要注入 UA 的路由名，`*` 表示全部
 * @param {string} ua
 * @returns {boolean} 是否装上
 */
export function installUserAgent(routes, ua = resolveUserAgent()) {
  if (!ua || routes.size === 0) return false;

  for (const name of ["http", "https"]) {
    const mod = require(name);
    if (mod.request[PATCH_FLAG]) continue;

    const original = mod.request;

    const patched = function request(input, options, callback) {
      const state = uaScope.getStore();
      if (!state?.inject || !state.ua) return original.apply(this, arguments);

      // request(url[, options][, callback])
      if (typeof input === "string" || input instanceof URL) {
        const opts = typeof options === "function" ? {} : { ...(options || {}) };
        const cb = typeof options === "function" ? options : callback;
        return original.call(this, input, mergeUA(opts, state.ua), cb);
      }
      // request(options[, callback]) —— axios / follow-redirects 走这个分支
      if (input && typeof input === "object") {
        return original.call(this, mergeUA(input, state.ua), options);
      }
      return original.apply(this, arguments);
    };

    patched[PATCH_FLAG] = true;
    mod.request = patched;
  }

  return true;
}
