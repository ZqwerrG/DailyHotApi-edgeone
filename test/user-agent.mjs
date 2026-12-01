/**
 * UA 按需注入的回归测试（不依赖外网）
 *
 * 起一个本地 http 服务记录收到的 UA，校验：
 * 1. 默认名单为空时不安装注入，包内请求保持上游原本的 `axios/x.y.z`；
 * 2. 只有进入 withUserAgent() 的上下文才注入；
 * 3. 调用方显式指定的 UA（含小写头）不被覆盖；
 * 4. UA_ROUTES / UPSTREAM_UA 的解析规则。
 */
import http from "node:http";
import { createRequire } from "node:module";
import {
  installUserAgent,
  resolveRoutes,
  resolveUserAgent,
  withUserAgent,
  DEFAULT_UA,
} from "../cloud-functions/_hotapi/user-agent.js";

const require = createRequire(import.meta.url);
const axios = require("axios");

const received = [];
const server = http.createServer((req, res) => {
  received.push(req.headers["user-agent"] ?? "");
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true }));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

let failures = 0;
const assert = (label, actual, expected) => {
  const ok = expected instanceof RegExp ? expected.test(String(actual ?? "")) : actual === expected;
  console.log(`${ok ? "✅" : "❌"} ${label}：${JSON.stringify(actual)}`);
  if (!ok) failures += 1;
};

assert("默认名单为空，不安装注入", installUserAgent(new Set()), false);

await axios.get(base);
assert("默认状态保持上游原本 UA", received.at(-1), /^axios\//);

assert("显式给出名单后才安装", installUserAgent(new Set(["*"])), true);

await axios.get(base);
assert("作用域外仍不注入", received.at(-1), /^axios\//);

await withUserAgent(() => axios.get(base));
assert("作用域内注入统一 UA", received.at(-1), DEFAULT_UA);

await withUserAgent(() => axios.get(base, { headers: { "User-Agent": "MyCustomUA/2.0" } }));
assert("显式 UA 不被覆盖", received.at(-1), "MyCustomUA/2.0");

await new Promise((resolve, reject) => {
  const req = http.request(
    `${base}/path`,
    { headers: { "user-agent": "lowercase-ua/1.0" } },
    (res) => {
      res.resume();
      res.on("end", resolve);
    },
  );
  req.on("error", reject);
  req.end();
});
assert("作用域外不注入裸 http.request", received.at(-1), "lowercase-ua/1.0");

await withUserAgent(
  () =>
    new Promise((resolve, reject) => {
      const req = http.request(base, { method: "GET" }, (res) => {
        res.resume();
        res.on("end", resolve);
      });
      req.on("error", reject);
      req.end();
    }),
);
assert("作用域内裸 http.request 也注入", received.at(-1), DEFAULT_UA);

assert("UA_ROUTES 解析（默认空）", resolveRoutes("").size, 0);
assert("UA_ROUTES 解析（多值）", [...resolveRoutes(" weibo , huxiu ")].join("|"), "weibo|huxiu");

const originalUA = process.env.UPSTREAM_UA;
process.env.UPSTREAM_UA = "off";
assert("UPSTREAM_UA=off 关闭注入", resolveUserAgent(), "");
process.env.UPSTREAM_UA = "MyBot/9.9";
assert("UPSTREAM_UA 可自定义", resolveUserAgent(), "MyBot/9.9");
if (originalUA === undefined) delete process.env.UPSTREAM_UA;
else process.env.UPSTREAM_UA = originalUA;

server.close();
console.log(failures === 0 ? "\n全部通过" : `\n${failures} 项未通过`);
process.exitCode = failures === 0 ? 0 : 1;
