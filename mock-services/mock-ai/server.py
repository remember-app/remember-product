import itertools
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8080
OVERLAP = 0.25

PHOTO = "Look closely at the photo"
VIDEO = "These are frames from one video"
SEGMENT = "These are frames from one segment"
FINAL_VIDEO = "descriptions of consecutive segments"
SOUND = "Listen to the sound of a video"
AUDIO = "Listen to the recording"
MUSIC = "This is a music track"
DIRECTOR = "You are the director"

IDS = itertools.count(1)


def _seconds(text: str) -> list[str]:
    marker = "taken at seconds "
    start = text.find(marker)
    if start < 0:
        return []
    end = text.find(". ", start)
    chunk = text[start + len(marker) : end if end >= 0 else None]
    return [one.strip() for one in chunk.split(",") if one.strip()]


def _plan(text: str) -> dict:
    start = text.find('{"movie"')
    if start < 0:
        raise ValueError("the report is not in the request")
    report, _ = json.JSONDecoder().raw_decode(text[start:])
    shots = report.get("shots") or []
    target = float((report.get("movie") or {}).get("targetSeconds") or 0)
    each = (
        (target + OVERLAP * (len(shots) - 1)) / len(shots) if target > 0 and shots else 2.5
    )
    commands = []
    for shot in shots:
        kind = shot.get("kind")
        seconds = each if kind == "photo" else min(each, float(shot.get("durationSeconds") or each))
        commands.append(
            {
                "type": "shot",
                "itemId": shot["itemId"],
                "mediaId": shot["mediaId"],
                "kind": kind,
                "sourceStartSeconds": 0.0,
                "seconds": round(max(seconds, 0.5), 3),
                "liveLevel": 0.0 if kind == "photo" else 0.6,
                "framing": None,
                "motion": "none",
                "transitionSeconds": OVERLAP,
                "role": "portrait" if kind == "photo" else "action",
            }
        )
    total = sum(command["seconds"] for command in commands) - OVERLAP * max(len(commands) - 1, 0)
    tracks = report.get("music") or []
    if tracks and total > 0:
        track = tracks[0]
        seconds = min(float(track.get("durationSeconds") or total), total)
        fade = min(0.5, seconds)
        commands.append(
            {
                "type": "music",
                "songId": track["songId"],
                "mediaId": track["mediaId"],
                "sourceStartSeconds": 0.0,
                "seconds": round(seconds, 3),
                "atSeconds": 0.0,
                "gain": 0.8,
                "fadeInSeconds": fade,
                "fadeOutSeconds": fade,
            }
        )
    return {
        "summary": f"Mock edit: {len(shots)} shots, {'with music' if tracks else 'no music'}.",
        "commands": commands,
    }


def _answer(text: str) -> dict:
    if FINAL_VIDEO in text:
        return {
            "summary": "Mock: a clip from the event.",
            "description": "Mock: a detailed description of the clip.",
            "scoreImportance": 5.0,
            "tags": {"mock": "video"},
        }
    if SEGMENT in text:
        return {
            "context": "Mock: the event continues.",
            "description": "Mock: a segment of the event.",
            "scoreQuality": 5.0,
            "tags": {"mock": "segment", "shotSize": "medium"},
        }
    if VIDEO in text:
        return {
            "summary": "Mock: a clip from the event.",
            "description": "Mock: a detailed description of the clip.",
            "scoreImportance": 5.0,
            "scoreQuality": 5.0,
            "tags": {"mock": "video"},
            "frames": [
                {"description": f"Mock: the frame at {second} seconds.", "tags": {"mock": "frame"}}
                for second in _seconds(text)
            ],
        }
    if SOUND in text:
        return {
            "description": "Mock: the sound of the event.",
            "tags": {"mock": "sound"},
            "sounds": [],
            "words": [],
        }
    if MUSIC in text:
        return {
            "summary": "Mock: a music track.",
            "description": "Mock: a warm track with a steady beat.",
            "score": 5.0,
            "tags": {"mock": "music", "bpm": "100"},
            "sounds": [],
            "words": [],
        }
    if AUDIO in text:
        return {
            "summary": "Mock: a recording from the event.",
            "description": "Mock: voices and laughter.",
            "scoreImportance": 5.0,
            "scoreQuality": 5.0,
            "tags": {"mock": "audio"},
            "sounds": [],
            "words": [],
        }
    if PHOTO in text:
        return {
            "summary": "Mock: a frame from the event.",
            "description": "Mock: a detailed description of the frame.",
            "scoreImportance": 5.0,
            "scoreQuality": 5.0,
            "tags": {"mock": "photo"},
        }
    return {
        "summary": "Mock answer.",
        "description": "Mock answer.",
        "scoreImportance": 5.0,
        "scoreQuality": 5.0,
        "tags": {"mock": "answer"},
    }


def _text_of(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        )
    return ""


def _text(messages: list[dict]) -> str:
    return "\n".join(_text_of(message.get("content")) for message in messages)


def _last_tool(messages: list[dict]) -> str | None:
    for message in reversed(messages):
        if message.get("role") == "assistant" and message.get("tool_calls"):
            function = message["tool_calls"][-1].get("function") or {}
            return function.get("name")
    return None


def _director(messages: list[dict], text: str) -> dict:
    finished = bool(messages) and messages[-1].get("role") == "tool"
    if finished and _last_tool(messages) == "plan_update":
        return {"content": "Mock: plan saved.", "tool_calls": []}
    plan = _plan(text)
    call = {
        "index": 0,
        "id": "call_mock",
        "type": "function",
        "function": {
            "name": "plan_update",
            "arguments": json.dumps({"commands": plan["commands"]}, ensure_ascii=False),
        },
    }
    return {"content": None, "tool_calls": [call]}


def _reply(messages: list[dict]) -> dict:
    text = _text(messages)
    if DIRECTOR in text:
        return _director(messages, text)
    return {"content": json.dumps(_answer(text), ensure_ascii=False), "tool_calls": []}


def _usage(text: str, reply: dict) -> dict:
    prompt = max(1, len(text) // 4)
    answer = len(reply["content"] or "") + sum(
        len(call["function"]["arguments"]) for call in reply["tool_calls"]
    )
    completion = max(1, answer // 4)
    return {
        "prompt_tokens": prompt,
        "completion_tokens": completion,
        "total_tokens": prompt + completion,
        "cost": 0.0,
        "prompt_tokens_details": {"cached_tokens": 0},
        "completion_tokens_details": {"reasoning_tokens": 0},
    }


class Handler(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length)
        try:
            request = json.loads(body or b"{}")
            messages = request.get("messages") or []
            reply = _reply(messages)
            usage = _usage(_text(messages), reply)
        except Exception as exc:
            self._send(400, {"error": {"message": str(exc)}})
            return
        if request.get("stream"):
            self._stream(reply, usage, request.get("model"))
        else:
            self._send(200, self._payload(reply, usage, request.get("model")))

    def _payload(self, reply: dict, usage: dict, model: str | None) -> dict:
        message = {"role": "assistant", "content": reply["content"]}
        if reply["tool_calls"]:
            message["tool_calls"] = reply["tool_calls"]
        return {
            "id": f"mock-{next(IDS)}",
            "object": "chat.completion",
            "model": model,
            "choices": [
                {
                    "index": 0,
                    "message": message,
                    "finish_reason": "tool_calls" if reply["tool_calls"] else "stop",
                }
            ],
            "usage": usage,
        }

    def _stream(self, reply: dict, usage: dict, model: str | None) -> None:
        identifier = f"mock-{next(IDS)}"
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()

        def event(payload: dict) -> None:
            data = json.dumps(payload, ensure_ascii=False).encode()
            self.wfile.write(b"data: " + data + b"\n\n")
            self.wfile.flush()

        if reply["tool_calls"]:
            delta = {
                "role": "assistant",
                "content": None,
                "tool_calls": reply["tool_calls"],
            }
        else:
            delta = {"role": "assistant", "content": reply["content"]}
        event({"id": identifier, "model": model, "choices": [{"index": 0, "delta": delta}]})
        event({"id": identifier, "model": model, "choices": [], "usage": usage})
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()

    def _send(self, status: int, payload: dict) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format: str, *args) -> None:
        sys.stderr.write("mock-ai " + format % args + "\n")


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"mock-ai listening on :{PORT}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
