import { getApp } from "./_handler.js";

export async function onRequest(context) {
  const app = await getApp(context.env);
  return app.fetch(context.request, context.env);
}