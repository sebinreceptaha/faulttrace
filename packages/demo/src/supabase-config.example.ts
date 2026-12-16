export const SUPABASE_URL = "https://YOUR_PROJECT_REF.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "YOUR_PUBLISHABLE_KEY";

export const REPORT_UPLOAD_URL = `${SUPABASE_URL}/rest/v1/error_reports`;

export const REPORT_UPLOAD_HEADERS = {
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
  Prefer: "return=minimal",
};
