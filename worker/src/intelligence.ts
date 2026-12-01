type IntelligenceEnv = { DB: D1Database };
type User = { id: string; email: string; display_name: string };
const respond = (data: unknown, status = 200, origin = "") =>
  new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" } : {})
  }});
const makeId = () => crypto.randomUUID();
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, "0")).join("");
};
async function workspaceFor(env: IntelligenceEnv, userId: string) {
  return env.DB.prepare(`SELECT w.id FROM workspaces w
    JOIN workspace_members m ON m.workspace_id=w.id
    WHERE m.user_id=? AND m.consent_status='active'
    ORDER BY CASE WHEN m.role='owner' THEN 0 ELSE 1 END LIMIT 1`).bind(userId).first<{id:string}>();
}
const providers = new Set(["facebook", "instagram", "x", "linkedin", "other"]);
const interactions = new Set(["comment", "reply", "mention", "tag", "like", "repost", "follow", "other"]);
export async function handleIntelligence(req: Request, env: IntelligenceEnv, user: User, origin: string): Promise<Response> {
  const workspace = await workspaceFor(env, user.id);
  if (!workspace) return respond({ error: "workspace_not_found" }, 404, origin);

  if (req.method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    const provider = String(body.provider || "").toLowerCase();
    const interaction = String(body.interaction_type || "").toLowerCase();
    const handle = String(body.counterpart_handle || "").trim().replace(/^@/, "").toLowerCase();
    const observedAt = String(body.observed_at || "");
    const source = String(body.source_url || "").trim();
    if (!providers.has(provider) || !interactions.has(interaction) ||
        !/^[a-z0-9._-]{1,100}$/i.test(handle) || !Number.isFinite(Date.parse(observedAt)) ||
        !source || source.length > 2048) {
      return respond({ error: "invalid_observation", message: "Provide a supported platform, interaction type, public handle, date, and HTTPS source link." }, 400, origin);
    }
    let parsed: URL;
    try { parsed = new URL(source); } catch { return respond({ error: "invalid_source_url" }, 400, origin); }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
        ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.toLowerCase())) {
      return respond({ error: "https_public_source_required" }, 400, origin);
    }
    // Store only structured metadata and a source reference, never private messages or scraped page content.
    const payload = {
      counterpart_handle: handle,
      interaction_type: interaction,
      evidence_status: "owner_submitted_unverified",
      matching_basis: "normalized_handle_string_only"
    };
    const id = makeId();
    const canonical = JSON.stringify({ id, workspace_id: workspace.id, actor_user_id: user.id, provider, source_url: parsed.toString(), observed_at: new Date(observedAt).toISOString(), payload });
    await env.DB.prepare(`INSERT INTO observations
      (id,workspace_id,actor_user_id,provider,source_url,observed_at,capture_method,payload_json,provenance_hash)
      VALUES(?,?,?,?,?,?,'owner_submitted_public_reference',?,?)`)
      .bind(id, workspace.id, user.id, provider, parsed.toString(), new Date(observedAt).toISOString(), JSON.stringify(payload), await sha256(canonical)).run();
    await env.DB.prepare(`INSERT INTO audit_events(id,workspace_id,actor_user_id,action,target_type,target_id,metadata_json)
      VALUES(?,?,?,'intelligence.observation_added','observation',?,?)`)
      .bind(makeId(), workspace.id, user.id, id, JSON.stringify({ provider, interaction_type: interaction })).run();
    return respond({ ok: true, id, evidence_status: "owner_submitted_unverified" }, 201, origin);
  }

  if (req.method === "GET") {
    const rows = await env.DB.prepare(`SELECT id,provider,source_url,observed_at,captured_at,payload_json,provenance_hash
      FROM observations WHERE workspace_id=? ORDER BY observed_at DESC LIMIT 500`).bind(workspace.id).all<any>();
    const groups = new Map<string, any>();
    for (const row of rows.results || []) {
      let p: any = {};
      try { p = JSON.parse(row.payload_json || "{}"); } catch {}
      const handle = String(p.counterpart_handle || "");
      if (!handle) continue;
      const provider = String(row.provider || "unknown").toLowerCase();
      // Keep observations isolated by provider: identical handles across platforms are not identity evidence.
      const key = provider + ":" + handle.toLowerCase();
      if (!groups.has(key)) groups.set(key, { counterpart_handle: handle, interaction_count: 0, provider, platforms: new Set<string>([provider]), interaction_types: new Set<string>(), first_observed_at: row.observed_at, last_observed_at: row.observed_at, evidence: [] });
      const g = groups.get(key);
      g.interaction_count++;
      g.platforms.add(provider);
      g.interaction_types.add(p.interaction_type || "unknown");
      if (row.observed_at < g.first_observed_at) g.first_observed_at = row.observed_at;
      if (row.observed_at > g.last_observed_at) g.last_observed_at = row.observed_at;
      if (g.evidence.length < 20) g.evidence.push({ id: row.id, provider: row.provider, interaction_type: p.interaction_type || "unknown", observed_at: row.observed_at, source_url: row.source_url, evidence_status: p.evidence_status || "unverified" });
    }
    const patterns = [...groups.values()].map(g => {
      const platforms = [...g.platforms], types = [...g.interaction_types];
      const confidence = g.interaction_count >= 5 ? "repeated_observations_same_platform" :
        g.interaction_count >= 2 ? "repeated_observations_same_platform" : "single_observation";
      return { ...g, platforms, interaction_types: types, confidence,
        interpretation: "These are owner-submitted observations for a handle on this platform only. Social Watch does not match handles across platforms or infer identity, relationships, intent, or private contact." };
    }).sort((a,b)=>b.interaction_count-a.interaction_count);
    return respond({ generated_at: new Date().toISOString(), observation_count: (rows.results || []).length, patterns, methodology: {
      basis: "owner-submitted public source references",
      identity_resolution: "no cross-platform identity resolution; groups are isolated by platform and normalized handle",
      verification: "source links are not independently fetched or verified",
      limitations: ["No private messages or private account data are collected.", "A matching handle is not identity proof.", "Interaction patterns do not establish a personal relationship or intent."]
    } }, 200, origin);
  }
  return respond({ error: "method_not_allowed" }, 405, origin);
}
