import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { useSourcesStore } from "@/store/sources-store";

const MESSAGE =
  "Sources have been modified. Please run ingestion from the Admin panel to apply changes.";

export function WarningBanner() {
  const { dirty, fetchSources } = useSourcesStore();

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  return (
    <AnimatePresence>
      {dirty && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="overflow-hidden bg-warning/10 border-b border-warning/30"
        >
          <div className="relative flex items-center h-8 overflow-hidden">
            <div className="marquee-track flex items-center gap-12 whitespace-nowrap">
              {[0, 1].map((i) => (
                <span key={i} className="flex items-center gap-2 text-xs font-medium text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {MESSAGE}
                  <span className="mx-4 text-warning/40">|</span>
                </span>
              ))}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
