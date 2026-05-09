import AgentStatusBanner from "@/components/agent/AgentStatusBanner";

export default function AgentStatusPage() {
  return (
    <div className="min-h-screen bg-[#0A0F0D] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <h1 className="text-xl font-bold text-white">
            Kisan<span className="text-emerald-400">Set</span>
          </h1>
          <p className="text-sm text-gray-500 mt-1">Agent Portal</p>
        </div>
        <AgentStatusBanner />
      </div>
    </div>
  );
}
