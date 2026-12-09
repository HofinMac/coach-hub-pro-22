// Deletes the signed-in user's account (App Store 5.1.1(v), Google Play, GDPR art. 17):
// releases seats they hold in future lessons, removes their files from Storage and
// deletes the auth user; the database removes the rest (ON DELETE CASCADE).
// The caller must confirm with body { confirm: "SMAZAT" }.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKETS = ["profile-assets", "certificates"];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any
async function removeFolder(admin: any, bucket: string, prefix: string): Promise<number> {
  let removed = 0;
  const { data: entries, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw error;
  const files: string[] = [];
  for (const e of entries ?? []) {
    const path = `${prefix}/${e.name}`;
    if (e.id === null) removed += await removeFolder(admin, bucket, path);
    else files.push(path);
  }
  if (files.length) {
    const { error: rmError } = await admin.storage.from(bucket).remove(files);
    if (rmError) throw rmError;
    removed += files.length;
  }
  return removed;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing authorization" }, 401);
    const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: "Invalid session" }, 401);

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== "SMAZAT") return json({ error: "Confirmation required" }, 400);

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { error: prepError } = await admin.rpc("prepare_account_deletion", { _user_id: user.id });
    if (prepError) throw prepError;

    let files = 0;
    for (const bucket of BUCKETS) files += await removeFolder(admin, bucket, user.id);

    const { error: delError } = await admin.auth.admin.deleteUser(user.id);
    if (delError) throw delError;

    console.log(`delete-account: removed user ${user.id} and ${files} files`);
    return json({ deleted: true });
  } catch (err) {
    console.error("delete-account error:", err);
    return json({ error: "Unexpected error" }, 500);
  }
});
