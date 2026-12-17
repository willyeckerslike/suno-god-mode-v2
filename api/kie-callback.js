/**
 * Kie callback endpoint. Polling remains the source of truth for the UI, but
 * this endpoint accepts both legacy callbacks and current task callbacks.
 */
export const config = {
  runtime: 'edge',
  maxDuration: 10,
};

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method === 'GET') return new Response('ok', { status: 200 });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  let body = {};
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    // Acknowledge malformed provider retries without exposing callback internals.
  }

  const stage = body && (body.status || body.data?.status || body.type || 'received');
  return new Response(JSON.stringify({ ok: true, stage }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
