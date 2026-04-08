import { type ReactNode } from "react";
import { motion } from "framer-motion";
import Markdown, { type Components } from "react-markdown";
import { cn } from "@/lib/utils";
import { User, AlertTriangle } from "lucide-react";
import type { ChatMessage } from "@/store/chat-store";
import type { Citation } from "@/types/api";
import { CitationBadge } from "./CitationBadge";
import { CategoryPill } from "./CategoryPill";
import { FaithBar } from "./FaithBar";

interface MessageBubbleProps {
  message: ChatMessage;
}

const fadeIn = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

const CITE_RE = /\[(\d+)\]/g;

function InlineCite({ num, citation }: { num: number; citation?: Citation }) {
  if (citation) {
    return (
      <a
        href={citation.source}
        target="_blank"
        rel="noopener noreferrer"
        title={citation.source}
        className="cite-pill mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent/25 px-1.5 font-mono text-[10px] font-bold text-accent transition-colors hover:bg-accent/50 hover:text-white"
      >
        {num}
      </a>
    );
  }
  return (
    <span className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent/25 px-1.5 font-mono text-[10px] font-bold text-accent">
      {num}
    </span>
  );
}

function injectCitations(
  children: ReactNode,
  citations: Citation[]
): ReactNode {
  if (typeof children === "string") {
    const parts: ReactNode[] = [];
    let last = 0;
    for (const m of children.matchAll(CITE_RE)) {
      if (m.index! > last) parts.push(children.slice(last, m.index));
      const num = parseInt(m[1], 10);
      const cite = citations.find((c) => c.index === num);
      parts.push(<InlineCite key={`${m.index}-${num}`} num={num} citation={cite} />);
      last = m.index! + m[0].length;
    }
    if (last < children.length) parts.push(children.slice(last));
    return parts.length === 1 ? parts[0] : <>{parts}</>;
  }
  if (Array.isArray(children)) {
    return children.map((child, i) =>
      typeof child === "string" ? (
        <span key={i}>{injectCitations(child, citations)}</span>
      ) : (
        child
      )
    );
  }
  return children;
}

function mdComponents(citations: Citation[]): Components {
  return {
    p: ({ children }) => <p>{injectCitations(children, citations)}</p>,
    li: ({ children }) => <li>{injectCitations(children, citations)}</li>,
    td: ({ children }) => <td>{injectCitations(children, citations)}</td>,
    th: ({ children }) => <th>{injectCitations(children, citations)}</th>,
    blockquote: ({ children }) => (
      <blockquote>{injectCitations(children, citations)}</blockquote>
    ),
  };
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const res = message.response;
  const isDeclined = res?.declined;

  return (
    <motion.div
      variants={fadeIn}
      initial="hidden"
      animate="show"
      className={cn("flex gap-3 px-4 py-3 md:px-6", isUser && "flex-row-reverse")}
    >
      {/* Avatar */}
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
          isUser
            ? "bg-accent text-white"
            : "bg-accent-muted text-accent"
        )}
      >
        {isUser ? <User className="h-4 w-4" /> : "AI"}
      </div>

      {/* Bubble */}
      <div
        className={cn(
          "max-w-[85%] md:max-w-[70%]",
          isUser && "flex flex-col items-end"
        )}
      >
        <div
          className={cn(
            "rounded-2xl px-4 py-3 text-sm leading-relaxed",
            isUser
              ? "rounded-tr-sm bg-accent text-white"
              : "rounded-tl-sm bg-bg-card text-text-primary",
            isDeclined && "border border-warning/30 bg-warning/5"
          )}
        >
          {isDeclined && (
            <div className="mb-2 flex items-center gap-1.5 text-warning">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="text-xs font-medium">Declined</span>
            </div>
          )}
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose-chat">
              <Markdown components={mdComponents(res?.citations ?? [])}>
                {message.content}
              </Markdown>
            </div>
          )}
          {res?.reason && (
            <p className="mt-2 text-xs italic text-text-muted">{res.reason}</p>
          )}
        </div>

        {/* Metadata row for assistant messages */}
        {!isUser && res && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {res.categories_used.map((cat) => (
              <CategoryPill key={cat} category={cat} />
            ))}
            {res.citations.map((c) => (
              <CitationBadge key={c.index} citation={c} />
            ))}
          </div>
        )}

        {!isUser && res && (
          <div className="mt-1.5">
            <FaithBar score={res.faithfulness_score} faithful={res.faithful} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
