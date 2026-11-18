export interface Env {
  APP_ORIGIN?: string;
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.APP_ORIGIN && origin === env.APP_ORIGIN ? origin : "";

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
