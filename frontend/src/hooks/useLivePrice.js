import { useState, useEffect, useRef } from 'react';

const WS_BASE = 'ws://localhost:8000/ws';
const CANDLE_MS = 1000;   // 1-second candles
const MAX_CANDLES = 120;

export function useLivePrice(symbol) {
  const [completedCandles, setCompletedCandles] = useState([]);
  const [openCandle, setOpenCandle]             = useState(null);
  const [connected, setConnected]               = useState(false);
  const [latest, setLatest]                     = useState(null);
  const [tickCount, setTickCount]               = useState(0);

  // mutable ref so onmessage always sees fresh candle state without stale closures
  const currentRef = useRef({ key: null, candle: null });

  useEffect(() => {
    setCompletedCandles([]);
    setOpenCandle(null);
    setConnected(false);
    setLatest(null);
    setTickCount(0);
    currentRef.current = { key: null, candle: null };

    const ws = new WebSocket(`${WS_BASE}/${symbol}`);

    ws.onopen    = () => setConnected(true);
    ws.onclose   = () => setConnected(false);
    ws.onerror   = () => setConnected(false);

    ws.onmessage = (e) => {
      const tick = JSON.parse(e.data);
      const ts   = Date.now();
      const key  = Math.floor(ts / CANDLE_MS) * CANDLE_MS;

      setLatest({ ...tick, ts });
      setTickCount(n => n + 1);

      if (currentRef.current.key !== key) {
        // period rolled over — close the finished candle atomically
        const closing = currentRef.current.candle;
        if (closing) {
          setCompletedCandles(prev => [...prev.slice(-(MAX_CANDLES - 1)), closing]);
        }
        const fresh = { o: tick.price, h: tick.price, l: tick.price, c: tick.price, t: key };
        currentRef.current = { key, candle: fresh };
        setOpenCandle(fresh);
      } else {
        // update the open candle in place
        const prev = currentRef.current.candle;
        const updated = {
          ...prev,
          h: Math.max(prev.h, tick.price),
          l: Math.min(prev.l, tick.price),
          c: tick.price,
        };
        currentRef.current.candle = updated;
        setOpenCandle({ ...updated });
      }
    };

    return () => ws.close();
  }, [symbol]);

  const candles = openCandle ? [...completedCandles, openCandle] : completedCandles;

  return { connected, latest, candles, tickCount };
}
