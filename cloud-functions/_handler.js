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
    appPromise = import("dailyhot-api/dist/app.js").then((module) => module.default);
  }
  return appPromise;
}