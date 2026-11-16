import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, Check, ChevronDown, ChevronRight, History, MapPin, Plus, Send, SlidersHorizontal, Sparkles, ThumbsDown, ThumbsUp, Volume2, VolumeX } from "lucide-react";
import { api, money, shortDate, tokenKey } from "../api";
import { useApp } from "../state";
import { Select } from "../Select";
import { Modal } from "../ui";
import { RichText } from "../RichText";

const avatar = "/images/wenxiaohui.webp";
const examples = ["周六在南宁，两个人总预算500元，推荐演出", "想在桂林体验非遗手作，有什么推荐？", "电子票怎么打印，退款后还能使用吗？"];
const categoryOptions = [["", "不限类型"], ["show", "演出剧目"], ["heritage", "非遗体验"], ["venue", "演出场馆"], ["tourism", "文旅体验"], ["digital", "数字演出"], ["equipment", "设备租赁"], ["artist", "艺人团队"], ["creative", "文创衍生"], ["copyright", "版权IP"], ["service", "配套服务"]];
const statusLabel = { pending: "待确认", confirmed: "待支付", paid: "已支付", completed: "已完成", cancelled: "已取消", refund_requested: "退款审核中", refunded: "已退款", disputed: "申诉处理中" };

export function AgentEntry({ onOpen, mobile = false }) {
  return <section className={`agent-entry ${mobile ? "agent-entry-mobile" : ""}`}>
    <div className="agent-entry-portrait"><img src={avatar} alt="文小惠数字人" loading="lazy" /></div>
    <div><span className="agent-eyebrow"><Sparkles size={13} /> 你的广西文化向导</span><h2>和文小惠聊聊，找到想看的好戏</h2><p>说说日期、人数和预算，我帮你挑选演出与文化体验。</p></div>
    <button className="button primary" onClick={onOpen}>让文小惠推荐 <ArrowRight size={16} /></button>
  </section>;
}

function Conditions({ value, onSubmit, disabled, cities }) {
  const [open, setOpen] = useState(false), [form, setForm] = useState({});
  useEffect(() => setForm({ city: value.city || "", date: value.date || "", people: value.people || "", budget: value.budget != null ? value.budget / 100 : "", budgetMode: value.budgetMode === "person" ? "person" : "total", category: value.category || "" }), [value]);
  const change = (key, v) => setForm((f) => ({ ...f, [key]: v }));
  const items = [value.city, value.date, value.people && `${value.people}人`, value.budget != null && `${value.budgetMode === "person" ? "人均" : value.budgetMode === "unknown" ? "待确认口径" : "总预算"}${value.budget / 100}元`, categoryOptions.find(([id]) => id && id === value.category)?.[1]].filter(Boolean);
  return <div className="agent-conditions">
    <button className="agent-filter-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}><SlidersHorizontal size={15} /><span>筛选条件</span>{items.length ? <span className="agent-condition-summary">{items.join(" · ")}</span> : <span className="agent-condition-summary">也可以在对话中告诉我</span>}<ChevronDown size={15} /></button>
    {open ? <form className="agent-filter-form" onSubmit={(event) => { event.preventDefault();onSubmit("请按这些条件重新推荐", { city: form.city || null, date: form.date || null, people: form.people ? Number(form.people) : null, budget: form.budget !== "" ? Math.round(Number(form.budget) * 100) : null, budgetMode: form.budgetMode, category: form.category || null });setOpen(false); }}>
      <label>城市<Select aria-label="推荐城市" value={form.city || ""} onChange={(e) => change("city", e.target.value)}><option value="">不限城市</option>{cities.map((c) => <option key={c}>{c}</option>)}</Select></label>
      <label>日期<input aria-label="推荐日期" type="date" value={form.date || ""} onChange={(e) => change("date", e.target.value)} /></label>
      <label>人数<input aria-label="推荐人数" type="number" min="1" max="20" value={form.people ?? ""} onChange={(e) => change("people", e.target.value)} placeholder="可先不填" /></label>
      <label>预算（元）<input aria-label="推荐预算" type="number" min="0" max="1000000" step="0.01" value={form.budget ?? ""} onChange={(e) => change("budget", e.target.value)} placeholder="不限预算" /></label>
      <label>预算口径<Select aria-label="预算口径" value={form.budgetMode || "total"} onChange={(e) => change("budgetMode", e.target.value)}><option value="total">所有人的总预算</option><option value="person">每人预算</option></Select></label>
      <label>资源类型<Select aria-label="推荐类型" value={form.category || ""} onChange={(e) => change("category", e.target.value)}>{categoryOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></label>
      <button className="button primary" disabled={disabled}>按条件推荐 <ArrowRight size={15} /></button>
    </form> : null}
  </div>;
}

function Recommendation({ resource, message, onOpen, track }) {
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || message.historical) return;
    const observer = new IntersectionObserver((rows) => {
      if (rows.some((r) => r.isIntersecting)) { track(message.id, "impression", resource.id);observer.disconnect(); }
    }, { threshold: .5 });
    observer.observe(element);return () => observer.disconnect();
  }, [message.id, message.historical, resource.id, track]);
  return <article ref={ref} className="agent-resource">
    <img src={resource.image} alt="" loading="lazy" />
    <div className="agent-resource-main"><span><MapPin size={12} />{resource.city}</span><h3>{resource.name}</h3><p>{resource.reason}</p>
      <div className="agent-resource-price"><strong>{money(resource.price)}</strong><span> / {resource.unit}</span><small>{resource.priceNote} {money(resource.total)}</small></div>
      <small className="agent-availability"><CalendarDays size={12} />{message.historical ? "历史查询记录，预约前请重新核对" : resource.availability ? `${resource.availability.date} · ${resource.availability.sessions.map((s) => `${s.time}${s.available == null ? "可查看" : `余${s.available}`}`).join(" / ")}` : "选择日期后可查询具体场次和余量"}</small>
    </div>
    <button className="agent-resource-open" onClick={() => { track(message.id, "click", resource.id);onOpen(resource.id); }}>查看详情 <ChevronRight size={14} /></button>
  </article>;
}

function Sources({ message }) {
  return message.sources?.length ? <details className="agent-sources"><summary><BookOpen size={14} />知识来源 <span>{message.sources.length}</span><ChevronDown size={13} /></summary>
    <div>{message.sources.map((source) => <details className="agent-source" key={source.id}><summary><span className="agent-citation">{source.label}</span><strong>{source.title}</strong><small>v{source.version}</small></summary><p>{source.excerpt}</p><small>{source.source} · 片段{source.ordinal} · 更新于{shortDate(source.updatedAt)}</small></details>)}</div>
  </details> : null;
}

export function Agent({ onOpen }) {
  const { data, setToast } = useApp();
  const identity = `${tokenKey()}.agent.${data.user.id}`;
  const [sessionId, setSessionId] = useState(null), [sessions, setSessions] = useState([]), [messages, setMessages] = useState([]), [conditions, setConditions] = useState({});
  const [input, setInput] = useState(""), [loading, setLoading] = useState(false), [restoring, setRestoring] = useState(true), [error, setError] = useState(""), [historyOpen, setHistoryOpen] = useState(false), [speakingId, setSpeakingId] = useState(null), [speechReady, setSpeechReady] = useState(false), [feedback, setFeedback] = useState({});
  const chat = useRef(null), live = useRef(true), pending = useRef(false), abort = useRef(null), seen = useRef(new Set());
  const cities = [...new Set(data.resources.map((r) => r.city))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const loadSessions = useCallback(async () => { const r = await api("/agent/sessions");if (live.current) setSessions(r.sessions);return r.sessions; }, []);
  const restore = useCallback(async (id) => {
    const result = await api("/agent/sessions/" + id);
    if (!live.current) return;
    setMessages(result.messages);setConditions(result.session.conditions);setSessionId(id);localStorage.setItem(identity, id);setHistoryOpen(false);setError("");
  }, [identity]);
  useEffect(() => {
    live.current = true;
    setSpeechReady("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
    loadSessions().then(async (rows) => {
      const saved = localStorage.getItem(identity), selected = rows.find((r) => r.id === saved) || rows[0];
      if (selected) await restore(selected.id);
    }).catch((e) => { if (live.current) setError(e.message); }).finally(() => { if (live.current) setRestoring(false); });
    return () => { live.current = false;abort.current?.abort();window.speechSynthesis?.cancel(); };
  }, [identity, loadSessions, restore]);
  useEffect(() => { chat.current?.scrollTo({ top: chat.current.scrollHeight, behavior: "auto" }); }, [messages, loading]);
  const track = useCallback((messageId, kind, resourceId = 0) => {
    const key = `${messageId}:${kind}:${resourceId}`;
    if (["impression", "click"].includes(kind) && seen.current.has(key)) return;
    seen.current.add(key);
    api("/agent/feedback", { method: "POST", body: { messageId, kind, resourceId } }).catch(() => seen.current.delete(key));
  }, []);
  async function send(prompt, selectedConditions) {
    if (!prompt.trim() || pending.current || restoring) return;
    pending.current = true;setLoading(true);setError("");setInput("");window.speechSynthesis?.cancel();setSpeakingId(null);
    setMessages((m) => [...m, { id: "pending-" + Date.now(), role: "user", answer: prompt }]);
    abort.current = new AbortController();
    try {
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, "0")).join("");
      const r = await api("/agent", { method: "POST", body: { prompt, ...(sessionId ? { sessionId } : {}), requestId, ...(selectedConditions ? { conditions: selectedConditions } : {}) }, signal: abort.current.signal, timeoutMs: 60000 });
      if (!live.current) return;
      setSessionId(r.sessionId);localStorage.setItem(identity, r.sessionId);setConditions(r.conditions || {});setMessages((m) => [...m, r]);loadSessions().catch(() => {});
    } catch (e) { if (live.current && !abort.current?.signal.aborted) setError(e.message); }
    finally { pending.current = false;if (live.current) setLoading(false); }
  }
  function newConversation() {
    if (pending.current) return;
    window.speechSynthesis?.cancel();setSpeakingId(null);setSessionId(null);setConditions({});setMessages([]);setError("");localStorage.removeItem(identity);setHistoryOpen(false);
  }
  function speak(message) {
    window.speechSynthesis.cancel();setSpeakingId(null);
    if (speakingId === message.id) return;
    const utterance = new SpeechSynthesisUtterance(message.answer.replace(/\[\d+\]|[*#`]/g, ""));
    utterance.lang = "zh-CN";utterance.rate = 1;
    const voice = window.speechSynthesis.getVoices().find((v) => /^zh[-_]CN/i.test(v.lang)) || window.speechSynthesis.getVoices().find((v) => /^zh/i.test(v.lang));
    if (voice) utterance.voice = voice;
    utterance.onstart = () => live.current && setSpeakingId(message.id);
    utterance.onend = () => live.current && setSpeakingId(null);
    utterance.onerror = (e) => { if (live.current) { setSpeakingId(null);if (!["canceled", "interrupted"].includes(e.error)) setToast("当前设备暂时无法朗读，可以直接阅读文字回答"); } };
    window.speechSynthesis.speak(utterance);
  }
  const openResource = (id) => {
    const resource = data.resources.find((r) => r.id === id);
    if (!resource) return setToast("资源状态可能已更新，请刷新后重新查询");
    onOpen?.(resource);
  };
  return <div className="agent-layout">
    <aside className={`agent-persona ${speakingId ? "is-speaking" : ""}`}>
      <div className="agent-portrait"><div className="agent-portrait-halo" /><img src={avatar} alt="文小惠，桂演数字文化向导" /><span className="agent-persona-state"><i />{speakingId ? "正在朗读" : loading ? "正在为你查询" : "随时为你推荐"}</span></div>
      <div className="agent-persona-copy"><span className="agent-eyebrow">桂演数字文化向导</span><h2>你好，我是文小惠</h2><p>一起发现广西的好戏、非遗与文化体验。你说想法，我来找合适的选择。</p><div className="agent-persona-features"><span><Check size={13} /> 按你的条件挑选</span><span><Check size={13} /> 推荐理由看得懂</span><span><Check size={13} /> 资料出处可查看</span></div></div>
      <p className="agent-demo-note">演示资源与价格供体验使用，预约、支付和权益以业务页面说明为准。</p>
    </aside>
    <section className="agent-conversation" aria-label="文小惠对话">
      <div className="agent-conversation-heading"><div><span className="agent-online" />文小惠<span className="agent-chat-subtitle">文化推荐与咨询</span></div><div><button className="agent-small-button" onClick={() => setHistoryOpen(true)} disabled={loading || restoring} aria-label="查看历史对话"><History size={16} /><span>历史</span></button><button className="agent-small-button" onClick={newConversation} disabled={loading || restoring}><Plus size={16} /><span>新对话</span></button></div></div>
      <Conditions value={conditions} onSubmit={send} disabled={loading || restoring} cities={cities} />
      <div className="agent-messages" ref={chat} role="log" aria-label="对话消息" aria-live="polite" aria-busy={loading || restoring}>
        {restoring ? <p className="agent-state-message">正在读取你的对话…</p> : !messages.length ? <div className="agent-welcome"><span className="agent-welcome-icon"><Sparkles size={25} /></span><h3>今天，想遇见怎样的广西？</h3><p>告诉我城市、日期、人数和预算，或者先问一个你关心的问题。</p><div>{examples.map((prompt) => <button key={prompt} onClick={() => send(prompt)}><span>{prompt}</span><ArrowRight size={15} /></button>)}</div></div> : null}
        {messages.map((message) => <div key={message.id} className={`agent-message ${message.role}`}>
          <div className="agent-message-avatar">{message.role === "user" ? "我" : <img src={avatar} alt="" />}</div>
          <div className="agent-message-body">{message.role === "assistant" ? <div className="agent-message-meta"><strong>文小惠</strong><span>{message.provider === "deepseek" ? "AI生成" : "资料与规则匹配"}</span>{message.historical ? <span>历史记录</span> : null}</div> : null}
            {message.role === "assistant" ? <RichText text={message.answer.replace(/\b(pending|confirmed|paid|completed|cancelled|refund_requested|refunded|disputed)\b/g, (v) => statusLabel[v])} /> : <p>{message.answer}</p>}
            {message.fallbackReason ? <p className="agent-fallback-note">{message.fallbackReason}，本次显示本站资料与规则查询结果。</p> : null}
            {message.resources?.length ? <div className="agent-resource-list">{message.resources.map((r) => <Recommendation key={r.id} resource={r} message={message} onOpen={openResource} track={track} />)}</div> : null}
            <Sources message={message} />
            {message.steps?.length ? <details className="agent-work"><summary><Check size={13} />查询过程 <span>{message.steps.length}步</span></summary><ol>{message.steps.map((s, i) => <li key={`${s.name}-${i}`}><Check size={11} /><span>{s.label}</span><small>{s.summary}</small></li>)}</ol></details> : null}
            {message.role === "assistant" ? <div className="agent-answer-actions">{speechReady ? <button onClick={() => speak(message)} aria-label={speakingId === message.id ? "停止朗读" : "朗读回答"}>{speakingId === message.id ? <VolumeX size={14} /> : <Volume2 size={14} />}{speakingId === message.id ? "停止" : "朗读"}</button> : null}<span />{[["helpful", ThumbsUp, "有帮助"], ["unhelpful", ThumbsDown, "需改进"]].map(([kind, Icon, title]) => <button key={kind} title={title} aria-label={title} aria-pressed={feedback[message.id] === kind} onClick={() => { track(message.id, kind);setFeedback((f) => ({ ...f, [message.id]: kind })); }}><Icon size={14} /></button>)}</div> : null}
          </div>
        </div>)}
        {loading ? <div className="agent-loading" role="status"><span /><span /><span /><p>正在查询资料与资源，整理适合你的选择…</p></div> : null}
        {error ? <p className="agent-error" role="alert">{error}<button onClick={() => { setError("");loadSessions().then((rows) => rows[0] && restore(rows[0].id)).catch((e) => setError(e.message)); }}>读取最新对话</button></p> : null}
      </div>
      <form className="agent-composer" onSubmit={(e) => { e.preventDefault();send(input); }}><label className="sr-only" htmlFor="agent-question">向文小惠提问</label><textarea id="agent-question" aria-label="向文小惠提问" value={input} maxLength={1000} rows={2} placeholder="例如：明天在南宁，2人总预算500元，想看民族歌舞" onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault();send(input); } }} /><button className="button primary" type="submit" disabled={loading || restoring || !input.trim()} aria-label="发送给文小惠"><Send size={18} /></button><p>回答结合本站资料与业务查询，重要信息请在预约前核对。</p></form>
    </section>
    {historyOpen ? <Modal title="历史对话" onClose={() => setHistoryOpen(false)}><div className="agent-history">{sessions.length ? sessions.map((s) => <div key={s.id}><button onClick={() => restore(s.id).catch((e) => setToast(e.message))}><strong>{s.title}</strong><small>{shortDate(s.updated_at)}</small></button><button className="text-button" onClick={async () => { try { await api("/agent/sessions/" + s.id, { method: "DELETE" });if (s.id === sessionId) newConversation();await loadSessions(); } catch (e) { setToast(e.message); } }}>清除</button></div>) : <p className="muted">还没有历史对话。</p>}</div></Modal> : null}
  </div>;
}
