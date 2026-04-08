import { cn } from "@/lib/utils";

const CATEGORY_COLORS: Record<string, string> = {
  acquire: "border-emerald-500/40 text-emerald-400 bg-emerald-500/10",
  manage: "border-blue-500/40 text-blue-400 bg-blue-500/10",
  monetize: "border-amber-500/40 text-amber-400 bg-amber-500/10",
  deliver: "border-purple-500/40 text-purple-400 bg-purple-500/10",
  protect: "border-red-500/40 text-red-400 bg-red-500/10",
  analyze: "border-cyan-500/40 text-cyan-400 bg-cyan-500/10",
  general: "border-slate-500/40 text-slate-400 bg-slate-500/10",
};

interface CategoryPillProps {
  category: string;
}

export function CategoryPill({ category }: CategoryPillProps) {
  const colors = CATEGORY_COLORS[category] ?? CATEGORY_COLORS.general;
  return (
    <span
      className={cn(
        "inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        colors
      )}
    >
      {category}
    </span>
  );
}
