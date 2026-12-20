// server/shared 公共库单元测试：node server/shared/test.mjs

import { fail, readJsonObject, reply } from "./http.js";
import { newAlnumToken, newBase64UrlToken, randomHex, sha256 } from "./crypto.js";
import { accountMe, nameBlock, parseBearer } from "./auth.js";
import { ipLimited, keyLimited } from "./rate_limit.js";
import { FakeCache, FakeD1, FakeLimiter } from "./test_fakes.mjs";

let failed = 0;
function check(ok, what) {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failed += 1;
}

const r1 = reply({ ok: true, n: 1 }, 201, { "X-Test": "yes" });
check(r1.status === 201 && r1.headers.get("Cache-Control") === "no-store" && r1.headers.get("X-Test") === "yes"
  && (await r1.json()).n === 1, "reply 返回 JSON 与 no-store 头");

const f1 = fail("bad_input", 422, { field: "email" });
const f1Body = await f1.json();
check(f1.status === 422 && f1Body.ok === false && f1Body.error === "bad_input" && f1Body.field === "email",
  "fail 返回统一错误结构");

const reqOk = new Request("https://t.test/", { method: "POST", body: JSON.stringify({ a: 1 }) });
const reqArr = new Request("https://t.test/", { method: "POST", body: "[1,2]" });
const reqBig = new Request("https://t.test/", { method: "POST", body: "x".repeat(5000) });
check((await readJsonObject(reqOk, 1024))?.a === 1 && (await readJsonObject(reqArr, 1024)) === null
  && (await readJsonObject(reqBig, 1024)) === null, "readJsonObject 仅接受上限内 JSON 对象");

check((await sha256("abc")) === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256 正确");
check(/^[0-9a-f]{32}$/.test(randomHex(16)) && /^[A-Za-z0-9_-]{43}$/.test(newBase64UrlToken())
  && /^[A-Za-z0-9]{43}$/.test(newAlnumToken()), "随机令牌格式正确");

check(nameBlock("", "a@b.com") === "empty" && nameBlock("alice", "Alice@qq.com") === "email_prefix"
  && nameBlock("正经昵称", "12345@qq.com") === "", "nameBlock 识别空昵称与邮箱前缀");
check(parseBearer(new Request("https://t.test/", { headers: { Authorization: "Bearer 0123456789abcdef" } })) === "0123456789abcdef"
  && parseBearer(new Request("https://t.test/")) === null, "parseBearer 提取合法 Bearer");

const fakeAccount = {
  async fetch(req) {
    if (req.headers.get("Authorization") === "Bearer goodtoken12345") {
      return reply({ ok: true, account: { id: "a".repeat(32), nickname: "小明", email: "12345@qq.com" } });
    }
    return fail("signed_out", 401);
  },
};
const meOk = await accountMe({ ACCOUNT: fakeAccount }, new Request("https://t.test/"), "goodtoken12345");
const meBad = await accountMe({ ACCOUNT: fakeAccount }, new Request("https://t.test/"), "badtoken123456");
check(meOk.id === "a".repeat(32) && meOk.nickname === "小明" && meOk.name_block === ""
  && meBad.status === 401 && meBad.error === "signed_out", "accountMe 鉴权成功与 401 分支正确");

const lim = new FakeLimiter(1);
check((await keyLimited(lim, "k1")) === false && (await keyLimited(lim, "k1")) === true, "keyLimited 限速生效");
const ipLim = new FakeLimiter(1);
const ipReq = new Request("https://t.test/", { headers: { "CF-Connecting-IP": "1.2.3.4" } });
check((await ipLimited(ipLim, ipReq, {})) === false && (await ipLimited(ipLim, ipReq, {})) === true, "ipLimited 限速生效");

const d1 = new FakeD1("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT);", { maxParams: 100 });
await d1.prepare("INSERT INTO t (name) VALUES (?)").bind("evo").run();
check(d1.one("SELECT name FROM t").name === "evo" && d1.rows("SELECT * FROM t").length === 1, "FakeD1 基础读写正常");

const cache = new FakeCache();
await cache.put(new Request("https://t.test/k"), reply({ v: 42 }));
const hit = await cache.match(new Request("https://t.test/k"));
check(hit && (await hit.json()).v === 42, "FakeCache 命中正常");

if (failed) {
  console.error(`\n${failed} 项失败`);
  process.exit(1);
}
console.log("\n全部通过。");
