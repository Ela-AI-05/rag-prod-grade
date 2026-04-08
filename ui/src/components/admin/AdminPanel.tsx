import { HealthCards } from "./HealthCards";
import { SourceCard } from "./SourceCard";
import { IngestForm } from "./IngestForm";

export function AdminPanel() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-6 md:px-6">
        <HealthCards />
        <SourceCard />
        <div className="border-t border-border" />
        <IngestForm />
      </div>
    </div>
  );
}
