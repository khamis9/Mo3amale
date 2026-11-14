const required = ["GROQ_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const missing = required.filter(key => !process.env[key]?.trim());
const freeConfirmed = process.env.GROQ_FREE_TIER_CONFIRMED === "true";
const networkEnabled = process.env.INFERENCE_ALLOW_NETWORK === "true";
console.log(JSON.stringify({
  missingVariables: missing,
  freeAccountConfirmed: freeConfirmed,
  networkEnabled,
  localConfigurationReady: missing.length === 0 && freeConfirmed && networkEnabled,
  databaseStatus: "not_checked_by_this_command",
  endpointStatus: "not_checked_by_this_command",
  note: "No credentials printed, database contacted, or inference attempted. Database migration and free-plan endpoint access still require verification.",
}, null, 2));
