const EDGENET = 'https://edgenet.solana.com';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > 100_000) {
    return Response.json(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request is too large' } },
      { status: 413 },
    );
  }
  try {
    const upstream = await fetch(EDGENET, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      cache: 'no-store',
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') || 'application/json',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return Response.json(
      { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Edgenet RPC is unreachable' } },
      { status: 502 },
    );
  }
}
