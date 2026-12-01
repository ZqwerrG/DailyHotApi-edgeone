/**
 * 接口回归测试
 *
 * 用法：
 *   node test/check.mjs            # 测本地 http://127.0.0.1:6688
 *   node test/check.mjs <baseUrl>  # 测线上，例如 https://hotapi.287563.xyz
 *
 * 判定：HTTP 200 且 data 为非空数组 = 通过；其余记录状态与原因。
 */
const base = (process.argv[2] || process.env.BASE_URL || "http://127.0.0.1:6688").replace(/\/$/, "");
// 并发过高会让沙箱/办公网到国内站点的 TLS 连接被重置，出现与接口本身无关的假 500，
// 默认压到 4，需要更快可以用 CONCURRENCY 环境变量覆盖。
const CONCURRENCY = Number(process.env.CONCURRENCY) || 4;

const res = await fetch(`${base}/all`);
if (!res.ok) {
  console.error(`无法获取 ${base}/all：HTTP ${res.status}`);
  process.exit(1);
}
const { routes } = await res.json();

const targets = routes.filter((item) => item.path);
const offline = routes.filter((item) => !item.path);

const check = async (route) => {
  const url = `${base}${route.path}?cache=false`;
  const started = Date.now();
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(45000) });
    const cost = Date.now() - started;
    if (!resp.ok) return { name: route.name, status: "fail", code: resp.status, cost, reason: `HTTP ${resp.status}` };
    const body = await resp.json();
    if (body.code !== 200) return { name: route.name, status: "fail", code: resp.status, cost, reason: body.message || `code=${body.code}` };
    if (!Array.isArray(body.data) || body.data.length === 0) {
      return { name: route.name, status: "fail", code: resp.status, cost, reason: "data 为空" };
    }
    const broken = body.data.filter((item) => !item.title);
    if (broken.length > 0) {
      return { name: route.name, status: "warn", code: resp.status, cost, total: body.data.length, reason: `${broken.length} 条无标题` };
    }
    return { name: route.name, status: "ok", code: resp.status, cost, total: body.data.length };
  } catch (error) {
    return { name: route.name, status: "fail", code: 0, cost: Date.now() - started, reason: error?.message || String(error) };
  }
};

const queue = [...targets];
const results = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const route = queue.shift();
      results.push(await check(route));
    }
  }),
);

results.sort((a, b) => a.name.localeCompare(b.name));

const ok = results.filter((r) => r.status === "ok");
const warn = results.filter((r) => r.status === "warn");
const fail = results.filter((r) => r.status === "fail");

for (const item of ok) {
  console.log(`✅ ${item.name.padEnd(16)} ${String(item.total).padStart(4)} 条  ${item.cost}ms`);
}
for (const item of warn) {
  console.log(`⚠️  ${item.name.padEnd(16)} ${String(item.total ?? 0).padStart(4)} 条  ${item.reason}`);
}
for (const item of fail) {
  console.log(`❌ ${item.name.padEnd(16)} ${item.reason}`);
}
for (const item of offline) {
  console.log(`⛔ ${item.name.padEnd(16)} 已下线：${item.message || ""}`);
}

console.log(`\n汇总：通过 ${ok.length} / 警告 ${warn.length} / 失败 ${fail.length} / 下线 ${offline.length}（共 ${routes.length}）`);

if (fail.length > 0) process.exitCode = 1;
