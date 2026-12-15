import { RunError } from "../application/runErrors.ts";
import { TypeSafeClient } from "@typesafe-ai/sdk";
import type { DatabaseSync } from "node:sqlite";
import { aiDefaults, type AiInput, type AiSettings } from "../../shared/ai.ts";
import { seal, unseal } from "./secrets.ts";

export function sqliteAi(db: DatabaseSync, key: Buffer) {
  db.exec(`CREATE TABLE IF NOT EXISTS ai_settings (
    id INTEGER PRIMARY KEY CHECK(id=1), baseUrl TEXT NOT NULL,
    model TEXT NOT NULL, secret BLOB NOT NULL
  )`);
  const context = (url: string) => Buffer.from("rulemap:ai:" + url);
  return {
    settings(): AiSettings {
      const row = db.prepare("SELECT baseUrl,model FROM ai_settings WHERE id=1").get();
      return row ? { baseUrl: String(row.baseUrl), model: String(row.model), configured: true }
        : { ...aiDefaults, configured: false };
    },
    save({ baseUrl, model, apiKey }: AiInput) {
      if (!apiKey) {
        return !!db.prepare("UPDATE ai_settings SET model=? WHERE id=1 AND baseUrl=?")
          .run(model, baseUrl).changes;
      }
      const secret = seal(key, context(baseUrl), apiKey);
      db.prepare("INSERT OR REPLACE INTO ai_settings VALUES (1,?,?,?)").run(baseUrl, model, secret);
      return true;
    },
    client() {
      const row = db.prepare("SELECT baseUrl,model,secret FROM ai_settings WHERE id=1").get();
      if (!row) throw new RunError("AI is not configured.");
      const baseURL = String(row.baseUrl);
      return new TypeSafeClient({
        baseURL, defaultModel: String(row.model),
        logLevel: "off", compression: false, retry: { maxRetries: 1 },
        apiKey: unseal(key, context(baseURL), row.secret as Uint8Array),
      });
    },
  };
}
