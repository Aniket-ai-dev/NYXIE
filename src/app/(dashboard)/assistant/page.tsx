import {
  getAiPreferences,
  listAiMessages,
  listSafeAiConnections,
} from "@/modules/ai/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { AssistantClient } from "./AssistantClient";

export default async function AssistantPage() {
  const user = await requireAuthenticatedUser();
  const [identity, preferences, connections, messages] = await Promise.all([
    getUserIdentityBundle(user.id),
    getAiPreferences(user.id),
    listSafeAiConnections(user.id),
    listAiMessages(user.id),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          AI Assistant &amp; Schedule Builder
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Describe your schedule, tasks, meals, groceries, habits, goals, or
          finances in a paragraph to auto-populate the website with zero manual
          entry.
        </p>
      </div>
      <AssistantClient
        timezone={identity?.preferences.timezone ?? "Asia/Kolkata"}
        preferences={preferences}
        connections={connections}
        initialMessages={messages}
      />
    </div>
  );
}
