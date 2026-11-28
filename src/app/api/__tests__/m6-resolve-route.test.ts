import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "../media/resolve/route";

describe("GET /api/media/resolve", () => {
  it("rejects missing required subjectId or detailPath with HTTP 400", async () => {
    const res = await GET(
      new NextRequest("http://localhost:3000/api/media/resolve?subjectId=123")
    );
    expect(res.status).toBe(400);
  });
});
