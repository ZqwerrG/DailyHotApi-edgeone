import { unflatten } from "../devalue.js";
import { fetchJson, withCache, toTimestamp } from "../utils.js";

const KEY = "override:huxiu:moment";

/**
 * 原实现问题：
 * 1. 包内 axios 的 UA 被阿里云 WAF 拦截（403 / WAF 挑战页）；
 * 2. 页面已迁移到 Nuxt 3，不再有 `window.__INITIAL_STATE__`，
 *    正则匹配必然为 null（这就是 TypeError: Cannot read properties of null (reading '1')）。
 * 修复：直接取 Nuxt 的 /moment/_payload.json，用 devalue 解码后找 feedData.datalist。
 */

const titleProcessing = (text) => {
  const paragraphs = String(text || "")
    .split("<br><br>")
    .map((part) => part.trim())
    .filter(Boolean);
  const title = (paragraphs.shift() || "").replace(/。$/, "");
  const intro = paragraphs.join("<br><br>");
  return { title, intro };
};

const findDatalist = (payload) => {
  const data = payload?.data ?? payload;
  const queue = [data];
  while (queue.length) {
    const current = queue.shift();
    if (!current || typeof current !== "object") continue;
    if (Array.isArray(current?.feedData?.datalist)) return current.feedData.datalist;
    if (Array.isArray(current?.datalist)) return current.datalist;
    for (const value of Object.values(current)) {
      if (value && typeof value === "object") queue.push(value);
    }
  }
  return null;
};

export default {
  name: "huxiu",
  title: "虎嗅",
  type: "24小时",
  link: "https://www.huxiu.com/moment/",
  ttl: 300,
  async load(noCache) {
    const { fromCache, data, updateTime } = await withCache(KEY, noCache, 300, async () => {
      const raw = await fetchJson("https://www.huxiu.com/moment/_payload.json", {
        headers: { Referer: "https://www.huxiu.com/moment/", Accept: "*/*" },
      });
      const payload = unflatten(raw);
      const list = findDatalist(payload);
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error("虎嗅 payload 结构变化，未找到 moment 列表");
      }
      return list.map((item) => {
        const { title, intro } = titleProcessing(item.content);
        const detailUrl =
          item.url || item?.share_info?.share_url || `https://m.huxiu.com/moment/${item.object_id}.html`;
        return {
          id: item.object_id,
          title,
          desc: intro,
          author: item?.user_info?.username || "",
          timestamp: toTimestamp(item.publish_time),
          hot: null,
          url: detailUrl,
          mobileUrl: item?.share_info?.share_url || detailUrl,
        };
      });
    });
    return { fromCache, data, updateTime };
  },
};
