import json
import os

from openai import AsyncOpenAI

from api.storage import load_positions, save_positions, reset_positions

# Ollama exposes an OpenAI-compatible endpoint locally — no cloud, no auth.
# Pull a tool-calling-capable model first: `ollama pull llama3.1`
MODEL = os.getenv("OLLAMA_MODEL", "qwen3.5")

_client = AsyncOpenAI(
    base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434/v1"),
    api_key="ollama",  # unused by Ollama, but the client requires a non-empty string
)

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_positions",
            "description": "Get the current portfolio positions.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_position",
            "description": "Add a new position or update the share count on an existing one.",
            "parameters": {
                "type": "object",
                "required": ["sym", "shares"],
                "properties": {
                    "sym":    {"type": "string", "description": "Ticker symbol e.g. AAPL"},
                    "shares": {"type": "number", "description": "Number of shares to hold"},
                    "name":   {"type": "string", "description": "Company name — only needed for new symbols"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "reset_positions",
            "description": "Reset the portfolio back to the default positions.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_portfolio",
            "description": "Replace the entire portfolio with exactly this list of positions. Anything not included is removed. Use for full rebalances or \"make my portfolio X\" requests.",
            "parameters": {
                "type": "object",
                "required": ["positions"],
                "properties": {
                    "positions": {
                        "type": "array",
                        "description": "Full list of positions the portfolio should contain after this call.",
                        "items": {
                            "type": "object",
                            "required": ["sym"],
                            "properties": {
                                "sym":        {"type": "string", "description": "Ticker symbol e.g. AAPL"},
                                "weight_pct": {"type": "number", "description": "Preferred way to size this position: percentage (0-100) of the portfolio's current total value to put into this symbol. The app computes the exact share count from the live price — do not do this math yourself."},
                                "shares":     {"type": "number", "description": "Only use instead of weight_pct if the user gave an exact share count directly (e.g. \"buy 50 shares of AAPL\")."},
                                "name":       {"type": "string", "description": "Company name — only needed for new symbols"},
                            },
                        },
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "change_portfolio",
            "description": "Set the given securities to an exact size, leaving everything else untouched. Symbols not mentioned are left as-is; symbols not already held are added.",
            "parameters": {
                "type": "object",
                "required": ["changes"],
                "properties": {
                    "changes": {
                        "type": "array",
                        "description": "Positions to add or update.",
                        "items": {
                            "type": "object",
                            "required": ["sym"],
                            "properties": {
                                "sym":        {"type": "string", "description": "Ticker symbol e.g. AAPL"},
                                "weight_pct": {"type": "number", "description": "Preferred way to size this position: percentage (0-100) of the portfolio's current total value to put into this symbol. The app computes the exact share count from the live price — do not do this math yourself."},
                                "shares":     {"type": "number", "description": "Only use instead of weight_pct if the user gave an exact share count directly (e.g. \"set NVDA to 20 shares\")."},
                                "name":       {"type": "string", "description": "Company name — only needed for new symbols"},
                            },
                        },
                    },
                },
            },
        },
    },
]

# tools that propose a portfolio mutation instead of applying one directly —
# the caller (frontend/API consumer) is responsible for actually executing them
PROPOSAL_TOOLS = {"set_portfolio", "change_portfolio"}


def _execute_tool(name: str, arguments: str) -> str:
    inputs = json.loads(arguments)

    if name == "get_positions":
        return json.dumps(load_positions(), indent=2)

    if name == "set_position":
        sym    = inputs["sym"].upper().strip()
        shares = float(inputs["shares"])
        label  = inputs.get("name", sym)
        positions = load_positions()
        existing = next((p for p in positions if p["sym"] == sym), None)
        if existing:
            existing["shares"] = shares
        else:
            positions.append({
                "sym": sym, "name": label,
                "shares": shares, "price": 0.0, "chg": 0.0, "vol": 0.02,
            })
        save_positions(positions)
        return f"{'Updated' if existing else 'Added'} {sym} — {shares} shares"

    if name == "reset_positions":
        reset_positions()
        return "Portfolio reset to defaults"

    return f"Unknown tool: {name}"


def _build_system(ctx_sym: str, ctx_name: str) -> str:
    positions = load_positions()
    lines = "\n".join(
        f"  {p['sym']} ({p['name']}): {p['shares']} sh @ ${p['price']:.2f}, "
        f"day {'+' if p['chg'] >= 0 else ''}{p['chg']}%, "
        f"value ${p['shares'] * p['price']:,.0f}"
        for p in positions
    )
    total = sum(p["shares"] * p["price"] for p in positions)
    return (
        f"You are a concise, professional financial assistant embedded in a portfolio dashboard. "
        f"The user is currently viewing {ctx_sym} ({ctx_name}). "
        f"Keep replies under ~90 words. Be specific with numbers. "
        f"You have tools to read portfolio positions and to propose changes to them "
        f"(set_portfolio, change_portfolio). When sizing a position, prefer weight_pct "
        f"(percentage of total portfolio value) over shares — the app computes the exact "
        f"share count from the live price, so the total value is preserved exactly. Only "
        f"use shares when the user gives an exact share count themselves. Never compute "
        f"share counts yourself from price. Calling one of these tools does not apply "
        f"the change — the user confirms it with an Apply button shown in the UI, not "
        f"by replying in chat — so just describe what you're proposing and why in your "
        f"reply, and do not ask the user to reply yes/confirm in text. Propose at most "
        f"one portfolio change per message. "
        f"This is a demo with simulated data; do not give personalised investment advice.\n\n"
        f"Current portfolio (total ${total:,.0f}):\n{lines}"
    )


async def chat(ctx_sym: str, ctx_name: str, history: list[dict]) -> dict:
    """Run the agent loop. Returns {"reply": str, "tool_call": dict | None}.

    tool_call is a proposed set_portfolio/change_portfolio call the model wants
    to make — it is never executed here, only surfaced for the caller to apply.
    """
    messages = [{"role": "system", "content": _build_system(ctx_sym, ctx_name)}]
    messages += [{"role": m["role"], "content": m["content"]} for m in history]

    pending: dict | None = None

    while True:
        response = await _client.chat.completions.create(
            model=MODEL,
            max_tokens=1536,
            tools=TOOLS,
            tool_choice="auto",
            messages=messages,
        )

        msg = response.choices[0].message
        messages.append(msg)

        print(
            f"[trade-bot] ollama turn — finish_reason={response.choices[0].finish_reason!r} "
            f"tool_calls={msg.tool_calls!r} content={msg.content!r}",
            flush=True,
        )

        if not msg.tool_calls:
            reply = msg.content or "Sorry, I couldn't generate a response."
            return {"reply": reply, "tool_call": pending}

        for tc in msg.tool_calls:
            name = tc.function.name

            if name in PROPOSAL_TOOLS:
                if pending is None:
                    pending = {"name": name, "arguments": json.loads(tc.function.arguments)}
                    result = "Queued for user confirmation — not yet applied. Describe the proposed change to the user in your reply."
                else:
                    result = "Skipped — only one portfolio change can be proposed per message."
            else:
                result = _execute_tool(name, tc.function.arguments)

            print(
                f"[trade-bot] tool call — name={name!r} arguments={tc.function.arguments!r} "
                f"result={result!r}",
                flush=True,
            )

            messages.append({
                "role":         "tool",
                "tool_call_id": tc.id,
                "content":      result,
            })
