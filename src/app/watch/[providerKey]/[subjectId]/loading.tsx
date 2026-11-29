import { ChinnuVerseLoader } from "@/components/brand/ChinnuVerseLoader";
import { Skeleton } from "@/components/ui/Skeleton";

export default function WatchLoading() {
  return (
    <div className="mx-auto w-full max-w-[1440px] pb-8 sm:px-6 sm:pt-4 lg:px-8">
      <div className="flex aspect-video max-h-[78dvh] w-full items-center justify-center bg-black sm:rounded-xl sm:ring-1 sm:ring-white/10">
        <ChinnuVerseLoader label="PREPARING CINEMA PLAYER..." />
      </div>
      <div className="mt-3 space-y-2 px-4 sm:px-0">
        <Skeleton className="h-6 w-56 rounded-lg" />
        <Skeleton className="h-4 w-36 rounded-md" />
      </div>
    </div>
  );
}
