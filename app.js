// =====================================================================================
// app.js — SISTEMA WEB DOS PROPRIETÁRIOS (só consulta) — fase 2 do docs/ESTUDO_NUVEM.md
// -------------------------------------------------------------------------------------
// O QUE FAZ: login do proprietário e telas de consulta (painel, vendas, produtos, caixa, a receber,
// a pagar) lendo a CÓPIA que o servidor da loja manda para o Supabase. NÃO altera nada.
// QUEM CHAMA: index.html (publicado no GitHub Pages).
// REGRAS:
//   - Só quem está na tabela "proprietario" da nuvem enxerga os dados (regra no próprio banco, RLS).
//   - Detalhe (venda a venda, movimentos) só dos últimos 2 MESES; períodos maiores usam os resumos por dia.
//   - Valores de venda: só vendas FINALIZADAS (canceladas aparecem à parte).
//   - Preço atual = promoção se estiver no período; à vista = preço à vista, ou preço − desconto à vista %
//     (mesma ideia de VendaRepository.PrecoAtual / PrecoVistaAtual do sistema da loja).
// =====================================================================================
"use strict";

const sb = supabase.createClient(NUVEM.url, NUVEM.chave);
const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------------ formatação
const h = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const R = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const N = (v, d = 0) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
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

// Busca TODAS as linhas de uma consulta (a API devolve no máximo 1000 por vez).
// "montar" é uma função que cria a consulta de novo a cada página.
async function todas(montar) {
  let saida = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await montar().range(i, i + 999);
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

// ------------------------------------------------------------------ pedaços de tela
const numero = (rotulo, valor, extra = "") => `<div class="numero"><span>${h(rotulo)}</span><strong>${valor}</strong>${extra ? `<small>${extra}</small>` : ""}</div>`;
function tabela(colunas, linhas, rodape) {
  // colunas: [{t: título, n: true se número}]; linhas: [{cel: [...html], cls, attr}]
  const th = colunas.map((c) => `<th class="${c.n ? "n" : ""}">${h(c.t)}</th>`).join("");
  const tr = linhas.map((l) => `<tr class="${l.cls || ""}" ${l.attr || ""}>${l.cel.map((v, i) => `<td class="${colunas[i]?.n ? "n" : ""} ${colunas[i]?.q ? "quebra" : ""}">${v}</td>`).join("")}</tr>`).join("");
  const tf = rodape ? `<tfoot><tr>${rodape.map((v, i) => `<td class="${colunas[i]?.n ? "n" : ""}">${v}</td>`).join("")}</tr></tfoot>` : "";
  return `<div class="tabela-rolagem"><table><thead><tr>${th}</tr></thead><tbody>${tr || `<tr><td colspan="${colunas.length}" class="aviso">Nada encontrado.</td></tr>`}</tbody>${tf}</table></div>`;
}
function barras(dias) {
  // dias: [{data, total}] em ordem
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

// ------------------------------------------------------------------ login
async function iniciar() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) await entrar(); else mostrarLogin();
}
function mostrarLogin(msg = "") {
  $("#tela-app").hidden = true;
  $("#tela-login").hidden = false;
  $("#msg-login").textContent = msg;
}
$("#form-login").onsubmit = async (e) => {
  e.preventDefault();
  $("#msg-login").textContent = "Entrando...";
  const { error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#senha").value });
  if (error) { $("#msg-login").textContent = "E-mail ou senha incorretos."; return; }
  $("#senha").value = "";
  await entrar();
};
$("#sair").onclick = async () => { await sb.auth.signOut(); CAD = null; mostrarLogin(); };

async function entrar() {
  // confere se o usuário é proprietário (a tabela só mostra a própria linha a quem é)
  const { data: { user } } = await sb.auth.getUser();
  const dono = user ? await uma(sb.from("proprietario").select("nome").eq("user_id", user.id)) : [];
  if (!dono.length) { await sb.auth.signOut(); mostrarLogin("Este usuário não tem acesso. Fale com o Felipe."); return; }
  $("#tela-login").hidden = true;
  $("#tela-app").hidden = false;
  await statusLoja();
  mostrarAba("painel");
}

// Situação da loja: ligada/desligada e até quando os dados estão em dia
async function statusLoja() {
  try {
    const [s] = await uma(sb.from("loja_status").select("*"));
    if (!s) return;
    const minutos = s.ultimo_sinal ? (Date.now() - new Date(s.ultimo_sinal).getTime()) / 60000 : 9999;
    let txt;
    if (s.situacao === "LIGADO" && minutos <= 5) txt = `Loja <b class="ligado">LIGADA</b> · dados até ${DH(s.dados_ate)}`;
    // ligada mas sem sinal há mais de 5 min = caiu sem desligar (queda de energia, internet)
    else if (s.situacao === "LIGADO") txt = `Loja <b class="desligado">SEM SINAL</b> desde ${new Date(s.ultimo_sinal).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · dados até ${DH(s.dados_ate)}`;
    else txt = `Loja <b class="desligado">DESLIGADA</b> · dados até ${DH(s.dados_ate)}`;
    $("#status-loja").innerHTML = txt;
  } catch { /* sem status: não impede o resto */ }
}

// ------------------------------------------------------------------ abas
const ABAS = { painel: abaPainel, vendas: abaVendas, produtos: abaProdutos, caixa: abaCaixa, receber: abaReceber, pagar: abaPagar };
$("#abas").onclick = (e) => { const b = e.target.closest("button[data-aba]"); if (b) mostrarAba(b.dataset.aba); };
async function mostrarAba(nome) {
  document.querySelectorAll("#abas button").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === nome));
  const c = $("#conteudo");
  c.innerHTML = `<div class="carregando">Carregando...</div>`;
  try { await cadastros(); await ABAS[nome](c); }
  catch (err) { c.innerHTML = `<div class="cartao erro">Erro ao carregar: ${h(err.message || err)}</div>`; }
}

// ================================================================== PAINEL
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

  // últimos 30 dias, com os dias sem venda zerados
  const porDia = Object.fromEntries(dias30.map((d) => [d.data, Number(d.total)]));
  const serie = [];
  for (let d = ini30; d <= hoje(); d = somaDias(d, 1)) serie.push({ data: d, total: porDia[d] || 0 });

  const tMes = soma(mes, "total"), tAnt = soma(mesAnt, "total");
  const varia = tAnt ? ((tMes / tAnt - 1) * 100) : null;
  const vencido7 = pagar.filter((p) => p.vencimento <= somaDias(hoje(), 7));

  c.innerHTML = `
    <div class="cartao">
      <h2>${ultimo ? (ultimo.data === hoje() ? "Hoje" : "Último dia com venda") + " — " + D(ultimo.data) + " (" + diaSemana(ultimo.data) + ")" : "Sem vendas"}</h2>
      ${ultimo ? `<div class="numeros">
        ${numero("Vendido", R(ultimo.total))}
        ${numero("Vendas", N(ultimo.qtd_vendas), "ticket " + R(ultimo.total / (ultimo.qtd_vendas || 1)))}
        ${numero("Peças", N(ultimo.pecas))}
        ${numero("Canceladas", N(ultimo.qtd_canceladas), R(ultimo.total_canceladas))}
      </div>` : ""}
    </div>
    <div class="grade2">
      <div class="cartao"><h3>Por forma de pagamento</h3>
        ${tabela([{ t: "Forma" }, { t: "Vendas", n: 1 }, { t: "Valor", n: 1 }],
          formas.sort((a, b) => b.valor - a.valor).map((f) => ({ cel: [h(nomeForma(f.forma_id)), N(f.qtd), R(f.valor)] })))}
      </div>
      <div class="cartao"><h3>Por vendedor</h3>
        ${tabela([{ t: "Vendedor" }, { t: "Vendas", n: 1 }, { t: "Total", n: 1 }],
          vendedores.sort((a, b) => b.total - a.total).map((v) => ({ cel: [h(nomeFunc(v.vendedor_id)), N(v.qtd_vendas), R(v.total)] })))}
      </div>
    </div>
    <div class="cartao">
      <h2>Mês atual (até hoje)</h2>
      <div class="numeros">
        ${numero("Vendido no mês", R(tMes), varia === null ? "" : `<span class="${varia >= 0 ? "sobe" : "desce"}">${varia >= 0 ? "▲" : "▼"} ${N(Math.abs(varia), 1)}%</span> sobre o mesmo período do ano passado (${R(tAnt)})`)}
        ${numero("Vendas no mês", N(soma(mes, "qtd_vendas")))}
        ${numero("A receber (em aberto)", R(soma(receber, "valor_aberto")), "vencido " + R(soma(receber, "valor_vencido")))}
        ${numero("A pagar até 7 dias", R(soma(vencido7, "valor")), vencido7.length + " conta(s), incluindo vencidas")}
      </div>
    </div>
    <div class="cartao"><h3>Vendas dos últimos 30 dias</h3>${barras(serie)}</div>
    <div class="cartao"><h3>Caixas abertos</h3>
      ${tabela([{ t: "Caixa" }, { t: "Aberto em" }, { t: "Por" }, { t: "Fundo", n: 1 }],
        abertos.map((s) => ({ cel: [h(nomeTerm(s.terminal_id)), DH(s.aberta_em), h(nomeFunc(s.aberta_por)), R(s.valor_abertura)] })))}
    </div>`;
}

// ================================================================== VENDAS
async function abaVendas(c) {
  const h0 = hoje(), mes1 = h0.slice(0, 8) + "01";
  const atalhos = {
    "Hoje": [h0, h0], "Ontem": [somaDias(h0, -1), somaDias(h0, -1)], "7 dias": [somaDias(h0, -6), h0],
    "Este mês": [mes1, h0], "Mês passado": [somaMeses(mes1, -1), somaDias(mes1, -1)], "Este ano": [h0.slice(0, 4) + "-01-01", h0],
  };
  c.innerHTML = `
    <div class="cartao">
      <div class="filtros">
        <label>De <input type="date" id="v-de" value="${mes1}"></label>
        <label>Até <input type="date" id="v-ate" value="${h0}"></label>
        <button class="botao" id="v-ver">Ver</button>
      </div>
      <div class="filtros" style="margin-top:8px">${Object.keys(atalhos).map((k) => `<button class="botao-link" data-atalho="${h(k)}">${h(k)}</button>`).join("")}</div>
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
  if (!de || !ate || de > ate) { res.innerHTML = `<div class="cartao erro">Período inválido.</div>`; return; }
  res.innerHTML = `<div class="carregando">Carregando...</div>`;
  const f = (t, cols) => todas(() => sb.from(t).select(cols).gte("data", de).lte("data", ate));
  const temDetalhe = de >= corte2Meses();
  const [dias, formas, vend, grupos, lista] = await Promise.all([
    f("resumo_venda_dia", "*"), f("resumo_venda_forma", "*"), f("resumo_venda_vendedor", "*"), f("resumo_venda_grupo", "*"),
    temDetalhe ? todas(() => sb.from("venda").select("*").gte("data", de).lte("data", ate).order("data_hora", { ascending: false })) : [],
  ]);
  dias.sort((a, b) => a.data.localeCompare(b.data));
  const total = soma(dias, "total"), qtd = soma(dias, "qtd_vendas");

  const agrupa = (l, chave, campos) => {
    const m = {};
    for (const x of l) { const k = x[chave]; m[k] ??= { [chave]: k }; for (const c of campos) m[k][c] = (m[k][c] || 0) + Number(x[c] || 0); }
    return Object.values(m);
  };
  const fAg = agrupa(formas, "forma_id", ["qtd", "valor"]).sort((a, b) => b.valor - a.valor);
  const vAg = agrupa(vend, "vendedor_id", ["qtd_vendas", "pecas", "total"]).sort((a, b) => b.total - a.total);
  const gAg = agrupa(grupos, "grupo_id", ["pecas", "total"]).sort((a, b) => b.total - a.total);
  const tf = soma(fAg, "valor");

  // pagamentos das vendas da lista (para mostrar "Dinheiro 50,00 + PIX 20,00")
  let pags = {};
  if (lista.length) {
    const pl = await todas(() => sb.from("venda_pagamento").select("venda_id,forma_id,valor").gte("data", de).lte("data", ate));
    for (const p of pl) (pags[p.venda_id] ??= []).push(`${nomeForma(p.forma_id)} ${N(p.valor, 2)}`);
  }

  res.innerHTML = `
    <div class="numeros">
      ${numero("Vendido", R(total))}
      ${numero("Vendas", N(qtd), "ticket " + R(total / (qtd || 1)))}
      ${numero("Peças", N(soma(dias, "pecas")))}
      ${numero("Descontos", R(soma(dias, "desconto")))}
      ${numero("Canceladas", N(soma(dias, "qtd_canceladas")), R(soma(dias, "total_canceladas")))}
    </div>
    ${dias.length > 1 && dias.length <= 400 ? `<div class="cartao"><h3>Por dia</h3>${barras(dias.map((d) => ({ data: d.data, total: Number(d.total) })))}</div>` : ""}
    <div class="grade2">
      <div class="cartao"><h3>Por forma de pagamento</h3>
        ${tabela([{ t: "Forma" }, { t: "Vendas", n: 1 }, { t: "Valor", n: 1 }, { t: "%", n: 1 }],
          fAg.map((x) => ({ cel: [h(nomeForma(x.forma_id)), N(x.qtd), R(x.valor), N((100 * x.valor) / (tf || 1), 1)] })), ["Total", "", R(tf), ""])}
      </div>
      <div class="cartao"><h3>Por vendedor</h3>
        ${tabela([{ t: "Vendedor" }, { t: "Vendas", n: 1 }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }],
          vAg.map((x) => ({ cel: [h(nomeFunc(x.vendedor_id)), N(x.qtd_vendas), N(x.pecas), R(x.total)] })))}
      </div>
    </div>
    <div class="cartao"><h3>Por grupo de produto</h3>
      ${tabela([{ t: "Grupo" }, { t: "Descrição" }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }],
        gAg.map((x) => ({ cel: [String(x.grupo_id).padStart(3, "0"), h(nomeGrupo(x.grupo_id)), N(x.pecas), R(x.total)] })))}
    </div>
    <div class="cartao"><h3>Por dia</h3>
      ${tabela([{ t: "Data" }, { t: "Dia" }, { t: "Vendas", n: 1 }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }, { t: "Ticket", n: 1 }, { t: "Canceladas", n: 1 }],
        dias.slice().reverse().map((d) => ({ cel: [D(d.data), diaSemana(d.data), N(d.qtd_vendas), N(d.pecas), R(d.total), R(d.total / (d.qtd_vendas || 1)), d.qtd_canceladas ? `${N(d.qtd_canceladas)} (${R(d.total_canceladas)})` : ""] })))}
    </div>
    <div class="cartao"><h3>Lista de vendas</h3>
      ${temDetalhe
        ? `<p class="aviso">Clique numa venda para ver os itens.</p>` + tabela(
            [{ t: "Nº" }, { t: "Data/hora" }, { t: "Caixa" }, { t: "Cliente" }, { t: "Total", n: 1 }, { t: "Pagamento", q: 1 }, { t: "Situação" }],
            lista.map((v) => ({
              cls: "clicavel" + (v.situacao === "CANCELADA" ? " cancelada" : ""), attr: `data-venda="${v.venda_id}"`,
              cel: [v.venda_id, DH(v.data_hora), h(nomeTerm(v.terminal_id)), h(v.cliente_nome || "CONSUMIDOR"), R(v.total), h((pags[v.venda_id] || []).join(" + ")),
                    v.situacao === "CANCELADA" ? `CANCELADA${v.motivo_cancelamento ? " — " + h(v.motivo_cancelamento) : ""}` : ""],
            })))
        : `<p class="aviso">A lista venda a venda existe só para os últimos 2 meses (desde ${D(corte2Meses())}). Para períodos mais antigos, use os totais acima.</p>`}
    </div>`;
  res.querySelectorAll("[data-venda]").forEach((tr) => (tr.onclick = () => verVenda(Number(tr.dataset.venda))));
}

async function verVenda(id) {
  const [v] = await uma(sb.from("venda").select("*").eq("venda_id", id));
  const [itens, pags] = await Promise.all([
    uma(sb.from("venda_item").select("*").eq("venda_id", id).order("item")),
    uma(sb.from("venda_pagamento").select("*").eq("venda_id", id)),
  ]);
  abrir(`Venda ${id} — ${DH(v.data_hora)}`, `
    <p>${h(nomeTerm(v.terminal_id))} · operador ${h(nomeFunc(v.operador_id))} · cliente ${h(v.cliente_nome || "CONSUMIDOR")} · ${h(v.origem)}
      ${v.nfce_numero ? " · NFC-e " + v.nfce_numero : ""}${v.situacao === "CANCELADA" ? ` · <b class="vermelho">CANCELADA em ${DH(v.cancelada_em)}: ${h(v.motivo_cancelamento)}</b>` : ""}</p>
    ${tabela([{ t: "Código" }, { t: "Produto", q: 1 }, { t: "Qtd", n: 1 }, { t: "Preço", n: 1 }, { t: "Desc.", n: 1 }, { t: "Total", n: 1 }, { t: "Vendedor" }],
      itens.map((i) => ({ cel: [h(i.codigo), h(i.descricao) + (Number(i.quantidade_devolvida) ? ` <span class="laranja">(devolvido ${N(i.quantidade_devolvida)})</span>` : ""), N(i.quantidade, Number(i.quantidade) % 1 ? 3 : 0), R(i.preco_unitario), R(i.desconto), R(i.total), h(nomeFunc(i.vendedor_id))] })),
      ["", "Subtotal / desconto / total", "", R(v.subtotal), R(v.desconto), R(v.total), ""])}
    <h3 style="margin-top:12px">Pagamento</h3>
    ${tabela([{ t: "Forma" }, { t: "Valor", n: 1 }, { t: "Parcelas", n: 1 }], pags.map((p) => ({ cel: [h(nomeForma(p.forma_id)), R(p.valor), p.parcelas] })))}
    ${Number(v.troco) ? `<p>Troco: ${R(v.troco)}</p>` : ""}`);
}

// ================================================================== PRODUTOS
async function abaProdutos(c) {
  c.innerHTML = `
    <div class="cartao">
      <div class="filtros">
        <label style="flex:3 1 220px">Código, código de barras ou descrição <input id="p-busca" placeholder="ex.: 001-001, 789..., toalha mesa"></label>
        <label style="flex:0 0 auto"><span>&nbsp;</span><span><input type="checkbox" id="p-ativos" checked> só ativos</span></label>
        <button class="botao" id="p-ver">Buscar</button>
        <button class="botao-link" id="p-top">Mais vendidos (30 dias)</button>
      </div>
    </div>
    <div id="p-res"></div>`;
  $("#p-ver").onclick = buscarProdutos;
  $("#p-busca").onkeydown = (e) => { if (e.key === "Enter") buscarProdutos(); };
  $("#p-top").onclick = maisVendidos;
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
  else if (/^\d{8,14}$/.test(cod)) q = q.eq("codigo_barras", cod);
  else for (const palavra of t.split(/\s+/)) q = q.ilike("descricao", `%${palavra}%`);
  if ($("#p-ativos").checked) q = q.eq("ativo", true);
  const lista = await uma(q.order("descricao").limit(200));
  res.innerHTML = `<div class="cartao">
    <p class="aviso">${lista.length === 200 ? "Mostrando os 200 primeiros — refine a busca." : lista.length + " produto(s)."} Clique para ver os movimentos.</p>
    ${tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Preço", n: 1 }, { t: "À vista", n: 1 }, { t: "Estoque", n: 1 }, { t: "Últ. venda" }, { t: "Últ. compra" }],
      lista.map((p) => {
        const atual = precoAtual(p), promo = atual !== Number(p.preco_venda);
        const est = Number(p.estoque_atual);
        return { cls: "clicavel" + (p.ativo ? "" : " cancelada"), attr: `data-prod="${p.produto_id}"`,
          cel: [h(p.codigo), h(p.descricao), promo ? `<span class="verde">${R(atual)}</span> <s class="aviso">${R(p.preco_venda)}</s>` : R(atual), R(precoVista(p)),
                `<span class="${est <= 0 ? "vermelho" : ""}">${N(est, est % 1 ? 3 : 0)}</span>`, D(p.data_ultima_venda), D(p.data_ultima_compra)] };
      }))}</div>`;
  res.querySelectorAll("[data-prod]").forEach((tr) => (tr.onclick = () => verProduto(Number(tr.dataset.prod))));
}

async function verProduto(id) {
  const [p] = await uma(sb.from("produto").select("*").eq("produto_id", id));
  const [movs, vendas] = await Promise.all([
    todas(() => sb.from("movimento_estoque").select("*").eq("produto_id", id).order("data_hora", { ascending: false })),
    todas(() => sb.from("venda_item").select("quantidade,total,venda_id").eq("produto_id", id)),
  ]);
  abrir(`${p.codigo} — ${p.descricao}`, `
    <div class="numeros">
      ${numero("Preço (a prazo)", R(precoAtual(p)), p.preco_promocao ? `promoção ${R(p.preco_promocao)} de ${D(p.promocao_inicio)} a ${D(p.promocao_fim)}` : "")}
      ${numero("À vista", R(precoVista(p)))}
      ${numero("Estoque", N(p.estoque_atual, Number(p.estoque_atual) % 1 ? 3 : 0), p.estoque_minimo ? "mínimo " + N(p.estoque_minimo) : "")}
      ${numero("Custo", R(p.preco_custo_medio || p.preco_compra), p.margem_lucro ? "margem " + N(p.margem_lucro, 1) + "%" : "")}
      ${numero("Vendido (2 meses)", N(soma(vendas, "quantidade")) + " pç", R(soma(vendas, "total")))}
    </div>
    <p class="aviso">Grupo ${h(nomeGrupo(p.grupo_id))} · ${h(p.marca || "")} ${h(p.referencia || "")} · barras ${h(p.codigo_barras || "—")} · NCM ${h(p.ncm || "—")}${p.ativo ? "" : " · <b class='vermelho'>INATIVO</b>"}</p>
    <h3>Movimentos de estoque (últimos 2 meses)</h3>
    ${tabela([{ t: "Data/hora" }, { t: "Tipo" }, { t: "Qtd", n: 1 }, { t: "Saldo", n: 1 }, { t: "Obs.", q: 1 }],
      movs.map((m) => ({ cel: [DH(m.data_hora), h(m.tipo), `<span class="${m.quantidade < 0 ? "vermelho" : "verde"}">${N(m.quantidade)}</span>`, N(m.saldo_apos), h(m.observacao || "")] })))}`);
}

async function maisVendidos() {
  const res = $("#p-res");
  res.innerHTML = `<div class="carregando">Calculando...</div>`;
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
  res.innerHTML = `<div class="cartao"><h3>Mais vendidos desde ${D(de)} (100 primeiros)</h3>
    ${tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Peças", n: 1 }, { t: "Total", n: 1 }],
      top.map((x) => ({ cls: "clicavel", attr: `data-prod="${x.produto_id}"`, cel: [h(x.codigo), h(x.descricao), N(x.pecas), R(x.total)] })))}</div>`;
  res.querySelectorAll("[data-prod]").forEach((tr) => (tr.onclick = () => verProduto(Number(tr.dataset.prod))));
}

// ================================================================== CAIXA
async function abaCaixa(c) {
  c.innerHTML = `<div class="cartao"><div class="filtros">
      <label>Período <select id="cx-dias"><option value="7">últimos 7 dias</option><option value="30" selected>últimos 30 dias</option><option value="62">últimos 2 meses</option></select></label>
    </div></div><div id="cx-res"></div>`;
  $("#cx-dias").onchange = carregarCaixa;
  await carregarCaixa();
}
async function carregarCaixa() {
  const de = somaDias(hoje(), -Number($("#cx-dias").value)), res = $("#cx-res");
  const sess = await todas(() => sb.from("caixa_sessao").select("*").gte("data", de).order("aberta_em", { ascending: false }));
  const abertas = await todas(() => sb.from("caixa_sessao").select("*").eq("situacao", "ABERTA").lt("data", de));
  const lista = abertas.concat(sess);
  res.innerHTML = `<div class="cartao"><p class="aviso">Clique numa sessão para ver os lançamentos por forma de pagamento.</p>
    ${tabela([{ t: "Sessão" }, { t: "Caixa" }, { t: "Aberta" }, { t: "Por" }, { t: "Fechada" }, { t: "Fundo", n: 1 }, { t: "Esperado", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }],
      lista.map((s) => {
        const dif = Number(s.diferenca || 0);
        return { cls: "clicavel", attr: `data-sessao="${s.sessao_id}"`,
          cel: [s.sessao_id, h(nomeTerm(s.terminal_id)), DH(s.aberta_em), h(nomeFunc(s.aberta_por)), s.situacao === "ABERTA" ? `<b class="verde">ABERTA</b>` : DH(s.fechada_em),
                R(s.valor_abertura), s.total_esperado == null ? "" : R(s.total_esperado), s.total_informado == null ? "" : R(s.total_informado),
                s.diferenca == null ? "" : `<span class="${dif < 0 ? "vermelho" : dif > 0 ? "laranja" : ""}">${R(dif)}</span>`] };
      }))}</div>`;
  res.querySelectorAll("[data-sessao]").forEach((tr) => (tr.onclick = () => verSessao(Number(tr.dataset.sessao))));
}
async function verSessao(id) {
  const [movs, fech] = await Promise.all([
    uma(sb.from("caixa_movimento").select("*").eq("sessao_id", id)),
    uma(sb.from("caixa_fechamento").select("*").eq("sessao_id", id)),
  ]);
  movs.sort((a, b) => a.operacao.localeCompare(b.operacao) || a.forma_id - b.forma_id);
  const ent = movs.filter((m) => m.natureza === "E"), sai = movs.filter((m) => m.natureza === "S");
  abrir(`Sessão de caixa ${id}`, `
    <h3>Entradas</h3>
    ${tabela([{ t: "Operação" }, { t: "Forma" }, { t: "Qtd", n: 1 }, { t: "Valor", n: 1 }], ent.map((m) => ({ cel: [h(m.operacao), h(nomeForma(m.forma_id)), N(m.qtd), R(m.valor)] })), ["Total", "", "", R(soma(ent, "valor"))])}
    <h3 style="margin-top:12px">Saídas</h3>
    ${tabela([{ t: "Operação" }, { t: "Forma" }, { t: "Qtd", n: 1 }, { t: "Valor", n: 1 }], sai.map((m) => ({ cel: [h(m.operacao), h(nomeForma(m.forma_id)), N(m.qtd), R(m.valor)] })), ["Total", "", "", R(soma(sai, "valor"))])}
    ${fech.length ? `<h3 style="margin-top:12px">Fechamento</h3>
      ${tabela([{ t: "Forma" }, { t: "Esperado", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }],
        fech.map((f) => ({ cel: [h(nomeForma(f.forma_id)), R(f.valor_esperado), R(f.valor_informado), `<span class="${f.diferenca < 0 ? "vermelho" : ""}">${R(f.diferenca)}</span>`] })))}` : ""}`);
}

// ================================================================== A RECEBER
async function abaReceber(c) {
  const lista = await todas(() => sb.from("receber_cliente").select("*"));
  c.innerHTML = `
    <div class="numeros">
      ${numero("Em aberto", R(soma(lista, "valor_aberto")), lista.length + " cliente(s)")}
      ${numero("Vencido", R(soma(lista, "valor_vencido")), lista.filter((x) => x.parcelas_vencidas > 0).length + " cliente(s) em atraso")}
      ${numero("Atraso acima de 30 dias", R(soma(lista.filter((x) => x.maior_atraso_dias > 30), "valor_vencido")))}
    </div>
    <div class="cartao">
      <div class="filtros">
        <label style="flex:2 1 200px">Cliente <input id="r-busca" placeholder="nome"></label>
        <label>Ordenar por <select id="r-ordem"><option value="valor_vencido">valor vencido</option><option value="valor_aberto">valor em aberto</option><option value="maior_atraso_dias">maior atraso</option><option value="nome">nome</option></select></label>
      </div>
      <div id="r-tab" style="margin-top:10px"></div>
      <p class="aviso">Só o nome do cliente vai para a nuvem (sem CPF/telefone). Detalhe das parcelas: no sistema da loja.</p>
    </div>`;
  const desenhar = () => {
    const t = $("#r-busca").value.trim().toUpperCase(), o = $("#r-ordem").value;
    const l = lista.filter((x) => !t || x.nome.toUpperCase().includes(t))
      .sort((a, b) => (o === "nome" ? a.nome.localeCompare(b.nome) : Number(b[o]) - Number(a[o])));
    $("#r-tab").innerHTML = tabela(
      [{ t: "Cliente", q: 1 }, { t: "Em aberto", n: 1 }, { t: "Parcelas", n: 1 }, { t: "Vencido", n: 1 }, { t: "Venc.", n: 1 }, { t: "Maior atraso", n: 1 }, { t: "Últ. pagamento" }],
      l.slice(0, 500).map((x) => ({ cel: [h(x.nome), R(x.valor_aberto), N(x.parcelas_abertas), R(x.valor_vencido), N(x.parcelas_vencidas),
        x.maior_atraso_dias ? `<span class="${x.maior_atraso_dias > 30 ? "vermelho" : "laranja"}">${N(x.maior_atraso_dias)} dias</span>` : "", D(x.ultimo_pagamento)] })),
      ["Total (" + l.length + ")", R(soma(l, "valor_aberto")), "", R(soma(l, "valor_vencido")), "", "", ""]);
  };
  $("#r-busca").oninput = desenhar;
  $("#r-ordem").onchange = desenhar;
  desenhar();
}

// ================================================================== A PAGAR
async function abaPagar(c) {
  const lista = await todas(() => sb.from("conta_pagar").select("*").order("vencimento"));
  const h0 = hoje(), em7 = somaDias(h0, 7), em30 = somaDias(h0, 30);
  const abertas = lista.filter((x) => x.situacao === "ABERTA");
  const pagas = lista.filter((x) => x.situacao === "PAGA").sort((a, b) => (b.data_pagamento || "").localeCompare(a.data_pagamento || ""));
  const linha = (x) => {
    const cls = x.situacao !== "ABERTA" ? "" : x.vencimento < h0 ? "vermelho" : x.vencimento <= em7 ? "laranja" : "";
    return { cel: [`<span class="${cls}">${D(x.vencimento)}</span>`, h(x.descricao) + (x.parcelas > 1 ? ` (${x.parcela}/${x.parcelas})` : ""), h(nomeForn(x.fornecedor_id)),
                   h(x.categoria || ""), h(x.forma_prevista || ""), R(x.valor)] };
  };
  c.innerHTML = `
    <div class="numeros">
      ${numero("Em aberto", R(soma(abertas, "valor")), abertas.length + " conta(s)")}
      ${numero("Vencidas", R(soma(abertas.filter((x) => x.vencimento < h0), "valor")))}
      ${numero("Próximos 7 dias", R(soma(abertas.filter((x) => x.vencimento >= h0 && x.vencimento <= em7), "valor")))}
      ${numero("Próximos 30 dias", R(soma(abertas.filter((x) => x.vencimento >= h0 && x.vencimento <= em30), "valor")))}
    </div>
    <div class="cartao"><h3>Contas em aberto (vencidas em vermelho, até 7 dias em laranja)</h3>
      ${tabela([{ t: "Vencimento" }, { t: "Descrição", q: 1 }, { t: "Fornecedor" }, { t: "Categoria" }, { t: "Forma" }, { t: "Valor", n: 1 }], abertas.map(linha), ["", "Total", "", "", "", R(soma(abertas, "valor"))])}
    </div>
    <div class="cartao"><h3>Pagas nos últimos 2 meses</h3>
      ${tabela([{ t: "Pago em" }, { t: "Descrição", q: 1 }, { t: "Fornecedor" }, { t: "Forma" }, { t: "Valor pago", n: 1 }],
        pagas.map((x) => ({ cel: [D(x.data_pagamento), h(x.descricao), h(nomeForn(x.fornecedor_id)), h(x.forma_pagamento || ""), R(x.valor_pago ?? x.valor)] })))}
    </div>`;
}

iniciar();
