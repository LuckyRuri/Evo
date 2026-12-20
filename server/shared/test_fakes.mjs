// 多 Worker 共享单测替身（FakeD1 / FakeCache / FakeLimiter）。

import { DatabaseSync } from "node:sqlite";

export class FakeD1 {
  constructor(schemaSql, { maxParams = 0 } = {}) {
    this.db = new DatabaseSync(":memory:");
    this.maxParams = maxParams;
    if (schemaSql) this.db.exec(schemaSql);
  }

  prepare(sql) {
    const d1 = this;
    const make = (args) => ({
      bind: (...more) => make(more),
      exec() {
        if (d1.maxParams > 0 && args.length > d1.maxParams) {
          throw new Error(`D1 参数超过上限：${args.length} > ${d1.maxParams}`);
        }
        const stmt = d1.db.prepare(sql);
        if (/\bRETURNING\b/i.test(sql)) {
          const results = stmt.all(...args).map((row) => ({ ...row }));
          return { results, meta: { changes: results.length } };
        }
        if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) {
          const r = stmt.run(...args);
          return { results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        }
        return { results: stmt.all(...args).map((row) => ({ ...row })), meta: {} };
      },
      async all() { return this.exec(); },
      async run() { return this.exec(); },
      async first() { return this.exec().results[0] ?? null; },
    });
    return make([]);
  }

  async batch(list) {
    this.db.exec("BEGIN");
    try {
      const out = list.map((s) => s.exec());
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  one(sql, ...args) { return this.db.prepare(sql).get(...args); }
  run(sql, ...args) { return this.db.prepare(sql).run(...args); }
  rows(sql, ...args) { return this.db.prepare(sql).all(...args).map((r) => ({ ...r })); }
}

export class FakeCache {
  constructor() { this.store = new Map(); }
  async match(req) {
    const r = this.store.get(req.url);
    return r ? new Response(r.body, { headers: r.headers }) : undefined;
  }
  async put(req, res) {
    this.store.set(req.url, { body: await res.text(), headers: Object.fromEntries(res.headers) });
  }
  clear() { this.store.clear(); }
}

export class FakeLimiter {
  constructor(limit) {
    this.limit_ = limit;
    this.counts = new Map();
  }
  async limit({ key }) {
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return { success: n <= this.limit_ };
  }
}
