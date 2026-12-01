process.env.USE_LOG_FILE = "false";
process.env.ALLOWED_DOMAIN ??= "https://hot.zghome.top";

let appPromise;

export function getApp(env) {
  if (env) {
    for (const [key, value] of Object.entries(env)) {
      if (value !== undefined) {
        process.env[key] = value;
      }
    }
  }
  if (!appPromise) {
    // 使用本地覆写过的应用入口：接管已失效的 weibo / zhihu / baidu / huxiu / earthquake，
    // 其余路由继续由 dailyhot-api 提供。
    appPromise = import("./_hotapi/app.js").then((module) => module.default);
  }
  return appPromise;
}