import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Globe,
  ChevronDown,
  ChevronUp,
  Pencil,
  X,
  Plus,
  Save,
  ExternalLink,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSourcesStore } from "@/store/sources-store";

const PREVIEW_COUNT = 3;

export function SourceCard() {
  const { urls, loading, error, fetchSources, saveSources } = useSourcesStore();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [newUrl, setNewUrl] = useState("");

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  function startEditing() {
    setDraft([...urls]);
    setEditing(true);
    setExpanded(true);
  }

  function cancelEditing() {
    setEditing(false);
    setDraft([]);
    setNewUrl("");
  }

  function removeUrl(index: number) {
    setDraft((d) => d.filter((_, i) => i !== index));
  }

  function addUrl() {
    const trimmed = newUrl.trim();
    if (!trimmed) return;
    try {
      new URL(trimmed);
    } catch {
      return;
    }
    if (draft.includes(trimmed)) return;
    setDraft((d) => [...d, trimmed]);
    setNewUrl("");
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      addUrl();
    }
  }

  async function handleSave() {
    if (draft.length === 0) return;
    await saveSources(draft);
    setEditing(false);
    setNewUrl("");
  }

  const displayUrls = editing ? draft : urls;
  const visibleUrls = expanded ? displayUrls : displayUrls.slice(0, PREVIEW_COUNT);
  const hiddenCount = displayUrls.length - PREVIEW_COUNT;

  return (
    <div className="rounded-xl border border-border bg-bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-accent" />
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">
            Source URLs ({displayUrls.length})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {editing ? (
            <>
              <button
                onClick={cancelEditing}
                className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-danger/40 hover:text-danger"
              >
                <Undo2 className="h-3 w-3" />
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={loading || draft.length === 0}
                className="flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
              >
                <Save className="h-3 w-3" />
                Save
              </button>
            </>
          ) : (
            <button
              onClick={startEditing}
              className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-accent/40 hover:text-accent"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
          {!editing && hiddenCount > 0 && (
            <button
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3 w-3" />
                  Less
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3" />
                  +{hiddenCount} more
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-1.5 text-xs text-danger">
          {error}
        </div>
      )}

      <ul className="space-y-1">
        <AnimatePresence mode="popLayout">
          {visibleUrls.map((url) => (
            <motion.li
              key={url}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="flex items-center gap-2"
            >
              {editing && (
                <button
                  onClick={() => removeUrl(draft.indexOf(url))}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "group flex flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-text-secondary transition-colors hover:bg-accent-muted hover:text-accent",
                  editing && "pointer-events-none"
                )}
              >
                <span className="truncate font-mono text-xs">{url}</span>
                {!editing && (
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                )}
              </a>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {editing && (
        <div className="mt-3 flex items-center gap-2">
          <input
            type="url"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="https://docs.uplynk.com/..."
            className="flex-1 rounded-lg border border-border bg-bg-input px-3 py-1.5 font-mono text-xs text-text-primary placeholder:text-text-muted focus:border-accent/50 focus:outline-none"
          />
          <button
            onClick={addUrl}
            disabled={!newUrl.trim()}
            className="flex items-center gap-1 rounded-lg bg-accent-muted px-2.5 py-1.5 text-xs text-accent transition-colors hover:bg-accent/20 disabled:opacity-50"
          >
            <Plus className="h-3 w-3" />
            Add
          </button>
        </div>
      )}
    </div>
  );
}
