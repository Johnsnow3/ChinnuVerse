import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "../catalog/discover/route";

describe("GET /api/catalog/discover", () => {
  it("rejects invalid filter values with HTTP 400", async () => {
    const res = await GET(
      new NextRequest("http://localhost:3000/api/catalog/discover?type=invalid")
    );
    expect(res.status).toBe(400);

    const badSort = await GET(
      new NextRequest("http://localhost:3000/api/catalog/discover?sort=hacked")
    );
    expect(badSort.status).toBe(400);
  });
});
