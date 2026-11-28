import { redirect } from "next/navigation";

export default async function SeriesShortRedirect({
  params,
}: {
  params: Promise<{ providerKey: string }>;
}) {
  const { providerKey } = await params;
  if (providerKey === "moviebox" || providerKey === "jsmoviebox") {
    redirect("/discover?type=series");
  }
  redirect(`/series/moviebox/${encodeURIComponent(providerKey)}`);
}
