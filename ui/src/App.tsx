import { useState } from "react";
import { Navbar, type Tab } from "@/components/layout/Navbar";
import { WarningBanner } from "@/components/layout/WarningBanner";
import { ChatView } from "@/components/chat/ChatView";
import { AdminPanel } from "@/components/admin/AdminPanel";

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>("chat");

  return (
    <div className="flex h-full flex-col">
      <WarningBanner />
      <Navbar activeTab={activeTab} onTabChange={setActiveTab} />
      <main className="flex-1 overflow-hidden">
        {activeTab === "chat" ? <ChatView /> : <AdminPanel />}
      </main>
    </div>
  );
}
