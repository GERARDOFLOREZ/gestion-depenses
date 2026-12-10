import { createClient } from "npm:@supabase/supabase-js@2";

// Connexion de secours : un code de secours à usage unique remplace la 2FA perdue.
// Le code est vérifié, marqué utilisé, puis les facteurs 2FA du compte sont supprimés :
// la personne se reconnecte et configure une nouvelle 2FA (obligatoire pour Plus / Entreprise).
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "not_authenticated" }, 401);

  let code = "";
  try { code = String((await req.json()).code ?? ""); } catch { /* corps invalide */ }
  code = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 10) { await sleep(1000); return json({ error: "invalid_code" }, 400); }

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: row } = await admin
    .from("mfa_recovery_codes")
    .select("id")
    .eq("user_id", user.id)
    .eq("code_hash", hash)
    .is("used_at", null)
    .maybeSingle();
  if (!row) { await sleep(1000); return json({ error: "invalid_code" }, 400); }

  await admin.from("mfa_recovery_codes").update({ used_at: new Date().toISOString() }).eq("id", row.id);
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
  for (const f of factors?.factors ?? []) {
    await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: user.id });
  }
  // les codes restants sont liés à l'ancienne 2FA : on les supprime
  await admin.from("mfa_recovery_codes").delete().eq("user_id", user.id);
  return json({ ok: true });
});
