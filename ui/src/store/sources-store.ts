import { create } from "zustand";
import { getSources, updateSources } from "@/lib/api";

interface SourcesState {
  urls: string[];
  dirty: boolean;
  loading: boolean;
  error: string | null;
  fetchSources: () => Promise<void>;
  saveSources: (urls: string[]) => Promise<void>;
  clearDirty: () => void;
}

export const useSourcesStore = create<SourcesState>((set) => ({
  urls: [],
  dirty: false,
  loading: false,
  error: null,

  fetchSources: async () => {
    try {
      set({ loading: true, error: null });
      const res = await getSources();
      set({ urls: res.urls, dirty: res.dirty, loading: false });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Failed to fetch sources",
        loading: false,
      });
    }
  },

  saveSources: async (urls: string[]) => {
    try {
      set({ loading: true, error: null });
      const res = await updateSources(urls);
      set({ urls: res.urls, dirty: res.dirty, loading: false });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Failed to save sources",
        loading: false,
      });
    }
  },

  clearDirty: () => set({ dirty: false }),
}));
