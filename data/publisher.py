import asyncio
import json

import redis.asyncio as aioredis

from data.stream import price_stream, SYMBOL

REDIS_URL = "redis://localhost:6379"


async def publish(symbol: str = SYMBOL):
    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    channel = f"price:{symbol}"
    print(f"Publishing {symbol} ticks → Redis channel '{channel}'")

    async for tick in price_stream(symbol):
        payload = json.dumps(tick)
        await r.publish(channel, payload)
        await r.set(f"price:{symbol}:latest", payload)


if __name__ == "__main__":
    asyncio.run(publish())
