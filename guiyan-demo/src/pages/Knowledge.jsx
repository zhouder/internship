import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, CheckCircle2, FileText, Plus, RotateCw, Search, ShieldCheck } from "lucide-react";
import { api, shortDate } from "../api";
import { useApp } from "../state";
import { Modal, FormField } from "../ui";
import { Select } from "../Select";

const statusNames = { draft: "草稿", published: "已发布", archived: "已停用" };
const originNames = { resource: "资源同步", platform: "平台规则", manual: "人工维护" };

export function Knowledge() {
  const { setToast } = useApp();
  const [documents, setDocuments] = useState([]), [jobs, setJobs] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(""), [query, setQuery] = useState(""), [status, setStatus] = useState(""), [origin, setOrigin] = useState(""), [edit, setEdit] = useState(null), [saving, setSaving] = useState(false);
  const [question, setQuestion] = useState(""), [results, setResults] = useState(null), [searching, setSearching] = useState(false), [engine, setEngine] = useState("");
  const [page, setPage] = useState(1);
  const alive = useRef(true), searchRequest = useRef(0);
  const load = useCallback(async () => {
    const r = await api("/knowledge/documents");
    if (alive.current) { setDocuments(r.documents);setJobs(r.jobs);setEngine(r.engine);setError("");setLoading(false); }
  }, []);
  useEffect(() => { alive.current = true;load().catch((e) => { if (alive.current) { setError(e.message);setLoading(false); } });return () => { alive.current = false;searchRequest.current++; }; }, [load]);
  const readonly = edit && edit.origin && edit.origin !== "manual";
  async function save(e) {
    e.preventDefault();if (saving) return;setSaving(true);
    try { await api("/knowledge/documents", { method: edit.id ? "PATCH" : "POST", body: edit });setEdit(null);await load();setToast(edit.status === "published" ? "资料已发布，当前版本已建立检索索引" : edit.status === "archived" ? "资料已停用，将退出当前检索结果" : "草稿已保存，发布后才能用于回答");setResults(null); }
    catch (e) { setToast(e.message); }finally { setSaving(false); }
  }
  async function search(e) {
    e.preventDefault();if (!question.trim()) return;setSearching(true);const current = ++searchRequest.current;
    try { const r = await api("/knowledge/search?q=" + encodeURIComponent(question.trim()));if (alive.current && current === searchRequest.current) setResults(r.sources); }
    catch (e) { if (alive.current && current === searchRequest.current) setToast(e.message); }
    finally { if (alive.current && current === searchRequest.current) setSearching(false); }
  }
  const filtered = documents.filter((d) => (!status || d.status === status) && (!origin || d.origin === origin) && (!query || `${d.title} ${d.source}`.toLowerCase().includes(query.toLowerCase())));
  useEffect(() => setPage(1), [query, status, origin]);
  const pages = Math.max(1, Math.ceil(filtered.length / 8)), currentPage = Math.min(page, pages), visible = filtered.slice((currentPage - 1) * 8, currentPage * 8);
  return <div className="knowledge-page">
    <div className="knowledge-heading"><div><h2>知识资料</h2><p>审核发布资料，让文小惠的介绍与规则回答有据可查。</p></div><button className="button primary" onClick={() => setEdit({ title: "", content: "", source: "", audience: "public", status: "draft", origin: "manual" })}><Plus size={17} />新增资料</button></div>
    <div className="agent-stat-grid">{[[BookOpen, "知识资料", documents.length], [CheckCircle2, "已发布", documents.filter((d) => d.status === "published").length], [FileText, "待发布草稿", documents.filter((d) => d.status === "draft").length], [ShieldCheck, "管理员资料", documents.filter((d) => d.audience === "admin").length]].map(([Icon, label, n]) => <div key={label}><Icon size={19} /><span>{label}</span><strong>{n}<small>份</small></strong></div>)}</div>
    {error ? <p className="agent-error" role="alert">{error}<button onClick={() => load().catch((e) => setError(e.message))}>重试</button></p> : null}
    <section className="knowledge-table-panel"><div className="knowledge-filters"><label className="knowledge-search"><Search size={16} /><input aria-label="搜索知识资料" placeholder="搜索资料名称或来源" value={query} onChange={(e) => setQuery(e.target.value)} /></label><Select aria-label="知识状态" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">全部状态</option>{Object.entries(statusNames).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select><Select aria-label="资料来源类型" value={origin} onChange={(e) => setOrigin(e.target.value)}><option value="">全部来源</option>{Object.entries(originNames).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select><button className="icon-button" aria-label="刷新知识库" onClick={() => load().catch((e) => setToast(e.message))}><RotateCw size={17} /></button></div>
      <div className="table-scroll"><table className="knowledge-table"><thead><tr><th>资料名称与来源</th><th>类型</th><th>可见范围</th><th>状态</th><th>版本 / 片段</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{visible.map((d) => <tr key={d.id}><td><strong>{d.title}</strong><small>{d.source}</small></td><td>{originNames[d.origin]}</td><td>{d.audience === "admin" ? "仅管理员" : "公开"}</td><td><span className={`knowledge-status ${d.status}`}>{statusNames[d.status]}</span></td><td>v{d.version}<small>{d.chunk_count}个片段</small></td><td>{shortDate(d.updated_at)}</td><td><button className="text-button" onClick={() => setEdit({ ...d })}>{d.origin === "manual" ? "编辑" : "查看"}</button></td></tr>)}</tbody></table>{!filtered.length ? <p className="agent-empty">{loading ? "正在加载资料…" : "没有符合条件的资料"}</p> : null}</div>
      <div className="knowledge-pagination"><span>共{filtered.length}份资料 · 第{currentPage}/{pages}页</span><button className="button secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>上一页</button><button className="button secondary" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>下一页</button></div><p className="knowledge-table-note">资源资料随本站资源同步；平台规则与业务流程保持一致。人工新增资料可先保存草稿，确认内容及可见范围后再发布。</p>
    </section>
    <div className="knowledge-lower"><section className="knowledge-test"><h3><Search size={18} />检索测试</h3><p>输入实际问题，检查能否找到正确出处。管理员测试包含仅管理员可见的已发布资料。</p><form onSubmit={search}><input aria-label="知识检索测试问题" maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="例如：电子票怎么打印，退款后还能用吗？" /><button className="button primary" disabled={searching || !question.trim()}>{searching ? "检索中…" : "检索"}</button></form><small className="muted">当前检索方式：{engine || "正在读取"}</small>
      {results ? <div className="knowledge-test-results">{results.length ? <p>找到{results.length}个相关片段</p> : <p>未找到足够相关的已发布资料，请补充内容或调整问题。</p>}{results.map((s) => <article key={s.id}><header><strong>[{s.label}] {s.title}</strong><span>v{s.version} · 片段{s.ordinal}</span></header><p>{s.excerpt}</p><small>{s.source}</small></article>)}</div> : null}
    </section><section className="knowledge-jobs"><h3>最近索引记录</h3><p>资料发布或更新后保留版本与片段记录。</p>{jobs.slice(0, 5).map((job) => <div key={job.id}><CheckCircle2 size={16} /><span><strong>{job.title}</strong><small>v{job.version} · {job.chunk_count}个片段 · {shortDate(job.created_at)}</small></span><em>就绪</em></div>)}</section></div>
    {edit ? <Modal title={readonly ? "知识资料详情" : edit.id ? "编辑知识资料" : "新增知识资料"} onClose={() => !saving && setEdit(null)}><form className="knowledge-editor" onSubmit={save}>
      {readonly ? <p className="note">此资料由{originNames[edit.origin]}维护。资源介绍请在演艺资源中修改，平台规则随业务流程维护。</p> : null}
      <FormField label="资料标题"><input required maxLength={100} value={edit.title} disabled={readonly} onChange={(e) => setEdit((d) => ({ ...d, title: e.target.value }))} /></FormField>
      <FormField label="来源说明"><input required maxLength={300} value={edit.source} disabled={readonly} placeholder="例如：场馆提供的观演须知，2026年11月版" onChange={(e) => setEdit((d) => ({ ...d, source: e.target.value }))} /></FormField>
      <div className="knowledge-editor-settings"><FormField label="可见范围"><Select value={edit.audience} disabled={readonly} onChange={(e) => setEdit((d) => ({ ...d, audience: e.target.value }))}><option value="public">公开资料</option><option value="admin">仅管理员可见</option></Select></FormField><FormField label="发布状态"><Select value={edit.status} disabled={readonly} onChange={(e) => setEdit((d) => ({ ...d, status: e.target.value }))}>{Object.entries(statusNames).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</Select></FormField></div>
      <FormField label="资料正文"><textarea required rows={12} maxLength={16000} value={edit.content} disabled={readonly} placeholder="录入准确的剧目介绍、场馆说明或服务规则。请保留适用范围，不录入密码、密钥及不必要的个人信息。" onChange={(e) => setEdit((d) => ({ ...d, content: e.target.value }))} /></FormField>
      <div className="knowledge-editor-actions"><button type="button" className="button secondary" onClick={() => setEdit(null)} disabled={saving}>{readonly ? "关闭" : "取消"}</button>{!readonly ? <button className="button primary" disabled={saving}>{saving ? "保存中…" : edit.status === "published" ? "保存并发布" : edit.status === "archived" ? "保存并停用" : "保存草稿"}</button> : null}</div>
    </form></Modal> : null}
  </div>;
}

export function AgentMetrics() {
  const [data, setData] = useState(null), [error, setError] = useState("");
  const alive = useRef(true);
  const load = useCallback(async () => { const r = await api("/agent/metrics");if (alive.current) { setData(r);setError(""); } }, []);
  useEffect(() => { alive.current = true;load().catch((e) => alive.current && setError(e.message));return () => { alive.current = false; }; }, [load]);
  if (error) return <p className="agent-error" role="alert">{error}<button onClick={() => load().catch((e) => setError(e.message))}>重试</button></p>;
  if (!data) return <p className="agent-state-message">正在读取智能体运行记录…</p>;
  const coverage = data.requests ? Math.round(data.grounded / data.requests * 1000) / 10 : null;
  return <div className="agent-metrics"><div className="knowledge-heading"><div><h2>推荐与问答评估</h2><p>用实际对话、资料检索与用户反馈观察文小惠的表现。</p></div><button className="button secondary" onClick={() => load().catch((e) => setError(e.message))}><RotateCw size={16} />刷新记录</button></div>
    <div className="agent-stat-grid">{[["已完成问答", data.requests, "次"], ["带知识来源的回答", coverage == null ? "—" : coverage, "%"], ["推荐卡点击率", data.clickRate == null ? "—" : data.clickRate, "%"], ["平均处理时间", data.averageMs == null ? "—" : (data.averageMs / 1000).toFixed(1), "秒"]].map(([label, value, unit]) => <div key={label}><span>{label}</span><strong>{value}<small>{unit}</small></strong></div>)}</div>
    <div className="agent-metric-details"><section><h3>生成与反馈</h3><dl>{[["DeepSeek生成", data.deepseek + "次"], ["调用异常或限额回退", data.fallback + "次"], ["有效资源曝光", data.impressions + "次"], ["有曝光记录的点击", data.clicks + "次"], ["有帮助 / 需改进", `${data.helpful} / ${data.unhelpful}`], ["模型调用与Token", `${data.modelCalls}次 / ${data.tokens} Token`]].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></section><section><h3>如何阅读这些数据</h3><p>点击率按每条回答中的资源去重，只计入有曝光记录的点击。历史对话重新打开不重复计算曝光。</p><p>知识来源覆盖率表示回答带有检索出处的比例，不等于回答准确率。资料是否支持结论仍需抽查。</p><p>当前记录仅覆盖文小惠的实际使用，不能据此承诺成交提升或替代全站业务统计。</p></section></div>
    <section className="knowledge-table-panel"><h3 className="agent-table-heading">最近问答记录</h3><div className="table-scroll"><table className="knowledge-table"><thead><tr><th>问题</th><th>回复方式</th><th>知识片段</th><th>推荐资源</th><th>耗时</th><th>时间</th></tr></thead><tbody>{data.recent.map((r, i) => <tr key={`${r.createdAt}-${i}`}><td>{r.question}</td><td>{r.provider === "deepseek" ? "DeepSeek" : "资料与规则"}</td><td>{r.sourceCount}</td><td>{r.recommendationCount}</td><td>{(r.elapsedMs / 1000).toFixed(1)}秒</td><td>{shortDate(r.createdAt)}</td></tr>)}</tbody></table>{!data.recent.length ? <p className="agent-empty">还没有问答记录。先向文小惠提问，再回来查看真实数据。</p> : null}</div></section>
  </div>;
}
