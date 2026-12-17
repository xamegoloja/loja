// =====================================================================================
// app.js — SISTEMA WEB DOS PROPRIETÁRIOS — consulta (fase 2) e base das alterações pela web (alteracoes.js)
// -------------------------------------------------------------------------------------
// O QUE FAZ: login do proprietário e telas de consulta (início, vendas, sessões de caixa, produtos,
// contas a receber, contas a pagar) lendo a CÓPIA que o servidor da loja manda para o Supabase. As alterações
// (grupos e produtos, só com a loja desligada) ficam em alteracoes.js e viram PEDIDOS que a loja aplica ao ligar.
// QUEM CHAMA: index.html (publicado no GitHub Pages).
// VISUAL: usa as mesmas classes do sistema da loja (css/site.css é cópia do sistema): .cabecalho, .indicadores,
//   .painel, .tabela, .selo, .barra-busca, .dialogo... e os mesmos ícones (Navegacao/Icones.cs) e temas.
// REGRAS:
//   - Só quem está na tabela "proprietario" da nuvem enxerga os dados (regra no próprio banco, RLS).
//   - Detalhe (venda a venda, movimentos) só dos últimos 2 MESES; períodos maiores usam os resumos por dia.
//   - Totais de venda: só vendas FINALIZADAS (canceladas aparecem à parte).
//   - Preço atual = promoção se estiver no período; à vista = preço à vista, ou preço − desconto à vista %
//     (mesma ideia de VendaRepository.PrecoAtual / PrecoVistaAtual do sistema da loja).
// =====================================================================================
"use strict";

const sb = supabase.createClient(NUVEM.url, NUVEM.chave);
const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------------ ícones (os mesmos de Navegacao/Icones.cs)
const ICONES = {
  "inicio": "<path d='M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-6h-5.6v6H5A1.5 1.5 0 0 1 3.5 19z'/>",
  "vendas": "<path d='M3 4h2.5l2.2 10.5h10.6L20.5 7H6.6'/><circle cx='9' cy='19' r='1.5'/><circle cx='17' cy='19' r='1.5'/>",
  "caixa": "<rect x='3.5' y='11' width='17' height='8.5' rx='1.5'/><path d='M6.5 11V5.5A1.5 1.5 0 0 1 8 4h8a1.5 1.5 0 0 1 1.5 1.5V11M9.5 7.5h5M8 15h8'/>",
  "produtos": "<path d='M12 3.2 3.8 7.4v9.2L12 20.8l8.2-4.2V7.4z'/><path d='M3.8 7.4 12 11.6l8.2-4.2M12 11.6v9.2'/>",
  "contas-receber": "<path d='M6 3.5h12v17l-2.5-1.5-2 1.5-1.5-1.5-1.5 1.5-2-1.5L6 20.5z'/><path d='M9.5 8.5h5M9.5 12h5M9.5 15.5h3'/>",
  "contas-pagar": "<rect x='3' y='5' width='18' height='14' rx='2'/><path d='M3 10h18M7 15h4'/>",
  "recebimento": "<rect x='3' y='6' width='18' height='12' rx='2'/><path d='M8 12l2.5 2.5L16 9'/>",
  "relatorios": "<path d='M4.5 20.5h15M7 17V11M12 17V6M17 17v-4'/>",
  "busca": "<circle cx='10.5' cy='10.5' r='6'/><path d='m15 15 5 5'/>",
  "menu": "<path d='M4 6.5h16M4 12h16M4 17.5h16'/>",
  "sol": "<circle cx='12' cy='12' r='4'/><path d='M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4M18.7 18.7l-1.4-1.4M6.7 6.7 5.3 5.3'/>",
  "olho": "<path d='M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z'/><circle cx='12' cy='12' r='3'/>",
  "lua": "<path d='M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z'/>",
  "monitor-tema": "<rect x='3' y='4' width='18' height='12' rx='2'/><path d='M8.5 20h7M12 16v4M12 4v12' /><path d='M12 4h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7z' fill='currentColor' stroke='none' opacity='.35'/>",
  "sair": "<path d='M14 4.5h4A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-4M9.5 16.5 5 12l4.5-4.5M5 12h10'/>",
  "ok": "<circle cx='12' cy='12' r='8.5'/><path d='m8.3 12.2 2.5 2.5 5-5'/>",
  "alerta": "<path d='M12 4 2.8 19.5h18.4z'/><path d='M12 10v4.5M12 17.3v.2'/>",
  "relogio": "<circle cx='12' cy='12' r='8.5'/><path d='M12 7.5V12l3 2'/>",
  "grupos-produtos": "<path d='M3.5 7A1.5 1.5 0 0 1 5 5.5h4.2l2 2H19A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z'/>",
  "mais": "<path d='M12 5v14M5 12h14'/>",
  "movimento": "<path d='M4 7h13l-3-3M20 17H7l3 3'/>",
  "inativo": "<circle cx='12' cy='12' r='8.5'/><path d='M8.5 12h7'/>",
  "lixeira": "<path d='M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5'/>",
  "editar": "<path d='M4 20h4L19 9l-4-4L4 16z'/><path d='m13.5 6.5 4 4'/>",
  "conferencia-estoque": "<rect x='6' y='3' width='12' height='18' rx='2'/><path d='M9 10l2 2 4-4M9 16h6'/>",
  "bloqueio": "<circle cx='12' cy='12' r='8.5'/><path d='M6 6l12 12'/>",
  "reajuste": "<path d='M18.5 5.5 5.5 18.5'/><circle cx='7.5' cy='7.5' r='2.5'/><circle cx='16.5' cy='16.5' r='2.5'/>",
  "compras": "<path d='M12 3v10'/><path d='m8 9 4 4 4-4'/><path d='M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4'/>",
};
const ico = (nome, tam = 20) =>
  `<svg class='ico' width='${tam}' height='${tam}' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>${ICONES[nome] || ""}</svg>`;
// troca os <i data-ico="..."> do index.html pelo desenho
document.querySelectorAll("i[data-ico]").forEach((i) => (i.outerHTML = ico(i.dataset.ico, Number(i.dataset.tam) || 20)));

// ------------------------------------------------------------------ tema (mesma regra do site.js do sistema)
function aplicarTema(escolha) {
  try { localStorage.setItem("loja.tema", escolha); } catch { /* navegador sem armazenamento: só não lembra */ }
  const t = escolha === "sistema" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro") : escolha;
  document.documentElement.setAttribute("data-tema", t);
  document.documentElement.setAttribute("data-tema-escolha", escolha);
  document.querySelectorAll("[data-tema-opcao]").forEach((b) => b.classList.toggle("escolhido", b.dataset.temaOpcao === escolha));
}
document.querySelectorAll("[data-tema-opcao]").forEach((b) => (b.onclick = () => { aplicarTema(b.dataset.temaOpcao); $("#tema").open = false; }));
aplicarTema(document.documentElement.getAttribute("data-tema-escolha") || "sistema");
// menu (data-menu) e cor (data-cor): escolha deste navegador; o desenho está no fim do css/site.css
function aplicarAparencia(menu, cor) {
  const raiz = document.documentElement;
  raiz.setAttribute("data-menu", menu); raiz.setAttribute("data-cor", cor);
  try { localStorage.setItem("loja.aparencia", `${menu}.${cor}`); } catch { /* sem armazenamento: só não lembra */ }
  document.querySelectorAll(".menu-grupo-titulo").forEach((t) => (menu === "cima" ? (t.tabIndex = 0) : t.removeAttribute("tabindex")));   // Tab abre o grupo
  document.querySelectorAll("[data-menu-opcao]").forEach((b) => b.classList.toggle("escolhido", b.dataset.menuOpcao === menu));
  document.querySelectorAll("[data-cor-opcao]").forEach((b) => b.classList.toggle("escolhido", b.dataset.corOpcao === cor));
}
document.querySelectorAll("[data-menu-opcao]").forEach((b) => (b.onclick = () => aplicarAparencia(b.dataset.menuOpcao, document.documentElement.dataset.cor)));
document.querySelectorAll("[data-cor-opcao]").forEach((b) => (b.onclick = () => aplicarAparencia(document.documentElement.dataset.menu, b.dataset.corOpcao)));
aplicarAparencia(document.documentElement.dataset.menu, document.documentElement.dataset.cor);
// abrir o menu completo (celular e menu estreito); clique fora ou Esc fecha
document.addEventListener("click", (e) => {
  if (e.target.closest("#btn-menu, [data-abrir-menu]")) document.body.classList.toggle("menu-aberto");
  else if (!e.target.closest("#menu")) document.body.classList.remove("menu-aberto");
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { document.body.classList.remove("menu-aberto"); if (document.activeElement?.closest("#menu")) document.activeElement.blur(); } });

// ------------------------------------------------------------------ formatação
const h = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const R = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const N = (v, d = 0) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const Q = (v) => N(v, Number(v) % 1 ? 3 : 0);                    // quantidade: casas só se for fracionada
const D = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const DH = (s) => (s ? D(s) + " " + String(s).slice(11, 16) : "");
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoje = () => iso(new Date());
const somaDias = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
const somaMeses = (s, n) => { const d = new Date(s + "T12:00:00"); d.setMonth(d.getMonth() + n); return iso(d); };
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = (s) => DIAS[new Date(s + "T12:00:00").getDay()];
const soma = (lista, campo) => lista.reduce((t, x) => t + (Number(x[campo]) || 0), 0);
const corte2Meses = () => somaMeses(hoje(), -2);
const selo = (texto, cor) => `<span class="selo selo-${cor}">${h(texto)}</span>`;

// ------------------------------------------------------------------ leitura da nuvem
// Busca TODAS as linhas (a API devolve no máximo 1000 por vez). "montar" cria a consulta de novo a cada página.
// ORDEM FIXA (11/12/2026): página a página sem ordem, o banco pode devolver linhas repetidas e pular outras
// (aconteceu no relatório de produtos: faltaram itens). Por isso toda consulta ganha, no fim da ordem, a chave
// da tabela (CHAVES abaixo) — a ordem pedida pela tela continua valendo, a chave só desempata.
const CHAVES = {
  loja_status: "id", proprietario: "user_id", grupo_produto: "grupo_id", produto: "produto_id", funcionario: "funcionario_id",
  forma_pagamento: "forma_id", terminal: "terminal_id", fornecedor: "fornecedor_id", venda: "venda_id", venda_item: "venda_item_id",
  venda_pagamento: "venda_pagamento_id", movimento_estoque: "movimento_id", resumo_venda_dia: "data", resumo_venda_forma: "data,forma_id",
  resumo_venda_vendedor: "data,vendedor_id", resumo_venda_grupo: "data,grupo_id", caixa_sessao: "sessao_id",
  caixa_movimento: "sessao_id,operacao,natureza,forma_id", caixa_fechamento: "sessao_id,forma_id", resumo_caixa_dia: "data,operacao,natureza,forma_id",
  receber_cliente: "cliente_id", recebimento: "recebimento_id", compra: "compra_id", compra_item: "compra_item_id", conta_pagar: "conta_id",
  alteracao: "id", produto_fornecedor: "produto_id,fornecedor_id", produto_codigo_barras: "codigo_barras",
  produto_fornecedor_codigo: "fornecedor_id,codigo_no_fornecedor", categoria_pagar: "categoria_pagar_id", parametro: "chave", receber_vencimento: "mes",
};
function comChave(q) {
  const tabela = q.url?.pathname?.split("/").pop();
  for (const col of (CHAVES[tabela] || "").split(",").filter(Boolean)) q = q.order(col);
  return q;
}
async function todas(montar) {
  let saida = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await comChave(montar()).range(i, i + 999);
    if (error) throw error;
    saida = saida.concat(data);
    if (data.length < 1000) return saida;
  }
}
async function uma(consulta) {
  const { data, error } = await consulta;
  if (error) throw error;
  return data;
}

// Busca de produto por código de barras: o principal (produto.codigo_barras) ou um dos outros, as CORES do mesmo produto
// (produto_codigo_barras — nuvem/supabase/06_varios_codigos_web.sql). Devolve o filtro para usar em q.or(...).
// Usada em toda busca da página: app.js, estoque.js, precos.js e compras.js. "cod" só pode ter números.
async function filtroBarras(cod) {
  const x = await uma(sb.from("produto_codigo_barras").select("produto_id").eq("codigo_barras", cod));
  return `codigo_barras.eq.${cod}` + (x.length ? `,produto_id.in.(${x.map((i) => i.produto_id).join(",")})` : "");
}

// Cadastros pequenos (nomes de formas, funcionários, grupos, caixas, fornecedores): lidos uma vez.
let CAD = null;
async function cadastros() {
  if (CAD) return CAD;
  const mapa = (l, id) => Object.fromEntries(l.map((x) => [x[id], x]));
  const [f, fu, g, t, fo] = await Promise.all([
    todas(() => sb.from("forma_pagamento").select("forma_id,descricao,tipo")),
    todas(() => sb.from("funcionario").select("funcionario_id,nome")),
    todas(() => sb.from("grupo_produto").select("grupo_id,descricao")),
    todas(() => sb.from("terminal").select("terminal_id,descricao")),
    todas(() => sb.from("fornecedor").select("fornecedor_id,nome,nome_fantasia")),
  ]);
  CAD = { forma: mapa(f, "forma_id"), func: mapa(fu, "funcionario_id"), grupo: mapa(g, "grupo_id"),
          term: mapa(t, "terminal_id"), forn: mapa(fo, "fornecedor_id") };
  return CAD;
}
const nomeForma = (id) => CAD?.forma[id]?.descricao ?? `forma ${id}`;
const nomeFunc = (id) => (id ? CAD?.func[id]?.nome ?? `nº ${id}` : "(sem vendedor)");
const nomeGrupo = (id) => CAD?.grupo[id]?.descricao ?? "";
const nomeTerm = (id) => CAD?.term[id]?.descricao ?? `caixa ${id}`;
const nomeForn = (id) => (id ? CAD?.forn[id]?.nome_fantasia || CAD?.forn[id]?.nome || `nº ${id}` : "");

// ------------------------------------------------------------------ peças de tela (classes do site.css)
const cabecalho = (titulo, sub = "") => `<div class="cabecalho"><div><h1>${h(titulo)}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>`;
const indicador = (icone, cor, rotulo, valor, extra = "") => `
  <div class="indicador"><span class="indicador-ico ${cor}">${ico(icone)}</span>
    <div><div class="indicador-rotulo">${h(rotulo)}</div><div class="indicador-valor">${valor}</div>${extra ? `<div class="indicador-extra">${extra}</div>` : ""}</div></div>`;
const indicadores = (...l) => `<div class="indicadores">${l.join("")}</div>`;

// colunas: [{t: título, n: número (alinha à direita), q: texto que quebra linha}]
// linhas: [{cel: [...html], cls, attr}]; rodape: [...html] (opcional)
function tabela(colunas, linhas, rodape, titulo = "") {
  const th = colunas.map((c) => `<th class="${c.n ? "num" : ""}">${h(c.t)}</th>`).join("");
  const tr = linhas.map((l) => `<tr class="${l.cls || ""}" ${l.attr || ""}>${l.cel.map((v, i) => `<td class="${colunas[i]?.n ? "num" : ""}${colunas[i]?.q ? " quebra" : ""}">${v ?? ""}</td>`).join("")}</tr>`).join("");
  const tf = rodape ? `<tfoot><tr>${rodape.map((v, i) => `<th class="${colunas[i]?.n ? "num" : ""}">${v ?? ""}</th>`).join("")}</tr></tfoot>` : "";
  return `${titulo ? `<div class="titulo-secao">${titulo}</div>` : ""}
    <div class="painel painel-tabela"><div class="tabela-rolagem"><table class="tabela tabela-web">
      <thead><tr>${th}</tr></thead>
      <tbody>${tr || `<tr><td colspan="${colunas.length}" class="vazio">Nada encontrado.</td></tr>`}</tbody>${tf}
    </table></div></div>`;
}
function barras(dias) {   // dias: [{data, total}] em ordem
  const max = Math.max(1, ...dias.map((d) => d.total));
  const b = dias.map((d) => `<div style="height:${(100 * d.total) / max}%" title="${D(d.data)} (${diaSemana(d.data)}): ${R(d.total)}"></div>`).join("");
  return `<div class="barras">${b}</div><div class="barras-legenda"><span>${D(dias[0]?.data)}</span><span>${D(dias.at(-1)?.data)}</span></div>`;
}
function abrir(titulo, html) {
  $("#janela-titulo").textContent = titulo;
  $("#janela-corpo").innerHTML = html;
  $("#janela").showModal();
}
$("#janela-fechar").onclick = () => $("#janela").close();
const agrupa = (l, chave, campos) => {
  const m = {};
  for (const x of l) { const k = x[chave]; m[k] ??= { [chave]: k }; for (const c of campos) m[k][c] = (m[k][c] || 0) + Number(x[c] || 0); }
  return Object.values(m);
};

// ------------------------------------------------------------------ login
async function iniciar() {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await entrar(); else mostrarLogin();
  } catch (err) {
    // sessão vencida, sem internet...: volta para o login com o motivo em vez de deixar a tela em branco
    mostrarLogin("Não foi possível entrar: " + (err.message || err));
  }
}
function mostrarLogin(msg = "") {
  $("#tela-app").hidden = true;
  $("#tela-login").hidden = false;
  $("#msg-login").textContent = msg;
  $("#email").focus();
}
$("#form-login").onsubmit = async (e) => {
  e.preventDefault();
  $("#msg-login").textContent = "";
  const btn = e.submitter; if (btn) btn.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#senha").value });
  if (btn) btn.disabled = false;
  if (error) { $("#msg-login").textContent = "E-mail ou senha incorretos."; return; }
  $("#senha").value = "";
  try { await entrar(); } catch (err) { mostrarLogin("Não foi possível entrar: " + (err.message || err)); }
};
$("#sair").onclick = async () => { await sb.auth.signOut(); CAD = null; mostrarLogin(); };

async function entrar() {
  // confere se o usuário é proprietário (a tabela só mostra a própria linha a quem é)
  const { data: { user } } = await sb.auth.getUser();
  const dono = user ? await uma(sb.from("proprietario").select("nome").eq("user_id", user.id)) : [];
  if (!dono.length) { await sb.auth.signOut(); mostrarLogin("Este usuário não tem acesso. Fale com o Felipe."); return; }
  $("#usuario-nome").textContent = dono[0].nome;
  $("#usuario-inicial").textContent = dono[0].nome.slice(0, 1).toUpperCase();
  $("#usuario-email").textContent = user.email;
  $("#tela-login").hidden = true;
  $("#tela-app").hidden = false;
  statusLoja();
  setInterval(statusLoja, 60000);
  mostrarAba(location.hash.slice(1) || "painel");
}

// Situação da loja na barra do topo: ligada / desligada / sem sinal, e até quando os dados estão em dia
async function statusLoja() {
  try {
    const [s] = await uma(sb.from("loja_status").select("*"));
    if (!s) return;
    const minutos = s.ultimo_sinal ? (Date.now() - new Date(s.ultimo_sinal).getTime()) / 60000 : 9999;
    let st;
    if (s.situacao === "LIGADO" && minutos <= 5) st = selo("Loja ligada", "verde");
    else if (s.situacao === "LIGADO") st = selo("Sem sinal desde " + new Date(s.ultimo_sinal).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }), "laranja");
    else st = selo("Loja desligada", "cinza");
    // com a loja desligada, o proprietário pode pedir alterações (alteracoes.js; a regra é do banco: pode_alterar)
    const pode = await atualizarPode();
    $("#status-loja").innerHTML = `${st}${pode ? selo("Alterações liberadas", "verde") : ""}<span class="dica-status">dados até ${DH(s.dados_ate)}</span>`;
  } catch { /* sem status: não impede o resto */ }
}

// ------------------------------------------------------------------ navegação (menu lateral)
const ABAS = {
  painel: ["Início", abaPainel], vendas: ["Vendas", abaVendas], caixa: ["Sessões de caixa", abaCaixa],
  produtos: ["Produtos", abaProdutos], receber: ["Contas a receber", abaReceber], pagar: ["Contas a pagar", abaPagar],
};
window.addEventListener("hashchange", () => mostrarAba(location.hash.slice(1)));
async function mostrarAba(nome) {
  if (!ABAS[nome]) nome = "painel";
  document.body.classList.remove("menu-aberto");
  if (document.activeElement?.closest("#menu")) document.activeElement.blur();       // menu "Em cima": recolhe o grupo aberto
  document.querySelectorAll(".menu-item[data-aba], .menu-rapido [data-aba]").forEach((a) => a.classList.toggle("ativo", a.dataset.aba === nome));
  $("#topo-titulo").textContent = ABAS[nome][0];
  // cada tela desenha num bloco novo: se o usuário trocar de tela antes de terminar de carregar, a resposta
  // atrasada cai no bloco antigo (já fora da página) e não sobrescreve a tela nova
  const c = document.createElement("div");
  c.innerHTML = `<div class="carregando">Carregando...</div>`;
  $("#conteudo").replaceChildren(c);
  try { await cadastros(); await ABAS[nome][1](c); }
  catch (err) { if (c.isConnected) c.innerHTML = `<div class="aviso aviso-erro">${ico("bloqueio", 18)}<span>Erro ao carregar: ${h(err.message || err)}</span></div>`; }
}
// Contador de pedidos por área da tela: só a resposta do ÚLTIMO pedido é desenhada
// (ex.: clicar "Mês passado" enquanto "Este mês" ainda carrega).
const pedidos = {};
const novoPedido = (area) => (pedidos[area] = (pedidos[area] || 0) + 1);
const atual = (area, n) => pedidos[area] === n;

// ================================================================== INÍCIO (painel)
async function abaPainel(c) {
  const ultimo = (await uma(sb.from("resumo_venda_dia").select("*").order("data", { ascending: false }).limit(1)))[0];
  const ini30 = somaDias(hoje(), -29);
  const iniMes = hoje().slice(0, 8) + "01";
  const iniMesAnt = somaMeses(iniMes, -12), fimMesAnt = somaMeses(hoje(), -12);
  const [dias30, mes, mesAnt, formas, vendedores, abertos, receber, pagar] = await Promise.all([
    todas(() => sb.from("resumo_venda_dia").select("data,total,qtd_vendas").gte("data", ini30).order("data")),
    todas(() => sb.from("resumo_venda_dia").select("total,qtd_vendas").gte("data", iniMes).lte("data", hoje())),
    todas(() => sb.from("resumo_venda_dia").select("total,qtd_vendas").gte("data", iniMesAnt).lte("data", fimMesAnt)),
    ultimo ? todas(() => sb.from("resumo_venda_forma").select("*").eq("data", ultimo.data)) : [],
    ultimo ? todas(() => sb.from("resumo_venda_vendedor").select("*").eq("data", ultimo.data)) : [],
    todas(() => sb.from("caixa_sessao").select("*").eq("situacao", "ABERTA")),
    todas(() => sb.from("receber_cliente").select("valor_aberto,valor_vencido")),
    todas(() => sb.from("conta_pagar").select("valor,vencimento").eq("situacao", "ABERTA")),
  ]);

  const porDia = Object.fromEntries(dias30.map((d) => [d.data, Number(d.total)]));
  const serie = [];
  for (let d = ini30; d <= hoje(); d = somaDias(d, 1)) serie.push({ data: d, total: porDia[d] || 0 });
  const tMes = soma(mes, "total"), tAnt = soma(mesAnt, "total");
  const varia = tAnt ? (tMes / tAnt - 1) * 100 : null;
  const pagar7 = pagar.filter((p) => p.vencimento <= somaDias(hoje(), 7));
  const tituloDia = ultimo ? (ultimo.data === hoje() ? "Hoje" : "Último dia com venda") + ` — ${D(ultimo.data)} (${diaSemana(ultimo.data)})` : "Sem vendas";

  c.innerHTML = `
    ${cabecalho("Início", "Resumo enviado pela loja. Clique no menu para ver os detalhes.")}
    <div class="titulo-secao">${h(tituloDia)}</div>
    ${ultimo ? indicadores(
      indicador("vendas", "azul", "Vendido", R(ultimo.total)),
      indicador("relatorios", "azul", "Vendas", N(ultimo.qtd_vendas), "ticket médio " + R(ultimo.total / (ultimo.qtd_vendas || 1))),
      indicador("produtos", "cinza", "Peças", N(ultimo.pecas)),
      indicador("bloqueio", ultimo.qtd_canceladas ? "vermelho" : "cinza", "Canceladas", N(ultimo.qtd_canceladas), R(ultimo.total_canceladas))) : ""}
    <div class="grade2">
      <div>${tabela([{ t: "Forma de pagamento" }, { t: "Vendas", n: 1 }, { t: "Valor", n: 1 }],
        formas.sort((a, b) => b.valor - a.valor).map((f) => ({ cel: [h(nomeForma(f.forma_id)), N(f.qtd), R(f.valor)] })),
        ["Total", N(soma(formas, "qtd")), R(soma(formas, "valor"))])}</div>
      <div>${tabela([{ t: "Vendedor" }, { t: "Vendas", n: 1 }, { t: "Total", n: 1 }],
        vendedores.sort((a, b) => b.total - a.total).map((v) => ({ cel: [h(nomeFunc(v.vendedor_id)), N(v.qtd_vendas), R(v.total)] })))}</div>
    </div>
    <div class="titulo-secao">Mês atual <span class="dica">até hoje</span></div>
    ${indicadores(
      indicador("vendas", "verde", "Vendido no mês", R(tMes),
        varia === null ? "" : `<span class="${varia >= 0 ? "positivo" : "negativo"}">${varia >= 0 ? "▲" : "▼"} ${N(Math.abs(varia), 1)}%</span> sobre o mesmo período do ano passado (${R(tAnt)})`),
      indicador("relatorios", "azul", "Vendas no mês", N(soma(mes, "qtd_vendas"))),
      indicador("contas-receber", "laranja", "A receber (em aberto)", R(soma(receber, "valor_aberto")), "vencido " + R(soma(receber, "valor_vencido"))),
      indicador("contas-pagar", "vermelho", "A pagar até 7 dias", R(soma(pagar7, "valor")), pagar7.length + " conta(s), contando as vencidas"))}
    <div class="titulo-secao">Vendas dos últimos 30 dias</div>
    <div class="painel">${barras(serie)}</div>
    ${tabela([{ t: "Caixa" }, { t: "Aberto em" }, { t: "Por" }, { t: "Fundo", n: 1 }],
      abertos.map((s) => ({ cel: [h(nomeTerm(s.terminal_id)), DH(s.aberta_em), h(nomeFunc(s.aberta_por)), R(s.valor_abertura)] })), null, "Caixas abertos")}`;
}

// ================================================================== VENDAS
async function abaVendas(c) {
  const h0 = hoje(), mes1 = h0.slice(0, 8) + "01";
  const atalhos = {
    "Hoje": [h0, h0], "Ontem": [somaDias(h0, -1), somaDias(h0, -1)], "7 dias": [somaDias(h0, -6), h0],
    "Este mês": [mes1, h0], "Mês passado": [somaMeses(mes1, -1), somaDias(mes1, -1)], "Este ano": [h0.slice(0, 4) + "-01-01", h0],
  };
  c.innerHTML = `
    ${cabecalho("Vendas", "Totais por período (todo o histórico) e lista venda a venda dos últimos 2 meses.")}
    <div class="painel barra-busca">
      <label class="campo-inline">De <input type="date" id="v-de" value="${mes1}"></label>
      <label class="campo-inline">Até <input type="date" id="v-ate" value="${h0}"></label>
      <button class="btn btn-primario" id="v-ver">${ico("busca", 18)} Ver</button>
      <div class="atalhos-periodo">${Object.keys(atalhos).map((k) => `<button class="btn btn-pequeno" data-atalho="${h(k)}">${h(k)}</button>`).join("")}</div>
    </div>
    <div id="v-res"></div>`;
  c.querySelectorAll("[data-atalho]").forEach((b) => (b.onclick = () => {
    [$("#v-de").value, $("#v-ate").value] = atalhos[b.dataset.atalho]; carregarVendas();
  }));
  $("#v-ver").onclick = carregarVendas;
  await carregarVendas();
}

async function carregarVendas() {
  const de = $("#v-de").value, ate = $("#v-ate").value, res = $("#v-res");
  if (!de || !ate || de > ate) { res.innerHTML = `<div class="aviso aviso-erro">${ico("bloqueio", 18)}<span>Período inválido.</span></div>`; return; }
  res.innerHTML = `<div class="carregando">Carregando...</div>`;
  const n = novoPedido("vendas");
  const f = (t) => todas(() => sb.from(t).select("*").gte("data", de).lte("data", ate));
  const temDetalhe = de >= corte2Meses();
  const [dias, formas, vend, grupos, lista] = await Promise.all([
    f("resumo_venda_dia"), f("resumo_venda_forma"), f("resumo_venda_vendedor"), f("resumo_venda_grupo"),
    temDetalhe ? todas(() => sb.from("venda").select("*").gte("data", de).lte("data", ate).order("data_hora", { ascending: false })) : [],
  ]);
  dias.sort((a, b) => a.data.localeCompare(b.data));
  const total = soma(dias, "total"), qtd = soma(dias, "qtd_vendas");
  const fAg = agrupa(formas, "forma_id", ["qtd", "valor"]).sort((a, b) => b.valor - a.valor);
  const vAg = agrupa(vend, "vendedor_id", ["qtd_vendas", "pecas", "total"]).sort((a, b) => b.total - a.total);
  const gAg = agrupa(grupos, "grupo_id", ["pecas", "total"]).sort((a, b) => b.total - a.total);
  const tf = soma(fAg, "valor");

  // pagamentos das vendas da lista ("Dinheiro 50,00 + PIX 20,00")
  const pags = {};
  if (lista.length) {
    const pl = await todas(() => sb.from("venda_pagamento").select("venda_id,forma_id,valor").gte("data", de).lte("data", ate));
    for (const p of pl) (pags[p.venda_id] ??= []).push(`${nomeForma(p.forma_id)} ${N(p.valor, 2)}`);
  }
  if (!atual("vendas", n)) return;     // já pediram outro período: esta resposta ficou velha

  res.innerHTML = `
    ${indicadores(
      indicador("vendas", "azul", "Vendido", R(total)),
      indicador("relatorios", "azul", "Vendas", N(qtd), "ticket médio " + R(total / (qtd || 1))),
      indicador("produtos", "cinza", "Peças", N(soma(dias, "pecas")), "descontos " + R(soma(dias, "desconto"))),
      indicador("bloqueio", soma(dias, "qtd_canceladas") ? "vermelho" : "cinza", "Canceladas", N(soma(dias, "qtd_canceladas")), R(soma(dias, "total_canceladas"))))}
    ${dias.length > 1 && dias.length <= 400 ? `<div class="titulo-secao">Vendas por dia</div><div class="painel">${barras(dias.map((d) => ({ data: d.data, total: Number(d.total) })))}</div>` : ""}
    <div class="grade2">
      <div>${tabela([{ t: "Forma de pagamento" }, { t: "Vendas", n: 1 }, { t: "Valor", n: 1 }, { t: "%", n: 1 }],
        fAg.map((x) => ({ cel: [h(nomeForma(x.forma_id)), N(x.qtd), R(x.valor), N((100 * x.valor) / (tf || 1), 1)] })), ["Total", "", R(tf), ""], "Por forma de pagamento")}</div>
      <div>${tabela([{ t: "Vendedor" }, { t: "Vendas", n: 1 }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }],
        vAg.map((x) => ({ cel: [h(nomeFunc(x.vendedor_id)), N(x.qtd_vendas), N(x.pecas), R(x.total)] })), null, "Por vendedor")}</div>
    </div>
    ${tabela([{ t: "Grupo" }, { t: "Descrição" }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }],
      gAg.map((x) => ({ cel: [`<span class="mono">${String(x.grupo_id).padStart(3, "0")}</span>`, h(nomeGrupo(x.grupo_id)), N(x.pecas), R(x.total)] })), null, "Por grupo de produto")}
    ${tabela([{ t: "Data" }, { t: "Dia" }, { t: "Vendas", n: 1 }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }, { t: "Ticket", n: 1 }, { t: "Canceladas", n: 1 }],
      dias.slice().reverse().map((d) => ({ cel: [D(d.data), diaSemana(d.data), N(d.qtd_vendas), N(d.pecas), R(d.total), R(d.total / (d.qtd_vendas || 1)),
        d.qtd_canceladas ? `<span class="negativo">${N(d.qtd_canceladas)} (${R(d.total_canceladas)})</span>` : ""] })),
      ["Total", "", N(qtd), N(soma(dias, "pecas")), R(total), R(total / (qtd || 1)), ""], "Por dia")}
    ${temDetalhe
      ? tabela([{ t: "Nº" }, { t: "Data/hora" }, { t: "Caixa" }, { t: "Cliente" }, { t: "Total", n: 1 }, { t: "Pagamento", q: 1 }, { t: "Situação" }],
          lista.map((v) => ({
            cls: "clicavel" + (v.situacao === "CANCELADA" ? " cancelada" : ""), attr: `data-venda="${v.venda_id}"`,
            cel: [`<span class="mono">${v.venda_id}</span>`, DH(v.data_hora), h(nomeTerm(v.terminal_id)), h(v.cliente_nome || "CONSUMIDOR"), R(v.total),
                  h((pags[v.venda_id] || []).join(" + ")), v.situacao === "CANCELADA" ? selo("Cancelada", "vermelho") : selo("Finalizada", "verde")],
          })), null, `Lista de vendas <span class="dica">clique numa venda para ver os itens</span>`)
      : `<div class="titulo-secao">Lista de vendas</div><div class="nota">A lista venda a venda existe só para os últimos 2 meses (desde ${D(corte2Meses())}). Para períodos mais antigos, use os totais acima.</div>`}`;
  res.querySelectorAll("[data-venda]").forEach((tr) => (tr.onclick = () => verVenda(Number(tr.dataset.venda))));
}

async function verVenda(id) {
  const [v] = await uma(sb.from("venda").select("*").eq("venda_id", id));
  const [itens, pags] = await Promise.all([
    uma(sb.from("venda_item").select("*").eq("venda_id", id).order("item")),
    uma(sb.from("venda_pagamento").select("*").eq("venda_id", id)),
  ]);
  abrir(`Venda ${id}`, `
    <div class="sub" style="margin:0 0 12px">${DH(v.data_hora)} · ${h(nomeTerm(v.terminal_id))} · operador ${h(nomeFunc(v.operador_id))} ·
      cliente ${h(v.cliente_nome || "CONSUMIDOR")} · ${h(v.origem)}${v.nfce_numero ? " · NFC-e " + v.nfce_numero : ""}
      ${v.situacao === "CANCELADA" ? selo("Cancelada em " + DH(v.cancelada_em), "vermelho") : selo("Finalizada", "verde")}</div>
    ${v.situacao === "CANCELADA" && v.motivo_cancelamento ? `<div class="nota">Motivo do cancelamento: ${h(v.motivo_cancelamento)}</div>` : ""}
    ${tabela([{ t: "Código" }, { t: "Produto", q: 1 }, { t: "Qtd", n: 1 }, { t: "Preço", n: 1 }, { t: "Desc.", n: 1 }, { t: "Total", n: 1 }, { t: "Vendedor" }],
      itens.map((i) => ({ cel: [`<span class="mono">${h(i.codigo)}</span>`, h(i.descricao) + (Number(i.quantidade_devolvida) ? ` ${selo("devolvido " + Q(i.quantidade_devolvida), "laranja")}` : ""),
        Q(i.quantidade), R(i.preco_unitario), R(i.desconto), R(i.total), h(nomeFunc(i.vendedor_id))] })),
      ["", "Subtotal / desconto / total", "", R(v.subtotal), R(v.desconto), R(v.total), ""])}
    ${tabela([{ t: "Forma de pagamento" }, { t: "Valor", n: 1 }, { t: "Parcelas", n: 1 }],
      pags.map((p) => ({ cel: [h(nomeForma(p.forma_id)), R(p.valor), p.parcelas] })), Number(v.troco) ? ["Troco", R(v.troco), ""] : null, "Pagamento")}`);
}

// ================================================================== SESSÕES DE CAIXA
async function abaCaixa(c) {
  c.innerHTML = `
    ${cabecalho("Sessões de caixa", "Abertura, fechamento e diferenças. Clique numa sessão para ver os lançamentos.")}
    <div class="painel barra-busca">
      <label class="campo-inline">Período <select id="cx-dias"><option value="7">últimos 7 dias</option><option value="30" selected>últimos 30 dias</option><option value="62">últimos 2 meses</option></select></label>
    </div>
    <div id="cx-res"></div>`;
  $("#cx-dias").onchange = carregarCaixa;
  await carregarCaixa();
}
async function carregarCaixa() {
  const de = somaDias(hoje(), -Number($("#cx-dias").value)), res = $("#cx-res");
  const n = novoPedido("caixa");
  const [sess, abertasAntigas] = await Promise.all([
    todas(() => sb.from("caixa_sessao").select("*").gte("data", de).order("aberta_em", { ascending: false })),
    todas(() => sb.from("caixa_sessao").select("*").eq("situacao", "ABERTA").lt("data", de)),
  ]);
  if (!atual("caixa", n)) return;
  const lista = abertasAntigas.concat(sess);
  res.innerHTML = tabela(
    [{ t: "Sessão" }, { t: "Caixa" }, { t: "Aberta em" }, { t: "Por" }, { t: "Situação" }, { t: "Fundo", n: 1 }, { t: "Esperado", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }],
    lista.map((s) => {
      const dif = Number(s.diferenca || 0);
      return { cls: "clicavel", attr: `data-sessao="${s.sessao_id}"`,
        cel: [`<span class="mono">${s.sessao_id}</span>`, h(nomeTerm(s.terminal_id)), DH(s.aberta_em), h(nomeFunc(s.aberta_por)),
              s.situacao === "ABERTA" ? selo("Aberta", "verde") : selo("Fechada " + DH(s.fechada_em), "cinza"),
              R(s.valor_abertura), s.total_esperado == null ? "" : R(s.total_esperado), s.total_informado == null ? "" : R(s.total_informado),
              s.diferenca == null ? "" : `<span class="${dif < 0 ? "negativo" : dif > 0 ? "positivo" : ""}">${R(dif)}</span>`] };
    }));
  res.querySelectorAll("[data-sessao]").forEach((tr) => (tr.onclick = () => verSessao(Number(tr.dataset.sessao))));
}
async function verSessao(id) {
  const [movs, fech] = await Promise.all([
    uma(sb.from("caixa_movimento").select("*").eq("sessao_id", id)),
    uma(sb.from("caixa_fechamento").select("*").eq("sessao_id", id)),
  ]);
  movs.sort((a, b) => a.operacao.localeCompare(b.operacao) || a.forma_id - b.forma_id);
  const ent = movs.filter((m) => m.natureza === "E"), sai = movs.filter((m) => m.natureza === "S");
  const cols = [{ t: "Operação" }, { t: "Forma" }, { t: "Qtd", n: 1 }, { t: "Valor", n: 1 }];
  const lin = (l) => l.map((m) => ({ cel: [h(m.operacao), h(nomeForma(m.forma_id)), N(m.qtd), R(m.valor)] }));
  abrir(`Sessão de caixa ${id}`, `
    ${tabela(cols, lin(ent), ["Total", "", "", R(soma(ent, "valor"))], "Entradas")}
    ${tabela(cols, lin(sai), ["Total", "", "", R(soma(sai, "valor"))], "Saídas")}
    ${fech.length ? tabela([{ t: "Forma" }, { t: "Esperado", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }],
      fech.map((f) => ({ cel: [h(nomeForma(f.forma_id)), R(f.valor_esperado), R(f.valor_informado),
        `<span class="${f.diferenca < 0 ? "negativo" : f.diferenca > 0 ? "positivo" : ""}">${R(f.diferenca)}</span>`] })), null, "Fechamento") : ""}`);
}

// ================================================================== PRODUTOS
async function abaProdutos(c) {
  const pode = await atualizarPode();   // loja desligada: aparece "Novo produto" e o "Alterar" na janela do produto
  c.innerHTML = `
    ${cabecalho("Produtos", "Preço, estoque e movimentos. Busque pelo código, código de barras ou descrição.")}
    <div class="painel barra-busca">
      <div class="campo-busca">${ico("busca")}<input id="p-busca" type="search" placeholder="ex.: 001-001, 7891234567890, toalha mesa" autocomplete="off"></div>
      <label class="check"><input type="checkbox" id="p-ativos" checked> Só ativos</label>
      <button class="btn btn-primario" id="p-ver">Buscar</button>
      <button class="btn" id="p-top">${ico("relatorios", 18)} Mais vendidos (30 dias)</button>
      ${pode ? `<button class="btn" id="p-novo">${ico("mais", 18)} Novo produto</button>` : ""}
    </div>
    <div id="p-res"></div>`;
  $("#p-ver").onclick = buscarProdutos;
  $("#p-busca").onkeydown = (e) => { if (e.key === "Enter") buscarProdutos(); };
  $("#p-top").onclick = maisVendidos;
  if (pode) $("#p-novo").onclick = () => fichaProduto(null);
  $("#p-busca").focus();
}

function precoAtual(p) {
  const d = hoje();
  const promo = p.preco_promocao && (!p.promocao_inicio || p.promocao_inicio <= d) && (!p.promocao_fim || p.promocao_fim >= d);
  return promo ? Number(p.preco_promocao) : Number(p.preco_venda);
}
function precoVista(p) {
  const atual = precoAtual(p);
  if (p.preco_a_vista && Number(p.preco_a_vista) < atual) return Number(p.preco_a_vista);
  return p.desconto_a_vista ? Math.round(atual * (1 - p.desconto_a_vista / 100) * 100) / 100 : atual;
}

async function buscarProdutos() {
  const t = $("#p-busca").value.trim(), res = $("#p-res");
  if (!t) return;
  res.innerHTML = `<div class="carregando">Buscando...</div>`;
  let q = sb.from("produto").select("*");
  const cod = t.replace(/\s/g, "");
  if (/^\d{3}-?\d{3,4}$/.test(cod)) q = q.eq("codigo", cod.includes("-") ? cod : cod.slice(0, 3) + "-" + cod.slice(3));
  else if (/^\d{8,14}$/.test(cod)) q = q.or(await filtroBarras(cod));
  else for (const palavra of t.split(/\s+/)) q = q.ilike("descricao", `%${palavra}%`);
  if ($("#p-ativos").checked) q = q.eq("ativo", true);
  const n = novoPedido("produtos");
  const [lista, pend] = await Promise.all([
    uma(q.order("descricao").limit(200)),
    // produtos com alteração pedida pela web e ainda não aplicada na loja (marca na lista)
    todas(() => sb.from("alteracao").select("chave").eq("tipo", "PRODUTO").eq("acao", "ALTERAR").eq("situacao", "PENDENTE")),
  ]);
  const comPedido = new Set(pend.map((x) => x.chave));
  if (!atual("produtos", n)) return;
  res.innerHTML = `
    <div class="sub" style="margin:0 0 10px">${lista.length === 200 ? "Mostrando os 200 primeiros — refine a busca." : lista.length + " produto(s)."} Clique para ver os movimentos.</div>
    ${tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Preço", n: 1 }, { t: "À vista", n: 1 }, { t: "Estoque", n: 1 }, { t: "Últ. venda" }, { t: "Últ. compra" }, { t: "Situação" }],
      lista.map((p) => {
        const atual = precoAtual(p), promo = atual !== Number(p.preco_venda), est = Number(p.estoque_atual);
        return { cls: "clicavel", attr: `data-prod="${p.produto_id}"`,
          cel: [`<span class="mono">${h(p.codigo)}</span>`, h(p.descricao),
                promo ? `${R(atual)}<span class="preco-promo">promoção (normal ${R(p.preco_venda)})</span>` : R(atual), R(precoVista(p)),
                `<span class="${est <= 0 ? "estoque-baixo" : ""}">${Q(est)}</span>`, D(p.data_ultima_venda), D(p.data_ultima_compra),
                (p.ativo ? selo("Ativo", "verde") : selo("Inativo", "cinza")) + (comPedido.has(p.produto_id) ? " " + selo("Alteração pendente", "laranja") : "")] };
      }))}`;
  res.querySelectorAll("[data-prod]").forEach((tr) => (tr.onclick = () => verProduto(Number(tr.dataset.prod))));
}

async function verProduto(id) {
  const [p] = await uma(sb.from("produto").select("*").eq("produto_id", id));
  const [movs, vendas, pend, cores] = await Promise.all([
    todas(() => sb.from("movimento_estoque").select("*").eq("produto_id", id).order("data_hora", { ascending: false })),
    todas(() => sb.from("venda_item").select("quantidade,total").eq("produto_id", id)),
    pendenteDe("PRODUTO", id),
    uma(sb.from("produto_codigo_barras").select("codigo_barras,descricao").eq("produto_id", id).order("codigo_barras")),   // outras cores
  ]);
  const est = Number(p.estoque_atual);
  abrir(`${p.codigo} — ${p.descricao}`, `
    ${pend ? `<div class="nota">Alteração pedida pela web (nº ${pend.id}), ainda não aplicada na loja: ${h(listaMudancas(pend.dados, pend.anterior, 99))}.</div>` : ""}
    ${PODE ? `<div class="dialogo-acoes" style="margin:0 0 12px"><button class="btn btn-primario" id="prod-alterar">${ico("editar", 18)} ${pend ? "Corrigir a alteração" : "Alterar este produto"}</button></div>` : ""}
    <div class="sub" style="margin:0 0 12px">Grupo ${h(nomeGrupo(p.grupo_id))}${p.marca ? " · " + h(p.marca) : ""}${p.referencia ? " · ref. " + h(p.referencia) : ""}
      · barras ${h(p.codigo_barras || "—")} · NCM ${h(p.ncm || "—")} ${p.ativo ? "" : selo("Inativo", "cinza")}
      ${cores.length ? `<br>outros códigos de barras (cores): ${cores.map((c) => h(c.codigo_barras) + (c.descricao ? ` (${h(c.descricao)})` : "")).join(" · ")}` : ""}</div>
    ${indicadores(
      indicador("vendas", "azul", "Preço (a prazo)", R(precoAtual(p)), p.preco_promocao ? `promoção ${R(p.preco_promocao)} de ${D(p.promocao_inicio)} a ${D(p.promocao_fim)}` : ""),
      indicador("recebimento", "verde", "À vista", R(precoVista(p))),
      indicador("produtos", est <= 0 ? "vermelho" : "cinza", "Estoque", Q(est), p.estoque_minimo ? "mínimo " + Q(p.estoque_minimo) : ""),
      indicador("relatorios", "azul", "Vendido (2 meses)", Q(soma(vendas, "quantidade")) + " pç", R(soma(vendas, "total"))))}
    ${tabela([{ t: "Data/hora" }, { t: "Tipo" }, { t: "Qtd", n: 1 }, { t: "Saldo", n: 1 }, { t: "Observação", q: 1 }],
      movs.map((m) => ({ cel: [DH(m.data_hora), h(m.tipo), `<span class="${m.quantidade < 0 ? "negativo" : "positivo"}">${Q(m.quantidade)}</span>`, Q(m.saldo_apos), h(m.observacao || "")] })),
      null, "Movimentos de estoque <span class=\"dica\">últimos 2 meses</span>")}`);
  if (PODE) $("#prod-alterar").onclick = () => fichaProduto(p, pend);
}

async function maisVendidos() {
  const res = $("#p-res");
  res.innerHTML = `<div class="carregando">Calculando...</div>`;
  const n = novoPedido("produtos");
  const de = somaDias(hoje(), -29);
  const [itens, vendas] = await Promise.all([
    todas(() => sb.from("venda_item").select("venda_id,produto_id,codigo,descricao,quantidade,total").gte("data", de)),
    todas(() => sb.from("venda").select("venda_id").gte("data", de).eq("situacao", "FINALIZADA")),
  ]);
  const ok = new Set(vendas.map((v) => v.venda_id)), m = {};
  for (const i of itens) {
    if (!ok.has(i.venda_id)) continue;
    const x = (m[i.produto_id] ??= { produto_id: i.produto_id, codigo: i.codigo, descricao: i.descricao, pecas: 0, total: 0 });
    x.pecas += Number(i.quantidade); x.total += Number(i.total);
  }
  const top = Object.values(m).sort((a, b) => b.pecas - a.pecas).slice(0, 100);
  if (!atual("produtos", n)) return;
  res.innerHTML = tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }],
    top.map((x) => ({ cls: "clicavel", attr: `data-prod="${x.produto_id}"`, cel: [`<span class="mono">${h(x.codigo)}</span>`, h(x.descricao), Q(x.pecas), R(x.total)] })),
    null, `Mais vendidos desde ${D(de)} <span class="dica">100 primeiros</span>`);
  res.querySelectorAll("[data-prod]").forEach((tr) => (tr.onclick = () => verProduto(Number(tr.dataset.prod))));
}

// ================================================================== CONTAS A RECEBER
async function abaReceber(c) {
  const lista = await todas(() => sb.from("receber_cliente").select("*"));
  c.innerHTML = `
    ${cabecalho("Contas a receber", "Saldo por cliente. Só o nome do cliente vai para a nuvem; as parcelas ficam no sistema da loja.")}
    ${indicadores(
      indicador("contas-receber", "azul", "Em aberto", R(soma(lista, "valor_aberto")), lista.length + " cliente(s)"),
      indicador("alerta", "laranja", "Vencido", R(soma(lista, "valor_vencido")), lista.filter((x) => x.parcelas_vencidas > 0).length + " cliente(s) em atraso"),
      indicador("relogio", "vermelho", "Atraso acima de 30 dias", R(soma(lista.filter((x) => x.maior_atraso_dias > 30), "valor_vencido"))))}
    <div class="painel barra-busca">
      <div class="campo-busca">${ico("busca")}<input id="r-busca" type="search" placeholder="Nome do cliente" autocomplete="off"></div>
      <label class="campo-inline">Ordenar por <select id="r-ordem"><option value="valor_vencido">valor vencido</option><option value="valor_aberto">valor em aberto</option><option value="maior_atraso_dias">maior atraso</option><option value="nome">nome</option></select></label>
    </div>
    <div id="r-tab"></div>`;
  const desenhar = () => {
    const t = $("#r-busca").value.trim().toUpperCase(), o = $("#r-ordem").value;
    const l = lista.filter((x) => !t || x.nome.toUpperCase().includes(t))
      .sort((a, b) => (o === "nome" ? a.nome.localeCompare(b.nome) : Number(b[o]) - Number(a[o])));
    $("#r-tab").innerHTML = tabela(
      [{ t: "Cliente", q: 1 }, { t: "Em aberto", n: 1 }, { t: "Parcelas", n: 1 }, { t: "Vencido", n: 1 }, { t: "Vencidas", n: 1 }, { t: "Maior atraso" }, { t: "Últ. pagamento" }],
      l.slice(0, 500).map((x) => ({ cel: [h(x.nome), R(x.valor_aberto), N(x.parcelas_abertas), R(x.valor_vencido), N(x.parcelas_vencidas),
        x.maior_atraso_dias ? selo(N(x.maior_atraso_dias) + " dias", x.maior_atraso_dias > 30 ? "vermelho" : "laranja") : selo("Em dia", "verde"), D(x.ultimo_pagamento)] })),
      [`Total (${l.length})`, R(soma(l, "valor_aberto")), "", R(soma(l, "valor_vencido")), "", "", ""]);
  };
  $("#r-busca").oninput = desenhar;
  $("#r-ordem").onchange = desenhar;
  desenhar();
}

// ================================================================== CONTAS A PAGAR
async function abaPagar(c) {
  const lista = await todas(() => sb.from("conta_pagar").select("*").order("vencimento"));
  const h0 = hoje(), em7 = somaDias(h0, 7), em30 = somaDias(h0, 30);
  const abertas = lista.filter((x) => x.situacao === "ABERTA");
  const pagas = lista.filter((x) => x.situacao === "PAGA").sort((a, b) => (b.data_pagamento || "").localeCompare(a.data_pagamento || ""));
  const situacao = (x) => (x.vencimento < h0 ? selo("Vencida", "vermelho") : x.vencimento <= em7 ? selo("Vence em 7 dias", "laranja") : selo("Em aberto", "cinza"));
  c.innerHTML = `
    ${cabecalho("Contas a pagar", "Contas em aberto e pagas nos últimos 2 meses.")}
    ${indicadores(
      indicador("contas-pagar", "azul", "Em aberto", R(soma(abertas, "valor")), abertas.length + " conta(s)"),
      indicador("alerta", "vermelho", "Vencidas", R(soma(abertas.filter((x) => x.vencimento < h0), "valor"))),
      indicador("relogio", "laranja", "Próximos 7 dias", R(soma(abertas.filter((x) => x.vencimento >= h0 && x.vencimento <= em7), "valor"))),
      indicador("relogio", "cinza", "Próximos 30 dias", R(soma(abertas.filter((x) => x.vencimento >= h0 && x.vencimento <= em30), "valor"))))}
    ${tabela([{ t: "Vencimento" }, { t: "Descrição", q: 1 }, { t: "Fornecedor" }, { t: "Categoria" }, { t: "Forma" }, { t: "Situação" }, { t: "Valor", n: 1 }],
      abertas.map((x) => ({ cel: [D(x.vencimento), h(x.descricao) + (x.parcelas > 1 ? ` <span class="dica">(${x.parcela}/${x.parcelas})</span>` : ""),
        h(nomeForn(x.fornecedor_id)), h(x.categoria || ""), h(x.forma_prevista || ""), situacao(x), R(x.valor)] })),
      ["", "Total", "", "", "", "", R(soma(abertas, "valor"))], "Em aberto")}
    ${tabela([{ t: "Pago em" }, { t: "Descrição", q: 1 }, { t: "Fornecedor" }, { t: "Forma" }, { t: "Valor pago", n: 1 }],
      pagas.map((x) => ({ cel: [D(x.data_pagamento), h(x.descricao), h(nomeForn(x.fornecedor_id)), h(x.forma_pagamento || ""), R(x.valor_pago ?? x.valor)] })),
      null, "Pagas nos últimos 2 meses")}`;
}

// começa depois que todos os scripts da página carregaram (alteracoes.js acrescenta telas ao menu)
window.addEventListener("DOMContentLoaded", iniciar);
