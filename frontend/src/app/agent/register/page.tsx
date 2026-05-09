import AgentRegistrationForm from "@/components/agent/AgentRegistrationForm";

export default function AgentRegisterPage() {
  return (
    <div className="min-h-screen bg-[#0A0F0D] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <AgentRegistrationForm />
      </div>
    </div>
  );
}
