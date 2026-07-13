import { useState, useEffect, useRef } from 'react';
import { STOCKS, hashStr, mulberry32 } from '../data.jsx';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';
const POLL_MS = 5000; // picks up changes made outside the browser (chatbot tools, MCP server, ollmcp)

export function usePositions() {
  const [positions, setPositions] = useState(STOCKS);
  const loaded = useRef(false); // don't POST the STOCKS seed back before the first GET resolves

  useEffect(() => {
    let cancelled = false;
    async function pull() {
      try {
        const res = await fetch(`${API_URL}/positions`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) setPositions(data);
      } catch {
        // backend unreachable — keep whatever's currently shown
      } finally {
        loaded.current = true;
      }
    }
    pull();
    const id = setInterval(pull, POLL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    fetch(`${API_URL}/positions`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(positions),
    }).catch(() => {});
  }, [positions]);

  function add(sym, name, shares) {
    setPositions(prev => {
      if (prev.find(p => p.sym === sym)) return prev;
      // generate deterministic price/vol for unknown symbols
      const r = mulberry32(hashStr(sym));
      const price = 40 + r() * 400;
      const chg   = (r() - 0.5) * 5;
      const vol   = 0.012 + r() * 0.03;
      return [...prev, { sym, name: name || sym, shares: Number(shares), price, chg, vol }];
    });
  }

  function remove(sym) {
    setPositions(prev => prev.filter(p => p.sym !== sym));
  }

  function updateShares(sym, shares) {
    setPositions(prev =>
      prev.map(p => p.sym === sym ? { ...p, shares: Number(shares) } : p)
    );
  }

  // deterministic price for a symbol we have no live quote for — same formula used
  // elsewhere in the app (add(), watch-only chart meta) so numbers stay consistent
  function syntheticPrice(sym) {
    const r = mulberry32(hashStr(sym));
    return 40 + r() * 400;
  }

  // Resolves how many shares an entry represents. weight_pct (% of total portfolio
  // value) is computed against the live price so the total is preserved exactly —
  // the model never has to do this arithmetic itself. Falls back to a literal
  // share count when the model/user gave one directly.
  function resolveShares(entry, totalValue, price) {
    if (entry.weight_pct != null && price > 0) {
      return (Number(entry.weight_pct) / 100) * totalValue / price;
    }
    return Number(entry.shares ?? 0);
  }

  // Applies a chatbot-proposed set_portfolio/change_portfolio tool call for real —
  // mirrors the semantics of the matching tools in mcp_server/server.py.
  function applyProposal(toolCall) {
    if (!toolCall) return;

    if (toolCall.name === 'set_portfolio') {
      const rows = toolCall.arguments?.positions ?? [];
      setPositions(prev => {
        const bySym = Object.fromEntries(prev.map(p => [p.sym, p]));
        const totalValue = prev.reduce((sum, p) => sum + p.shares * p.price, 0);
        return rows.map(r => {
          const sym = r.sym.toUpperCase().trim();
          const existing = bySym[sym];
          const price = existing?.price ?? syntheticPrice(sym);
          return {
            sym,
            name:   r.name || existing?.name || sym,
            shares: Math.round(resolveShares(r, totalValue, price) * 100) / 100,
            price,
            chg:    existing?.chg ?? 0,
            vol:    existing?.vol ?? 0.02,
          };
        });
      });
      return;
    }

    if (toolCall.name === 'change_portfolio') {
      const rows = toolCall.arguments?.changes ?? [];
      setPositions(prev => {
        const totalValue = prev.reduce((sum, p) => sum + p.shares * p.price, 0);
        const next = [...prev];
        for (const r of rows) {
          const sym = r.sym.toUpperCase().trim();
          const idx = next.findIndex(p => p.sym === sym);
          const existing = idx >= 0 ? next[idx] : null;
          const price = existing?.price ?? syntheticPrice(sym);
          const shares = Math.round(resolveShares(r, totalValue, price) * 100) / 100;
          if (idx >= 0) {
            next[idx] = { ...next[idx], shares };
          } else {
            next.push({ sym, name: r.name || sym, shares, price, chg: 0, vol: 0.02 });
          }
        }
        return next;
      });
    }
  }

  return { positions, add, remove, updateShares, applyProposal };
}
