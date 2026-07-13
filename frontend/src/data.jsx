/* ============================================================
   data.jsx — portfolio holdings + seeded market-data generator
   ============================================================ */

// deterministic PRNG so charts/values are stable across renders
function hashStr(s){ let h=2166136261; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; }
function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }

// Holdings — symbol, name, shares, current price, day change %, volatility
const STOCKS = [
  { sym:"NVDA",  name:"NVIDIA Corp.",        shares:40,  price:131.26, chg: 2.84, vol:0.030 },
  { sym:"AAPL",  name:"Apple Inc.",          shares:120, price:227.48, chg: 0.62, vol:0.016 },
  { sym:"MSFT",  name:"Microsoft Corp.",     shares:65,  price:451.13, chg:-0.41, vol:0.014 },
  { sym:"AMZN",  name:"Amazon.com Inc.",     shares:48,  price:201.55, chg: 1.27, vol:0.022 },
  { sym:"TSLA",  name:"Tesla Inc.",          shares:55,  price:248.92, chg:-1.88, vol:0.041 },
  { sym:"GOOGL", name:"Alphabet Inc.",       shares:35,  price:177.34, chg: 0.93, vol:0.018 },
  { sym:"META",  name:"Meta Platforms",      shares:22,  price:564.20, chg: 1.54, vol:0.024 },
  { sym:"JPM",   name:"JPMorgan Chase",      shares:80,  price:213.07, chg:-0.22, vol:0.012 },
  { sym:"V",     name:"Visa Inc.",           shares:60,  price:289.41, chg: 0.35, vol:0.011 },
  { sym:"AMD",   name:"Adv. Micro Devices",  shares:90,  price:142.78, chg: 3.12, vol:0.035 },
];

// extra symbols that show up only in search (not held)
const WATCH = [
  { sym:"NFLX", name:"Netflix Inc." }, { sym:"DIS", name:"Walt Disney Co." },
  { sym:"BA", name:"Boeing Co." }, { sym:"KO", name:"Coca-Cola Co." },
  { sym:"PEP", name:"PepsiCo Inc." }, { sym:"INTC", name:"Intel Corp." },
  { sym:"BABA", name:"Alibaba Group" }, { sym:"UBER", name:"Uber Tech." },
  { sym:"COIN", name:"Coinbase Global" }, { sym:"PLTR", name:"Palantir Tech." },
  { sym:"SHOP", name:"Shopify Inc." }, { sym:"CRM", name:"Salesforce Inc." },
];

const TIMEFRAMES = [
  { id:"1D", n:78,  step:"5m"  },
  { id:"1W", n:35,  step:"4h"  },
  { id:"1M", n:22,  step:"1d"  },
  { id:"3M", n:65,  step:"1d"  },
  { id:"1Y", n:252, step:"1d"  },
];

// Generate OHLC candles ending exactly at the stock's current price.
// Walk backwards from `price` so the last close is today's price.
function genCandles(sym, price, vol, n, tf){
  const rnd = mulberry32(hashStr(sym + "|" + tf));
  // build a forward random walk then rescale so final close = price
  const closes = [];
  let p = 1;
  for(let i=0;i<n;i++){
    const drift = (rnd()-0.485) * vol;       // slight upward bias
    p = Math.max(0.2, p * (1 + drift));
    closes.push(p);
  }
  const last = closes[closes.length-1];
  const scale = price / last;
  const candles = [];
  let prevClose = closes[0]*scale*(1-vol*0.5);
  for(let i=0;i<n;i++){
    const close = closes[i]*scale;
    const open = i===0 ? prevClose : candles[i-1].c;
    const spread = price * vol * (0.4 + rnd()*0.9);
    const hi = Math.max(open, close) + spread*rnd();
    const lo = Math.min(open, close) - spread*rnd();
    candles.push({ o:open, h:hi, l:lo, c:close, t:i });
  }
  return candles;
}

// portfolio aggregates
function portfolioStats(positions){
  let value=0, prevValue=0;
  positions.forEach(s=>{
    const v = s.shares*s.price;
    value += v;
    prevValue += v/(1+s.chg/100);
  });
  const dayChg = value-prevValue;
  return { value, dayChg, dayChgPct: (dayChg/prevValue)*100 };
}

const fmtUSD = (n, d=2)=> n.toLocaleString("en-US",{minimumFractionDigits:d, maximumFractionDigits:d});
const fmtBig = (n)=> "$"+n.toLocaleString("en-US",{minimumFractionDigits:2, maximumFractionDigits:2});
const fmtCompact = (n)=> "$"+n.toLocaleString("en-US",{notation:"compact", maximumFractionDigits:1});
const signFmt = (n,d=2)=> (n>=0?"+":"−")+Math.abs(n).toFixed(d);

export {
  STOCKS, WATCH, TIMEFRAMES, genCandles, portfolioStats,
  fmtUSD, fmtBig, fmtCompact, signFmt, hashStr, mulberry32,
};
