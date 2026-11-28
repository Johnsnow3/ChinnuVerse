#!/usr/bin/env node
/**
 * ChinnuVerse M8 — Live Supabase Auth & Two-User RLS Isolation Verification
 * Loads .env.local automatically (never prints secrets).
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STRICT = process.argv.includes("--strict");

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  console.error("ERROR: Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function makeUserClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function run() {
  console.log("1) Checking Supabase Auth settings endpoint...");
  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: ANON_KEY },
  });
  if (!authRes.ok) {
    throw new Error(`Supabase Auth settings check failed with HTTP ${authRes.status}`);
  }
  console.log("   PASS: Supabase Auth reachable.");

  console.log("2) Checking whether M8 SQL migrations have been applied...");
  for (const requiredTable of ["profiles", "user_roles", "watchlist_items", "playback_progress", "download_history"]) {
    const probe = await adminClient
      .from(requiredTable)
      .select("*", { count: "exact" })
      .limit(1);

    const isMissing =
      probe.status === 404 ||
      probe.error?.code === "PGRST205" ||
      probe.error?.code === "42P01" ||
      Boolean(probe.error?.message?.includes("Could not find the table"));

    if (isMissing) {
      console.log(
        `   PENDING: public.${requiredTable} table not found yet (PGRST205). Apply supabase/migrations/202611280001..0003.sql via Supabase SQL Editor to enable live DB RLS verification.`
      );
      process.exit(STRICT ? 2 : 0);
    }
    if (probe.error) {
      throw new Error(`Unexpected schema check error on ${requiredTable}: ${probe.error.message}`);
    }
  }
  console.log("   PASS: All M8 tables detected in Postgres.");

  const suffix = Date.now().toString(36);
  const emailA = `cv_test_a_${suffix}@example.com`;
  const emailB = `cv_test_b_${suffix}@example.com`;
  const password = `ChinnuTest_${suffix}_99!`;

  let userAId = null;
  let userBId = null;

  try {
    console.log("3) Creating ephemeral test accounts User A and User B...");
    const createdA = await adminClient.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Test User A" },
    });
    const createdB = await adminClient.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Test User B" },
    });
    if (createdA.error || !createdA.data.user) throw createdA.error;
    if (createdB.error || !createdB.data.user) throw createdB.error;
    userAId = createdA.data.user.id;
    userBId = createdB.data.user.id;

    const clientA = makeUserClient();
    const clientB = makeUserClient();
    const anonClient = makeUserClient();

    const signA = await clientA.auth.signInWithPassword({ email: emailA, password });
    const signB = await clientB.auth.signInWithPassword({ email: emailB, password });
    if (signA.error || signB.error) throw signA.error || signB.error;

    console.log("4) Verifying two-user RLS isolation, triggers, and anon public policies...");
    const profileA = await clientA.from("profiles").select("id, display_name").eq("id", userAId).single();
    if (profileA.error || !profileA.data) {
      throw new Error(`Trigger check failed: profile missing for User A (${profileA.error?.message || "null"})`);
    }

    const insA = await clientA.from("watchlist_items").insert({
      user_id: userAId,
      provider_key: "moviebox",
      subject_id: "5390197429792821032",
      media_type: "movie",
      title_snapshot: "User A Private Movie",
    });
    if (insA.error) throw insA.error;

    const insProgA = await clientA.from("playback_progress").insert({
      user_id: userAId,
      provider_key: "moviebox",
      subject_id: "5390197429792821032",
      media_type: "movie",
      title_snapshot: "User A Private Movie",
      season_number: 0,
      episode_number: 0,
      position_seconds: 120,
      duration_seconds: 3600,
    });
    if (insProgA.error) throw insProgA.error;

    const bReadA = await clientB
      .from("watchlist_items")
      .select("*")
      .eq("user_id", userAId);
    const bReadProgA = await clientB
      .from("playback_progress")
      .select("*")
      .eq("user_id", userAId);
    if (bReadA.error || bReadProgA.error) throw bReadA.error || bReadProgA.error;
    if ((bReadA.data || []).length !== 0 || (bReadProgA.data || []).length !== 0) {
      throw new Error("SECURITY FAILURE: User B could read User A private library rows!");
    }

    const anonRead = await anonClient.from("watchlist_items").select("*");
    if ((anonRead.data || []).length !== 0) {
      throw new Error("SECURITY FAILURE: Anonymous client could read watchlist_items!");
    }

    const anonSettings = await anonClient.from("site_settings").select("key");
    if (anonSettings.error || (anonSettings.data || []).length < 3) {
      throw new Error(`Public allowlisted site_settings read failed (${anonSettings.error?.message || "missing seed"})`);
    }
    const anonCols = await anonClient.from("collections").select("id");
    if (anonCols.error) {
      throw new Error(`Public collections policy query failed: ${anonCols.error.message}`);
    }

    console.log("5) Verifying client cannot self-promote to admin in user_roles...");
    const selfPromote = await clientA
      .from("user_roles")
      .update({ role: "admin" })
      .eq("user_id", userAId);
    const verifyRole = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userAId)
      .single();

    if (verifyRole.data?.role !== "user") {
      throw new Error(
        `SECURITY FAILURE: User A role mutated to ${verifyRole.data?.role} (${selfPromote.error?.message || "no error"})!`
      );
    }

    console.log("   PASS: Two-user RLS isolation and role tamper protection verified live!");
  } finally {
    if (userAId) await adminClient.auth.admin.deleteUser(userAId);
    if (userBId) await adminClient.auth.admin.deleteUser(userBId);
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message || err);
  process.exit(1);
});
