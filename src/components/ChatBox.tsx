"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";

const SUGGESTIONS = [
  "What should I restock first?",
  "Which store has the bigger problem?",
  "Why is the top item flagged?",
  "How much revenue are we losing per day?",
];

function readError(err: Error | undefined) {
  if (!err) return null;
  try {
    const j = JSON.parse(err.message);
    if (j?.error) return String(j.error);
  } catch {}
  return err.message || "Something went wrong.";
}

export function ChatBox({ context, aiReady, resetKey }: { context: unknown; aiReady: boolean; resetKey: string }) {
  const [input, setInput] = useState("");
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, status, error, setMessages, clearError } = useChat({ transport });
  const endRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  // New dataset → fresh conversation.
  useEffect(() => {
    setMessages([]);
    clearError();
  }, [resetKey, setMessages, clearError]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const send = (text: string) => {
    if (!text.trim() || busy || !context) return;
    sendMessage({ text }, { body: { context } });
    setInput("");
  };

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3">
        <h2 className="text-base font-semibold text-slate-900">Ask about your shelves</h2>
        <p className="text-sm text-slate-500">Answers are grounded only in the current detection results.</p>
      </div>

      {!aiReady ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Chat needs an AI Gateway key. Add <code className="font-mono text-xs">AI_GATEWAY_API_KEY</code> to enable it —
          detection and the task list work without it.
        </div>
      ) : (
        <>
          <div className="min-h-40 flex-1 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:max-h-96">
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    disabled={!context || busy}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm bg-slate-900 px-3 py-2 text-sm text-white"
                      : "max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-800"
                  }
                >
                  {m.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text.replace(/\*\*/g, "")}</span> : null))}
                </div>
              </div>
            ))}
            {status === "submitted" && <div className="text-xs text-slate-500">Thinking…</div>}
            {error && <div className="rounded-md bg-red-50 p-2 text-xs text-red-700">{readError(error)}</div>}
            <div ref={endRef} />
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={context ? "e.g. Is the milk gap a backroom issue?" : "Run a detection first"}
              disabled={!context}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none placeholder:text-slate-400 focus:border-slate-500 focus:ring-2 focus:ring-slate-200 disabled:bg-slate-100"
            />
            <button
              type="submit"
              disabled={!context || busy || !input.trim()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              Ask
            </button>
          </form>
        </>
      )}
    </div>
  );
}
