import { useEffect, useRef, useState } from "react";
import { MAX_CHAT_LENGTH } from "../../../shared/protocol";
import { markChatRead, socket, useApp } from "../lib/store";
import { Icon } from "./ui";

export function Chat({ className = "", placeholder = "Say something…", compact = false }: { className?: string; placeholder?: string; compact?: boolean }) {
  const chat = useApp((s) => s.chat);
  const myId = useApp((s) => s.session?.playerId);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
    markChatRead();
  }, [chat]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    socket.emit("chat:send", t);
    setText("");
    stick.current = true;
  };

  return (
    <div className={`card flex min-h-0 flex-col overflow-hidden ${className}`}>
      <div className="flex items-center gap-2 border-b-[3px] border-ink bg-cream px-4 py-2">
        <Icon name="chat" size={18} />
        <span className="font-display text-base font-bold">Chat</span>
      </div>
      <div
        ref={listRef}
        className={`scrollbar-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2 ${compact ? "max-h-56" : ""}`}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        aria-live="polite"
      >
        {chat.length === 0 && <p className="py-6 text-center text-sm font-bold text-ink-soft">No messages yet. Say hi!</p>}
        {chat.map((m) =>
          m.playerId === null ? (
            <p key={m.id} className="py-0.5 text-center text-[13px] font-extrabold text-ink-soft">
              {m.text}
            </p>
          ) : (
            <p key={m.id} className={`break-words text-[15px] leading-snug ${m.playerId === myId ? "rounded-xl bg-cream/70 px-2 py-1" : "px-2"}`}>
              <span className="font-black" style={{ color: m.color }}>
                {m.name}
              </span>
              <span className="font-semibold text-ink"> {m.text}</span>
            </p>
          ),
        )}
      </div>
      <form
        className="flex gap-2 border-t-[3px] border-ink p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-xl border-[2.5px] border-ink/20 bg-paper px-3 py-2 font-bold outline-none focus:border-ink"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          aria-label="Chat message"
          enterKeyHint="send"
        />
        <button className="btn btn-sky btn-sm !px-3" type="submit" aria-label="Send" disabled={!text.trim()}>
          <Icon name="send" size={18} />
        </button>
      </form>
    </div>
  );
}
