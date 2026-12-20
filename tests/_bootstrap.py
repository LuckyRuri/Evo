"""Shared path bootstrap helpers for tests."""

from pathlib import Path
import sys
import threading
import time

ROOT = Path(__file__).resolve().parent.parent
CODE = ROOT / "code"
TOOLS = ROOT / "tools"


def ensure_path(*dirs: Path) -> None:
    """Insert each directory at the front of sys.path if not already present."""
    for d in reversed(dirs):
        s = str(d)
        if s not in sys.path:
            sys.path.insert(0, s)


def add_tools_path() -> Path:
    """Ensure tools/ is on sys.path and return its Path."""
    ensure_path(TOOLS)
    return TOOLS


def panel_css(read=None) -> str:
    """面板的全部样式：panel/static/style.css 只是入口，各页的样式在它 @import 的 style_*.css 里，
    这里按顺序拼回一整份（和拆开以前一样读）。read(文件名) 不给时从磁盘读，给了可以经面板取（client.get）。"""
    import re
    static = ROOT / "panel" / "static"
    if read is None:
        read = lambda name: (static / name).read_text(encoding="utf-8")
    return re.sub(r'@import url\("([^"]+)"\);[^\n]*\n', lambda m: read(m.group(1)), read("style.css"))


def panel_scripts(html: str, client=None) -> str:
    """将渲染页面中引用的外置 `/static/js/*.js` 源码拼到 HTML 后，供契约测试统一校验 DOM 与脚本逻辑。"""
    import re
    static = ROOT / "panel" / "static"
    parts = [html]
    seen = set()
    for m in re.finditer(r'<script\b[^>]*\bsrc="(/static/js/[^"?]+)(?:\?[^"]*)?"[^>]*>\s*</script>', html):
        src = m.group(1)
        if src in seen:
            continue
        seen.add(src)
        if client is not None:
            resp = client.get(src)
            if resp.status_code == 200:
                parts.append(resp.get_data(as_text=True))
        else:
            fp = static / src.removeprefix("/static/")
            if fp.is_file():
                parts.append(fp.read_text(encoding="utf-8"))
    return "\n".join(parts)


def panel_template(name: str) -> str:
    """面板模板的源码，拆出去的片段和外置 JS 拼回原处：大模板只是入口，几段搬进了同目录的 _<页面>_*.html
    和 panel/static/js/*.js，在原处用 {% include %} 或 <script src=...js/...> 引用；这里合并展开供源码契约测试。"""
    import re
    templates = ROOT / "panel" / "templates"
    static = ROOT / "panel" / "static"

    def fragment(m):
        text = panel_template(m.group(1))
        return re.sub(r"\{#-(?:(?!#\}).)*#\}\n?\Z", "", text, flags=re.S)

    def external_js(m):
        fp = static / m.group(1)
        return fp.read_text(encoding="utf-8") if fp.is_file() else m.group(0)

    text = (templates / name).read_text(encoding="utf-8")
    text = re.sub(r'^\{% include "(_[^"]+)" %\}\n', fragment, text, flags=re.M)
    return re.sub(
        r"""<script\b[^>]*\bsrc="\{\{\s*url_for\('static',\s*filename='(js/[^']+)'[^}]*\)\s*\}\}"[^>]*>\s*</script>""",
        external_js,
        text,
    )


def wait_until(predicate, timeout: float = 5.0, interval: float = 0.01) -> bool:
    """轮询等待条件成立，避免测试用短 sleep 硬赌后台线程或磁盘调度耗时。"""
    deadline = time.monotonic() + timeout
    while not predicate():
        if time.monotonic() >= deadline:
            return False
        time.sleep(interval)
    return True


def join_thread(name: str, timeout: float = 5.0) -> None:
    """等待指定名称的后台测试线程退出，避免残留线程串扰后续用例。"""
    current = threading.current_thread()
    for t in list(threading.enumerate()):
        if t.name == name and t is not current:
            t.join(timeout)


def track_inflight_waiters(flight, count: int) -> threading.Event:
    """包装 single-flight 的 flight['event'].wait，待 count 个并发调用方进入等待后置位事件。"""
    if not isinstance(flight, dict) or not hasattr(flight.get("event"), "wait"):
        raise AssertionError(f"single-flight 未进入在途状态或缺少 event.wait: {flight!r}")
    ready = threading.Event()
    event = flight["event"]
    orig_wait = event.wait
    lock = threading.Lock()
    joined = 0

    def tracked_wait(*args, **kwargs):
        nonlocal joined
        with lock:
            joined += 1
            if joined >= count:
                ready.set()
        return orig_wait(*args, **kwargs)

    event.wait = tracked_wait
    return ready
