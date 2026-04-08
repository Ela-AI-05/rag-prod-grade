import { useRef, useEffect, useState } from "react";
import { useChatStore } from "@/store/chat-store";
import { EmptyState } from "./EmptyState";
import { MessageBubble } from "./MessageBubble";
import { ChatInput } from "./ChatInput";
import { TypingIndicator } from "./TypingIndicator";

export function ChatView() {
  const { messages, loading, sendMessage } = useChatStore();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pendingQuery, setPendingQuery] = useState<string>();

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, loading]);

  function handleSend(q: string) {
    setPendingQuery(undefined);
    sendMessage(q);
  }

  function handleSuggestion(q: string) {
    sendMessage(q);
  }

  const isEmpty = messages.length === 0 && !loading;

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {isEmpty ? (
          <EmptyState onSelectQuery={handleSuggestion} />
        ) : (
          <div className="mx-auto max-w-3xl py-4">
            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            {loading && <TypingIndicator />}
          </div>
        )}
      </div>
      <ChatInput
        onSend={handleSend}
        disabled={loading}
        initialValue={pendingQuery}
      />
    </div>
  );
}
