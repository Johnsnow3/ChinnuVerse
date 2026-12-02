import { HeroSkeleton, MovieRailSkeleton } from "@/components/ui/Skeleton";

export function DetailLoadingSkeleton() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-10 px-4 py-8 md:px-8 md:py-12">
      <HeroSkeleton />
      <MovieRailSkeleton count={5} />
    </div>
  );
}
