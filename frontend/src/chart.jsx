/* ============================================================
   chart.jsx — responsive SVG candlestick / line-area chart
   ============================================================ */
import { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';

function useMeasure(){
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 600, h: 360 });
  useLayoutEffect(()=>{
    if(!ref.current) return;
    const el = ref.current;
    const ro = new ResizeObserver(entries=>{
      for(const e of entries){
        const cr = e.contentRect;
        setSize({ w: Math.max(120, cr.width), h: Math.max(120, cr.height) });
      }
    });
    ro.observe(el);
    return ()=> ro.disconnect();
  },[]);
  return [ref, size];
}

function Chart({ candles, type, up, down, accent }){
  const [wrapRef, { w, h }] = useMeasure();
  const [hover, setHover] = useState(null); // index

  const pad = { l: 8, r: 56, t: 12, b: 22 };
  const innerW = Math.max(10, w - pad.l - pad.r);
  const innerH = Math.max(10, h - pad.t - pad.b);

  const { lo, hi } = useMemo(()=>{
    let lo=Infinity, hi=-Infinity;
    candles.forEach(c=>{ lo=Math.min(lo,c.l); hi=Math.max(hi,c.h); });
    const padR = (hi-lo)*0.08 || 1;
    return { lo: lo-padR, hi: hi+padR };
  },[candles]);

  const n = candles.length;
  const x = (i)=> pad.l + (n<=1 ? innerW/2 : (i/(n-1))*innerW);
  const y = (v)=> pad.t + (1-(v-lo)/(hi-lo))*innerH;

  // gridlines (price ticks)
  const ticks = useMemo(()=>{
    const out=[]; const steps=4;
    for(let i=0;i<=steps;i++){ out.push(lo + (hi-lo)*(i/steps)); }
    return out;
  },[lo,hi]);

  // candle geometry
  const slot = innerW / Math.max(1,n);
  const bw = Math.max(1.5, Math.min(11, slot*0.62));

  // line/area path
  const linePath = useMemo(()=>{
    return candles.map((c,i)=> (i?"L":"M")+x(i).toFixed(1)+" "+y(c.c).toFixed(1)).join(" ");
  },[candles,w,h,lo,hi]);
  const areaPath = linePath ? `${linePath} L ${x(n-1).toFixed(1)} ${(pad.t+innerH).toFixed(1)} L ${x(0).toFixed(1)} ${(pad.t+innerH).toFixed(1)} Z` : "";

  const firstClose = candles[0]?.c ?? 0;
  const lastClose = candles[n-1]?.c ?? 0;
  const rising = lastClose >= firstClose;
  const lineColor = rising ? up : down;

  const onMove = useCallback((e)=>{
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX-rect.left) * (w/rect.width);
    let idx = Math.round((px-pad.l)/Math.max(0.001,innerW)*(n-1));
    idx = Math.max(0, Math.min(n-1, idx));
    setHover(idx);
  },[w,innerW,n]);

  const hc = hover!=null ? candles[hover] : null;
  const uid = useMemo(()=> "g"+Math.random().toString(36).slice(2,8), []);

  return (
    <div className="chart-body" ref={wrapRef}
         onMouseMove={onMove} onMouseLeave={()=>setHover(null)}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%"  stopColor={lineColor} stopOpacity="0.20"/>
            <stop offset="100%" stopColor={lineColor} stopOpacity="0"/>
          </linearGradient>
        </defs>

        {/* gridlines + price axis */}
        {ticks.map((tv,i)=>(
          <g key={i}>
            <line x1={pad.l} x2={pad.l+innerW} y1={y(tv)} y2={y(tv)} stroke="#eef1f6" strokeWidth="1"/>
            <text x={pad.l+innerW+8} y={y(tv)+3.5} fontSize="10" fill="#aeb6c2"
                  fontFamily="var(--font-mono)">{tv.toFixed(tv>500?0:1)}</text>
          </g>
        ))}

        {type==="line" ? (
          <g>
            <path d={areaPath} fill={`url(#${uid})`} />
            <path d={linePath} fill="none" stroke={lineColor} strokeWidth="2"
                  strokeLinejoin="round" strokeLinecap="round"/>
          </g>
        ) : (
          <g>
            {candles.map((c,i)=>{
              const cx = x(i); const upc = c.c>=c.o;
              const col = upc ? up : down;
              const yo=y(c.o), yc=y(c.c);
              const top=Math.min(yo,yc), bh=Math.max(1, Math.abs(yc-yo));
              return (
                <g key={i}>
                  <line x1={cx} x2={cx} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth="1"/>
                  <rect x={cx-bw/2} y={top} width={bw} height={bh} fill={col} rx="1"/>
                </g>
              );
            })}
          </g>
        )}

        {/* crosshair */}
        {hc && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t+innerH} stroke="#c4ccd8" strokeWidth="1" strokeDasharray="3 3"/>
            <line x1={pad.l} x2={pad.l+innerW} y1={y(hc.c)} y2={y(hc.c)} stroke="#c4ccd8" strokeWidth="1" strokeDasharray="3 3"/>
            <circle cx={x(hover)} cy={y(hc.c)} r="3.5" fill={accent} stroke="#fff" strokeWidth="1.5"/>
          </g>
        )}
      </svg>

      {hc && (
        <div className="crosshair-tip" style={{
          left: `${(x(hover)/w)*100}%`,
          top: `${(y(hc.c)/h)*100}%`,
        }}>
          <div><span className="k">O</span> <b>{hc.o.toFixed(2)}</b>&nbsp; <span className="k">H</span> <b>{hc.h.toFixed(2)}</b></div>
          <div><span className="k">L</span> <b>{hc.l.toFixed(2)}</b>&nbsp; <span className="k">C</span> <b>{hc.c.toFixed(2)}</b></div>
        </div>
      )}
    </div>
  );
}

// tiny sparkline for the holdings rows
function Sparkline({ candles, up, down, w=58, h=18 }){
  const vals = candles.map(c=>c.c);
  const lo=Math.min(...vals), hi=Math.max(...vals);
  const n=vals.length;
  const x=(i)=> (i/(n-1))*w;
  const y=(v)=> h-2 - ((v-lo)/((hi-lo)||1))*(h-4);
  const d = vals.map((v,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(v).toFixed(1)).join(" ");
  const rising = vals[n-1]>=vals[0];
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <path d={d} fill="none" stroke={rising?up:down} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"/>
    </svg>
  );
}

export { Chart, Sparkline, useMeasure };
