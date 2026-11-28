import { NextRequest } from "next/server";
import { handleListDelete, handleListUpsert } from "@/lib/library/route-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleListUpsert(request, "watchlist_items");
}

export async function DELETE(request: NextRequest) {
  return handleListDelete(request, "watchlist_items");
}
