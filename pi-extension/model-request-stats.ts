// Pi extension: records exact provider HTTP attempts for the Orca
// Model Request Stats panel.
//
// `after_provider_response` fires once per HTTP response (including 4xx/5xx
// and retries), which is the closest analogue to the OpenCode plugin's
// http.response hook. `message_end` then enriches the most recent pending
// attempt with usage from the finalized assistant message.
//
// Events are appended as JSONL to ~/.pi/agent/model-request-stats/events.jsonl
// (override with PI_MODEL_STATS_DIR). Only counts/metadata are stored —
// never prompts, responses, bodies or auth headers. Failures to record
// never affect the session.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type Attempt = {
  id: string;
  timestamp: number;
  provider: string;
  model: string;
  status: number;
  ok: boolean;
  filled: boolean;
};

let dir = "";
let file = "";
let pending: Attempt[] = [];

function logPath() {
  if (!dir) {
    dir = process.env.PI_MODEL_STATS_DIR || join(homedir(), ".pi/agent/model-request-stats");
    file = join(dir, "events.jsonl");
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    } catch {
      // recording is best-effort; a read-only home must not break pi
    }
  }
  return file;
}

function writeEvent(e: Record<string, unknown>) {
  try {
    appendFileSync(logPath(), JSON.stringify(e) + "\n", "utf8");
  } catch {
    // best-effort by design
  }
}

export default function (pi: ExtensionAPI) {
  pi.on("session_start", (_event, ctx) => {
    const provider = ctx.model?.provider ?? "unknown";
    const model = ctx.model?.id ?? "unknown";
    void provider;
    void model;
    pending = [];
  });

  pi.on("after_provider_response", (event, ctx) => {
    const provider = ctx.model?.provider ?? "unknown";
    const model = ctx.model?.id ?? "unknown";
    const attempt: Attempt = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
      timestamp: Date.now(),
      provider,
      model,
      status: event.status,
      ok: event.status >= 200 && event.status < 300,
      filled: false,
    };
    pending.push(attempt);
    // Keep pending bounded: a response whose stream never finalizes must
    // not leak entries forever.
    if (pending.length > 50) pending.splice(0, pending.length - 50);
  });

  pi.on("message_end", (event, ctx) => {
    if (event.message.role !== "assistant") return;
    const m = event.message as {
      provider?: string;
      model?: string;
      usage?: {
        input?: number;
        output?: number;
        cacheRead?: number;
        cacheWrite?: number;
        reasoning?: number;
        totalTokens?: number;
        cost?: { total?: number };
      };
      stopReason?: string | null;
      timestamp?: number;
    };
    // Pair with the oldest unfilled attempt for the same provider/model;
    // fall back to the newest pending attempt. If none matches, still
    // record a session-inferred success so counts stay complete.
    const idx = pending.findIndex(
      (a) => !a.filled && a.provider === (m.provider ?? "") && a.model === (m.model ?? ""),
    );
    const attempt = idx >= 0 ? pending[idx] : (pending.find((a) => !a.filled) ?? null);
    const ts = typeof m.timestamp === "number" ? m.timestamp : Date.now();
    const id = attempt?.id ?? `msg-${ts}-${Math.floor(Math.random() * 1e9)}`;
    if (attempt) attempt.filled = true;
    const failed = m.stopReason === "error";
    writeEvent({
      v: 1,
      source: "pi-extension",
      id,
      timestamp: ts,
      provider: m.provider ?? ctx.model?.provider ?? "unknown",
      model: m.model ?? ctx.model?.id ?? "unknown",
      httpStatus: attempt?.status ?? null,
      result: failed ? "error" : attempt ? (attempt.ok ? "success" : "error") : "unknown",
      errors: failed || (attempt ? !attempt.ok : false) ? 1 : 0,
      usage: m.usage ?? null,
      stopReason: m.stopReason ?? null,
    });
  });
}
