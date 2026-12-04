// `npm run dev:mock`: the app on made-up data (see supabase-client.ts), no sign-in needed.
import path from "path";
import { defineConfig, mergeConfig, type UserConfig } from "vite";
import base from "../../vite.config";

export default defineConfig(env =>
  mergeConfig(typeof base === "function" ? (base(env) as UserConfig) : base, {
    resolve: {
      alias: [{ find: "@/integrations/supabase/client", replacement: path.resolve(__dirname, "supabase-client.ts") }],
    },
  }),
);
