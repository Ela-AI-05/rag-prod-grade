import { useState } from "react";
import { PipelineNav } from "./components/PipelineNav";
import { useVizData } from "./hooks/useVizData";
import { Stage1Loading } from "./stages/Stage1Loading";
import { Stage2Chunking } from "./stages/Stage2Chunking";
import { Stage3Embeddings } from "./stages/Stage3Embeddings";
import { Stage4VectorStore } from "./stages/Stage4VectorStore";
import { Stage5Retrieval } from "./stages/Stage5Retrieval";
import { Stage6Prompt } from "./stages/Stage6Prompt";
import { Stage7LLM } from "./stages/Stage7LLM";
import { Stage8Citations } from "./stages/Stage8Citations";
import "./index.css";

function App() {
  const [activeStage, setActiveStage] = useState(0);
  const data = useVizData();

  if (data.isLoading) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-white/50 text-sm">Loading visualization data...</p>
        </div>
      </div>
    );
  }

  if (data.error) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-center text-red-400">
          <p className="text-lg">Failed to load data</p>
          <p className="text-sm mt-1 text-red-300/60">{data.error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col">
      <PipelineNav activeStage={activeStage} onStageChange={setActiveStage} />

      <div className="flex-1 min-h-0">
        {activeStage === 0 && data.loading && <Stage1Loading data={data.loading} />}
        {activeStage === 1 && data.chunking && <Stage2Chunking data={data.chunking} />}
        {activeStage === 2 && data.embeddings && <Stage3Embeddings data={data.embeddings} />}
        {activeStage === 3 && data.embeddings && <Stage4VectorStore data={data.embeddings} />}
        {activeStage === 4 && data.embeddings && data.queries && (
          <Stage5Retrieval embeddings={data.embeddings} queries={data.queries} />
        )}
        {activeStage === 5 && data.prompt && <Stage6Prompt data={data.prompt} />}
        {activeStage === 6 && data.logits && <Stage7LLM data={data.logits} />}
        {activeStage === 7 && data.trace && <Stage8Citations data={data.trace} />}
      </div>
    </div>
  );
}

export default App;
