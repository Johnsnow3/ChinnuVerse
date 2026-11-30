import { redirect } from "next/navigation";
import { getProviderPrioritySettings } from "@/lib/providers/priority-settings";

export const dynamic = "force-dynamic";

export default async function WatchShortRedirect({
  params,
}: {
  params: Promise<{ providerKey: string }>;
}) {
  const { providerKey } = await params;
  if (providerKey === "moviebox" || providerKey === "jsmoviebox") {
    redirect("/discover");
  }
  const { primaryProvider } = await getProviderPrioritySettings();
  redirect(`/watch/${encodeURIComponent(primaryProvider)}/${encodeURIComponent(providerKey)}`);
}
