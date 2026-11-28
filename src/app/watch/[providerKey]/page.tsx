import { redirect } from "next/navigation";

export default async function WatchShortRedirect({
  params,
}: {
  params: Promise<{ providerKey: string }>;
}) {
  const { providerKey } = await params;
  if (providerKey === "moviebox" || providerKey === "jsmoviebox") {
    redirect("/discover");
  }
  redirect(`/watch/moviebox/${encodeURIComponent(providerKey)}`);
}
