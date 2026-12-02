import { MovieRailSkeleton } from "@/components/ui/Skeleton";

export default function DiscoverLoading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 md:px-8 md:py-12">
      <MovieRailSkeleton count={10} />
    </div>
  );
}
