import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { SUGGESTED_QUERIES } from "@/store/chat-store";

interface EmptyStateProps {
  onSelectQuery: (q: string) => void;
}

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 },
};

export function EmptyState({ onSelectQuery }: EmptyStateProps) {
  return (
    <motion.div
      className="flex h-full flex-col items-center justify-center px-4"
      variants={container}
      initial="hidden"
      animate="show"
    >
      <motion.div variants={item} className="mb-6 rounded-2xl bg-accent-muted p-4">
        <Sparkles className="h-10 w-10 text-accent" />
      </motion.div>

      <motion.h2
        variants={item}
        className="mb-2 text-2xl font-bold tracking-tight md:text-3xl"
      >
        Ask about Uplynk
      </motion.h2>

      <motion.p variants={item} className="mb-8 max-w-md text-center text-text-secondary">
        Get answers from the Uplynk OTT documentation, backed by citations and
        faithfulness scoring.
      </motion.p>

      <motion.div
        variants={container}
        className="grid w-full max-w-2xl gap-2 sm:grid-cols-2"
      >
        {SUGGESTED_QUERIES.map((q) => (
          <motion.button
            key={q}
            variants={item}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onSelectQuery(q)}
            className="rounded-xl border border-border bg-bg-card px-4 py-3 text-left text-sm text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary"
          >
            {q}
          </motion.button>
        ))}
      </motion.div>
    </motion.div>
  );
}
