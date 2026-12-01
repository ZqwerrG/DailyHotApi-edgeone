/**
 * 覆盖路由共用的工具：请求、缓存、时间处理
 *
 * 说明：包内置的 axios 实例没有设置 User-Agent，Node 下会退化成 `axios/x.y.z`，
 * 微博、虎嗅、百度等站点会直接按 UA 拦截（403/401/WAF 页面），
 * 所以这里统一用 fetch + 桌面浏览器 UA（UA 统一在 user-agent.js 里定义）。
 */

import { resolveUserAgent, DEFAULT_UA } from "./user-agent.js";

/** 覆盖路由出站请求使用的 UA，可用 UPSTREAM_UA 覆盖，设为 off 时回退到默认值 */
export const UA = resolveUserAgent() || DEFAULT_UA;

export const TIMEOUT = Number(process.env.OVERRIDE_TIMEOUT) || 10000;

/** 带上默认头的 fetch，超时可控，非 2xx 直接抛错（便于上层给出明确 message） */
export async function fetchText(url, options = {}) {
  const { headers = {}, timeout = TIMEOUT, method = "GET", body } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      body,
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": UA,
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`上游返回 HTTP ${res.status}`);
    }
    return await res.text();
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error(`上游请求超时（${timeout}ms）`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url, options = {}) {
  const text = await fetchText(url, {
    ...options,
    headers: { Accept: "application/json, text/plain, */*", ...(options.headers || {}) },
  });
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("上游返回的不是合法 JSON");
  }
}

/** 极简 TTL 缓存，行为与包内一致：?cache=false 时跳读并刷新 */
const store = new Map();

export async function withCache(key, noCache, ttl, loader) {
  const now = Date.now();
  if (!noCache) {
    const hit = store.get(key);
    if (hit && hit.expire > now) {
      return { fromCache: true, data: hit.data, updateTime: hit.updateTime };
    }
  }
  const data = await loader();
  const updateTime = new Date().toISOString();
  store.set(key, { data, updateTime, expire: now + ttl * 1000 });
  if (store.size > 100) {
    for (const [k, v] of store) {
      if (v.expire <= now) store.delete(k);
    }
  }
  return { fromCache: false, data, updateTime };
}

/** 毫秒/秒时间戳、"YYYY-MM-DD HH:mm:ss" 字符串统一转毫秒 */
export function toTimestamp(input) {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "number") return input > 946684800000 ? input : input * 1000;
  const str = String(input).trim();
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    return num > 946684800000 ? num : num * 1000;
  }
  const normalized = str.replace(/\//g, "-").replace("T", " ");
  const ms = Date.parse(`${normalized.replace(" ", "T")}+08:00`);
  return Number.isNaN(ms) ? null : ms;
}

/** "324 万热度" / "1.2 亿" / "12345" 统一转成数字 */
export function parseHot(input) {
  if (input === null || input === undefined || input === "") return null;
  const matched = String(input).replace(/,/g, "").match(/([\d.]+)\s*(万|亿)?/);
  if (!matched) return null;
  const num = Number.parseFloat(matched[1]);
  if (Number.isNaN(num)) return null;
  if (matched[2] === "亿") return Math.round(num * 100000000);
  if (matched[2] === "万") return Math.round(num * 10000);
  return Math.round(num);
}
