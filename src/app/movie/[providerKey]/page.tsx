import { redirect } from "next/navigation";

export default async function MovieShortRedirect({
  params,
}: {
  params: Promise<{ providerKey: string }>;
}) {
  const { providerKey } = await params;
  if (providerKey === "moviebox" || providerKey === "jsmoviebox") {
    redirect("/discover");
  }
  redirect(`/movie/moviebox/${encodeURIComponent(providerKey)}`);
}
