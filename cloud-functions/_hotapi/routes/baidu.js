import { fetchJson, withCache } from "../utils.js";

const TYPES = {
  realtime: "热搜",
  novel: "小说",
  movie: "电影",
  teleplay: "电视剧",
  car: "汽车",
  game: "游戏",
};

/**
 * 原实现两个问题：
 * 1. 用了 iPhone UA，拿到的是移动版布局（cards[0] 是 tabTextList，没有榜单内容）；
 * 2. s-data 结构已从顶层 `cards` 改成 `data.cards`，榜单卡片的 component 也变成了
 *    rankList / categoryRank。结果就是接口 200 但只返回 1 条空壳数据。
 * 修复：改用官方 board JSON 接口，结构稳定，也不用再对 HTML 做正则。
 * 注意：汽车 / 游戏两个分类百度已改成前端异步加载，服务端只返回空卡片。
 */
export default {
  name: "baidu",
  title: "百度",
  type: "热搜榜",
  params: {
    type: {
      name: "热搜类别",
      type: { ...TYPES },
    },
  },
  link: "https://top.baidu.com/board",
  ttl: 300,
  async load(query, noCache) {
    const typeRaw = query.get("type") ?? "";
    const type = TYPES[typeRaw] ? typeRaw : "realtime";
    const { fromCache, data, updateTime } = await withCache(`override:baidu:${type}`, noCache, 300, async () => {
      const json = await fetchJson(`https://top.baidu.com/api/board?platform=pc&tab=${type}`, {
        headers: { Referer: "https://top.baidu.com/board", Accept: "application/json, text/plain, */*" },
      });
      if (json?.success === false) {
        throw new Error(json?.error || "百度接口返回失败");
      }
      const cards = json?.data?.cards ?? [];
      const card =
        cards.find((item) => Array.isArray(item?.content) && item.content.some((row) => row?.word)) ||
        cards.find((item) => Array.isArray(item?.content));
      return (card?.content ?? [])
        .filter((item) => item?.word)
        .map((item) => {
          const keyword = item.query || item.word;
          return {
            id: item.index,
            title: item.word,
            desc: item.desc || "",
            cover: item.img || "",
            author: item.show || "",
            timestamp: null,
            hot: item.hotScore ? Number(item.hotScore) : null,
            url: `https://www.baidu.com/s?wd=${encodeURIComponent(keyword)}`,
            mobileUrl: item.rawUrl || `https://www.baidu.com/s?wd=${encodeURIComponent(keyword)}`,
          };
        });
    });
    const payload = { fromCache, data, updateTime };
    if (data.length === 0) {
      payload.message = `百度「${TYPES[type]}」分类已改为前端异步加载，服务端无榜单数据`;
    }
    return payload;
  },
};
