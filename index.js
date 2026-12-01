import { serve, getRequestListener } from "@hono/node-server";
import { getApp } from "./cloud-functions/_handler.js";

const app = await getApp();

// Vercel（旧部署方式）：导出一个 Node 请求监听器
export default getRequestListener(app.fetch);

// 本地启动服务
if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 6688;
  serve({ fetch: app.fetch, port }, (info) => {
    console.log(`🔥 DailyHot API 成功在端口 ${info.port} 上运行`);
    console.log(`🔗 Local: 👉 http://localhost:${info.port}`);
  });
}
