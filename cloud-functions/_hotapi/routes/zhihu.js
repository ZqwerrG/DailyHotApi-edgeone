import { fetchJson, withCache, toTimestamp, parseHot } from "../utils.js";

const URL = "https://api.zhihu.com/topstory/hot-lists/total?limit=50&reverse_order=0";
const KEY = "override:zhihu:hot";

/**
 * 原实现问题：用的是 www.zhihu.com/api/v3/feed/topstory/hot-lists/total，
 * 现在必须登录态（401 AuthenticationError），无 Cookie 必然失败。
 * 修复：换成移动端 api.zhihu.com 同源榜单接口，免鉴权，结构一致（实测 30 条）。
 */
export default {
  name: "zhihu",
  title: "知乎",
  type: "热榜",
  link: "https://www.zhihu.com/hot",
  ttl: 300,
  async load(noCache) {
    const { fromCache, data, updateTime } = await withCache(KEY, noCache, 300, async () => {
      const json = await fetchJson(URL, {
        headers: { Accept: "application/json, text/plain, */*", Referer: "https://www.zhihu.com/hot" },
      });
      const list = json?.data;
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error("知乎返回数据为空");
      }
      return list.map((item) => {
        const target = item?.target || {};
        const id = target.id;
        const questionUrl = `https://www.zhihu.com/question/${id}`;
        return {
          id,
          title: target.title,
          desc: target.excerpt || "",
          cover: item?.children?.[0]?.thumbnail || "",
          timestamp: toTimestamp(target.created),
          hot: parseHot(item?.detail_text),
          url: questionUrl,
          mobileUrl: questionUrl,
        };
      });
    });
    return { fromCache, data, updateTime };
  },
};
