// 账户服务器 evo-account 的外壳（wrangler.toml 的 main）：网址请求与定时任务统一交给 worker.js。
// 测试 node server/account/test.mjs 直接测 worker.js。

import worker from "./worker.js";

export default worker;
