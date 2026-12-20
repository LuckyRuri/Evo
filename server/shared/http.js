// 多 Worker 共享 HTTP / JSON 响应与带上限请求体解析。

import { readCappedText } from "../relay/body.js";

export function reply(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

export function fail(error, status = 400, extra = {}) {
  return reply({ ok: false, error, ...extra }, status);
}

export async function readJsonObject(request, maxBytes = 4096) {
  const raw = await readCappedText(request, maxBytes);
  if (raw === null) return null;
  try {
    const body = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}
