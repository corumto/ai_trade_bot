import asyncio
import json
from contextlib import asynccontextmanager
from typing import Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from data.stream import price_stream, SYMBOL
from api.agent import chat
from api.storage import load_positions, save_positions, reset_positions

_clients: dict[str, Set[WebSocket]] = {}
_latest: dict[str, str] = {}


async def _run_stream(symbol: str):
    _clients.setdefault(symbol, set())
    async for tick in price_stream(symbol):
        payload = json.dumps(tick)
        _latest[symbol] = payload
        dead = set()
        for ws in set(_clients[symbol]):
            try:
                await ws.send_text(payload)
            except Exception:
                dead.add(ws)
        _clients[symbol] -= dead


@asynccontextmanager
async def lifespan(app: FastAPI):
    reset_positions()  # always boot with the same canonical portfolio
    task = asyncio.create_task(_run_stream(SYMBOL))
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    ctx_sym:  str
    ctx_name: str
    history:  list[dict]


@app.post("/chat")
async def chat_endpoint(body: ChatRequest):
    return await chat(body.ctx_sym, body.ctx_name, body.history)


@app.get("/positions")
def get_positions():
    return load_positions()


@app.post("/positions")
def set_positions(positions: list[dict]):
    save_positions(positions)
    return {"ok": True}


@app.post("/positions/reset")
def reset():
    reset_positions()
    return {"ok": True}


@app.websocket("/ws/{symbol}")
async def ws_price(websocket: WebSocket, symbol: str):
    await websocket.accept()
    _clients.setdefault(symbol, set()).add(websocket)

    # send last known tick immediately so client isn't blank on connect
    if symbol in _latest:
        await websocket.send_text(_latest[symbol])

    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        _clients.get(symbol, set()).discard(websocket)
