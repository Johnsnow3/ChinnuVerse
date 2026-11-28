import { ChinnuVerseLoader } from "@/components/brand/ChinnuVerseLoader";
import { Skeleton } from "@/components/ui/Skeleton";

export default function WatchLoading() {
  return (
    <div className="mx-auto max-w-[1320px] space-y-6 px-4 py-6 md:px-8 md:py-8">
      <Skeleton className="h-10 w-64 rounded-lg" />
      <div className="flex aspect-video w-full items-center justify-center rounded-2xl border border-border bg-charcoal">
        <ChinnuVerseLoader label="PREPARING CINEMA PLAYER..." />
      </div>
    </div>
  );
}
