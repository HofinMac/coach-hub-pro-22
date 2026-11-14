-- Move from Lovable Cloud to our own Supabase project (docs/MIGRACE-SUPABASE.md):
-- point the push worker at send-push in the new project.
INSERT INTO private.app_config (key, value)
VALUES ('push_worker_url', 'https://vgkydxpfpnajmdfazcnb.supabase.co/functions/v1/send-push')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
