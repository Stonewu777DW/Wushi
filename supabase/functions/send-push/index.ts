// Phone notifications.
//   POST  sends every new notice to the phones that want it. Called by the database when notices are added
//         (wake_send_push in migration 0015), with the x-cron-secret header.
//   GET   the public key a browser needs to subscribe. Open to anyone.
// Secrets: CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (the Deploy send-push workflow makes the keys).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

type Push = { endpoint: string; keys: { p256dh: string; auth: string }; group_id: string; title: string; body: string; path: string };

const vapidDetails = { subject: 'https://wushi.expo.app', publicKey: Deno.env.get('VAPID_PUBLIC_KEY')!, privateKey: Deno.env.get('VAPID_PRIVATE_KEY')! };

async function send({ endpoint, keys, ...message }: Push): Promise<number> {
  const req = webpush.generateRequestDetails({ endpoint, keys }, JSON.stringify(message), { vapidDetails, TTL: 86_400 });
  const res = await fetch(req.endpoint, { method: req.method, headers: req.headers as Record<string, string>, body: req.body, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) console.error(`push ${new URL(endpoint).host}: ${res.status} ${await res.text()}`);
  return res.status;
}

Deno.serve(async (req) => {
  if (req.method === 'GET') return Response.json({ publicKey: vapidDetails.publicKey }, { headers: { 'access-control-allow-origin': '*' } });
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('Forbidden', { status: 403 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('claim_pushes');
  if (error) throw error;
  const pushes = data as Push[];
  const results = await Promise.allSettled(pushes.map(send)); // one bad phone must not stop the others
  for (const r of results) if (r.status === 'rejected') console.error(r.reason);

  // 404 and 410: the phone turned notifications off or removed the app.
  const gone = pushes.filter((_, i) => { const r = results[i]; return r.status === 'fulfilled' && (r.value === 404 || r.value === 410); }).map((p) => p.endpoint);
  if (gone.length) {
    const removed = await db.from('push_subscriptions').delete().in('endpoint', gone);
    if (removed.error) throw removed.error;
  }
  const sent = results.filter((r) => r.status === 'fulfilled' && r.value < 300).length;
  return Response.json({ sent, failed: pushes.length - sent, removed: gone.length });
});
