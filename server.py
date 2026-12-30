# -*- coding: utf-8 -*-
"""选调罗盘本地服务器（仅用 Python 标准库，无需 pip install）。

用法：
    python server.py                         启动并自动打开浏览器
    python server.py --no-browser            只启动服务
    python server.py --no-browser --port 8765  指定端口

规则筛选与排序仍在浏览器本地完成。AI 辅助解读是可选功能：
    XD_LLM_API_KEY   API 密钥；不设置时可在网页“API 设置”中填写临时密钥
    XD_LLM_BASE_URL  默认 https://api.deepseek.com
    XD_LLM_MODEL     默认 deepseek-chat
    XD_LLM_TIMEOUT   默认 60 秒（5–180 秒）

服务端密钥只在本机进程内使用，不写入日志、不返回浏览器；网页临时密钥仅存于当前浏览器会话。
服务只监听 127.0.0.1，不向局域网/外网开放。
"""
from __future__ import annotations

import argparse
import http.server
import json
import os
import socket
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-chat"
MAX_BODY = 512 * 1024
MAX_JOBS = 10
SYSTEM_PROMPT = """你是“选调罗盘”的辅助分析助手，只能基于用户提供的画像和规则引擎结果做解释与准备建议。

必须遵守：
1. 规则引擎给出的 eligible / conditional / ineligible 判断优先。不得把 conditional 说成确定可报；不得把未入选岗位说成可报；不得编造岗位、政策、报录比、分数线或录取概率。
2. 只谈论输入中的岗位，最多展开5条；若信息不足，明确说明需要核对官方公告或职位表。
3. 对条件待核项，必须列出需要补充证明或核对的内容。
4. 不输出 HTML；不使用 Markdown 表格；用简洁中文分段。
5. 结构固定为：
   一、总体判断（3-5句）
   二、优先关注（最多5条，每条：岗位/地区/职位代码 → 为什么值得看 → 风险或待核项）
   三、下一步核对（3-5条）
   四、提示（一句话：AI 辅助解读，不替代官方公告和资格审查）
"""


def get_env_config() -> dict:
    timeout_raw = os.environ.get("XD_LLM_TIMEOUT", "60")
    try:
        timeout = int(timeout_raw)
    except (TypeError, ValueError):
        timeout = 60
    timeout = max(5, min(180, timeout))
    return {
        "apiKey": os.environ.get("XD_LLM_API_KEY", "").strip(),
        "baseUrl": os.environ.get("XD_LLM_BASE_URL", DEFAULT_BASE_URL).strip() or DEFAULT_BASE_URL,
        "model": os.environ.get("XD_LLM_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL,
        "timeout": timeout,
    }


def resolve_chat_endpoint(base_url: str) -> str:
    """把 OpenAI 兼容 Base URL 规范化为 chat/completions 端点。"""
    base = str(base_url or "").strip().rstrip("/")
    parsed = urllib.parse.urlparse(base)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Base URL 必须是 http(s) 地址")
    if parsed.scheme == "http" and parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
        raise ValueError("非本机 API 地址必须使用 HTTPS")
    path = parsed.path.rstrip("/")
    if path.endswith("/chat/completions"):
        new_path = path
    elif path.endswith("/v1"):
        new_path = path + "/chat/completions"
    else:
        new_path = path + "/v1/chat/completions"
    return urllib.parse.urlunparse((parsed.scheme, parsed.netloc, new_path, "", "", ""))


def extract_content(payload: dict) -> str:
    choices = payload.get("choices") if isinstance(payload, dict) else None
    if not isinstance(choices, list) or not choices:
        raise ValueError("API 返回中没有 choices")
    first = choices[0] if isinstance(choices[0], dict) else {}
    message = first.get("message") if isinstance(first.get("message"), dict) else {}
    content = message.get("content")
    if isinstance(content, list):
        parts = []
        for part in content:
            if isinstance(part, dict):
                if isinstance(part.get("text"), str):
                    parts.append(part["text"])
                elif isinstance(part.get("content"), str):
                    parts.append(part["content"])
        content = "".join(parts)
    if not isinstance(content, str) or not content.strip():
        fallback = first.get("text")
        content = fallback if isinstance(fallback, str) else ""
    if not content.strip():
        raise ValueError("API 返回内容为空")
    return content.strip()


def send_json(handler: http.server.BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def clean_jobs(jobs: list) -> list:
    output = []
    allowed = [
        "rank", "tier", "status", "statusLabel", "province", "levelGroup", "title",
        "code", "quota", "reason", "notes", "source", "education", "degreeRequirement",
        "majorUndergrad", "majorGrad", "political", "other", "remark", "schoolScope",
        "category",
    ]
    for job in jobs[:MAX_JOBS]:
        if not isinstance(job, dict):
            continue
        cleaned = {}
        for key in allowed:
            if key not in job:
                continue
            value = job[key]
            if isinstance(value, list):
                cleaned[key] = [str(v)[:300] for v in value[:10]]
            elif isinstance(value, (str, int, float, bool)) or value is None:
                cleaned[key] = value[:1000] if isinstance(value, str) else value
        if cleaned:
            output.append(cleaned)
    return output


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # 本地开发/演示：避免浏览器缓存旧脚本
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt, *args):
        # 安静、简洁的访问日志；不记录 POST 请求体或密钥
        if self.path in ("/", ""):
            sys.stderr.write("[选调罗盘] 已提供页面访问\n")

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/config":
            config = get_env_config()
            send_json(self, 200, {
                "ok": True,
                "serverConfigured": bool(config["apiKey"]),
                "baseUrl": "" if config["apiKey"] else config["baseUrl"],
                "model": config["model"],
                "defaultBaseUrl": DEFAULT_BASE_URL,
                "defaultModel": DEFAULT_MODEL,
                "timeout": config["timeout"],
            })
            return
        if path.startswith("/."):
            self.send_error(404)
            return
        super().do_GET()

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path != "/api/advice":
            send_json(self, 404, {"ok": False, "error": "not_found", "message": "接口不存在"})
            return
        if self.headers.get("X-XD-Advice") != "1":
            send_json(self, 403, {"ok": False, "error": "forbidden", "message": "缺少本地接口标记"})
            return
        origin = self.headers.get("Origin") or ""
        if origin and not (origin.startswith("http://127.0.0.1:") or origin.startswith("http://localhost:")):
            send_json(self, 403, {"ok": False, "error": "forbidden", "message": "仅允许本机页面调用"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            send_json(self, 413 if length > MAX_BODY else 400, {"ok": False, "error": "bad_request", "message": "请求体为空或过大"})
            return
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            send_json(self, 400, {"ok": False, "error": "bad_json", "message": "请求体不是有效 JSON"})
            return
        if not isinstance(data, dict):
            send_json(self, 400, {"ok": False, "error": "bad_request", "message": "请求体格式错误"})
            return

        profile = data.get("profile")
        jobs = clean_jobs(data.get("jobs") if isinstance(data.get("jobs"), list) else [])
        if not isinstance(profile, dict) or not jobs:
            send_json(self, 400, {"ok": False, "error": "missing_context", "message": "缺少画像或可分析的推荐岗位"})
            return
        profile_json = json.dumps(profile, ensure_ascii=False)
        if len(profile_json) > 12000:
            send_json(self, 413, {"ok": False, "error": "profile_too_large", "message": "画像数据过大"})
            return

        config = get_env_config()
        if config["apiKey"]:
            # 服务端已配置时忽略浏览器提交的凭据，避免把服务端密钥转发到任意地址。
            api_key = config["apiKey"]
            base_url = config["baseUrl"]
            model = config["model"]
        else:
            api_key = str(data.get("apiKey") or "").strip()
            if not api_key:
                send_json(self, 400, {"ok": False, "error": "missing_api_key", "message": "未配置 API 密钥：请设置 XD_LLM_API_KEY，或在网页 API 设置中填写临时密钥。"})
                return
            base_url = str(data.get("baseUrl") or config["baseUrl"]).strip()
            model = str(data.get("model") or config["model"]).strip() or config["model"]
        if len(api_key) > 600 or len(base_url) > 500 or len(model) > 200:
            send_json(self, 400, {"ok": False, "error": "bad_request", "message": "API 配置字段过长"})
            return
        try:
            endpoint = resolve_chat_endpoint(base_url)
        except ValueError as error:
            send_json(self, 400, {"ok": False, "error": "bad_base_url", "message": str(error)})
            return

        meta = {
            "matchedCount": data.get("matchedCount"),
            "shownCount": data.get("shownCount"),
            "provinceFilter": data.get("provinceFilter"),
            "pool": data.get("pool"),
            "note": "jobs 仅包含当前画像与筛选下按规则引擎排序的前10条推荐岗位，不含完整的6,522条总库。",
        }
        user_content = (
            "用户画像（JSON）：\n"
            + profile_json
            + "\n\n规则引擎榜单（最多10条，已按规则引擎顺序排列）：\n"
            + json.dumps(jobs, ensure_ascii=False)
            + "\n\n筛选信息（JSON）：\n"
            + json.dumps(meta, ensure_ascii=False)
            + "\n\n请生成辅助解读。不得改变资格结论和排序。"
        )
        upstream_payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ],
            "temperature": 0.2,
            "max_tokens": 1200,
            "stream": False,
        }
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(upstream_payload, ensure_ascii=False).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Authorization": "Bearer " + api_key,
                "User-Agent": "XuanDiaoCompass/1.0",
            },
            method="POST",
        )
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({})) if urllib.parse.urlparse(endpoint).hostname in ("127.0.0.1", "localhost", "::1") else urllib.request.build_opener()
        try:
            with opener.open(request, timeout=config["timeout"]) as response:
                raw = response.read()
            parsed = json.loads(raw.decode("utf-8"))
            content = extract_content(parsed)
            usage = parsed.get("usage") if isinstance(parsed, dict) else None
            if not isinstance(usage, dict):
                usage = {}
            usage = {
                key: int(usage[key]) for key in ("prompt_tokens", "completion_tokens", "total_tokens")
                if isinstance(usage.get(key), (int, float))
            }
            send_json(self, 200, {
                "ok": True,
                "content": content,
                "model": str(parsed.get("model") or model) if isinstance(parsed, dict) else model,
                "usage": usage,
            })
        except urllib.error.HTTPError as error:
            detail = ""
            try:
                body = error.read(4096).decode("utf-8", "replace")
                parsed_error = json.loads(body)
                error_obj = parsed_error.get("error") if isinstance(parsed_error, dict) else None
                if isinstance(error_obj, dict):
                    detail = str(error_obj.get("message") or "")[:300]
                elif isinstance(error_obj, str):
                    detail = error_obj[:300]
            except Exception:
                detail = ""
            message = f"上游 API 返回 HTTP {error.code}" + (f"：{detail}" if detail else "")
            send_json(self, 502, {"ok": False, "error": "upstream_error", "message": message})
        except (urllib.error.URLError, TimeoutError, socket.timeout) as error:
            reason = getattr(error, "reason", error)
            if isinstance(reason, (TimeoutError, socket.timeout)) or "timed out" in str(reason).lower():
                send_json(self, 504, {"ok": False, "error": "timeout", "message": "上游 API 请求超时"})
            else:
                send_json(self, 502, {"ok": False, "error": "network_error", "message": "无法连接上游 API"})
        except (json.JSONDecodeError, ValueError):
            send_json(self, 502, {"ok": False, "error": "bad_response", "message": "上游 API 返回无法解析"})
        except Exception:
            send_json(self, 500, {"ok": False, "error": "internal_error", "message": "服务端处理失败"})


def pick_port(start: int = 8765, tries: int = 20) -> int:
    for port in range(start, start + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError("找不到可用端口，请检查本机网络/端口占用。")


def main() -> None:
    parser = argparse.ArgumentParser(description="选调罗盘本地预览服务器")
    parser.add_argument("--no-browser", action="store_true", help="启动后不自动打开浏览器")
    parser.add_argument("--port", type=int, default=None, help="指定端口；默认从8765开始寻找可用端口")
    args = parser.parse_args()

    if not (ROOT / "index.html").exists() or not (ROOT / "data.js").exists():
        raise SystemExit("未找到 index.html 或 data.js，请在完整解压的网站目录内运行。")

    if args.port is not None:
        if not 1 <= args.port <= 65535:
            raise SystemExit("端口必须在 1–65535 之间。")
        port = args.port
    else:
        port = pick_port()
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError as error:
        raise SystemExit(f"端口 {port} 无法使用：{error}")
    url = f"http://127.0.0.1:{port}/"
    config = get_env_config()
    print("=" * 54)
    print("  选调罗盘 · 本地选岗工作台")
    print(f"  访问地址：{url}")
    print("  只监听本机 127.0.0.1；Ctrl+C 或关闭窗口即可停止。")
    print("  提示：本工具为非官方 MVP，2027岗位仅供2028届参考。")
    if config["apiKey"]:
        print(f"  AI 辅助解读：服务端已配置，模型 {config['model']}")
    else:
        print("  AI 辅助解读：服务端未配置；可在网页 API 设置中填写临时密钥，或设置 XD_LLM_API_KEY。")
    print("=" * 54)
    if not args.no_browser:
        threading.Timer(0.65, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[选调罗盘] 已停止，再见。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
