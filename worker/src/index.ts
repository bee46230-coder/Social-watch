export interface Env {
  APP_ORIGIN?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  DB?: D1Database;
}

const json = (data: unknown, status = 200, origin = "") =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      ...(origin ? { "access-control-allow-origin": origin, "vary": "Origin" } : {}),
    },
  });

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(",").map((part) => part.split("=", 2));
  const timestamp = parts.find(([key]) => key === "t")?.[1];
  const signatures = parts.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${rawBody}`),
  ));
  return signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature) || signature.length !== expected.length) return false;
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) {
      mismatch |= expected.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
    }
    return mismatch === 0;
  });
}

const isoFromUnix = (value: unknown): string | null =>
  typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000).toISOString()
    : null;

async function handleStripeWebhook(request: Request, env: Env): Promise<Response> {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.DB) {
    return json({ error: "webhook_not_configured" }, 503);
  }

  const rawBody = await request.text();
  const valid = await verifyStripeSignature(
    rawBody,
    request.headers.get("stripe-signature"),
    env.STRIPE_WEBHOOK_SECRET,
  );
  if (!valid) return json({ error: "invalid_signature" }, 400);

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_payload" }, 400);
  }
  if (typeof event?.id !== "string" || typeof event?.type !== "string") {
    return json({ error: "invalid_event" }, 400);
  }

  // Claim each verified event once. Concurrent duplicate deliveries cannot
  // apply the same subscription transition twice.
  const claimed = await env.DB.prepare(
    "INSERT OR IGNORE INTO stripe_webhook_events (event_id, event_type) VALUES (?, ?)",
  ).bind(event.id, event.type).run();
  if ((claimed.meta?.changes ?? 0) === 0) return json({ received: true, duplicate: true });

  try {
    const object = event.data?.object ?? {};
    const subscriptionId =
      typeof object.id === "string" && event.type.startsWith("customer.subscription.")
        ? object.id
        : typeof object.subscription === "string"
          ? object.subscription
          : object.subscription?.id;

    if (event.type === "customer.subscription.created" ||
        event.type === "customer.subscription.updated") {
      const userId = object.metadata?.user_id;
      const customerId = typeof object.customer === "string" ? object.customer : object.customer?.id;
      if (typeof userId === "string" && typeof customerId === "string" &&
          typeof object.id === "string" && typeof object.status === "string") {
        await env.DB.prepare(`
          INSERT INTO subscriptions
            (id, user_id, stripe_customer_id, stripe_subscription_id, status, trial_end, current_period_end, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
          ON CONFLICT(user_id) DO UPDATE SET
            stripe_customer_id = excluded.stripe_customer_id,
            stripe_subscription_id = excluded.stripe_subscription_id,
            status = excluded.status,
            trial_end = excluded.trial_end,
            current_period_end = excluded.current_period_end,
            updated_at = excluded.updated_at
        `).bind(
          `stripe_${object.id}`,
          userId,
          customerId,
          object.id,
          object.status,
          isoFromUnix(object.trial_end),
          isoFromUnix(object.current_period_end),
        ).run();
      }
    } else if (event.type === "customer.subscription.deleted" && typeof subscriptionId === "string") {
      await env.DB.prepare(
        "UPDATE subscriptions SET status = 'canceled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE stripe_subscription_id = ?",
      ).bind(subscriptionId).run();
    } else if (event.type === "invoice.payment_failed" && typeof subscriptionId === "string") {
      await env.DB.prepare(
        "UPDATE subscriptions SET status = 'past_due', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE stripe_subscription_id = ?",
      ).bind(subscriptionId).run();
    } else if (event.type === "invoice.paid" && typeof subscriptionId === "string") {
      await env.DB.prepare(
        "UPDATE subscriptions SET status = 'active', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE stripe_subscription_id = ? AND status = 'past_due'",
      ).bind(subscriptionId).run();
    }
  } catch {
    // Release the event claim so Stripe's retry can safely process it again.
    await env.DB.prepare("DELETE FROM stripe_webhook_events WHERE event_id = ?")
      .bind(event.id).run();
    return json({ error: "webhook_processing_failed" }, 500);
  }

  return json({ received: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.APP_ORIGIN && origin === env.APP_ORIGIN ? origin : "";

    if (url.pathname === "/api/stripe/webhook") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
      return handleStripeWebhook(request, env);
    }

    if (request.method === "OPTIONS") {
      if (!allowedOrigin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": allowedOrigin,
          "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
          "access-control-allow-headers": "content-type, authorization",
          "access-control-max-age": "600",
          "vary": "Origin",
        },
      });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "social-watch-api", stage: "foundation", authentication: "not-configured" }, 200, allowedOrigin);
    }

    if (url.pathname === "/api/v1/integrations" && request.method === "GET") {
      return json({
        integrations: [],
        message: "No social providers are enabled. Provider access requires approved official APIs and account-owner OAuth consent.",
      }, 200, allowedOrigin);
    }

    if (url.pathname.startsWith("/api/v1/")) {
      return json({
        error: "not_configured",
        message: "This endpoint is not enabled until authentication and authorization are implemented.",
      }, 501, allowedOrigin);
    }

    return json({ error: "not_found" }, 404, allowedOrigin);
  },
};
