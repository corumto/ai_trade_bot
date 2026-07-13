# AI Agentic Trade Bot

A trading dashboard with a portfolio assistant chatbot. FastAPI backend, React/Vite
frontend, simulated live pricing, and a local LLM (via Ollama) that can read your
holdings and propose portfolio changes.

![Dashboard screenshot](assets/Screenshot.png)

## Architecture

```
frontend/src/  → React dashboard (Vite dev server, :5173)
api/           → FastAPI backend (:8000) — REST + WebSocket + chat endpoint
data/          → simulated live price feed, piped over the /ws/{symbol} websocket
mcp_server/    → optional standalone MCP server (see "mcp_server" below — inert by default)
bot/ db/ config/ → empty stubs, not wired up, safe to ignore
```

**Data flow:** the dashboard polls `GET /positions` and posts changes to
`POST /positions` (`frontend/src/hooks/usePositions.js`), which read/write
`mcp_server/positions.json` via `api/storage.py`. That file is the single
source of truth for holdings.

**Chat flow:** the dashboard's chat panel (`frontend/src/chatbot.jsx`) posts to
`POST /chat`, handled by `api/agent.py`. The agent talks to a local model
through Ollama's OpenAI-compatible endpoint and has five tools:

| Tool | Behavior |
|---|---|
| `get_positions` | read-only, executes immediately |
| `set_position` | add/update one symbol's share count, executes immediately |
| `reset_positions` | resets to the canonical default holdings, executes immediately |
| `set_portfolio` | **proposal only** — replaces the whole portfolio |
| `change_portfolio` | **proposal only** — updates specific symbols, leaves the rest untouched |

The two proposal tools never mutate anything server-side — `/chat` returns a
`tool_call` field describing the proposed change, and the frontend renders it
as an Apply/Dismiss card. Only clicking **Apply** actually changes holdings
(`usePositions.js`'s `applyProposal`). Position sizing prefers `weight_pct`
(percentage of current portfolio value) over a raw `shares` count, so the
share count is computed from the live price in code — the model never does
that arithmetic itself, which keeps portfolio value consistent instead of
drifting from LLM rounding/estimation.

## Setup

### Backend

```bash
pip install -r requirements.txt

# local LLM via Ollama — no cloud, no API keys
ollama pull qwen3.5      # or another tool-calling-capable model
ollama serve              # usually already running as a background service

python main.py
```

Serves at `http://127.0.0.1:8000` (interactive docs at `/docs`). Boots with
the same canonical set of default holdings every time (see `api/storage.py`'s
`_DEFAULTS`).

Env vars (all optional, sensible defaults):

| Var | Default | Purpose |
|---|---|---|
| `OLLAMA_MODEL` | `qwen3.5` | model name/tag, must match `ollama list` |
| `OLLAMA_BASE_URL` | `http://localhost:11434/v1` | Ollama's OpenAI-compatible endpoint |

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Serves at `http://localhost:5173`. Set `VITE_API_URL` if the backend isn't at
`http://localhost:8000`.

## API endpoints

- `GET  /positions` — current holdings
- `POST /positions` — replace holdings wholesale
- `POST /positions/reset` — reset to defaults
- `POST /chat` — `{ctx_sym, ctx_name, history}` → `{reply, tool_call}`
- `WS   /ws/{symbol}` — simulated live price ticks

## Known rough edges

- **`mcp_server/`** exposes the same portfolio tools over the MCP protocol, but
  is completely inert unless you run it yourself (`python mcp_server/server.py`)
  *and* connect an MCP client to it (`ollmcp`, a Foundry agent, etc.). Nothing
  in the dashboard/chat flow touches it.
- **`bot/`, `db/`, `config/`** are empty placeholder modules from an earlier
  plan — nothing imports them.
- **`frontend/Finance Dashboard.html`** is a legacy standalone preview (CDN
  React/Babel, no build step) from before the app moved to `frontend/src/`. It
  may be stale relative to the current Vite app.
- Tool-calling reliability depends heavily on the local model — if the chatbot
  responds with an empty message on requests that should trigger a tool call,
  check server console output (`api/agent.py` logs each model turn and tool
  call) before assuming it's a code bug.
