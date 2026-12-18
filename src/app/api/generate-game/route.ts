import { memoByteLength } from '@/lib/tx';
import { hardSqueeze, hasExternalAsset, lightSqueeze } from '@/lib/squeeze';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 10;
const HARD_MAX = 4340;
const TARGET = 4200;
const DEFAULT_MODEL = 'grok-4.20-0309-non-reasoning';

const buckets: Map<string, number[]> = ((globalThis as { __onetxBuckets?: Map<string, number[]> }).__onetxBuckets
  ??= new Map());

const SYSTEM = `You write one self-contained HTML5 canvas game that must fit in a Solana memo.
Return ONLY the HTML document. No markdown fences, no commentary, no explanation.
Rules:
- One document: a style block, a canvas, and one inline script. Nothing else.
- No external URLs, fonts, images, CDNs, modules, or localStorage.
- Background #0A0A0A. Draw with #F2F0EB and #FF5500 only, plus #141414 for dim detail.
- Use a 320x200 canvas stretched with image-rendering:pixelated.
- Keyboard: Arrow keys, WASD, and Space. Also pointer/touch.
- Show a numeric score. Include game over and instant restart on R, Space, or tap.
- The game must be playable for at least 30 seconds and implement the user's idea directly.
- Minify it yourself: short names, no comments, no blank lines.
- Strict budget: under 4000 UTF-8 bytes. Hard ceiling 4340.
Shell to copy:
<!DOCTYPE html><meta charset=utf-8><title>G</title><style>html,body{margin:0;height:100%;background:#0A0A0A;overflow:hidden;touch-action:none}canvas{width:100%;height:100%;display:block;image-rendering:pixelated;touch-action:none}</style><canvas id=c width=320 height=200></canvas><script></script>`;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip') || 'local';
}

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (buckets.get(ip) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= LIMIT) {
    buckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  buckets.set(ip, recent);
  return false;
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

async function complete(apiKey: string, model: string, user: string): Promise<string> {
  const response = await fetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.6,
      max_tokens: 4096,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: user },
      ],
    }),
    signal: AbortSignal.timeout(55_000),
  });
  const payload = (await response.json()) as {
    choices?: { message?: { content?: string | null } }[];
    error?: { message?: string };
  };
  if (!response.ok) {
    const message = payload.error?.message || `xAI request failed (${response.status})`;
    throw new Error(message.split(apiKey).join('…'));
  }
  const content = payload.choices?.[0]?.message?.content;
  if (!content || !content.trim()) throw new Error('The model returned an empty game.');
  return content;
}

function acceptable(html: string): boolean {
  return memoByteLength(html) <= HARD_MAX && !hasExternalAsset(html) && /<canvas\b/i.test(html) && /<script\b/i.test(html);
}

export async function POST(request: Request) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    return json({
      error: 'XAI_API_KEY is not set on this deployment. Add XAI_API_KEY and optional XAI_MODEL to the server environment, then generate again.',
    }, 503);
  }
  if (limited(clientIp(request))) {
    return json({ error: 'Too many generations from this network. Wait a few minutes and try again.' }, 429);
  }

  let prompt = '';
  try {
    const body = (await request.json()) as { prompt?: unknown };
    prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  } catch {
    return json({ error: 'Send a JSON body with a prompt.' }, 400);
  }
  if (!prompt) return json({ error: 'Describe a game first.' }, 400);
  if (prompt.length > 400) return json({ error: 'Keep the idea under 400 characters.' }, 400);

  const model = process.env.XAI_MODEL || DEFAULT_MODEL;
  try {
    const first = lightSqueeze(await complete(
      apiKey,
      model,
      `Make this game, under 4000 UTF-8 bytes:\n${prompt}`,
    ));
    let html = memoByteLength(first) > HARD_MAX || hasExternalAsset(first) ? hardSqueeze(first) : first;
    if (!acceptable(html)) {
      const compressed = lightSqueeze(await complete(
        apiKey,
        model,
        `Rewrite this exact game so it stays fun and is under ${TARGET} UTF-8 bytes. No external URLs. Return only the HTML document.\n\n${html}`,
      ));
      html = memoByteLength(compressed) <= HARD_MAX ? compressed : hardSqueeze(compressed);
    }
    if (!acceptable(html)) {
      const bytes = memoByteLength(html);
      return json({
        error: bytes > HARD_MAX
          ? `The generated game is ${bytes} bytes, over the 4,340 byte memo. Try a simpler idea.`
          : 'The model included an external asset or skipped the canvas. Try the idea again.',
      }, 422);
    }
    return json({ html, bytes: memoByteLength(html), model });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Generation failed';
    const timedOut = message.toLowerCase().includes('abort') || message.toLowerCase().includes('timeout');
    return json({
      error: timedOut ? 'The model took too long. Try a simpler idea.' : message.split(apiKey).join('…'),
    }, timedOut ? 504 : 502);
  }
}
