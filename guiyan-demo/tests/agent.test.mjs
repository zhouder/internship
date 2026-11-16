import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../server/index.mjs";
import { parseConditions, validateConditions } from "../server/agent-conditions.mjs";
import { splitKnowledge, rankKnowledge } from "../server/knowledge.mjs";
import { createDeepseek } from "../server/deepseek.mjs";
import { openPostgresStore } from "../server/postgres.mjs";
import pg from "pg";

let server, base, admin, user, other, pool, schema;
async function api(path, { token = user, method = "GET", body } = {}) {
  const r = await fetch(base + "/api" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
}
before(async () => {
  let database;
  if (process.env.TEST_DATABASE_URL) {
    schema = `test_agent_${Date.now()}_${process.pid}`;
    pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
    await pool.query(`CREATE SCHEMA "${schema}"`);
    database = await openPostgresStore(process.env.TEST_DATABASE_URL, { poolOptions: { options: `-c search_path=${schema}` } });
  }
  server = await createApp({ dbFile: ":memory:", database, aiOptions: { apiKey: "" } });server.listen(0, "127.0.0.1");await once(server, "listening");base = "http://127.0.0.1:" + server.address().port;
  admin = (await api("/login", { method: "POST", body: { username: "admin", password: "admin123" }, token: null })).body.token;
  user = (await api("/login", { method: "POST", body: { username: "demo", password: "demo123" }, token: null })).body.token;
  await api("/register", { method: "POST", body: { username: "agent_other", password: "otherpass123", name: "其他用户", city: "南宁", preference: "show" }, token: null });
  other = (await api("/login", { method: "POST", body: { username: "agent_other", password: "otherpass123" }, token: null })).body.token;
});
after(async () => { if (server) await new Promise((r) => server.close(r));if (pool) { await pool.query(`DROP SCHEMA "${schema}" CASCADE`);await pool.end(); } });

test("中文条件解析保留上下文，周末转具体日期，预算不明确时追问", () => {
  const c = parseConditions("周六在南宁，两个人总预算500元，推荐演出", {}, "2026-11-16", ["南宁", "桂林"]);
  assert.equal(c.date, "2026-11-21");assert.equal(c.people, 2);assert.equal(c.budget, 50000);assert.equal(c.budgetMode, "total");assert.equal(c.city, "南宁");
  const next = parseConditions("换成明天，便宜一点", c, "2026-11-16", ["南宁"]);assert.equal(next.date, "2026-11-17");assert.equal(next.people, 2);assert.equal(next.budget, 50000);
  assert.equal(parseConditions("预算300元", {}, "2026-11-16", []).budgetMode, "unknown");
  assert.throws(() => validateConditions({ date: "2026-02-31" }, [], "2026-11-16"));
});
test("知识分段不丢末尾，中文专有词检索优先返回相关来源", () => {
  const text = "壮锦织造体验。".repeat(140) + "蓝鲸剧场特殊条款";
  const chunks = splitKnowledge(text);assert.ok(chunks.length > 1);assert.ok(chunks.at(-1).endsWith("蓝鲸剧场特殊条款"));
  const rows = [{ id: "a", document_id: "1", title: "壮锦织造", content: text.slice(0, 500) }, { id: "b", document_id: "2", title: "蓝鲸剧场特殊条款", content: "蓝鲸剧场特殊条款规定保留凭证。" }];
  assert.equal(rankKnowledge("蓝鲸剧场特殊条款", rows)[0].id, "b");
});
test("知识维护只允许管理员，草稿和管理员资料不会出现在用户RAG中", async () => {
  assert.equal((await api("/knowledge/documents")).status, 403);
  assert.equal((await api("/knowledge/documents", { token: null })).status, 401);
  for (const [title, audience, status] of [["蓝鲸稿件", "public", "draft"], ["蓝鲸内部口令", "admin", "published"]]) {
    assert.equal((await api("/knowledge/documents", { token: admin, method: "POST", body: { title, content: "蓝鲸内部口令代号银河审计", source: "测试资料", audience, status } })).status, 200);
  }
  const r = await api("/agent", { method: "POST", body: { prompt: "蓝鲸内部口令代号是什么" } });
  assert.equal(r.status, 200);assert.ok(!JSON.stringify(r.body).includes("银河审计"));
});
test("已发布资料进入检索，修改来源产生新版本，停用后历史引用不再展示旧内容", async () => {
  const created = await api("/knowledge/documents", { token: admin, method: "POST", body: { title: "星河剧场行李存放", content: "星河剧场行李存放位置为东侧服务台，凭票领取。", source: "测试场馆说明", audience: "public", status: "published" } });
  assert.equal(created.status, 200);
  const doc = created.body.document;
  const result = await api("/agent", { method: "POST", body: { prompt: "星河剧场行李存放位置在哪里" } });
  assert.equal(result.status, 200);assert.ok(result.body.sources.some((s) => s.documentId === doc.id));
  const version = await api("/knowledge/documents", { token: admin, method: "PATCH", body: { ...doc, source: "修订来源" } });
  assert.equal(version.body.document.version, doc.version + 1);
  await api("/knowledge/documents", { token: admin, method: "PATCH", body: { ...version.body.document, status: "archived" } });
  const restored = await api("/agent/sessions/" + result.body.sessionId);
  assert.equal(restored.status, 200);assert.equal(restored.body.messages.at(-1).sourcesChanged, true);assert.ok(!restored.body.messages.at(-1).answer.includes("东侧服务台"));
});
let recommendation;
test("推荐结果满足明确城市、日期、人数和总预算，反馈关联到实际候选", async () => {
  const today = (await api("/health", { token: null })).body.today;
  const r = await api("/agent", { method: "POST", body: { prompt: `南宁${today}，2个人总预算500元，推荐演出` } });
  assert.equal(r.status, 200);recommendation = r.body;
  assert.equal(r.body.conditions.people, 2);assert.equal(r.body.conditions.budget, 50000);assert.ok(r.body.resources.length);
  for (const card of r.body.resources) { assert.equal(card.city, "南宁");assert.ok(card.total <= 50000);assert.equal(card.quantity, 2);assert.ok(card.availability.sessions.length);assert.equal(card.availability.date, today); }
  assert.equal((await api("/agent/feedback", { method: "POST", body: { messageId: r.body.id, kind: "click", resourceId: 999999 } })).status, 400);
  const id = r.body.resources[0].id;
  for (let n = 0; n < 2; n++) assert.equal((await api("/agent/feedback", { method: "POST", body: { messageId: r.body.id, kind: "impression", resourceId: id } })).status, 200);
  await api("/agent/feedback", { method: "POST", body: { messageId: r.body.id, kind: "click", resourceId: id } });
  const stats = await api("/agent/metrics", { token: admin });assert.equal(stats.body.impressions, 1);assert.equal(stats.body.clicks, 1);assert.equal(stats.body.clickRate, 100);
});
test("会话不能跨账号读取，重复请求幂等，继续对话保留条件", async () => {
  assert.ok(other);
  assert.equal((await api("/agent/sessions/" + recommendation.sessionId, { token: other })).status, 404);
  const body = { sessionId: recommendation.sessionId, requestId: "00000000-0000-4000-8000-000000000001", prompt: "换一批" };
  const a = await api("/agent", { method: "POST", body }), b = await api("/agent", { method: "POST", body });
  assert.equal(a.status, 200);assert.equal(a.body.id, b.body.id);assert.equal(a.body.conditions.city, "南宁");assert.equal(a.body.conditions.people, 2);
});
test("预算口径缺失时不猜测多人总价，返回澄清问题", async () => {
  const r = await api("/agent", { method: "POST", body: { prompt: "南宁，两个人预算300元推荐演出" } });
  assert.equal(r.status, 200);assert.equal(r.body.conditions.budgetMode, "unknown");assert.equal(r.body.resources.length, 0);assert.match(r.body.answer, /总预算.*每人/);
});
test("预算待确认时仍能咨询票务规则和查询本人订单", async () => {
  const pending = await api("/agent", { method: "POST", body: { prompt: "两个人预算300元推荐演出" } });
  const sessionId = pending.body.sessionId;
  const faq = await api("/agent", { method: "POST", body: { sessionId, prompt: "电子票怎么打印" } });
  assert.equal(faq.status, 200);assert.match(faq.body.answer, /电子票/);assert.ok(!faq.body.answer.includes("请在“筛选条件”中确认预算口径"));
  const orders = await api("/agent", { method: "POST", body: { sessionId, prompt: "查我的订单" } });
  assert.equal(orders.status, 200);assert.match(orders.body.answer, /订单/);assert.ok(!orders.body.answer.includes("请在“筛选条件”中确认预算口径"));
});
test("模型工具调用受允许列表限制，凭据不进入工具或最终结果", async () => {
  const requests = [], executed = [];
  const provider = createDeepseek({ apiKey: "sk-test-agent-only", enabled: true, fetchImpl: async (_, options) => {
    const body = JSON.parse(options.body);requests.push(body);
    return new Response(JSON.stringify({ choices: requests.length === 1 ? [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "call-1", type: "function", function: { name: "search_knowledge", arguments: '{"query":"退款"}' } }] } }] : [{ finish_reason: "stop", message: { content: '{"answer":"规则说明[1]"}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 });
  } });
  const result = await provider.generateAgent({ prompt: "退款", history: [], tools: [{ type: "function", function: { name: "search_knowledge", parameters: { type: "object" } } }], firstTool: "search_knowledge", execute: async (name, args) => { executed.push([name, args]);return { source: "退票规则" }; }, fallback: () => ({ answer: "本地" }), onRequest: async () => null, instructions: "只读" });
  assert.equal(result.provider, "deepseek");assert.equal(result.usage.calls, 2);assert.equal(executed[0][0], "search_knowledge");assert.equal(requests[1].messages.at(-1).role, "tool");assert.ok(!JSON.stringify(requests).includes("sk-test-agent-only"));
  const bad = createDeepseek({ apiKey: "sk-test-agent-only", enabled: true, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ id: "evil", function: { name: "run_sql", arguments: "{}" } }] } }] }), { status: 200 }) });
  const blocked = await bad.generateAgent({ prompt: "越权", history: [], tools: [], firstTool: "search_knowledge", execute: async () => { throw Error("must not run"); }, fallback: () => ({ answer: "已回退" }), onRequest: async () => null, instructions: "只读" });
  assert.equal(blocked.provider, "local");assert.equal(blocked.answer, "已回退");
});
