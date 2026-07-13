/* ============================================================
   panels.jsx — Holdings (left) + DB Connections (right-bottom)
   ============================================================ */
import { useMemo, useState, useEffect } from 'react';
import { STOCKS, WATCH, genCandles, portfolioStats, fmtBig, fmtCompact, signFmt } from './data.jsx';
import { Sparkline } from './chart.jsx';

function Holdings({ positions, onAdd, onRemove, selected, onSelect }){
  const stats = useMemo(()=> portfolioStats(positions), [positions]);
  const rows  = useMemo(()=> positions.map(s=>({
    ...s,
    value: s.shares*s.price,
    spark: genCandles(s.sym, s.price, s.vol, 24, "spark"),
  })).sort((a,b)=> b.value-a.value), [positions]);

  const [adding, setAdding] = useState(false);
  const [sym, setSym]       = useState('');
  const [shares, setShares] = useState('');

  const pool = useMemo(()=> [...STOCKS, ...WATCH], []);

  function handleAdd(e){
    e.preventDefault();
    const s = sym.trim().toUpperCase();
    if(!s || !shares) return;
    const known = pool.find(p => p.sym === s);
    onAdd(s, known?.name ?? s, shares);
    setSym(''); setShares(''); setAdding(false);
  }

  return (
    <div className="card holdings">
      <div className="holdings-sum">
        <div className="mono total">{fmtBig(stats.value)}</div>
        <div className="delta">
          <span className={"chip "+(stats.dayChg>=0?"pos":"neg")}
                style={{background: stats.dayChg>=0?"var(--up-weak)":"var(--down-weak)"}}>
            <span className="mono">{signFmt(stats.dayChgPct)}%</span>
          </span>
          <span className={"mono "+(stats.dayChg>=0?"pos":"neg")}>{signFmt(stats.dayChg,2)}</span>
          <span style={{color:"var(--muted)",fontWeight:600}}>today</span>
        </div>
      </div>
      <div className="card-h" style={{borderTop:"1px solid var(--border)"}}>
        <h2>Holdings</h2><span className="spacer"></span>
        <span className="sub">{rows.length} positions</span>
      </div>
      <div className="holdings-list">
        {rows.map(s=>(
          <div key={s.sym}
               className={"stock-row"+(s.sym===selected?" active":"")}
               onClick={()=>onSelect(s.sym)}
               style={{position:"relative"}}>
            <div className="tick">{s.sym.slice(0,2)}</div>
            <div className="meta">
              <div className="sym">{s.sym}</div>
              <div className="name">{s.name}</div>
              <div className="shr mono">{s.shares} sh · {fmtBig(s.price)}</div>
            </div>
            <div className="right">
              <div className="val mono">{fmtCompact(s.value)}</div>
              <div className={"chg mono "+(s.chg>=0?"pos":"neg")}>{signFmt(s.chg)}%</div>
              <Sparkline candles={s.spark} up="var(--up)" down="var(--down)"/>
            </div>
            <button
              onClick={e=>{ e.stopPropagation(); onRemove(s.sym); }}
              style={{position:"absolute",top:6,right:6,appearance:"none",border:"none",
                      background:"transparent",cursor:"pointer",fontSize:12,
                      color:"var(--muted)",lineHeight:1,padding:"2px 4px",borderRadius:4,
                      opacity:0.5}}
              title="Remove position">×</button>
          </div>
        ))}

        {adding ? (
          <form onSubmit={handleAdd}
                style={{display:"flex",gap:6,padding:"8px 10px",borderTop:"1px solid var(--border)"}}>
            <input value={sym} onChange={e=>setSym(e.target.value)}
                   placeholder="Ticker" autoFocus
                   style={{flex:1,minWidth:0,fontSize:12,padding:"4px 7px",
                           border:"1px solid var(--border)",borderRadius:6,
                           background:"var(--surface)",fontFamily:"var(--font-mono)"}}/>
            <input value={shares} onChange={e=>setShares(e.target.value)}
                   placeholder="Shares" type="number" min="1"
                   style={{width:70,fontSize:12,padding:"4px 7px",
                           border:"1px solid var(--border)",borderRadius:6,
                           background:"var(--surface)"}}/>
            <button type="submit"
                    style={{fontSize:12,padding:"4px 10px",borderRadius:6,border:"none",
                            background:"var(--accent)",color:"#fff",cursor:"pointer",fontWeight:600}}>
              Add
            </button>
            <button type="button" onClick={()=>setAdding(false)}
                    style={{fontSize:12,padding:"4px 8px",borderRadius:6,border:"none",
                            background:"var(--surface-2)",cursor:"pointer"}}>
              ✕
            </button>
          </form>
        ) : (
          <button onClick={()=>setAdding(true)}
                  style={{width:"100%",padding:"8px",border:"none",borderTop:"1px solid var(--border)",
                          background:"transparent",cursor:"pointer",fontSize:12,
                          color:"var(--muted)",fontWeight:600}}>
            + Add position
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------- DB connection status ---------------- */
const CONNECTIONS = [
  { id:"chatbot", nm:"Chatbot", meta:"qwen3.5 · inference", base:120, state:"ok" },
  { id:"rt",      nm:"Real-time data", meta:"market feed · websocket", base:38, state:"ok" },
  { id:"db",      nm:"database", meta:"local json · holdings store", base:14, state:"ok" },
];

function Connections({ liveConnected = false }){
  const [lat, setLat] = useState(()=> CONNECTIONS.map(c=>c.base));
  const [tick, setTick] = useState(0);
  useEffect(()=>{
    const t = setInterval(()=>{
      setLat(prev => prev.map((v,i)=>{
        const base = CONNECTIONS[i].base;
        const jitter = (Math.random()-0.5)*base*0.5;
        return Math.max(4, Math.round(base + jitter));
      }));
      setTick(t=>t+1);
    }, 2200);
    return ()=> clearInterval(t);
  },[]);

  const allOk = liveConnected;

  return (
    <div className="card conn-card">
      <div className="card-h">
        <h2>Connections</h2><span className="spacer"></span>
        <span className="sub" style={{display:"inline-flex",alignItems:"center",gap:6}}>
          <span style={{width:6,height:6,borderRadius:"50%",
                        background: allOk ? "var(--up)" : "var(--down)",
                        display:"inline-block"}}></span>
          {allOk ? "all systems live" : "stream offline"}
        </span>
      </div>
      <div className="conn-list">
        {CONNECTIONS.map((c,i)=>{
          const rtOffline = c.id === "rt" && !liveConnected;
          const degraded = !rtOffline && c.id==="chatbot" && lat[i] > c.base*1.35;
          const cls = rtOffline ? "degraded" : degraded ? "degraded" : "ok";
          return (
            <div key={c.id} className={"conn-row "+cls}>
              <div className="led">
                <i className="ring"></i>
                <i className="core"></i>
              </div>
              <div>
                <div className="nm">{c.nm}</div>
                <div className="meta mono">{c.meta}</div>
              </div>
              <div className="stat">
                <div className="s">{rtOffline ? "Offline" : degraded ? "Degraded" : "Connected"}</div>
                <div className="lat mono">{rtOffline ? "—" : `${lat[i]} ms`}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export { Holdings, Connections };

