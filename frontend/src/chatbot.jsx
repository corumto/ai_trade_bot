/* ============================================================
   chatbot.jsx — AI assistant wired to window.claude.complete
   ============================================================ */
import React, { useState, useRef } from 'react';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

function renderText(t){
  // light formatting: split paragraphs, bold **x**
  return t.split(/\n{2,}/).map((para,i)=>{
    const parts = para.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((seg,j)=>{
      if(/^\*\*[^*]+\*\*$/.test(seg)) return <b key={j}>{seg.slice(2,-2)}</b>;
      return <React.Fragment key={j}>{seg}</React.Fragment>;
    });
    return <p key={i}>{parts}</p>;
  });
}

const SUGGESTIONS = [
  "Summarize my portfolio",
  "How is {sym} doing?",
  "Biggest mover today?",
  "Am I overexposed to tech?",
];

function describeRow(r){
  return r.weight_pct != null ? `${r.sym} — ${r.weight_pct}% of portfolio` : `${r.sym} — ${r.shares} sh`;
}

function describeProposal(toolCall){
  if(toolCall.name === "set_portfolio"){
    return { title: "Replace entire portfolio with:", rows: (toolCall.arguments?.positions ?? []).map(describeRow) };
  }
  if(toolCall.name === "change_portfolio"){
    return { title: "Change holdings to:", rows: (toolCall.arguments?.changes ?? []).map(describeRow) };
  }
  return { title: toolCall.name, rows: [] };
}

function ProposalCard({ msg, onApply, onDismiss }){
  const desc = describeProposal(msg.toolCall);
  return (
    <div className="msg bot">
      <div className="ava">AI</div>
      <div className="bubble">
        <div style={{fontWeight:700,fontSize:12,marginBottom:6}}>{desc.title}</div>
        <ul style={{margin:"0 0 8px",paddingLeft:18,fontSize:12}}>
          {desc.rows.map((r,j)=><li key={j}>{r}</li>)}
        </ul>
        {msg.status === "pending" && (
          <div style={{display:"flex",gap:8}}>
            <button onClick={onApply}
                    style={{fontSize:12,padding:"4px 10px",borderRadius:6,border:"none",
                            background:"var(--accent)",color:"#fff",cursor:"pointer",fontWeight:600}}>
              Apply
            </button>
            <button onClick={onDismiss}
                    style={{fontSize:12,padding:"4px 10px",borderRadius:6,border:"none",
                            background:"var(--surface-2)",cursor:"pointer"}}>
              Dismiss
            </button>
          </div>
        )}
        {msg.status === "applied"   && <div style={{fontSize:12,color:"var(--up)",fontWeight:700}}>✓ Applied</div>}
        {msg.status === "dismissed" && <div style={{fontSize:12,color:"var(--muted)",fontWeight:600}}>Dismissed</div>}
      </div>
    </div>
  );
}

function Chatbot({ ctxSym, ctxName, onApplyProposal }){
  const [messages, setMessages] = useState([
    { role:"bot", text:"Hi — I'm your portfolio assistant. Ask me about your holdings, a specific ticker, or what's moving today." }
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef(null);
  const taRef  = useRef(null);

  React.useEffect(()=>{
    if(logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  },[messages, busy]);

  async function send(text){
    const q = (text ?? input).trim();
    if(!q || busy) return;
    setInput("");
    if(taRef.current) taRef.current.style.height = "auto";
    const next = [...messages, { role:"user", text:q }];
    setMessages(next);
    setBusy(true);
    try{
      const history = next
        .filter(m => m.role === "user" || m.role === "bot")
        .slice(-8)
        .map(m => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
      const res = await fetch(`${API_URL}/chat`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ ctx_sym: ctxSym, ctx_name: ctxName, history }),
      });
      if(!res.ok) throw new Error(`HTTP ${res.status}`);
      const { reply, tool_call } = await res.json();
      setMessages(m=>{
        const out = [...m, { role:"bot", text: reply || "Sorry, I couldn't generate a response just now." }];
        if(tool_call) out.push({ role:"proposal", toolCall: tool_call, status:"pending" });
        return out;
      });
    }catch(e){
      setMessages(m=>[...m, { role:"bot", text:`⚠️ Could not reach the backend — is uvicorn running? (${e.message})` }]);
    }finally{
      setBusy(false);
    }
  }

  function onKey(e){
    if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }
  }
  function grow(e){
    const el=e.target; el.style.height="auto"; el.style.height=Math.min(96, el.scrollHeight)+"px";
    setInput(el.value);
  }

  return (
    <div className="card chat-card">
      <div className="card-h">
        <span className="bot">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="8" width="18" height="12" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><path d="M8 13v2M16 13v2"/>
          </svg>
        </span>
        <h2>Assistant</h2>
        <span className="spacer"></span>
        <span className="sub">context: {ctxSym}</span>
      </div>

      <div className="chat-log" ref={logRef}>
        {messages.map((m,i)=>{
          if(m.role === "proposal"){
            return (
              <ProposalCard key={i} msg={m}
                onApply={()=>{
                  onApplyProposal?.(m.toolCall);
                  setMessages(prev => prev.map(x => x===m ? {...x, status:"applied"} : x));
                }}
                onDismiss={()=>{
                  setMessages(prev => prev.map(x => x===m ? {...x, status:"dismissed"} : x));
                }}/>
            );
          }
          return (
            <div key={i} className={"msg "+(m.role==="bot"?"bot":"user")}>
              <div className="ava">{m.role==="bot"?"AI":"TC"}</div>
              <div className="bubble">{renderText(m.text)}</div>
            </div>
          );
        })}
        {busy && (
          <div className="msg bot">
            <div className="ava">AI</div>
            <div className="bubble typing"><i></i><i></i><i></i></div>
          </div>
        )}
      </div>

      <div className="chat-suggest">
        {SUGGESTIONS.map((s,i)=>{
          const label = s.replace("{sym}", ctxSym);
          return <button key={i} onClick={()=>send(label)} disabled={busy}>{label}</button>;
        })}
      </div>

      <div className="chat-input">
        <textarea ref={taRef} rows="1" placeholder="Ask about your portfolio…"
                  value={input} onChange={grow} onKeyDown={onKey} disabled={busy}/>
        <button className="chat-send" onClick={()=>send()} disabled={busy || !input.trim()} aria-label="Send">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/>
          </svg>
        </button>
      </div>
    </div>
  );
}

export { Chatbot };
