export async function POST(_request: Request): Promise<Response> {
  return Response.json(
    { ok: false, code: "paused" },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
