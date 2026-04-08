import { create } from "zustand";
import type { QueryResponse } from "@/types/api";
import { queryRAG } from "@/lib/api";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  response?: QueryResponse;
}

interface ChatState {
  messages: ChatMessage[];
  loading: boolean;
  error: string | null;
  sendMessage: (question: string) => Promise<void>;
  clearChat: () => void;
}

let _msgId = 0;
function nextId() {
  return `msg-${++_msgId}-${Date.now()}`;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  loading: false,
  error: null,

  sendMessage: async (question: string) => {
    const userMsg: ChatMessage = {
      id: nextId(),
      role: "user",
      content: question,
      timestamp: Date.now(),
    };
    set((s) => ({ messages: [...s.messages, userMsg], loading: true, error: null }));

    try {
      const res = await queryRAG({ question });
      const assistantMsg: ChatMessage = {
        id: nextId(),
        role: "assistant",
        content: res.answer,
        timestamp: Date.now(),
        response: res,
      };
      set((s) => ({ messages: [...s.messages, assistantMsg], loading: false }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Request failed";
      const errorMsg: ChatMessage = {
        id: nextId(),
        role: "assistant",
        content: "Failed to get a response. Please try again.",
        timestamp: Date.now(),
      };
      set((s) => ({
        messages: [...s.messages, errorMsg],
        loading: false,
        error: message,
      }));
    }
  },

  clearChat: () => set({ messages: [], error: null }),
}));

export const SUGGESTED_QUERIES = [
  "How do slicers work for content ingestion?",
  "What are the categories in Uplynk?",
  "How to add content through VOD uploader?",
  "What DRM options are available?",
  "How does live event management work?",
];
