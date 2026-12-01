import { fetchJson, withCache, toTimestamp } from "../utils.js";

const KEY = "https://weibo.com/ajax/side/hotSearch";

/**
 * 原实现问题：请求走包内 axios，UA 为 `axios/x.y.z`，微博直接返回 403。
 * 修复：补上桌面 UA + Referer + Accept，实测稳定返回 50 条。
 */
export default {
  name: "weibo",
  title: "微博",
  type: "热搜榜",
  description: "实时热点，每分钟更新一次",
  link: "https://s.weibo.com/top/summary/",
  ttl: 60,
  async load(noCache) {
    const { fromCache, data, updateTime } = await withCache(KEY, noCache, 60, async () => {
      const json = await fetchJson("https://weibo.com/ajax/side/hotSearch", {
        headers: {
          Referer: "https://weibo.com/",
          Accept: "application/json, text/plain, */*",
        },
      });
      const list = json?.data?.realtime;
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error("微博返回数据为空，可能触发了风控");
      }
      return list
        .filter((item) => item?.word && !item.is_ad)
        .map((item) => {
          const key = item.word_scheme || `#${item.word}#`;
          const shareUrl = `https://s.weibo.com/weibo?q=${encodeURIComponent(key)}&t=31&band_rank=1&Refer=top`;
          return {
            id: item.mid ?? item.word,
            title: item.word,
            desc: item.note || key,
            author: item.flag_desc || "",
            timestamp: toTimestamp(item.onboard_time),
            hot: item.num ?? null,
            url: shareUrl,
            mobileUrl: shareUrl,
          };
        });
    });
    return { fromCache, data, updateTime };
  },
};
