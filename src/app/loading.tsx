import { HeroSkeleton, MovieRailSkeleton } from "@/components/ui/Skeleton";

export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-[1320px] space-y-10 px-4 py-6 md:px-8 md:py-8">
      <HeroSkeleton />
      <MovieRailSkeleton count={5} />
      <MovieRailSkeleton count={5} />
    </div>
  );
}
