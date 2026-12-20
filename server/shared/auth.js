// 多 Worker 共享账户鉴权、昵称展示拦截与真实 IP 提取。

import { clientIp } from "../relay/client_ip.js";
import { blocked, cleanText } from "../stats/feedback.js";

export const ACCOUNT_URL = "https://account.internal";
export const ACCOUNT_ID = /^[0-9a-f]{32}$/;

export function ipOf(request, env) {
  return clientIp(request, env, "");
}

export function parseBearer(request) {
  const match = /^Bearer (\S{10,100})$/.exec(request.headers.get("Authorization") || "");
  return match ? match[1] : null;
}

export function nameBlock(nickname, email) {
  if (!nickname) return "empty";
  const prefix = typeof email === "string" ? email.split("@")[0].toLowerCase() : "";
  if (prefix && nickname.trim().toLowerCase() === prefix) return "email_prefix";
  return blocked(nickname) || "";
}

export async function accountMe(env, request, token) {
  const res = await env.ACCOUNT.fetch(new Request(`${ACCOUNT_URL}/v1/me`, {
    headers: { Authorization: `Bearer ${token}`, "CF-Connecting-IP": ipOf(request, env) },
  }));
  if (res.status === 401) return { error: "signed_out", status: 401 };
  if (!res.ok) return { error: "account_unavailable", status: 503 };
  const body = await res.json().catch(() => null);
  const a = body?.account;
  if (!a || typeof a.id !== "string" || !ACCOUNT_ID.test(a.id)) return { error: "account_unavailable", status: 503 };
  const nickname = cleanText(a.nickname, 32) || "";
  return { id: a.id, nickname, name_block: nameBlock(nickname, a.email) };
}
