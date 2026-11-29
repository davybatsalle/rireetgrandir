window.RIRE_SUPABASE_CONFIG = {
  url: "https://dejdzjzwuyxorfpqeyyu.supabase.co",
  anonKey: "sb_publishable_UE70LA7fvDIfwPq3tyTJSQ_uPhrcU1J"
};

window.createRireSupabaseClient = function () {
  const { url, anonKey } = window.RIRE_SUPABASE_CONFIG;
  if (!url || !anonKey) return null;
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    throw new Error("La bibliothèque Supabase n'a pas pu être chargée.");
  }
  return window.supabase.createClient(url, anonKey);
};
