/* Ligação ao Supabase da utilizadora (preenchido quando a conta for criada).
   A "anon key" é pública por natureza: os dados ficam protegidos pelo login
   dela e pelas regras de acesso (Row Level Security) do servidor-sync/supabase.sql. */
window.DB = window.DB || {};
DB.SYNC_CONFIG = { url: 'https://hozbxjxdesryrvqqjktb.supabase.co', anonKey: 'sb_publishable_FWJeW_kHd3umbUOnpEvNog_2SK948Pd' };
