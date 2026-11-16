import { createHash, randomUUID } from "node:crypto";

const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
const stop = new Set("的 了 是 在 和 与 或 有 我 你 他 她 请 帮 帮我 一下 可以 什么 怎么 一个 一些 这个 那个 想 要 需要 推荐 给 介绍 资源 查看 还有 适合".split(" "));
const categoryNames = { show: "演出剧目", venue: "演出场馆", artist: "艺人团队", equipment: "设备租赁", copyright: "版权IP", heritage: "非遗体验", creative: "文创衍生", digital: "数字演出", tourism: "文旅套餐", service: "配套服务" };
const now = () => new Date().toISOString();
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const safeJson = (value, fallback) => { try { return JSON.parse(value); } catch { return fallback; } };
const digest = (s) => createHash("sha256").update(s).digest("hex");

export function tokenize(value) {
  const text = String(value || "").normalize("NFKC").toLowerCase().slice(0, 20000);
  const tokens = [...segmenter.segment(text)].filter((s) => s.isWordLike).map((s) => s.segment).filter((s) => !stop.has(s));
  // Character bigrams supplement Chinese names that the word segmenter does not know.
  for (const block of text.match(/[\p{Script=Han}]{2,}/gu) || [])
    for (let i = 0; i < block.length - 1; i++) {
      const term = block.slice(i, i + 2);
      if (!stop.has(term)) tokens.push(term);
    }
  return tokens;
}

export function splitKnowledge(text, size = 600, overlap = 80) {
  const value = text.replace(/\r\n/g, "\n").trim(), chunks = [];
  for (let start = 0; start < value.length;) {
    let end = Math.min(start + size, value.length);
    if (end < value.length) {
      const boundary = Math.max(value.lastIndexOf("\n", end), value.lastIndexOf("。", end));
      if (boundary > start + size * .55) end = boundary + 1;
    }
    chunks.push(value.slice(start, end).trim());
    if (end === value.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks.filter(Boolean);
}

export function rankKnowledge(query, rows, limit = 5) {
  const expanded = query.replace(/孩子|小朋友/g, "$& 亲子 儿童").replace(/退钱|退订/g, "$& 退款").replace(/票还能用/g, "$& 核销 有效期");
  const terms = [...new Set(tokenize(expanded))].slice(0, 100);
  if (!terms.length || !rows.length) return [];
  const indexed = rows.map((row) => {
    const tokens = tokenize(row.content), counts = new Map();
    for (const term of tokens) counts.set(term, (counts.get(term) || 0) + 1);
    return { row, counts, length: Math.max(1, tokens.length), title: new Set(tokenize(row.title)) };
  });
  const average = indexed.reduce((n, d) => n + d.length, 0) / indexed.length;
  const frequency = new Map(terms.map((term) => [term, indexed.filter((d) => d.counts.has(term)).length]));
  const ranked = indexed.map((d) => {
    let score = 0;
    for (const term of terms) {
      const tf = d.counts.get(term) || 0, df = frequency.get(term);
      if (!tf) continue;
      const idf = Math.log(1 + (rows.length - df + .5) / (df + .5));
      score += idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * d.length / average));
      if (d.title.has(term)) score += idf * .8;
    }
    return { ...d.row, score: Math.round(score * 1000) / 1000 };
  }).filter((r) => r.score > .15).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const seen = new Map();
  return ranked.filter((r) => {
    const count = seen.get(r.document_id) || 0;
    seen.set(r.document_id, count + 1);
    return count < 2;
  }).slice(0, limit);
}

const rules = [
  ["购票预约与演出推荐", "选择资源后，需要在详情页核对日期、场次、人数、座位和合计金额，再提交预约。演出示例提供14:00和19:30场次，也支持全天；实际可选项以资源详情与业务查询为准。价格默认是页面显示的每份或每人单价，多人总价需按数量计算。亲子、剧种、城市、预算等条件用于筛选，不代表所有演出都有儿童优惠。本站资源和价格为毕业实习模拟数据。"],
  ["取消退款与改签说明", "待确认和待支付订单可以按页面状态取消。已支付订单可以申请退款，由管理员审核；审核通过后按模拟账本退回，已完成订单不支持在线退款。退款审核期间暂停票据核销。改签需联系资源方确认档期，再按业务页面办理取消与重订。系统没有统一的24小时无条件退票承诺，不能以助手回复替代审核决定。"],
  ["电子票打印与核销", "演出订单完成模拟支付后可以查看电子票及二维码。浏览器支持单张或批量打印、保存PDF。打印请求有日志，但是否实际出纸由浏览器和打印设备决定。每张有效票只能核销一次，已核销、作废、过期或售后暂停的票不能重复使用。库存、票据状态和日期以业务接口实时查询结果为准。离线暂存的票码需要联网校验后才能确认核销。"],
  ["场馆设备档期与预约", "场馆和设备按起止时间预约，系统检查重叠时间段。相邻时段可以预约，重叠时段会被拒绝。演出按日期和场次分别计算余量，场馆租赁和关联演出目前分别排期。助手可以帮助查找资源，最终时段、数量、价格和可预约状态仍需到详情页确认。"],
  ["模拟支付会员与优惠权益", "本系统是毕业实习演示，支付、钱包储值、优惠券和授权权益不涉及真实资金或真实商家承诺。支持模拟普通支付、余额支付和符合门槛的演示券。用户可以维护兴趣偏好、收藏资源和查看本人订单。微信支付、银行、外部售票平台和硬件渠道的真实业务接入以正式授权与后续联调为准。"],
  ["文小惠推荐与知识来源", "文小惠结合本轮城市、日期、人数、预算、兴趣与本站公开资源，帮助寻找演出和文化体验。推荐理由说明匹配条件，场次余量在查询时读取。知识来源来自已发布的资源说明和平台服务规则，可以展开查看标题、片段和版本。没有符合条件的资源时，可调整日期、预算或分类。修改个人兴趣及对推荐反馈，可以帮助后续改进。助手不会代用户付款、退款或修改他人订单。"],
];

export function createKnowledgeStore({ all, get, run }) {
  async function writeDocument(input, existing) {
    const id = existing?.id || randomUUID(), version = (existing?.version || 0) + 1, timestamp = now();
    const fingerprint = digest([input.title, input.content, input.source, input.audience, input.status].join("\n"));
    if (existing && existing.fingerprint === fingerprint) return existing;
    if (existing) await run("UPDATE knowledge_documents SET title=?,content=?,source=?,audience=?,status=?,version=?,fingerprint=?,updated_at=? WHERE id=?", input.title, input.content, input.source, input.audience, input.status, version, fingerprint, timestamp, id);
    else await run("INSERT INTO knowledge_documents(id,resource_id,title,content,source,audience,status,version,origin,fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", id, input.resourceId ?? null, input.title, input.content, input.source, input.audience, input.status, version, input.origin || "manual", fingerprint, timestamp, timestamp);
    const chunks = splitKnowledge(input.content);
    for (let i = 0; i < chunks.length; i++)
      await run("INSERT INTO knowledge_chunks(id,document_id,version,ordinal,content) VALUES(?,?,?,?,?)", randomUUID(), id, version, i + 1, chunks[i]);
    await run("INSERT INTO knowledge_ingestion_jobs(id,document_id,version,status,chunk_count,created_at) VALUES(?,?,?,?,?,?)", randomUUID(), id, version, "ready", chunks.length, timestamp);
    return await get("SELECT * FROM knowledge_documents WHERE id=?", id);
  }
  async function syncResources() {
    const resources = await all("SELECT * FROM resources"), existing = new Map((await all("SELECT * FROM knowledge_documents WHERE origin='resource'")).map((d) => [d.resource_id, d]));
    for (const r of resources) {
      const meta = safeJson(r.meta, {}), tags = safeJson(r.tags, []);
      const names = { address: "地址", duration: "时长（分钟）", team: "服务团队", serviceNote: "资源说明", area: "面积", stage: "舞台", equipment: "设备", syncResult: "渠道发布说明", lastSync: "最近模拟发布", venueId: "关联场馆编号" };
      const details = Object.entries(meta).filter(([k, v]) => !/stock|price|capacity|session|seat/i.test(k) && typeof v !== "object").map(([k, v]) => `${names[k] || k}：${v}`).join("\n");
      const content = `${r.name}\n城市：${r.city}\n分类：${categoryNames[r.category] || r.category}\n标签：${tags.join("、")}\n${r.description}\n${details}\n以上为模拟资源资料，价格、余量、档期和交易状态需要实时查询。`;
      await writeDocument({ resourceId: r.id, title: r.name + " · 资源介绍", content, source: "本站资源资料", audience: "public", status: r.status === "published" ? "published" : "archived", origin: "resource" }, existing.get(r.id));
    }
  }
  async function seedRules() {
    for (const [title, content] of rules) {
      const existing = await get("SELECT * FROM knowledge_documents WHERE origin='platform' AND title=?", title);
      await writeDocument({ title, content, source: "平台服务规则 · 与现有业务流程核对", audience: "public", status: "published", origin: "platform" }, existing);
    }
  }
  async function retrieve(query, { admin = false, resourceIds = [], limit = 5 } = {}) {
    let rows = await all("SELECT c.id,c.document_id,c.ordinal,c.content,c.version,d.title,d.source,d.resource_id,d.updated_at,d.audience FROM knowledge_chunks c JOIN knowledge_documents d ON d.id=c.document_id LEFT JOIN resources r ON r.id=d.resource_id WHERE d.status='published' AND c.version=d.version AND (d.resource_id IS NULL OR r.status='published') AND (d.audience='public' OR ?=1)", admin ? 1 : 0);
    if (resourceIds.length) rows = rows.filter((r) => !r.resource_id || resourceIds.includes(r.resource_id));
    return rankKnowledge(query, rows, limit).map((r, i) => ({ id: r.id, documentId: r.document_id, title: r.title, source: r.source, version: r.version, ordinal: r.ordinal, resourceId: r.resource_id, updatedAt: r.updated_at, excerpt: r.content, score: r.score, label: i + 1 }));
  }
  async function list() {
    return await all("SELECT d.*,(SELECT COUNT(*) FROM knowledge_chunks c WHERE c.document_id=d.id AND c.version=d.version) AS chunk_count FROM knowledge_documents d ORDER BY d.updated_at DESC,d.title");
  }
  async function save(input) {
    const existing = input.id ? await get("SELECT * FROM knowledge_documents WHERE id=?", input.id) : null;
    if (input.id && !existing) fail("资料不存在", 404);
    if (existing && existing.origin !== "manual") fail("同步资料请在资源管理或业务规则中维护");
    for (const [key, max] of [["title", 100], ["content", 16000], ["source", 300]])
      if (typeof input[key] !== "string" || !input[key].trim() || input[key].trim().length > max) fail(`${key === "title" ? "标题" : key === "content" ? "正文" : "来源"}不能为空且长度需在${max}字以内`);
    if (!["draft", "published", "archived"].includes(input.status)) fail("资料状态无效");
    if (!["public", "admin"].includes(input.audience)) fail("可见范围无效");
    return writeDocument({ title: input.title.trim(), content: input.content.trim(), source: input.source.trim(), status: input.status, audience: input.audience }, existing);
  }
  async function activeSources(sources, admin = false) {
    const result = [];
    for (const source of sources) {
      const row = await get("SELECT d.version,d.status,d.audience,r.status AS resource_status FROM knowledge_documents d LEFT JOIN resources r ON r.id=d.resource_id WHERE d.id=?", source.documentId);
      if (row?.status === "published" && row.version === source.version && (admin || row.audience === "public") && (row.resource_status == null || row.resource_status === "published")) result.push(source);
    }
    return result;
  }
  return { syncResources, seedRules, retrieve, list, save, activeSources };
}
