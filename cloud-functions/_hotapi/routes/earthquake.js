import { fetchJson, withCache, toTimestamp } from "../utils.js";

const TYPES = {
  1: "最近24小时地震信息",
  2: "最近48小时地震信息",
  3: "最近7天地震信息",
  4: "最近30天地震信息",
  5: "最近一年3.0级以上地震信息",
  6: "最近一年地震信息",
  7: "最近一年3.0级以下地震",
  8: "最近一年4.0级以上地震信息",
  9: "最近一年5.0级以上地震信息",
  0: "最近一年6.0级以上地震信息",
};

const DAY = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 100;
const KEY = "override:earthquake:catalog";

/**
 * 原实现问题：接口 http://www.ceic.ac.cn/ajax/speedsearch?num=x 已下线，
 * 现在 302 到 404.html（部分线路直接 502），页面拿回来是 HTML，
 * JSON.parse 报 `Unexpected token '!'`。
 * 修复：中国地震台网新前端改为读静态目录 https://www.ceic.ac.cn/data/data.json
 * （1153 条，覆盖近一年），本地按 type 规则过滤时间窗与震级。
 */
const filterByType = (list, type) => {
  const now = Date.now();
  const within = (days) => list.filter((item) => {
    const ts = toTimestamp(item.time);
    return ts !== null && now - ts <= days * DAY;
  });
  const inYear = within(365);

  switch (String(type)) {
    case "1":
      return within(1);
    case "2":
      return within(2);
    case "3":
      return within(7);
    case "4":
      return within(30);
    case "6":
      return inYear;
    case "7":
      return inYear.filter((item) => Number(item.magnitude) < 3);
    case "8":
      return inYear.filter((item) => Number(item.magnitude) >= 4);
    case "9":
      return inYear.filter((item) => Number(item.magnitude) >= 5);
    case "0":
      return inYear.filter((item) => Number(item.magnitude) >= 6);
    case "5":
    default:
      return inYear.filter((item) => Number(item.magnitude) >= 3);
  }
};

export default {
  name: "earthquake",
  title: "中国地震台",
  type: "地震速报",
  params: {
    type: {
      name: "速报分类",
      type: { ...TYPES },
    },
  },
  link: "https://news.ceic.ac.cn/",
  ttl: 300,
  async load(query, noCache) {
    const typeRaw = query.get("type") ?? "";
    const type = Object.prototype.hasOwnProperty.call(TYPES, typeRaw) ? typeRaw : "5";
    const { fromCache, data, updateTime } = await withCache(KEY, noCache, 300, async () => {
      const list = await fetchJson("https://www.ceic.ac.cn/data/data.json", {
        headers: { Accept: "application/json, text/plain, */*", Referer: "https://www.ceic.ac.cn/" },
      });
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error("地震目录数据为空");
      }
      return list;
    });

    const detailUrl = "https://www.ceic.ac.cn/";
    const filtered = filterByType(data, type)
      .sort((a, b) => (toTimestamp(b.time) || 0) - (toTimestamp(a.time) || 0))
      .slice(0, MAX_ITEMS)
      .map((item) => {
        const rows = [
          `发震时刻(UTC+8)：${item.time}`,
          `参考位置：${item.location}`,
          `震级(M)：${item.magnitude}`,
          `纬度(°)：${item.latitude}`,
          `经度(°)：${item.longitude}`,
          `深度(千米)：${item.depth}`,
        ];
        return {
          id: item.id,
          title: `${item.location}发生${item.magnitude}级地震`,
          desc: rows.join("\n"),
          timestamp: toTimestamp(item.time),
          hot: null,
          url: detailUrl,
          mobileUrl: detailUrl,
        };
      });

    return { fromCache, data: filtered, updateTime };
  },
};
