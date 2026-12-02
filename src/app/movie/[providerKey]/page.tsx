import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function MovieShortRedirect({
  params,
}: {
  params: Promise<{ providerKey: string }>;
}) {
  const { providerKey } = await params;
  if (providerKey === "moviebox" || providerKey === "jsmoviebox") {
    redirect("/discover");
  }
  redirect(`/movie/jsmoviebox/${encodeURIComponent(providerKey)}`);
}
