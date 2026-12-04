#!/usr/bin/env node
/**
 * Bootstrap initial Super Admin account in Supabase Auth + profiles table.
 * Usage:
 *   npm run seed:admin
 * Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_FULL_NAME
 * from .env.local or process.env.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));
loadEnvFile(path.resolve(process.cwd(), ".env"));

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const fullName = process.env.ADMIN_FULL_NAME || "Pulse Super Admin";

if (!supabaseUrl || !serviceKey) {
  console.error("Error: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(1);
}

if (!email || !password) {
  console.error("Error: ADMIN_EMAIL and ADMIN_PASSWORD must be set in env or .env.local.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) {
    console.error("Failed to list users:", listErr.message);
    process.exit(1);
  }

  let user = listData.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );

  if (!user) {
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createErr || !created.user) {
      console.error("Failed to create admin user:", createErr?.message);
      process.exit(1);
    }
    user = created.user;
    console.log(`Created Supabase Auth user: ${email} (${user.id})`);
  } else {
    const { error: updateErr } = await supabase.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (updateErr) {
      console.error("Warning updating user password:", updateErr.message);
    } else {
      console.log(`Updated existing Supabase Auth user: ${email} (${user.id})`);
    }
  }

  const { error: profileErr } = await supabase.from("profiles").upsert({
    id: user.id,
    full_name: fullName,
    email,
    role: "admin",
    is_active: true,
  });

  if (profileErr) {
    console.error("Failed to upsert admin profile:", profileErr.message);
    process.exit(1);
  }

  console.log(`✓ Admin profile verified for ${email} (role: admin)`);
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});
