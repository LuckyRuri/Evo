"""消息中心（2026-12-05 用户定的）：侧边栏一个铃铛、显示未读数，点进去是消息页（panel_messages.py）。
开发者公告（notice_check）、关注的主播开播（follow_alerts）、新版本提示、
对局中内存或显存快用完了（system_load.FullAlert，2026-12-07）都记一条，保留 30 天。
（最早是给组队大厅做的；组队大厅 2026-12-10 下线，以前的组队消息由 squad_leftovers.py 删掉）

- 存在数据文件夹 data/messages.db（SQLite：托盘、面板两个进程都会写，SQLite 自己管同时写）。只在本机，不上传
- 每条：种类（KINDS）、标题、正文（都是 Evo 自己写的固定说法，不放别人写的字；公告正文是开发者写的）、可以点去的页面（Evo 里的地址）、
  key（同一件事只记一次：如 "notice:公告编号"、"update:版本号"）、读没读
- 托盘通知、游戏里的提示音照旧（各自的模块管）；这里只是"之后还能翻到"

自己试：python code/messages.py → 打印最近的消息（只读）
"""

import os
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path

from paths import DB_DIR

PATH = DB_DIR / "messages.db"
KEEP_DAYS = 30
MAX_ROWS = 500
KINDS = {"notice": "公告", "live": "开播", "update": "新版本", "pc": "电脑"}
SCHEMA = """
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE,
  at REAL NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS messages_at ON messages (at);
"""
_ready_lock = threading.Lock()
_ready = set()
_unread_lock = threading.Lock()
_unread_cache = {}
_UNREAD_TTL = 30.0


def _db_stamp(path):
    """生成消息库及 WAL 文件的状态指纹，用于安全缓存未读数并在跨进程写入后立即失效。"""
    p = Path(path)
    try:
        st = p.stat()
    except OSError:
        return None
    wal = p.with_name(p.name + "-wal")
    try:
        wst = wal.stat()
        wal_key = (wst.st_mtime_ns, wst.st_size)
    except OSError:
        wal_key = None
    return (os.path.normcase(str(p.resolve())), st.st_ino, st.st_mtime_ns, st.st_size, wal_key)


def _invalidate_unread(path=None):
    with _unread_lock:
        if path is None:
            _unread_cache.clear()
            return
        norm = os.path.normcase(str(Path(path).resolve()))
        _unread_cache.pop(norm, None)


def _connect(path=None):
    path = Path(path or PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000")
    conn.execute("PRAGMA temp_store = MEMORY")
    try:
        st = path.stat()
        key = (os.path.normcase(str(path.resolve())), st.st_ino, st.st_ctime_ns)
    except OSError:
        key = (os.path.normcase(str(path)), None, None)
    with _ready_lock:
        ready = key in _ready
    if not ready:
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("PRAGMA synchronous = NORMAL")
        except sqlite3.OperationalError:
            pass
        conn.executescript(SCHEMA)
        try:
            st = path.stat()
            key = (os.path.normcase(str(path.resolve())), st.st_ino, st.st_ctime_ns)
        except OSError:
            pass
        with _ready_lock:
            _ready.add(key)
    else:
        try:
            conn.execute("PRAGMA synchronous = NORMAL")
        except sqlite3.OperationalError:
            pass
    return conn


def add(kind, title, body="", link=None, key=None, at=None, path=None):
    """记一条。key 一样的已经记过就不再记，返回 False。顺手删掉 30 天以前的。"""
    if kind not in KINDS:
        raise ValueError(f"没有这种消息：{kind}")
    at = time.time() if at is None else at
    target = path or PATH
    try:
        with closing(_connect(target)) as conn, conn:
            cur = conn.execute("INSERT OR IGNORE INTO messages (key, at, kind, title, body, link) VALUES (?, ?, ?, ?, ?, ?)",
                               (key, at, kind, str(title)[:80], str(body)[:500], link))
            conn.execute("DELETE FROM messages WHERE at < ?", (time.time() - KEEP_DAYS * 86400,))
            conn.execute("DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY at DESC, id DESC LIMIT ?)", (MAX_ROWS,))
            _invalidate_unread(target)
            return cur.rowcount == 1
    except sqlite3.Error:
        return False  # 数据文件夹写不进去：消息中心少一条，通知照样弹


def recent(limit=200, kind=None, path=None):
    """最近的消息，新的在前：[{"id", "at", "kind", "kind_label", "title", "body", "link", "read"}]。"""
    try:
        with closing(_connect(path)) as conn:
            sql = "SELECT * FROM messages WHERE at >= ?" + (" AND kind = ?" if kind else "") + " ORDER BY at DESC, id DESC LIMIT ?"
            args = [time.time() - KEEP_DAYS * 86400] + ([kind] if kind else []) + [limit]
            rows = conn.execute(sql, args).fetchall()
    except sqlite3.Error:
        return []
    return [{"id": r["id"], "at": r["at"], "kind": r["kind"], "kind_label": KINDS.get(r["kind"], r["kind"]), "title": r["title"],
             "body": r["body"], "link": r["link"], "read": bool(r["read"])} for r in rows]


def unread(path=None):
    """没读的有几条（侧边栏的铃铛上显示）。还没有消息文件时不建，直接 0。"""
    path = Path(path or PATH)
    if not path.is_file():
        _invalidate_unread(path)
        return 0
    stamp = _db_stamp(path)
    now = time.monotonic()
    if stamp is not None:
        norm = stamp[0]
        with _unread_lock:
            cached = _unread_cache.get(norm)
            if cached is not None and cached[0] == stamp and now - cached[1] < _UNREAD_TTL:
                return cached[2]
    try:
        with closing(_connect(path)) as conn:
            count = conn.execute("SELECT COUNT(*) FROM messages WHERE read = 0 AND at >= ?",
                                 (time.time() - KEEP_DAYS * 86400,)).fetchone()[0]
    except sqlite3.Error:
        return 0
    if stamp is not None:
        post_stamp = _db_stamp(path) or stamp
        with _unread_lock:
            if len(_unread_cache) >= 16:
                _unread_cache.clear()
            _unread_cache[post_stamp[0]] = (post_stamp, now, count)
    return count


def mark_read(ids=None, path=None):
    """标成读过：ids 是编号列表；None 是全部。"""
    target = path or PATH
    try:
        with closing(_connect(target)) as conn, conn:
            if ids is None:
                conn.execute("UPDATE messages SET read = 1 WHERE read = 0")
            else:
                ids = [int(i) for i in ids][:500]
                if ids:
                    conn.execute(f"UPDATE messages SET read = 1 WHERE id IN ({','.join('?' * len(ids))})", ids)
        _invalidate_unread(target)
    except sqlite3.Error:
        pass


def clear(path=None):
    """清空（消息页的"清空"）。"""
    target = path or PATH
    try:
        with closing(_connect(target)) as conn, conn:
            conn.execute("DELETE FROM messages")
        _invalidate_unread(target)
    except sqlite3.Error:
        pass


if __name__ == "__main__":
    for m in recent(30):
        print(time.strftime("%m-%d %H:%M", time.localtime(m["at"])), m["kind_label"], "·" if m["read"] else "●", m["title"], m["body"])
    print(f"没读的 {unread()} 条")
