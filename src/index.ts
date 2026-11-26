export interface Env { ASSETS: Fetcher; }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Keep one canonical public origin so the API's credentialed CORS policy is consistent.
    if (url.hostname === "socialwatch.net") {
      return Response.redirect("https://www.socialwatch.net" + url.pathname + url.search, 308);
    }

    return env.ASSETS.fetch(request);
  },
};
