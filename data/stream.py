import asyncio
import math
import random
from datetime import datetime, timezone

import numpy as np
import yfinance as yf


SYMBOL = "AAPL"

# GBM parameters
MU = 0.08          # annualized drift (8%)
INTERVAL_MS = 200  # tick interval in milliseconds
SPEED = 500.0      # 1.0 = real-time, 500.0 = ~0.07% move per tick (visibly active)

# DT: fraction of a trading year per tick
# 1 trading year = 252 days × 6.5 hours × 3600 s = 5,896,800 seconds
_SECONDS_PER_YEAR = 252 * 6.5 * 3600
DT = (INTERVAL_MS / 1000) / _SECONDS_PER_YEAR * SPEED

# 390 trading minutes per day, 252 days per year
_MINUTES_PER_YEAR = 252 * 390


def fetch_market_data(symbol: str) -> tuple[float, float]:
    """Returns (latest_price, annualized_sigma) from previous day's 1-min data."""
    ticker = yf.Ticker(symbol)

    intraday = ticker.history(period="2d", interval="1m")
    if intraday.empty:
        raise ValueError(f"No intraday data available for {symbol}")

    # isolate previous trading day
    dates = intraday.index.normalize().unique()
    if len(dates) < 2:
        raise ValueError(f"Not enough history to compute previous day's variance for {symbol}")
    prev_day = dates[-2]
    prev = intraday[intraday.index.normalize() == prev_day]["Close"]

    log_returns = np.log(prev / prev.shift(1)).dropna()
    sigma = float(log_returns.std() * math.sqrt(_MINUTES_PER_YEAR))

    latest = float(intraday["Close"].iloc[-1])
    return latest, sigma


def _gbm_step(price: float, sigma: float) -> float:
    z = random.gauss(0, 1)
    return price * math.exp((MU - 0.5 * sigma ** 2) * DT + sigma * math.sqrt(DT) * z)


async def price_stream(symbol: str = SYMBOL):
    """Async generator that yields GBM price ticks every INTERVAL_MS milliseconds.

    Each tick is a dict:
        symbol      str   — ticker symbol
        price       float — current simulated price
        change      float — change from session open
        change_pct  float — % change from session open
        timestamp   str   — UTC ISO-8601
    """
    print(f"Fetching market data for {symbol}...")
    open_price, sigma = fetch_market_data(symbol)
    price = open_price
    print(f"Starting stream at ${price:.2f}  σ={sigma:.4f} (annualized)")

    while True:
        price = _gbm_step(price, sigma)
        change = price - open_price
        change_pct = (change / open_price) * 100

        yield {
            "symbol": symbol,
            "price": round(price, 4),
            "change": round(change, 4),
            "change_pct": round(change_pct, 4),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        await asyncio.sleep(INTERVAL_MS / 1000)


async def _test():
    async for tick in price_stream():
        print(f"[{tick['timestamp']}]  {tick['symbol']}  ${tick['price']:.4f}  "
              f"({'+' if tick['change_pct'] >= 0 else ''}{tick['change_pct']:.3f}%)")


if __name__ == "__main__":
    asyncio.run(_test())
