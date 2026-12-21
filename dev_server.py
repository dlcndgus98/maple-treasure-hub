"""
로컬 개발/미리보기 서버 + 넥슨 Open API 프록시
실행: python dev_server.py
접속: http://127.0.0.1:8765
"""

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NEXON_BASE = "https://open.api.nexon.com/maplestory/v1"


def load_env_key() -> str:
    if os.environ.get("NEXON_API_KEY"):
        return os.environ["NEXON_API_KEY"].strip()
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "NEXON_API_KEY":
                return v.strip().strip('"').strip("'")
    return ""


def nexon_get(path: str, api_key: str):
    req = urllib.request.Request(
        f"{NEXON_BASE}{path}",
        headers={"x-nxopen-api-key": api_key, "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode("utf-8"))
        except Exception:
            body = {}
        return e.code, body
    except Exception as e:
        return 502, {"error": str(e)}


class MapleHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _send_json(self, data: dict, status: int = 200):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/nexon":
            self._handle_nexon_api(parsed)
            return
        super().do_GET()

    def _handle_nexon_api(self, parsed):
        qs = urllib.parse.parse_qs(parsed.query)
        action = qs.get("action", ["character"])[0]
        api_key = (self.headers.get("x-local-nexon-key") or "").strip() or load_env_key()

        if action == "status":
            self._send_json({"configured": bool(api_key)})
            return

        if not api_key:
            self._send_json({"mode": "demo", "message": "NEXON_API_KEY 미설정"})
            return

        if action == "character":
            name = qs.get("name", [""])[0].strip()
            if not name:
                self._send_json({"mode": "live", "error": "캐릭터 닉네임을 입력해 주세요."}, 400)
                return

            st, id_data = nexon_get(f"/id?character_name={urllib.parse.quote(name)}", api_key)
            ocid = id_data.get("ocid") if isinstance(id_data, dict) else None
            if st != 200 or not ocid:
                msg = (
                    f"'{name}' 캐릭터를 찾을 수 없습니다."
                    if st == 400
                    else "넥슨 API 키가 유효하지 않거나 요청 한도를 초과했습니다."
                )
                self._send_json({"mode": "live", "error": msg}, st if st >= 400 else 400)
                return

            _, basic = nexon_get(f"/character/basic?ocid={urllib.parse.quote(ocid)}", api_key)
            _, stat = nexon_get(f"/character/stat?ocid={urllib.parse.quote(ocid)}", api_key)
            _, union = nexon_get(f"/user/union?ocid={urllib.parse.quote(ocid)}", api_key)

            cp_val = 0
            for item in (stat or {}).get("final_stat", []):
                if item.get("stat_name") == "전투력":
                    cp_val = int(item.get("stat_value") or 0)
                    break

            self._send_json(
                {
                    "mode": "live",
                    "character": {
                        "ocid": ocid,
                        "name": (basic or {}).get("character_name") or name,
                        "world": (basic or {}).get("world_name") or "",
                        "job": (basic or {}).get("character_class") or "",
                        "level": int((basic or {}).get("character_level") or 0),
                        "guild": (basic or {}).get("character_guild_name") or "",
                        "combatPower": cp_val,
                        "unionLevel": int((union or {}).get("union_level") or 0),
                        "exp": int((basic or {}).get("character_exp") or 0),
                        "expRate": float((basic or {}).get("character_exp_rate") or 0),
                        "image": (basic or {}).get("character_image") or "",
                        "isDemo": False,
                    },
                }
            )
            return

        self._send_json({"error": "지원하지 않는 요청입니다."}, 400)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("127.0.0.1", port), MapleHandler)
    print(f"Maple Treasure Hub running at http://127.0.0.1:{port}")
    server.serve_forever()
