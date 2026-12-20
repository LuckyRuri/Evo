// 多 Worker 共享限速封装（按 IP /64 或按自定义 key）。

import { rateKey } from "../relay/client_ip.js";

export async function ipLimited(limiter, request, env) {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key: rateKey(request, env) });
  return !success;
}

export async function keyLimited(limiter, key) {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key });
  return !success;
}
