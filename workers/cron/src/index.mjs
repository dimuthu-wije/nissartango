/**
 * nissartango-cron — the jobs that have to happen whether or not anyone is
 * looking. Deliberately a SEPARATE Worker from the public site: the site
 * deploys as static assets with no script at all, which is what makes
 * "nothing in the public path calls Supabase at runtime" structural rather
 * than remembered. Putting a scheduled handler on it would undo that.
 *
 * It runs a RECONCILIATION LOOP. Every ten minutes it reads two facts and
 * compares them:
 *
 *     the checksum the live site says it was built from   (/build-info.json)
 *     the checksum the database says its content is now   (content_checksum)
 *
 * Different -> POST the deploy hook. That is the whole mechanism.
 *
 * THIS SAID "not a notification pipeline" UNTIL 2026-12-14, and the sentence
 * was load-bearing: the loop's virtue is that it converges on a state rather
 * than reacting to an event, so it recovers from a missed tick by itself.
 * That is still true of the rebuild. A second, SEPARATE job now rides the
 * same schedule -- telling the maintainer that an event is waiting in the
 * moderation queue -- and it is a notification, so the claim had to go rather
 * than be quietly falsified.
 *
 * The two share only the clock. The alert reads a different view, keeps a
 * different KV key, and cannot delay or suppress a rebuild: its failure is
 * collected like any other and thrown at the very end, after every job has
 * been attempted.
 *
 * Why not a database webhook. pg_net does not retry: net.http_post is
 * fire-and-forget with a 2s default timeout, so a webhook can be silently
 * lost and the fix for that is a reconciliation loop anyway. Given the loop,
 * the webhook buys ten minutes of latency and costs a Database Webhook, three
 * SECURITY DEFINER triggers, two Vault entries, a shared secret, an inbound
 * endpoint and a Durable Object to debounce it.
 *
 * The property that makes this cheap is that it compares two READ-ONLY facts.
 * A flag in a table would work too, but a flag has to be cleared, and
 * something that must be cleared forces a write path from a Worker into the
 * database. Nothing here is cleared, so every Worker stays read-only and no
 * secret key exists to be misused.
 *
 * KEEP-ALIVE falls out of it. Free-tier projects pause after 7 days of
 * inactivity and are restored by hand; the poll reads Supabase 144 times a
 * day. That read happens FIRST on every invocation and is never skipped for
 * any reason -- not a failing build, not an unreachable site. A fortnight of
 * broken deploys must not also cost a paused database.
 *
 * THE DAILY REBUILD STAYS. Events falling into the past change the agenda and
 * move no checksum: time passing is not a row anyone updates. Nothing in this
 * loop can see it, so 03:15 rebuilds unconditionally.
 *
 * Crons are UTC -- Cloudflare has no timezone option -- so 03:15 is 05:15 in
 * Paris in summer and 04:15 in winter. The hour does not matter. Do not
 * "fix" the drift.
 */

const DAILY_CRON = '15 3 * * *';    // must match wrangler.jsonc
const POLL_CRON = '*/10 * * * *';

const KV_KEY = 'rebuild:last';

/**
 * A SEPARATE key, not a field in the rebuild state. The rebuild's record is
 * rewritten on every trigger and on the daily job; folding a watermark into
 * it would mean a rebuild silently resetting what the alert remembers, and
 * the failure would look like "Telegram is broken" rather than "two things
 * share one row".
 */
const NOTIFY_KEY = 'notify:pending';

/** Where the queue lives, for the message to be actionable on a phone. */
const QUEUE_URL = 'https://editor.nissartango.fr/queue/';

/**
 * Backoff for a checksum that has been triggered before and is STILL drifting
 * -- which means the build it asked for did not fix anything, i.e. it failed.
 * Left alone, a failing build re-fires every ten minutes: 144 builds a day
 * against a free-tier monthly allowance a build eats about a minute of.
 *
 * A DIFFERENT checksum is not subject to any of this. It means somebody has
 * published new content since the last trigger, and making them wait out a
 * cooldown would turn the ten-minute promise into a forty-minute one.
 */
const BACKOFF_MINUTES = [30, 60, 120, 240, 360];

const backoffFor = (attempts) =>
  BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length) - 1] ?? 30;

/**
 * The database's current answer, through the same view and the same public
 * key the build uses. This IS the keep-alive: if it fails, the build would
 * have failed too.
 */
export async function readDatabaseChecksum(env, fetchImpl = fetch) {
  const url = `${env.SUPABASE_URL}/rest/v1/content_checksum?select=*`;
  const res = await fetchImpl(url, {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
    },
  });
  if (!res.ok) {
    throw new Error(`content_checksum read failed: ${res.status} ${await res.text()}`);
  }
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row?.checksum) throw new Error('content_checksum returned no checksum');
  return row;
}

/**
 * The moderation queue, as two numbers.
 *
 * A SECOND READ AND NOT A WIDER FIRST ONE. content_checksum is computed over
 * the approved-only _public views, so nothing it returns moves when an event
 * is submitted -- see 20261214120000, which adds this view for exactly that
 * reason. Keeping them apart also keeps the keep-alive honest: the rebuild
 * loop still rises and falls on content_checksum alone.
 */
export async function readModerationPulse(env, fetchImpl = fetch) {
  const url = `${env.SUPABASE_URL}/rest/v1/moderation_pulse?select=*`;
  const res = await fetchImpl(url, {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
    },
  });
  if (!res.ok) {
    throw new Error(`moderation_pulse read failed: ${res.status} ${await res.text()}`);
  }
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row) throw new Error('moderation_pulse returned no row');
  return row;
}

/**
 * Should this tick say anything?
 *
 * THE WATERMARK IS A TIMESTAMP, NOT A COUNT, and that is the whole design.
 * Approve one submission while another arrives inside the same ten-minute
 * window and n_pending is unchanged -- a poller watching the count would stay
 * silent about work nobody has seen. max(created_at) over the pending rows
 * only moves forward as work arrives.
 *
 * SILENCE WHEN THE QUEUE IS MERELY NON-EMPTY is deliberate. A queue you have
 * decided not to empty today is not news tomorrow morning, and a daily
 * reminder is how a channel gets muted.
 *
 * Pure, and exported, because every branch here is a thing worth asserting
 * without a network.
 */
export function pendingVerdict(last, pulse) {
  const n = Number(pulse?.n_pending ?? 0);
  const at = pulse?.latest_pending_at ?? null;
  if (!n || !at) return { fire: false, n, why: 'queue empty' };
  if (!last?.at) return { fire: true, n, at, why: 'first alert' };
  const seen = Date.parse(last.at);
  const now = Date.parse(at);
  if (!Number.isFinite(now)) return { fire: false, n, why: `unparseable latest_pending_at ${at}` };
  if (Number.isFinite(seen) && now <= seen) {
    return { fire: false, n, why: 'nothing newer than the last alert' };
  }
  return { fire: true, n, at, why: 'newer submission' };
}

/** French, because the only reader is the maintainer. */
export function pendingMessage(n) {
  return n === 1
    ? `1 évènement attend dans la file.\n${QUEUE_URL}`
    : `${n} évènements attendent dans la file.\n${QUEUE_URL}`;
}

/**
 * Send one message, or say plainly that it could not.
 *
 * THE TOKEN IS IN THE URL, which is Telegram's design and not a choice here,
 * so nothing in this function may let it reach a log. A fetch failure can
 * carry the request URL in its message, so every error out of here is
 * rebuilt and then scrubbed. The repository is public and this Worker's logs
 * are not; neither is a reason to be casual with a credential.
 *
 * MISSING CREDENTIALS ARE NOT AN ERROR. Until `wrangler secret put` has been
 * run, the alert is simply off, and the rebuild loop must not start failing
 * because a feature has not been configured yet.
 */
export async function notifyTelegram(env, text, fetchImpl = fetch) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chat = env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return { sent: false, why: 'no TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID' };

  const scrub = (v) => String(v).split(token).join('<token>');
  let res;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
  } catch (err) {
    throw new Error(`telegram sendMessage failed: ${scrub(err?.message ?? err)}`);
  }
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch { /* the status is the useful half */ }
    throw new Error(`telegram sendMessage failed: ${res.status} ${scrub(body)}`);
  }
  return { sent: true };
}

/**
 * What the live site says it was built from.
 *
 * cache: 'no-store' AND a cache-busting parameter, belt and braces, alongside
 * the no-store rule in public/_headers. A cached copy of this file is the one
 * failure that makes the loop hostile instead of idle: it would report drift
 * that has already been fixed, every ten minutes, for as long as the cache
 * lives.
 *
 * A missing or unparseable file returns null, which reads as drift. That is
 * correct on the deploy that first introduces the endpoint, and it is held in
 * check by the same backoff as any other repeated trigger.
 */
export function projectRef(url) {
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  if (/^(127\.|localhost|\[?::1)/.test(host)) return 'local';
  return host.split('.')[0] || 'unknown';
}

export async function readDeployedChecksum(env, fetchImpl = fetch) {
  const url = `${env.SITE_URL}/build-info.json?t=${Date.now()}`;
  try {
    const res = await fetchImpl(url, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', pragma: 'no-cache' },
    });
    if (!res.ok) return { checksum: null, projectRef: null, reason: `HTTP ${res.status}` };
    const body = await res.json();
    return {
      checksum: body?.checksum ?? null,
      projectRef: body?.project_ref ?? null,
      reason: body?.checksum ? null : 'no checksum field',
    };
  } catch (err) {
    return { checksum: null, projectRef: null, reason: String(err) };
  }
}

/**
 * POST the deploy hook. No Authorization header: the id in the URL is the
 * credential, which is why it is a secret and not a var.
 */
export async function triggerRebuild(env, fetchImpl = fetch) {
  if (!env.DEPLOY_HOOK_URL) {
    throw new Error('DEPLOY_HOOK_URL is not set (wrangler secret put DEPLOY_HOOK_URL)');
  }
  const res = await fetchImpl(env.DEPLOY_HOOK_URL, { method: 'POST' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    throw new Error(`deploy hook failed: ${res.status} ${JSON.stringify(body)}`);
  }
  // Triggering again while a build is initialising returns the build already
  // in flight rather than starting a second one.
  return {
    ok: true,
    build: body.result?.build_uuid ?? null,
    alreadyRunning: Boolean(body.result?.already_exists),
  };
}

/**
 * Should a drift on `checksum` fire now, given what KV remembers?
 * Pure, so the policy is testable without a network or a clock.
 */
export function cooldownVerdict(last, checksum, now) {
  if (!last || last.checksum !== checksum) {
    return { fire: true, attempts: 1, why: 'new checksum' };
  }
  const waitMs = backoffFor(last.attempts ?? 1) * 60_000;
  const elapsed = now - (last.at ?? 0);
  if (elapsed >= waitMs) {
    return { fire: true, attempts: (last.attempts ?? 1) + 1, why: 'backoff elapsed' };
  }
  return {
    fire: false,
    attempts: last.attempts ?? 1,
    why: `same checksum still drifting after ${last.attempts ?? 1} attempt(s); ` +
         `${Math.ceil((waitMs - elapsed) / 60_000)} min of backoff left`,
  };
}

async function readState(env, key = KV_KEY) {
  if (!env.REBUILD_STATE) return null;
  try { return await env.REBUILD_STATE.get(key, 'json'); } catch { return null; }
}

async function writeState(env, state, key = KV_KEY) {
  if (!env.REBUILD_STATE) return;
  try { await env.REBUILD_STATE.put(key, JSON.stringify(state)); } catch { /* not worth failing over */ }
}

export default {
  async scheduled(event, env, ctx) {
    const errors = [];
    const now = Date.now();

    // 1. Always first, never skipped. Keep-alive and one half of the compare.
    let db = null;
    try {
      db = await readDatabaseChecksum(env);
      console.log(`database ok — ${db.checksum} (${db.n_events} events, ` +
                  `${db.n_organizers} organizers, ${db.n_exceptions} exceptions)`);
    } catch (err) {
      console.error(String(err));
      errors.push(err);
    }

    // 2. The moderation alert. BEFORE the daily branch, which returns early:
    //    a submission that lands overnight should not wait for the next poll
    //    just because the 03:15 tick came first. It is its own job -- its own
    //    view, its own KV key -- and it cannot stop a rebuild: a failure goes
    //    into `errors` and is thrown at the very end, like every other.
    //
    //    THE WATERMARK IS WRITTEN ONLY AFTER A SUCCESSFUL SEND. Writing it
    //    first would turn one Telegram outage into a submission nobody is
    //    ever told about, which is worse than a repeated alert.
    try {
      const pulse = await readModerationPulse(env);
      const seen = await readState(env, NOTIFY_KEY);
      const verdict = pendingVerdict(seen, pulse);
      if (!verdict.fire) {
        console.log(`queue: ${verdict.n} pending — silent (${verdict.why})`);
      } else {
        const r = await notifyTelegram(env, pendingMessage(verdict.n));
        if (r.sent) {
          await writeState(env, { at: verdict.at, n: verdict.n }, NOTIFY_KEY);
          console.log(`queue: ${verdict.n} pending — told (${verdict.why})`);
        } else {
          console.log(`queue: ${verdict.n} pending — not sent (${r.why})`);
        }
      }
    } catch (err) {
      console.error(String(err));
      errors.push(err);
    }

    // 3. The daily rebuild answers to nothing here: no drift check, no
    //    cooldown. It exists for the change this loop is blind to.
    if (event.cron === DAILY_CRON) {
      try {
        const r = await triggerRebuild(env);
        console.log(r.alreadyRunning
          ? `daily rebuild already running (${r.build})`
          : `daily rebuild queued (${r.build})`);
        if (db) await writeState(env, { at: now, checksum: db.checksum, attempts: 1, why: 'daily' });
      } catch (err) {
        console.error(String(err));
        errors.push(err);
      }
      if (errors.length) throw errors[0];
      return;
    }

    // 4. The poll.
    if (db) {
      const live = await readDeployedChecksum(env);
      if (live.checksum === db.checksum) {
        console.log('no drift');
      } else {
        const detail = live.checksum ?? `unavailable (${live.reason})`;

        // Two checksums from two different projects can never agree, and this
        // loop's answer to disagreement is to rebuild. Pointed at the wrong
        // project it would rebuild every cooldown window forever, slowly,
        // for as long as nobody looked -- so a mismatch STOPS the loop rather
        // than driving it. Throwing is deliberate: it marks the invocation
        // failed, which is the thing that surfaces in observability.
        const mine = projectRef(env.SUPABASE_URL);
        if (live.projectRef && live.projectRef !== mine) {
          throw new Error(
            `project mismatch: this Worker reads ${mine}, but the deployed ` +
            `site was built from ${live.projectRef}. No rebuild can reconcile ` +
            `that. Fix SUPABASE_URL in Cloudflare's BUILD variables or in ` +
            `workers/cron/wrangler.jsonc so both name one project.`);
        }

        const last = await readState(env);
        const verdict = cooldownVerdict(last, db.checksum, now);
        if (!verdict.fire) {
          console.log(`drift (site ${detail}) but holding off — ${verdict.why}`);
        } else {
          try {
            const r = await triggerRebuild(env);
            console.log(`drift (site ${detail} vs db ${db.checksum}) — ` +
                        `rebuild ${r.alreadyRunning ? 'already running' : 'queued'} ` +
                        `(${r.build}), ${verdict.why}, attempt ${verdict.attempts}`);
            await writeState(env, {
              at: now, checksum: db.checksum, attempts: verdict.attempts, why: verdict.why,
            });
          } catch (err) {
            console.error(String(err));
            errors.push(err);
          }
        }
      }
    }

    // Throwing marks the invocation failed, which is what makes it visible in
    // observability and alertable. Every job has already been attempted.
    if (errors.length) throw errors[0];
  },
};

export { DAILY_CRON, POLL_CRON, KV_KEY, NOTIFY_KEY, QUEUE_URL, BACKOFF_MINUTES };
