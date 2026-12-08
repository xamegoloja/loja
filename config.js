// =====================================================================================
// config.js — endereço do banco na nuvem e a chave PUBLICÁVEL
// -------------------------------------------------------------------------------------
// A chave publicável (sb_publishable_...) é feita para ficar exposta numa página web: sozinha ela não
// enxerga nada (regras de acesso do banco, nuvem/supabase/01_estrutura.sql). Só um PROPRIETÁRIO logado lê.
// NUNCA colocar aqui a chave SECRETA (sb_secret_...) nem o token de administração.
// =====================================================================================
window.NUVEM = {
  url: "https://ajwptzazhbrrbbxbirko.supabase.co",
  chave: "sb_publishable_ZiIjPz7YQQCo-kgfsv1_jA_CixIL4Zm",
  loja: "Loja Xamego"
};
