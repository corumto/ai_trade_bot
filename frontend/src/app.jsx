/* ============================================================
   app.jsx — composition, search, toolbar, chart header, tweaks
   ============================================================ */
import { useState, useMemo, useRef, useEffect } from 'react';
import { STOCKS, WATCH, TIMEFRAMES, genCandles, portfolioStats, fmtBig, signFmt, hashStr, mulberry32 } from './data.jsx';
import { Chart } from './chart.jsx';
import { Holdings, Connections } from './panels.jsx';
import { Chatbot } from './chatbot.jsx';
import { useTweaks, TweaksPanel, TweakSection, TweakColor, TweakRadio } from './tweaks-panel.jsx';
import { useLivePrice } from './hooks/useLivePrice.js';
import { usePositions } from './hooks/usePositions.js';

const TWEAK_DEFAULTS = {
  "accent": "#2A6FDB",
  "density": "comfortable"
};

const ACCENTS = ["#2A6FDB", "#1F8A5B", "#D97757", "#7C5CFF", "#0E7C86"];

const COL_MIN = 220, COL_MAX = 520;
const COLS_KEY = "meridian:cols";

// drag-to-resize for the left/right dashboard columns; widths persist across reloads
function useResizableCols(){
  const [cols, setCols] = useState(()=>{
    try{
      const saved = JSON.parse(localStorage.getItem(COLS_KEY) || "null");
      if(saved && typeof saved.left === "number" && typeof saved.right === "number") return saved;
    }catch{}
    return null; // null = use the CSS defaults for the current density
  });

  function startDrag(side){
    return function(e){
      e.preventDefault();
      const handle = e.currentTarget;
      const grid = handle.parentElement;
      const leftEl = grid.children[0], rightEl = grid.children[4];
      const startLeft = leftEl.getBoundingClientRect().width;
      const startRight = rightEl.getBoundingClientRect().width;
      const startX = e.clientX;

      handle.classList.add("dragging");
      document.body.style.userSelect = "none";

      function move(ev){
        const dx = ev.clientX - startX;
        const next = { left: Math.round(startLeft), right: Math.round(startRight) };
        if(side === "left")  next.left  = Math.min(COL_MAX, Math.max(COL_MIN, Math.round(startLeft + dx)));
        else                 next.right = Math.min(COL_MAX, Math.max(COL_MIN, Math.round(startRight - dx)));
        setCols(next);
      }
      function up(){
        handle.classList.remove("dragging");
        document.body.style.userSelect = "";
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setCols(c => { localStorage.setItem(COLS_KEY, JSON.stringify(c)); return c; });
      }
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };
  }

  function reset(){
    localStorage.removeItem(COLS_KEY);
    setCols(null);
  }

  return { cols, startDrag, reset };
}

function SearchBar({ onPick }){
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(0);
  const boxRef = useRef(null);

  const pool = useMemo(()=>{
    const held = STOCKS.map(s=>({sym:s.sym, name:s.name, held:true}));
    const watch = WATCH.map(s=>({sym:s.sym, name:s.name, held:false}));
    return [...held, ...watch];
  },[]);
  const results = useMemo(()=>{
    if(!q.trim()) return [];
    const t=q.toUpperCase();
    return pool.filter(s=> s.sym.includes(t) || s.name.toUpperCase().includes(t)).slice(0,7);
  },[q,pool]);

  useEffect(()=>{
    function h(e){ if(boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", h); return ()=>document.removeEventListener("mousedown", h);
  },[]);
  useEffect(()=>{
    function k(e){ if((e.metaKey||e.ctrlKey) && e.key==="k"){ e.preventDefault(); boxRef.current?.querySelector("input")?.focus(); setOpen(true);} }
    window.addEventListener("keydown", k); return ()=>window.removeEventListener("keydown", k);
  },[]);

  function pick(s){ onPick(s.sym, s.held); setQ(""); setOpen(false); }
  function onKey(e){
    if(!results.length) return;
    if(e.key==="ArrowDown"){ e.preventDefault(); setCur(c=>Math.min(results.length-1,c+1)); }
    else if(e.key==="ArrowUp"){ e.preventDefault(); setCur(c=>Math.max(0,c-1)); }
    else if(e.key==="Enter"){ e.preventDefault(); pick(results[cur]); }
    else if(e.key==="Escape"){ setOpen(false); }
  }

  return (
    <div className="searchbar" ref={boxRef}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>
      </svg>
      <input value={q} placeholder="Search stocks, ETFs, symbols…"
             onChange={e=>{setQ(e.target.value); setOpen(true); setCur(0);}}
             onFocus={()=>setOpen(true)} onKeyDown={onKey}/>
      <span className="kbd mono">⌘K</span>
      {open && results.length>0 && (
        <div className="search-results">
          {results.map((s,i)=>(
            <div key={s.sym} className={"res"+(i===cur?" cur":"")}
                 onMouseEnter={()=>setCur(i)} onMouseDown={(e)=>{e.preventDefault(); pick(s);}}>
              <span className="sym mono">{s.sym}</span>
              <span className="name">{s.name}</span>
              {s.held
                ? <span className="mono" style={{fontSize:11,color:"var(--up)",fontWeight:700}}>HELD</span>
                : <span className="mono" style={{fontSize:11,color:"var(--faint)",fontWeight:700}}>WATCH</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const TOOLBAR_BTNS = [
  { label:"Portfolio", primary:true },
  { label:"Graph", primary:true },
];
const TOOLBAR_PH = ["Watchlist","Orders","Screener","Alerts","Research"];

function Toolbar({ view, setView }){
  return (
    <div className="toolbar">
      {TOOLBAR_BTNS.map(b=>(
        <button key={b.label}
                className={"tbtn"+(view===b.label?" active":"")}
                onClick={()=>setView(b.label)}>
          {b.label}
        </button>
      ))}
      <span className="div"></span>
      {TOOLBAR_PH.map(l=>(
        <button key={l} className="tbtn ph" title="Placeholder">{l}</button>
      ))}
    </div>
  );
}

function App(){
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const { cols, startDrag, reset: resetCols } = useResizableCols();
  const { positions, add, remove, applyProposal } = usePositions();
  const [selected, setSelected] = useState("AAPL");
  const [tf, setTf] = useState("1M");
  const [ctype, setCtype] = useState("candlestick");
  const [view, setView] = useState("Graph");

  const stock = useMemo(()=> positions.find(s=>s.sym===selected) || WATCH.find(s=>s.sym===selected) || positions[0], [selected, positions]);
  const meta = useMemo(()=>{
    // derive price/vol/chg for watch-only symbols deterministically
    if(stock.price) return stock;
    const r = mulberry32(hashStr(stock.sym));
    const price = 40 + r()*400, chg = (r()-0.5)*5, vol = 0.012 + r()*0.03;
    return { ...stock, price, chg, vol, shares:0 };
  },[stock]);

  const tfObj = TIMEFRAMES.find(x=>x.id===tf) || TIMEFRAMES[2];
  const genned = useMemo(()=> genCandles(meta.sym, meta.price, meta.vol, tfObj.n, tf), [meta, tf]);

  const { connected, latest, candles: liveCandles, tickCount } = useLivePrice(selected);
  const isLive = tf === "Live" && connected && liveCandles.length >= 1;
  const candles = isLive ? liveCandles : genned;
  const displayPrice = isLive && latest ? latest.price : meta.price;

  const first = candles[0]?.c ?? displayPrice;
  const last = candles[candles.length-1]?.c ?? displayPrice;
  const periodChg = last-first;
  const periodPct = (periodChg/first)*100;

  function pickSearch(sym){ setSelected(sym); }

  return (
    <div className="app" data-density={t.density}
         style={{ "--accent": t.accent,
                  "--accent-weak": `color-mix(in srgb, ${t.accent} 12%, white)`,
                  "--accent-ring": `color-mix(in srgb, ${t.accent} 30%, white)`,
                  ...(cols ? { "--col-left": `${cols.left}px`, "--col-right": `${cols.right}px` } : {}) }}>

      {/* top bar */}
      <div className="topbar">
        <div className="brand"><span className="mark">◆</span> Toland Corum's Agentic Dashboard</div>
        <span className="spacer"></span>
        <div className="portfolio-pill">
          <span className="lbl">Net worth</span>
          <span className="val mono">{fmtBig(portfolioStats(positions).value)}</span>
          <span className={"mono "+(portfolioStats(positions).dayChg>=0?"pos":"neg")} style={{fontWeight:700,fontSize:13}}>
            {signFmt(portfolioStats(positions).dayChgPct)}%
          </span>
        </div>
        <div className="av">TC</div>
      </div>

      {/* 3-column grid */}
      <div className="grid">
        {/* LEFT */}
        <div className="col">
          <Holdings positions={positions} onAdd={add} onRemove={remove} selected={selected} onSelect={setSelected}/>
        </div>

        <div className="resize-handle" onPointerDown={startDrag("left")} onDoubleClick={resetCols}
             title="Drag to resize · double-click to reset"/>

        {/* CENTER */}
        <div className="col center">
          <SearchBar onPick={pickSearch}/>
          <Toolbar view={view} setView={setView}/>

          <div className="card chart-card">
            <div className="chart-head">
              <div>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <div className="mono px">{fmtBig(displayPrice)}</div>
                  {tf === "Live" && (
                    <span style={{display:"inline-flex",alignItems:"center",gap:5,
                                  fontSize:11,fontWeight:700,
                                  color: isLive ? "var(--up)" : "var(--muted)",
                                  background: isLive ? "var(--up-weak)" : "var(--surface-2)",
                                  borderRadius:6,padding:"2px 7px"}}>
                      <span style={{width:6,height:6,borderRadius:"50%",
                                    background: isLive ? "var(--up)" : "var(--muted)",
                                    display:"inline-block",
                                    animation: isLive ? "pulse 1.2s infinite" : "none"}}/>
                      {isLive ? `LIVE · ${tickCount}` : "connecting…"}
                    </span>
                  )}
                </div>
                <div className="nm">{meta.sym} · {meta.name}</div>
                <div className={"chg "+(periodChg>=0?"pos":"neg")}>
                  <span className="chip mono" style={{background: periodChg>=0?"var(--up-weak)":"var(--down-weak)"}}>
                    {signFmt(periodChg,2)} ({signFmt(periodPct)}%)
                  </span>
                  <span style={{color:"var(--muted)",fontWeight:600}}>{isLive ? "live session" : `past ${tf}`}</span>
                </div>
              </div>
              <span style={{flex:1}}></span>
              <div style={{display:"flex",flexDirection:"column",gap:10,alignItems:"flex-end"}}>
                <div className="seg">
                  <button className={ctype==="candlestick"?"on":""} onClick={()=>setCtype("candlestick")}>Candles</button>
                  <button className={ctype==="line"?"on":""} onClick={()=>setCtype("line")}>Line</button>
                </div>
                <div className="seg chart-tf">
                  {TIMEFRAMES.map(x=>(
                    <button key={x.id} className={tf===x.id?"on":""} onClick={()=>setTf(x.id)}>{x.id}</button>
                  ))}
                  <button
                    className={tf==="Live"?"on":""}
                    onClick={()=>setTf("Live")}
                    style={!connected ? {opacity:0.4} : {}}
                    title={connected ? "Live stream" : "Stream not connected"}
                  >Live</button>
                </div>
              </div>
            </div>
            <Chart candles={candles} type={ctype==="line"?"line":"candle"}
                   up="var(--up)" down="var(--down)" accent={t.accent}/>
          </div>
        </div>

        <div className="resize-handle" onPointerDown={startDrag("right")} onDoubleClick={resetCols}
             title="Drag to resize · double-click to reset"/>

        {/* RIGHT */}
        <div className="col">
          <Chatbot ctxSym={meta.sym} ctxName={meta.name} positions={positions} onApplyProposal={applyProposal}/>
          <Connections liveConnected={connected}/>
        </div>
      </div>

      {/* Tweaks */}
      <TweaksPanel>
        <TweakSection label="Appearance"/>
        <TweakColor label="Accent" value={t.accent} options={ACCENTS}
                    onChange={v=>setTweak("accent", v)}/>
        <TweakRadio label="Density" value={t.density} options={["compact","comfortable"]}
                    onChange={v=>setTweak("density", v)}/>
      </TweaksPanel>
    </div>
  );
}

export default App;
