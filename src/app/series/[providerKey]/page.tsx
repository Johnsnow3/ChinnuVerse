import { redirect } from "next/navigation";
import { getProviderPrioritySettings } from "@/lib/providers/priority-settings";

export const dynamic = "force-dynamic";

export default async function SeriesShortRedirect({
  params,
}: {
  params: Promise<{ providerKey: string }>;
}) {
  const { providerKey } = await params;
  if (providerKey === "moviebox" || providerKey === "jsmoviebox") {
    redirect("/discover?type=series");
  }
  const { primaryProvider } = await getProviderPrioritySettings();
  redirect(`/series/${encodeURIComponent(primaryProvider)}/${encodeURIComponent(providerKey)}`);
}
