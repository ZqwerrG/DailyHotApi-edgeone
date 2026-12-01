/**
 * Nuxt 3 payload 解码器
 *
 * 虎嗅当前使用 Nuxt 3，页面数据不再内嵌 __INITIAL_STATE__，
 * 而是以 devalue 的扁平化数组形式放在 /moment/_payload.json。
 * 这里实现一个最小可用的 unflatten，避免额外引入依赖。
 */

const SPECIAL_TAGS = new Set([
  "Date",
  "Set",
  "Map",
  "RegExp",
  "BigInt",
  "null",
  "undefined",
  "ShallowReactive",
  "Reactive",
  "Ref",
  "ShallowRef",
  "EmptyRef",
  "URL",
  "Object",
  "Error",
]);

export function unflatten(parsed) {
  const values = new Map();

  const hydrate = (index) => {
    if (index === -1) return undefined;
    if (Array.isArray(index)) return index.map(hydrate);
    if (typeof index !== "number") return index;
    if (values.has(index)) return values.get(index);

    const value = parsed[index];

    if (value && typeof value === "object" && !Array.isArray(value)) {
      const obj = {};
      values.set(index, obj);
      for (const key of Object.keys(value)) obj[key] = hydrate(value[key]);
      return obj;
    }

    if (Array.isArray(value)) {
      const tag = typeof value[0] === "string" && SPECIAL_TAGS.has(value[0]) ? value[0] : null;
      switch (tag) {
        case "Date":
          return new Date(value[1]);
        case "Set": {
          const set = new Set();
          values.set(index, set);
          (value[1] || []).forEach((i) => set.add(hydrate(i)));
          return set;
        }
        case "Map": {
          const map = new Map();
          values.set(index, map);
          (value[1] || []).forEach(([k, v]) => map.set(hydrate(k), hydrate(v)));
          return map;
        }
        case "RegExp":
          return new RegExp(value[1], value[2]);
        case "BigInt":
          return BigInt(value[1]);
        case "null":
          return null;
        case "undefined":
          return undefined;
        case "ShallowReactive":
        case "Reactive":
        case "Ref":
        case "ShallowRef":
        case "EmptyRef": {
          const inner = hydrate(value[1]);
          values.set(index, inner);
          return inner;
        }
        default: {
          const arr = [];
          values.set(index, arr);
          for (const item of value) arr.push(hydrate(item));
          return arr;
        }
      }
    }

    return value;
  };

  return hydrate(0);
}
