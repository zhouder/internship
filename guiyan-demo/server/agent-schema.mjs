import { createKnowledgeStore } from "./knowledge.mjs";

const schema = `
CREATE TABLE IF NOT EXISTS knowledge_documents(id TEXT PRIMARY KEY,resource_id INTEGER REFERENCES resources(id),title TEXT NOT NULL,content TEXT NOT NULL,source TEXT NOT NULL DEFAULT '',audience TEXT NOT NULL DEFAULT 'public',status TEXT NOT NULL DEFAULT 'draft',version INTEGER NOT NULL DEFAULT 1,origin TEXT NOT NULL DEFAULT 'manual',fingerprint TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS knowledge_resource_unique ON knowledge_documents(resource_id);
CREATE TABLE IF NOT EXISTS knowledge_chunks(id TEXT PRIMARY KEY,document_id TEXT NOT NULL REFERENCES knowledge_documents(id),version INTEGER NOT NULL,ordinal INTEGER NOT NULL,content TEXT NOT NULL,UNIQUE(document_id,version,ordinal));
CREATE INDEX IF NOT EXISTS knowledge_chunks_document ON knowledge_chunks(document_id,version);
CREATE TABLE IF NOT EXISTS knowledge_ingestion_jobs(id TEXT PRIMARY KEY,document_id TEXT NOT NULL REFERENCES knowledge_documents(id),version INTEGER NOT NULL,status TEXT NOT NULL,chunk_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assistant_sessions(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),title TEXT NOT NULL DEFAULT '新的对话',conditions TEXT NOT NULL DEFAULT '{}',archived INTEGER NOT NULL DEFAULT 0,active_turn TEXT,turn_started_at TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assistant_sessions_user ON assistant_sessions(user_id,updated_at);
CREATE TABLE IF NOT EXISTS assistant_messages(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES assistant_sessions(id),role TEXT NOT NULL,content TEXT NOT NULL,payload TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assistant_messages_session ON assistant_messages(session_id,created_at);
CREATE TABLE IF NOT EXISTS assistant_tool_runs(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES assistant_sessions(id),message_id TEXT NOT NULL,tool TEXT NOT NULL,origin TEXT NOT NULL,status TEXT NOT NULL,summary TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recommendation_events(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),session_id TEXT NOT NULL REFERENCES assistant_sessions(id),message_id TEXT NOT NULL REFERENCES assistant_messages(id),resource_id INTEGER NOT NULL DEFAULT 0,kind TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,message_id,resource_id,kind));
`;

export async function upgradeAgent(db) {
  for (const sql of schema.split(";").map((s) => s.trim()).filter(Boolean))
    await db.prepare(sql).run();
  const knowledge = createKnowledgeStore({
    all: (sql, ...p) => db.prepare(sql).all(...p),
    get: (sql, ...p) => db.prepare(sql).get(...p),
    run: (sql, ...p) => db.prepare(sql).run(...p),
  });
  await knowledge.syncResources();
  await knowledge.seedRules();
}
