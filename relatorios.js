// =====================================================================================
// relatorios.js — RELATÓRIOS GERAIS NA WEB DOS PROPRIETÁRIOS   (menu "Relatórios")
// -------------------------------------------------------------------------------------
// Pedido do Felipe (11/12/2026): relatórios de vendas, comissão, contas a receber, contas a pagar, caixa, compras e
// estoque, na página web (lendo a cópia que a loja manda para a nuvem). Só leitura: nada aqui altera a loja.
// Cada relatório tem filtros, botão Imprimir (só o relatório sai no papel) e Exportar (planilha .csv para o Excel).
// LIMITES DOS DADOS NA NUVEM (iguais às outras telas):
//   - resumos por dia (vendas por dia/forma/vendedor/grupo, caixa por operação/forma): TODO o histórico;
//   - detalhe (venda a venda, itens, recebimentos, compras, contas pagas): só os últimos 2 MESES;
//   - contas a receber: por cliente (só nome e totais) e por mês de vencimento — as parcelas ficam na loja.
//   O relatório que usa detalhe avisa e corta o período nos 2 meses.
// REGRA DA COMISSÃO (a mesma do sistema da loja, Relatorios/Catalogo.cs "Comissão por vendedor"):
//   valor vendido pelo vendedor de cada ITEM (vendas finalizadas; qualquer forma de pagamento; trocas não descontam)
//   × % da FICHA do funcionário (vazio = 0%) ou o % GERAL (Parâmetros › COMISSAO_PERC) — o usuário escolhe.
// Dados extras usados (nuvem/supabase/05_relatorios_web.sql): funcionario.comissao, parametro, receber_vencimento.
// QUEM CHAMA: index.html (menu Relatórios). Base (sb, todas, tabela, R, N, D...): app.js.
// =====================================================================================
"use strict";

ICONES["impressora"] = "<path d='M7 8.5V3.5h10v5M7 17H4.5v-6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2V17H17'/><path d='M7 13.5h10v7H7z'/>";
ICONES["planilha"] = "<rect x='4' y='3.5' width='16' height='17' rx='2'/><path d='M4 9h16M4 14.5h16M10 3.5v17'/>";
ABAS.relatorios = ["Relatórios", abaRelatorios];

// ------------------------------------------------------------------ pecinhas
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeMes = (s) => `${MESES[Number(s.slice(5, 7)) - 1]}/${s.slice(0, 4)}`;
const pct = (v, t) => (t ? N((100 * v) / t, 1) + "%" : "");
const varia = (a, b) => (b ? `<span class="${a >= b ? "positivo" : "negativo"}">${a >= b ? "▲" : "▼"} ${N(Math.abs((a / b - 1) * 100), 1)}%</span>` : "");
const cor = (v) => `<span class="${v < 0 ? "negativo" : v > 0 ? "positivo" : ""}">${R(v)}</span>`;
const grupoCod = (id) => `<span class="mono">${String(id).padStart(3, "0")}</span>`;
const aviso = (t) => `<div class="nota">${t}</div>`;
// período de detalhe: corta nos 2 meses e devolve o aviso
function doisMeses(f) {
  const c = corte2Meses();
  if (f.de >= c) return "";
  f.de = c;
  return aviso(`Este relatório usa o detalhe venda a venda, que fica na nuvem só para os últimos 2 meses: período ajustado para começar em ${D(c)}.`);
}
// mapa [chave] -> objeto somando campos
function somaPor(lista, chave, campos, extra) {
  const m = new Map();
  for (const x of lista) {
    const k = typeof chave === "function" ? chave(x) : x[chave];
    let o = m.get(k);
    if (!o) { o = { chave: k, ...(extra ? extra(x) : {}) }; for (const c of campos) o[c] = 0; m.set(k, o); }
    for (const c of campos) o[c] += Number(x[c] || 0);
  }
  return [...m.values()];
}

// ------------------------------------------------------------------ catálogo
// periodo: "todo" (resumos, todo o histórico) | "2m" (detalhe, 2 meses) | null (sem período: situação de hoje)
const RELATORIOS = [
  // ---------------- vendas
  { chave: "vendas-mes", cat: "Vendas", titulo: "Vendas por mês (comparativo com o ano anterior)", periodo: null,
    desc: "Mês a mês do ano escolhido ao lado do mesmo mês do ano anterior: vendido, vendas, peças e ticket médio.",
    extras: () => { const a = Number(hoje().slice(0, 4)); return `<label class="campo-inline">Ano <select id="f-ano">${[0, 1, 2, 3, 4, 5].map((i) => `<option>${a - i}</option>`).join("")}</select></label>`; },
    rodar: relVendasMes },
  { chave: "vendas-grupo", cat: "Vendas", titulo: "Vendas por grupo de produto", periodo: "todo",
    desc: "Quanto cada grupo vendeu no período (peças e valor) e a participação no total.", rodar: relVendasGrupo },
  { chave: "vendas-forma", cat: "Vendas", titulo: "Vendas por forma de pagamento, mês a mês", periodo: "todo",
    desc: "Valor recebido em cada forma de pagamento (líquido do troco), por mês.", rodar: relVendasForma },
  { chave: "vendas-hora", cat: "Vendas", titulo: "Movimento por dia da semana e hora", periodo: "2m",
    desc: "Em que dias e horários a loja mais vende (quantidade de vendas e valor). Ajuda a montar a escala.", rodar: relVendasHora },
  { chave: "produtos-vendidos", cat: "Vendas", titulo: "Produtos mais vendidos (com lucro bruto estimado)", periodo: "2m",
    desc: "Ranking de produtos no período, com o lucro bruto estimado pelo preço de compra atual de cada produto.",
    extras: () => `<label class="campo-inline">Grupo <select id="f-grupo"><option value="">todos</option>${Object.values(CAD.grupo).sort((a, b) => a.grupo_id - b.grupo_id)
      .map((g) => `<option value="${g.grupo_id}">${String(g.grupo_id).padStart(3, "0")} ${h(g.descricao)}</option>`).join("")}</select></label>
      <label class="campo-inline">Ordenar por <select id="f-ordem"><option value="total">valor</option><option value="pecas">peças</option><option value="lucro">lucro</option></select></label>`,
    rodar: relProdutosVendidos },
  // ---------------- comissão
  { chave: "comissao-vendedor", cat: "Comissão", titulo: "Comissão por vendedor", periodo: "todo",
    desc: "Total vendido por vendedor (o vendedor de cada item) e a comissão. Mesma regra do relatório do sistema.",
    extras: () => `<label class="campo-inline">% da comissão <select id="f-perc"><option value="GERAL">geral (Parâmetros)</option><option value="FICHA">da ficha de cada funcionário</option></select></label>`,
    rodar: relComissaoVendedor },
  { chave: "comissao-venda", cat: "Comissão", titulo: "Comissão por venda", periodo: "2m",
    desc: "Venda a venda, o vendedor, o valor vendido por ele e a comissão. Para conferir o fechamento da comissão.",
    extras: () => `<label class="campo-inline">% da comissão <select id="f-perc"><option value="GERAL">geral (Parâmetros)</option><option value="FICHA">da ficha de cada funcionário</option></select></label>
      <label class="campo-inline">Vendedor <select id="f-vend"><option value="">todos</option>${Object.values(CAD.func).sort((a, b) => a.nome.localeCompare(b.nome))
      .map((f) => `<option value="${f.funcionario_id}">${h(f.nome)}</option>`).join("")}</select></label>`,
    rodar: relComissaoVenda },
  // ---------------- contas a receber
  { chave: "recebimentos", cat: "Contas a receber", titulo: "Recebimentos de crediário no período", periodo: "2m",
    desc: "O que foi recebido de parcelas: principal, juros, multa e desconto, por dia e por funcionário.", rodar: relRecebimentos },
  { chave: "receber-previsao", cat: "Contas a receber", titulo: "Previsão de recebimento (por mês de vencimento)", periodo: null,
    desc: "Saldo em aberto do crediário por mês de vencimento: o que está vencido e o que vai entrar nos próximos meses.", rodar: relReceberPrevisao },
  { chave: "inadimplencia", cat: "Contas a receber", titulo: "Inadimplência por faixa de atraso", periodo: null,
    desc: "Clientes em atraso agrupados pelo maior atraso (até 30, 60, 90, 180 dias e mais) e os maiores devedores.", rodar: relInadimplencia },
  // ---------------- contas a pagar
  { chave: "pagar-vencimento", cat: "Contas a pagar", titulo: "Contas a pagar por vencimento e categoria", periodo: null,
    desc: "Contas em aberto somadas por mês de vencimento e por categoria (mercadoria, aluguel, salários...).", rodar: relPagarVencimento },
  { chave: "pagar-pagas", cat: "Contas a pagar", titulo: "Contas pagas no período", periodo: "2m",
    desc: "O que foi pago, por categoria e por fornecedor, com a lista das contas.", rodar: relPagarPagas },
  { chave: "fluxo-previsto", cat: "Contas a pagar", titulo: "Fluxo de caixa previsto (crediário a receber × contas a pagar)", periodo: null,
    desc: "Mês a mês: o que vence a receber do crediário e a pagar das contas, o saldo e o acumulado. Não inclui as vendas futuras.",
    rodar: relFluxoPrevisto },
  // ---------------- caixa
  { chave: "caixa-resumo", cat: "Caixa", titulo: "Entradas e saídas do caixa por operação e forma", periodo: "todo",
    desc: "Somatório de todos os caixas no período: vendas, recebimentos, sangrias, suprimentos, pagamentos... por forma.", rodar: relCaixaResumo },
  { chave: "caixa-diferencas", cat: "Caixa", titulo: "Diferenças de caixa (sobras e faltas)", periodo: "2m",
    desc: "Sessões fechadas com diferença entre o contado e o esperado, por operador e por caixa.", rodar: relCaixaDiferencas },
  // ---------------- compras e estoque
  { chave: "compras-fornecedor", cat: "Compras e estoque", titulo: "Compras por fornecedor", periodo: "2m",
    desc: "Notas de entrada lançadas no período, somadas por fornecedor, com a lista das notas.", rodar: relComprasFornecedor },
  { chave: "estoque-valor", cat: "Compras e estoque", titulo: "Valor do estoque por grupo", periodo: null,
    desc: "Peças em estoque e o valor pelo preço de compra e pelo preço de venda, por grupo (produtos ativos, estoque positivo).", rodar: relEstoqueValor },
  { chave: "estoque-parado", cat: "Compras e estoque", titulo: "Produtos parados (sem venda há muito tempo)", periodo: null,
    desc: "Produtos com estoque e sem venda há mais de N dias, ordenados pelo valor parado (custo).",
    extras: () => `<label class="campo-inline">Sem venda há mais de <select id="f-dias"><option>60</option><option selected>90</option><option>180</option><option>365</option></select> dias</label>`,
    rodar: relEstoqueParado },
  { chave: "estoque-negativo", cat: "Compras e estoque", titulo: "Estoque negativo e abaixo do mínimo", periodo: null,
    desc: "Produtos ativos com estoque negativo (erro de lançamento ou venda sem entrada) e os que estão no mínimo ou abaixo.", rodar: relEstoqueNegativo },
];

// ------------------------------------------------------------------ tela
let relAtual = null;
async function abaRelatorios(c) {
  const chave = sessionStorage.getItem("loja.rel") || "";
  const r = RELATORIOS.find((x) => x.chave === chave);
  if (r) return telaRelatorio(c, r);
  const cats = [...new Set(RELATORIOS.map((x) => x.cat))];
  c.innerHTML = `
    ${cabecalho("Relatórios", "Escolha o relatório. Todos leem a cópia que a loja manda para a nuvem (resumos de todo o histórico; detalhe dos últimos 2 meses).")}
    <div class="rel-catalogo">${cats.map((cat) => `
      <div class="painel"><div class="titulo-painel">${h(cat)}</div>
        ${RELATORIOS.filter((x) => x.cat === cat).map((x) => `
          <button type="button" class="rel-item" data-rel="${x.chave}"><strong>${h(x.titulo)}</strong>
            <span class="dica">${h(x.desc)}${x.periodo === "2m" ? " (últimos 2 meses)" : ""}</span></button>`).join("")}
      </div>`).join("")}</div>`;
  c.querySelectorAll("[data-rel]").forEach((b) => (b.onclick = () => {
    sessionStorage.setItem("loja.rel", b.dataset.rel);
    telaRelatorio(c, RELATORIOS.find((x) => x.chave === b.dataset.rel));
  }));
}

function telaRelatorio(c, r) {
  relAtual = r;
  const h0 = hoje(), mes1 = h0.slice(0, 8) + "01";
  const atalhos = r.periodo === "2m"
    ? { "Hoje": [h0, h0], "7 dias": [somaDias(h0, -6), h0], "Este mês": [mes1, h0], "Mês passado": [somaMeses(mes1, -1), somaDias(mes1, -1)], "2 meses": [corte2Meses(), h0] }
    : { "Este mês": [mes1, h0], "Mês passado": [somaMeses(mes1, -1), somaDias(mes1, -1)], "3 meses": [somaMeses(mes1, -2), h0],
        "Este ano": [h0.slice(0, 4) + "-01-01", h0], "Ano passado": [`${Number(h0.slice(0, 4)) - 1}-01-01`, `${Number(h0.slice(0, 4)) - 1}-12-31`] };
  c.innerHTML = `
    <div class="cabecalho"><div><h1>${h(r.titulo)}</h1><div class="sub">${h(r.desc)}</div></div>
      <div class="rel-acoes"><button class="btn" id="rel-voltar">‹ Relatórios</button>
        <button class="btn" id="rel-imprimir">${ico("impressora", 18)} Imprimir</button>
        <button class="btn" id="rel-csv">${ico("planilha", 18)} Exportar (Excel)</button></div></div>
    <div class="painel barra-busca rel-filtros">
      ${r.periodo ? `<label class="campo-inline">De <input type="date" id="f-de" value="${mes1}"></label>
        <label class="campo-inline">Até <input type="date" id="f-ate" value="${h0}"></label>` : ""}
      ${r.extras ? r.extras() : ""}
      <button class="btn btn-primario" id="rel-ver">${ico("busca", 18)} Ver</button>
      ${r.periodo ? `<div class="atalhos-periodo">${Object.keys(atalhos).map((k) => `<button class="btn btn-pequeno" data-atalho="${h(k)}">${h(k)}</button>`).join("")}</div>` : ""}
    </div>
    <div class="rel-impresso-cab"><strong>Loja Xamego — ${h(r.titulo)}</strong> <span id="rel-filtro-texto"></span></div>
    <div id="rel-res"></div>`;
  $("#rel-voltar").onclick = () => { sessionStorage.removeItem("loja.rel"); abaRelatorios(c); };
  $("#rel-imprimir").onclick = () => window.print();
  $("#rel-csv").onclick = exportarCsv;
  $("#rel-ver").onclick = rodarRelatorio;
  c.querySelectorAll("[data-atalho]").forEach((b) => (b.onclick = () => { [$("#f-de").value, $("#f-ate").value] = atalhos[b.dataset.atalho]; rodarRelatorio(); }));
  c.querySelectorAll(".rel-filtros select").forEach((s) => (s.onchange = rodarRelatorio));
  return rodarRelatorio();
}

async function rodarRelatorio() {
  const r = relAtual, res = $("#rel-res");
  const f = { de: $("#f-de")?.value, ate: $("#f-ate")?.value };
  if (r.periodo && (!f.de || !f.ate || f.de > f.ate)) { res.innerHTML = `<div class="aviso aviso-erro">${ico("bloqueio", 18)}<span>Período inválido.</span></div>`; return; }
  res.innerHTML = `<div class="carregando">Carregando...</div>`;
  const n = novoPedido("rel");
  try {
    const pre = r.periodo === "2m" ? doisMeses(f) : "";
    const html = await r.rodar(f);
    if (!atual("rel", n)) return;
    const filtros = [...document.querySelectorAll(".rel-filtros select")].map((s) => s.closest("label").firstChild.textContent.trim() + " " + s.selectedOptions[0].text);
    $("#rel-filtro-texto").textContent = [r.periodo ? `de ${D(f.de)} a ${D(f.ate)}` : `situação em ${D(hoje())}`, ...filtros].join(" · ") + ` · dados da nuvem`;
    res.innerHTML = pre + html;
  } catch (err) {
    if (atual("rel", n)) res.innerHTML = `<div class="aviso aviso-erro">${ico("bloqueio", 18)}<span>Erro: ${h(err.message || err)}</span></div>`;
  }
}

// Exporta as tabelas do relatório para .csv (separador ";", acentos em UTF-8: abre certo no Excel em português)
function exportarCsv() {
  const linhas = [[relAtual.titulo], [$("#rel-filtro-texto").textContent]];
  $("#rel-res").querySelectorAll("table").forEach((t) => {
    const titulo = t.closest(".painel-tabela")?.previousElementSibling;
    linhas.push([]);
    if (titulo?.classList.contains("titulo-secao")) linhas.push([titulo.textContent.trim()]);
    t.querySelectorAll("tr").forEach((tr) => linhas.push([...tr.children].map((td) => td.textContent.replace(/\s+/g, " ").replace(/^R\$\s?/, "").trim())));
  });
  const csv = "﻿" + linhas.map((l) => l.map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${relAtual.chave}-${hoje()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ================================================================== VENDAS
async function relVendasMes() {
  const ano = Number($("#f-ano").value);
  const dias = await todas(() => sb.from("resumo_venda_dia").select("data,qtd_vendas,pecas,total").gte("data", `${ano - 1}-01-01`).lte("data", `${ano}-12-31`));
  const por = (a, m) => dias.filter((d) => d.data.startsWith(`${a}-${String(m).padStart(2, "0")}`));
  const linhas = [];
  let tA = 0, tB = 0, qA = 0, pA = 0;
  for (let m = 1; m <= 12; m++) {
    const a = por(ano, m), b = por(ano - 1, m);
    const va = soma(a, "total"), vb = soma(b, "total"), qa = soma(a, "qtd_vendas");
    tA += va; tB += vb; qA += qa; pA += soma(a, "pecas");
    linhas.push({ cel: [`${MESES[m - 1]}`, N(qa), N(soma(a, "pecas")), R(va), R(qa ? va / qa : 0), R(vb), varia(va, vb)] });
  }
  const max = Math.max(1, ...linhas.map((_, i) => soma(por(ano, i + 1), "total")));
  return `${indicadores(
      indicador("vendas", "azul", `Vendido em ${ano}`, R(tA), `${ano - 1}: ${R(tB)} ${varia(tA, tB)}`),
      indicador("relatorios", "azul", "Vendas", N(qA), "ticket médio " + R(qA ? tA / qA : 0)),
      indicador("produtos", "cinza", "Peças", N(pA)))}
    <div class="painel"><div class="barras">${linhas.map((_, i) => { const v = soma(por(ano, i + 1), "total"); return `<div style="height:${(100 * v) / max}%" title="${MESES[i]}: ${R(v)}"></div>`; }).join("")}</div>
      <div class="barras-legenda"><span>jan</span><span>dez</span></div></div>
    ${tabela([{ t: "Mês" }, { t: "Vendas", n: 1 }, { t: "Peças", n: 1 }, { t: `Vendido ${ano}`, n: 1 }, { t: "Ticket médio", n: 1 }, { t: `Vendido ${ano - 1}`, n: 1 }, { t: "Variação", n: 1 }],
      linhas, ["Total", N(qA), N(pA), R(tA), R(qA ? tA / qA : 0), R(tB), varia(tA, tB)])}`;
}

async function relVendasGrupo(f) {
  const l = await todas(() => sb.from("resumo_venda_grupo").select("grupo_id,pecas,total").gte("data", f.de).lte("data", f.ate));
  const g = somaPor(l, "grupo_id", ["pecas", "total"]).sort((a, b) => b.total - a.total);
  const t = soma(g, "total");
  let acum = 0;
  return tabela([{ t: "Grupo" }, { t: "Descrição" }, { t: "Peças", n: 1 }, { t: "Vendido", n: 1 }, { t: "% do total", n: 1 }, { t: "% acumulado", n: 1 }],
    g.map((x) => { acum += x.total; return { cel: [grupoCod(x.chave), h(nomeGrupo(x.chave)), N(x.pecas), R(x.total), pct(x.total, t), pct(acum, t)] }; }),
    [`${g.length} grupos`, "", N(soma(g, "pecas")), R(t), "100%", ""]);
}

async function relVendasForma(f) {
  const l = await todas(() => sb.from("resumo_venda_forma").select("data,forma_id,valor,qtd").gte("data", f.de).lte("data", f.ate));
  const formas = somaPor(l, "forma_id", ["valor", "qtd"]).sort((a, b) => b.valor - a.valor);
  const meses = [...new Set(l.map((x) => x.data.slice(0, 7)))].sort();
  const cel = (m, fid) => soma(l.filter((x) => x.data.startsWith(m) && x.forma_id === fid), "valor");
  const t = soma(formas, "valor");
  return `${tabela([{ t: "Forma de pagamento" }, { t: "Vendas", n: 1 }, { t: "Valor", n: 1 }, { t: "%", n: 1 }],
      formas.map((x) => ({ cel: [h(nomeForma(x.chave)), N(x.qtd), R(x.valor), pct(x.valor, t)] })), ["Total", "", R(t), "100%"], "No período")}
    ${meses.length > 1 ? tabela([{ t: "Mês" }, ...formas.map((x) => ({ t: nomeForma(x.chave), n: 1 })), { t: "Total", n: 1 }],
      meses.map((m) => ({ cel: [nomeMes(m + "-01"), ...formas.map((x) => R(cel(m, x.chave))), R(soma(l.filter((x) => x.data.startsWith(m)), "valor"))] })),
      ["Total", ...formas.map((x) => R(x.valor)), R(t)], "Mês a mês") : ""}`;
}

async function relVendasHora(f) {
  const l = await todas(() => sb.from("venda").select("data_hora,total").eq("situacao", "FINALIZADA").gte("data", f.de).lte("data", f.ate));
  const m = {}; let maxV = 0;
  for (const v of l) {
    // venda migrada do sistema antigo não tem hora (00:00): fica na linha "sem hora"
    const d = new Date(v.data_hora.replace(" ", "T")), semHora = d.getHours() === 0 && d.getMinutes() === 0;
    const k = `${d.getDay()}-${semHora ? "x" : d.getHours()}`;
    const o = (m[k] ??= { qtd: 0, total: 0 }); o.qtd++; o.total += Number(v.total); maxV = Math.max(maxV, o.total);
  }
  const horas = [...new Set(Object.keys(m).map((k) => k.split("-")[1]))].sort((a, b) => (a === "x") - (b === "x") || a - b);
  const dias = [1, 2, 3, 4, 5, 6, 0];
  const celula = (d, hh) => {
    const o = m[`${d}-${hh}`];
    if (!o) return "";
    return `<span class="rel-calor" style="--calor:${Math.round((100 * o.total) / (maxV || 1))}%">${R(o.total)}<small>${o.qtd} venda(s)</small></span>`;
  };
  const porDia = dias.map((d) => ({ d, ...Object.entries(m).filter(([k]) => k.startsWith(d + "-")).reduce((a, [, o]) => ({ qtd: a.qtd + o.qtd, total: a.total + o.total }), { qtd: 0, total: 0 }) }));
  return `${tabela([{ t: "Hora" }, ...dias.map((d) => ({ t: DIAS[d], n: 1 }))],
      horas.map((hh) => ({ cel: [hh === "x" ? "sem hora*" : `${String(hh).padStart(2, "0")}h`, ...dias.map((d) => celula(d, hh))] })),
      ["Total", ...porDia.map((x) => R(x.total))], `Valor vendido por hora e dia da semana <span class="dica">${l.length} vendas; quanto mais forte a cor, mais vendeu</span>`)}
    ${horas.includes("x") ? `<div class="dica">* vendas migradas do sistema antigo, que guardava só a data (sem a hora).</div>` : ""}`;
}

async function relProdutosVendidos(f) {
  const grupo = $("#f-grupo").value, ordem = $("#f-ordem").value;
  const [itens, vendas, prods] = await Promise.all([
    todas(() => sb.from("venda_item").select("venda_id,produto_id,codigo,descricao,quantidade,total").gte("data", f.de).lte("data", f.ate)),
    todas(() => sb.from("venda").select("venda_id").eq("situacao", "FINALIZADA").gte("data", f.de).lte("data", f.ate)),
    todas(() => sb.from("produto").select("produto_id,grupo_id,preco_custo_medio,preco_compra,estoque_atual")),
  ]);
  const ok = new Set(vendas.map((v) => v.venda_id)), P = new Map(prods.map((p) => [p.produto_id, p]));
  const l = somaPor(itens.filter((i) => ok.has(i.venda_id) && (!grupo || String(P.get(i.produto_id)?.grupo_id) === grupo)),
    "produto_id", ["quantidade", "total"], (i) => ({ codigo: i.codigo, descricao: i.descricao }));
  for (const x of l) {
    const p = P.get(x.chave), custo = p ? custoDe(p) : 0;
    x.pecas = x.quantidade; x.custo = custo * x.quantidade; x.lucro = custo ? x.total - x.custo : null; x.estoque = Number(p?.estoque_atual || 0);
  }
  l.sort((a, b) => (b[ordem] ?? -1e15) - (a[ordem] ?? -1e15));
  const t = soma(l, "total"), lc = l.filter((x) => x.lucro !== null);
  return `${indicadores(
      indicador("vendas", "azul", "Vendido", R(t), `${l.length} produto(s)`),
      indicador("produtos", "cinza", "Peças", Q(soma(l, "pecas"))),
      indicador("relatorios", "verde", "Lucro bruto estimado", R(soma(lc, "lucro")), `margem ${pct(soma(lc, "lucro"), soma(lc, "total"))} (produtos com custo)`))}
    ${tabela([{ t: "#" }, { t: "Código" }, { t: "Produto", q: 1 }, { t: "Peças", n: 1 }, { t: "Vendido", n: 1 }, { t: "% do total", n: 1 }, { t: "Custo", n: 1 }, { t: "Lucro bruto", n: 1 }, { t: "Margem", n: 1 }, { t: "Estoque hoje", n: 1 }],
      l.slice(0, 300).map((x, i) => ({ cel: [i + 1, `<span class="mono">${h(x.codigo)}</span>`, h(x.descricao), Q(x.pecas), R(x.total), pct(x.total, t),
        x.lucro === null ? `<span class="dica">sem custo</span>` : R(x.custo), x.lucro === null ? "" : cor(x.lucro), x.lucro === null ? "" : pct(x.lucro, x.total), Q(x.estoque)] })),
      null, `Produtos <span class="dica">${l.length > 300 ? "300 primeiros de " + l.length : l.length}; custo = preço de compra atual do cadastro (estimativa)</span>`)}`;
}

// ================================================================== COMISSÃO
async function percComissao() {
  const modo = $("#f-perc").value;
  const [par, func] = await Promise.all([
    uma(sb.from("parametro").select("valor").eq("chave", "COMISSAO_PERC")),
    todas(() => sb.from("funcionario").select("funcionario_id,comissao")),
  ]);
  const geral = Number(String(par[0]?.valor ?? "1").replace(",", ".")) || 0;
  const ficha = new Map(func.map((x) => [x.funcionario_id, Number(x.comissao || 0)]));
  return { modo, geral, perc: (id) => (!id ? 0 : modo === "GERAL" ? geral : ficha.get(id) ?? 0) };
}
// arred2 (2 casas) vem de precos.js

async function relComissaoVendedor(f) {
  const [l, pc] = await Promise.all([
    todas(() => sb.from("resumo_venda_vendedor").select("vendedor_id,qtd_vendas,pecas,total").gte("data", f.de).lte("data", f.ate)), percComissao()]);
  const v = somaPor(l, "vendedor_id", ["qtd_vendas", "pecas", "total"]).sort((a, b) => b.total - a.total);
  for (const x of v) { x.perc = pc.perc(x.chave); x.comissao = arred2((x.total * x.perc) / 100); }
  return `${aviso(pc.modo === "GERAL" ? `Comissão geral dos Parâmetros: ${N(pc.geral, 2)}% para todos.` : "% da ficha de cada funcionário (Comissão %); funcionário sem % na ficha = 0%.")}
    ${tabela([{ t: "Vendedor" }, { t: "Vendas*", n: 1 }, { t: "Peças", n: 1 }, { t: "Vendido", n: 1 }, { t: "Comissão %", n: 1 }, { t: "Comissão", n: 1 }],
      v.map((x) => ({ cel: [h(nomeFunc(x.chave)), N(x.qtd_vendas), Q(x.pecas), R(x.total), x.chave ? N(x.perc, 2) : "", x.chave ? R(x.comissao) : `<span class="dica">item sem vendedor</span>`] })),
      ["Total", "", Q(soma(v, "pecas")), R(soma(v, "total")), "", R(soma(v, "comissao"))])}
    <div class="dica">* vendas somadas dia a dia (a mesma venda com dois vendedores conta para os dois). Vendas canceladas não entram; trocas não descontam.</div>`;
}

async function relComissaoVenda(f) {
  const vend = $("#f-vend").value;
  const [itens, vendas, pc] = await Promise.all([
    todas(() => sb.from("venda_item").select("venda_id,vendedor_id,quantidade,total").gte("data", f.de).lte("data", f.ate)),
    todas(() => sb.from("venda").select("venda_id,data_hora,cliente_nome").eq("situacao", "FINALIZADA").gte("data", f.de).lte("data", f.ate)),
    percComissao()]);
  const V = new Map(vendas.map((v) => [v.venda_id, v]));
  const l = somaPor(itens.filter((i) => V.has(i.venda_id) && i.vendedor_id && (!vend || String(i.vendedor_id) === vend)),
    (i) => `${i.venda_id}|${i.vendedor_id}`, ["quantidade", "total"], (i) => ({ venda_id: i.venda_id, vendedor_id: i.vendedor_id }));
  for (const x of l) { x.perc = pc.perc(x.vendedor_id); x.comissao = arred2((x.total * x.perc) / 100); x.dh = V.get(x.venda_id).data_hora; }
  l.sort((a, b) => nomeFunc(a.vendedor_id).localeCompare(nomeFunc(b.vendedor_id)) || a.dh.localeCompare(b.dh));
  const porVend = somaPor(l, "vendedor_id", ["total", "comissao"]).sort((a, b) => b.total - a.total);
  return `${tabela([{ t: "Vendedor" }, { t: "Vendas", n: 1 }, { t: "Vendido", n: 1 }, { t: "Comissão", n: 1 }],
      porVend.map((x) => ({ cel: [h(nomeFunc(x.chave)), N(l.filter((y) => y.vendedor_id === x.chave).length), R(x.total), R(x.comissao)] })),
      ["Total", N(l.length), R(soma(l, "total")), R(soma(l, "comissao"))], "Resumo")}
    ${tabela([{ t: "Data/hora" }, { t: "Venda" }, { t: "Cliente", q: 1 }, { t: "Vendedor" }, { t: "Peças", n: 1 }, { t: "Vendido", n: 1 }, { t: "%", n: 1 }, { t: "Comissão", n: 1 }],
      l.map((x) => ({ cel: [DH(x.dh), `<span class="mono">${x.venda_id}</span>`, h(V.get(x.venda_id).cliente_nome || "CONSUMIDOR"), h(nomeFunc(x.vendedor_id)),
        Q(x.quantidade), R(x.total), N(x.perc, 2), R(x.comissao)] })), null, "Venda a venda")}`;
}

// ================================================================== CONTAS A RECEBER
async function relRecebimentos(f) {
  const l = await todas(() => sb.from("recebimento").select("*").gte("data", f.de).lte("data", f.ate).order("data_hora"));
  const ok = l.filter((x) => x.situacao !== "ESTORNADO"), est = l.filter((x) => x.situacao === "ESTORNADO");
  const campos = ["principal", "juros", "multa", "desconto", "total"];
  const dias = somaPor(ok, "data", campos).sort((a, b) => a.chave.localeCompare(b.chave));
  const func = somaPor(ok, "funcionario_id", campos).sort((a, b) => b.total - a.total);
  const lin = (x, nome) => [nome, R(x.principal), R(x.juros), R(x.multa), R(x.desconto), R(x.total)];
  const cols = (t) => [{ t }, { t: "Principal", n: 1 }, { t: "Juros", n: 1 }, { t: "Multa", n: 1 }, { t: "Desconto", n: 1 }, { t: "Recebido", n: 1 }];
  const tot = Object.fromEntries(campos.map((c) => [c, soma(ok, c)]));
  return `${indicadores(
      indicador("recebimento", "verde", "Recebido", R(tot.total), `${ok.length} recebimento(s)`),
      indicador("contas-receber", "azul", "Juros + multa", R(tot.juros + tot.multa)),
      indicador("bloqueio", est.length ? "vermelho" : "cinza", "Estornados", N(est.length), R(soma(est, "total"))))}
    <div class="grade2">
      <div>${tabela(cols("Funcionário"), func.map((x) => ({ cel: lin(x, h(nomeFunc(x.chave))) })), lin(tot, "Total"), "Por funcionário")}</div>
      <div>${tabela(cols("Dia"), dias.map((x) => ({ cel: lin(x, `${D(x.chave)} ${diaSemana(x.chave)}`) })), lin(tot, "Total"), "Por dia")}</div>
    </div>
    ${tabela([{ t: "Data/hora" }, { t: "Cliente", q: 1 }, { t: "Funcionário" }, { t: "Principal", n: 1 }, { t: "Juros+multa", n: 1 }, { t: "Desconto", n: 1 }, { t: "Total", n: 1 }, { t: "Situação" }],
      l.map((x) => ({ cls: x.situacao === "ESTORNADO" ? "cancelada" : "", cel: [DH(x.data_hora), h(x.cliente_nome || ""), h(nomeFunc(x.funcionario_id)), R(x.principal),
        R(Number(x.juros) + Number(x.multa)), R(x.desconto), R(x.total), x.situacao === "ESTORNADO" ? selo("Estornado", "vermelho") : ""] })), null, "Lista")}`;
}

async function relReceberPrevisao() {
  const l = (await todas(() => sb.from("receber_vencimento").select("*"))).sort((a, b) => a.mes.localeCompare(b.mes));
  const mes0 = hoje().slice(0, 8) + "01";
  const venc = l.filter((x) => x.mes < mes0), fut = l.filter((x) => x.mes >= mes0);
  const tv = soma(venc, "valor"), tf = soma(fut, "valor");
  return `${indicadores(
      indicador("contas-receber", "azul", "Total em aberto", R(tv + tf), N(soma(l, "parcelas")) + " parcela(s)"),
      indicador("alerta", "vermelho", "Vencido (meses anteriores)", R(tv), N(soma(venc, "parcelas")) + " parcela(s)"),
      indicador("relogio", "verde", "Próximos 3 meses", R(soma(fut.filter((x) => x.mes < somaMeses(mes0, 3)), "valor"))))}
    ${tabela([{ t: "Vencimento" }, { t: "Parcelas", n: 1 }, { t: "Valor em aberto", n: 1 }, { t: "% do total", n: 1 }],
      [...(venc.length ? [{ cls: "", cel: [`<span class="negativo">Vencidas (até ${nomeMes(somaMeses(mes0, -1))})</span>`, N(soma(venc, "parcelas")), `<span class="negativo">${R(tv)}</span>`, pct(tv, tv + tf)] }] : []),
       ...fut.map((x) => ({ cel: [nomeMes(x.mes) + (x.mes === mes0 ? " (este mês, inclui as já vencidas deste mês)" : ""), N(x.parcelas), R(x.valor), pct(x.valor, tv + tf)] }))],
      ["Total", N(soma(l, "parcelas")), R(tv + tf), "100%"])}
    <div class="dica">Saldo das parcelas em aberto (valor menos o já pago). Atualizado a cada hora pela loja.</div>`;
}

async function relInadimplencia() {
  const l = await todas(() => sb.from("receber_cliente").select("*"));
  const faixas = [["Em dia", 0, 0], ["1 a 30 dias", 1, 30], ["31 a 60 dias", 31, 60], ["61 a 90 dias", 61, 90], ["91 a 180 dias", 91, 180], ["181 a 365 dias", 181, 365], ["Mais de 1 ano", 366, 1e9]];
  const ta = soma(l, "valor_aberto"), tv = soma(l, "valor_vencido");
  const linhas = faixas.map(([nome, a, b]) => {
    const x = l.filter((c) => c.maior_atraso_dias >= a && c.maior_atraso_dias <= b);
    return { cel: [nome, N(x.length), R(soma(x, "valor_aberto")), R(soma(x, "valor_vencido")), pct(soma(x, "valor_vencido"), tv)] };
  });
  const top = l.filter((x) => x.valor_vencido > 0).sort((a, b) => b.valor_vencido - a.valor_vencido).slice(0, 50);
  return `${indicadores(
      indicador("contas-receber", "azul", "Em aberto", R(ta), l.length + " cliente(s)"),
      indicador("alerta", "vermelho", "Vencido", R(tv), pct(tv, ta) + " do em aberto"),
      indicador("relogio", "laranja", "Clientes em atraso", N(l.filter((x) => x.parcelas_vencidas > 0).length)))}
    ${tabela([{ t: "Maior atraso" }, { t: "Clientes", n: 1 }, { t: "Em aberto", n: 1 }, { t: "Vencido", n: 1 }, { t: "% do vencido", n: 1 }], linhas,
      ["Total", N(l.length), R(ta), R(tv), "100%"], "Por faixa de atraso (pelo maior atraso de cada cliente)")}
    ${tabela([{ t: "Cliente", q: 1 }, { t: "Vencido", n: 1 }, { t: "Parcelas vencidas", n: 1 }, { t: "Maior atraso", n: 1 }, { t: "Em aberto", n: 1 }, { t: "Últ. pagamento" }],
      top.map((x) => ({ cel: [h(x.nome), R(x.valor_vencido), N(x.parcelas_vencidas), N(x.maior_atraso_dias) + " dias", R(x.valor_aberto), D(x.ultimo_pagamento)] })), null, "50 maiores valores vencidos")}`;
}

// ================================================================== CONTAS A PAGAR
async function relPagarVencimento() {
  const l = await todas(() => sb.from("conta_pagar").select("*").eq("situacao", "ABERTA"));
  const h0 = hoje(), mes0 = h0.slice(0, 8) + "01";
  const chaveMes = (x) => (x.vencimento < mes0 ? "vencidas" : x.vencimento.slice(0, 7));
  const meses = [...new Set(l.map(chaveMes))].sort((a, b) => (a === "vencidas" ? -1 : b === "vencidas" ? 1 : a.localeCompare(b)));
  const cats = somaPor(l, (x) => x.categoria || "(sem categoria)", ["valor"]).sort((a, b) => b.valor - a.valor);
  const t = soma(l, "valor");
  const nomeM = (m) => (m === "vencidas" ? `<span class="negativo">Vencidas antes de ${nomeMes(mes0)}</span>` : nomeMes(m + "-01"));
  return `${indicadores(
      indicador("contas-pagar", "azul", "Em aberto", R(t), l.length + " conta(s)"),
      indicador("alerta", "vermelho", "Vencidas", R(soma(l.filter((x) => x.vencimento < h0), "valor"))),
      indicador("relogio", "laranja", "Este mês (a vencer)", R(soma(l.filter((x) => x.vencimento >= h0 && x.vencimento.startsWith(h0.slice(0, 7))), "valor"))))}
    ${tabela([{ t: "Vencimento" }, ...cats.map((c) => ({ t: c.chave, n: 1 })), { t: "Total", n: 1 }],
      meses.map((m) => { const x = l.filter((c) => chaveMes(c) === m); return { cel: [nomeM(m), ...cats.map((c) => { const v = soma(x.filter((y) => (y.categoria || "(sem categoria)") === c.chave), "valor"); return v ? R(v) : ""; }), R(soma(x, "valor"))] }; }),
      ["Total", ...cats.map((c) => R(c.valor)), R(t)], "Por mês de vencimento e categoria")}
    ${tabela([{ t: "Fornecedor", q: 1 }, { t: "Contas", n: 1 }, { t: "Valor", n: 1 }, { t: "Próximo vencimento" }],
      somaPor(l, "fornecedor_id", ["valor"]).sort((a, b) => b.valor - a.valor).map((x) => ({ cel: [h(nomeForn(x.chave) || "(sem fornecedor)"), N(l.filter((y) => y.fornecedor_id === x.chave).length), R(x.valor),
        D(l.filter((y) => y.fornecedor_id === x.chave).map((y) => y.vencimento).sort()[0])] })), null, "Por fornecedor")}`;
}

async function relPagarPagas(f) {
  const l = await todas(() => sb.from("conta_pagar").select("*").eq("situacao", "PAGA").gte("data_pagamento", f.de).lte("data_pagamento", f.ate));
  for (const x of l) x.pago = Number(x.valor_pago ?? x.valor);
  const t = soma(l, "pago");
  const cats = somaPor(l, (x) => x.categoria || "(sem categoria)", ["pago"]).sort((a, b) => b.pago - a.pago);
  const forn = somaPor(l, "fornecedor_id", ["pago"]).sort((a, b) => b.pago - a.pago);
  const atraso = l.filter((x) => x.data_pagamento > x.vencimento);
  return `${indicadores(
      indicador("contas-pagar", "azul", "Pago no período", R(t), l.length + " conta(s)"),
      indicador("alerta", atraso.length ? "laranja" : "cinza", "Pagas com atraso", N(atraso.length), R(soma(atraso, "pago"))))}
    <div class="grade2">
      <div>${tabela([{ t: "Categoria" }, { t: "Pago", n: 1 }, { t: "%", n: 1 }], cats.map((x) => ({ cel: [h(x.chave), R(x.pago), pct(x.pago, t)] })), ["Total", R(t), "100%"], "Por categoria")}</div>
      <div>${tabela([{ t: "Fornecedor", q: 1 }, { t: "Pago", n: 1 }, { t: "%", n: 1 }], forn.map((x) => ({ cel: [h(nomeForn(x.chave) || "(sem fornecedor)"), R(x.pago), pct(x.pago, t)] })), ["Total", R(t), "100%"], "Por fornecedor")}</div>
    </div>
    ${tabela([{ t: "Pago em" }, { t: "Vencimento" }, { t: "Descrição", q: 1 }, { t: "Fornecedor" }, { t: "Categoria" }, { t: "Forma" }, { t: "Valor pago", n: 1 }],
      l.sort((a, b) => a.data_pagamento.localeCompare(b.data_pagamento)).map((x) => ({ cel: [D(x.data_pagamento),
        x.data_pagamento > x.vencimento ? `<span class="negativo">${D(x.vencimento)}</span>` : D(x.vencimento),
        h(x.descricao) + (x.parcelas > 1 ? ` <span class="dica">(${x.parcela}/${x.parcelas})</span>` : ""), h(nomeForn(x.fornecedor_id)), h(x.categoria || ""), h(x.forma_pagamento || ""), R(x.pago)] })),
      ["", "", "Total", "", "", "", R(t)], "Lista")}`;
}

async function relFluxoPrevisto() {
  const [rec, pag] = await Promise.all([
    todas(() => sb.from("receber_vencimento").select("*")),
    todas(() => sb.from("conta_pagar").select("vencimento,valor").eq("situacao", "ABERTA")),
  ]);
  const mes0 = hoje().slice(0, 8) + "01";
  const meses = ["vencidas", ...Array.from({ length: 12 }, (_, i) => somaMeses(mes0, i).slice(0, 7))];
  const chR = (x) => (x.mes < mes0 ? "vencidas" : x.mes.slice(0, 7)), chP = (x) => (x.vencimento < mes0 ? "vencidas" : x.vencimento.slice(0, 7));
  let acum = 0;
  const linhas = meses.map((m) => {
    const r = soma(rec.filter((x) => chR(x) === m), "valor"), p = soma(pag.filter((x) => chP(x) === m), "valor");
    acum += r - p;
    return { cel: [m === "vencidas" ? "Vencidas (antes deste mês)" : nomeMes(m + "-01"), R(r), R(p), cor(r - p), cor(acum)] };
  });
  const depois = (l, ch) => soma(l.filter((x) => ch(x) > meses.at(-1)), "valor");
  return `${aviso("Previsão só com o que já está lançado: parcelas do crediário a receber e contas a pagar em aberto. Vendas à vista, cartões e compras ainda não lançadas não entram.")}
    ${tabela([{ t: "Mês" }, { t: "A receber (crediário)", n: 1 }, { t: "A pagar", n: 1 }, { t: "Saldo do mês", n: 1 }, { t: "Acumulado", n: 1 }], linhas,
      ["Depois de 12 meses", R(depois(rec, chR)), R(depois(pag, chP)), "", ""])}`;
}

// ================================================================== CAIXA
async function relCaixaResumo(f) {
  const l = await todas(() => sb.from("resumo_caixa_dia").select("operacao,natureza,forma_id,qtd,valor").gte("data", f.de).lte("data", f.ate));
  const parte = (nat) => {
    const x = l.filter((m) => m.natureza === nat);
    const ops = somaPor(x, "operacao", ["qtd", "valor"]).sort((a, b) => b.valor - a.valor);
    const formas = somaPor(x, "forma_id", ["valor"]).sort((a, b) => b.valor - a.valor);
    return tabela([{ t: "Operação" }, ...formas.map((fm) => ({ t: nomeForma(fm.chave), n: 1 })), { t: "Lançamentos", n: 1 }, { t: "Total", n: 1 }],
      ops.map((o) => ({ cel: [h(o.chave), ...formas.map((fm) => { const v = soma(x.filter((m) => m.operacao === o.chave && m.forma_id === fm.chave), "valor"); return v ? R(v) : ""; }), N(o.qtd), R(o.valor)] })),
      ["Total", ...formas.map((fm) => R(fm.valor)), N(soma(x, "qtd")), R(soma(x, "valor"))], nat === "E" ? "Entradas" : "Saídas");
  };
  const te = soma(l.filter((m) => m.natureza === "E"), "valor"), ts = soma(l.filter((m) => m.natureza === "S"), "valor");
  return `${indicadores(indicador("caixa", "verde", "Entradas", R(te)), indicador("caixa", "vermelho", "Saídas", R(ts)), indicador("relatorios", "azul", "Entradas − saídas", cor(te - ts)))}
    ${parte("E")}${parte("S")}`;
}

async function relCaixaDiferencas(f) {
  const l = await todas(() => sb.from("caixa_sessao").select("*").eq("situacao", "FECHADA").gte("data", f.de).lte("data", f.ate).order("aberta_em"));
  const dif = l.filter((x) => Number(x.diferenca || 0) !== 0);
  for (const x of l) x.dif = Number(x.diferenca || 0);
  const sobra = soma(dif.filter((x) => x.dif > 0), "dif"), falta = soma(dif.filter((x) => x.dif < 0), "dif");
  const porOp = somaPor(l, "fechada_por", ["dif"], () => ({ n: 0, ndif: 0 }));
  for (const o of porOp) { const s = l.filter((x) => x.fechada_por === o.chave); o.n = s.length; o.ndif = s.filter((x) => x.dif !== 0).length; }
  return `${indicadores(
      indicador("caixa", "azul", "Sessões fechadas", N(l.length), `${dif.length} com diferença`),
      indicador("ok", "verde", "Sobras", R(sobra)), indicador("alerta", "vermelho", "Faltas", R(falta)), indicador("relatorios", "cinza", "Saldo", cor(sobra + falta)))}
    ${tabela([{ t: "Fechado por" }, { t: "Sessões", n: 1 }, { t: "Com diferença", n: 1 }, { t: "Saldo das diferenças", n: 1 }],
      porOp.sort((a, b) => a.dif - b.dif).map((o) => ({ cel: [h(nomeFunc(o.chave)), N(o.n), N(o.ndif), cor(o.dif)] })), null, "Por operador")}
    ${tabela([{ t: "Sessão" }, { t: "Caixa" }, { t: "Aberta" }, { t: "Fechada" }, { t: "Por" }, { t: "Esperado", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }],
      dif.map((x) => ({ cel: [`<span class="mono">${x.sessao_id}</span>`, h(nomeTerm(x.terminal_id)), DH(x.aberta_em), DH(x.fechada_em), h(nomeFunc(x.fechada_por)),
        R(x.total_esperado), R(x.total_informado), cor(x.dif)] })), ["", "", "", "", "Total", "", "", cor(sobra + falta)], "Sessões com diferença")}`;
}

// ================================================================== COMPRAS E ESTOQUE
async function relComprasFornecedor(f) {
  const l = await todas(() => sb.from("compra").select("*").eq("situacao", "LANCADA").gte("data_entrada", f.de).lte("data_entrada", f.ate).order("data_entrada"));
  const forn = somaPor(l, "fornecedor_id", ["valor_total", "total_produtos"]).sort((a, b) => b.valor_total - a.valor_total);
  const t = soma(l, "valor_total");
  return `${indicadores(indicador("compras", "azul", "Comprado", R(t), `${l.length} nota(s)`), indicador("produtos", "cinza", "Fornecedores", N(forn.length)))}
    ${tabela([{ t: "Fornecedor", q: 1 }, { t: "Notas", n: 1 }, { t: "Produtos", n: 1 }, { t: "Total das notas", n: 1 }, { t: "%", n: 1 }],
      forn.map((x) => ({ cel: [h(nomeForn(x.chave) || "(sem fornecedor)"), N(l.filter((y) => y.fornecedor_id === x.chave).length), R(x.total_produtos), R(x.valor_total), pct(x.valor_total, t)] })),
      ["Total", N(l.length), R(soma(l, "total_produtos")), R(t), "100%"], "Por fornecedor")}
    ${tabela([{ t: "Entrada" }, { t: "Nota" }, { t: "Fornecedor", q: 1 }, { t: "Emissão" }, { t: "Pagamento" }, { t: "Total", n: 1 }],
      l.map((x) => ({ cel: [D(x.data_entrada), h(x.numero_nota || "") + (x.serie ? `/${h(x.serie)}` : ""), h(nomeForn(x.fornecedor_id)), D(x.data_emissao), h(x.forma_pagamento || ""), R(x.valor_total)] })),
      null, "Notas")}`;
}

const produtosEstoque = () => todas(() => sb.from("produto")
  .select("produto_id,codigo,descricao,grupo_id,estoque_atual,estoque_minimo,preco_custo_medio,preco_compra,preco_venda,data_ultima_venda,data_ultima_compra").eq("ativo", true));
// custo: o PREÇO DE COMPRA do cadastro (o custo médio que veio do sistema antigo está quase igual ao preço de venda,
// não serve para margem); sem preço de compra, o custo médio
const custoDe = (p) => Number(p.preco_compra || p.preco_custo_medio || 0);

async function relEstoqueValor() {
  const l = (await produtosEstoque()).filter((p) => Number(p.estoque_atual) > 0);
  for (const p of l) { p.pecas = Number(p.estoque_atual); p.vCusto = p.pecas * custoDe(p); p.vVenda = p.pecas * Number(p.preco_venda); p.semCusto = custoDe(p) ? 0 : 1; p.itens = 1; }
  const g = somaPor(l, "grupo_id", ["itens", "pecas", "vCusto", "vVenda", "semCusto"]).sort((a, b) => b.vCusto - a.vCusto);
  const tc = soma(l, "vCusto"), tv = soma(l, "vVenda");
  return `${indicadores(
      indicador("produtos", "azul", "Valor pelo custo", R(tc), `${N(l.length)} produtos com estoque`),
      indicador("vendas", "verde", "Valor pelo preço de venda", R(tv), "margem potencial " + pct(tv - tc, tv)),
      indicador("alerta", "laranja", "Produtos sem custo", N(soma(l, "semCusto")), "entram com custo zero"))}
    ${tabela([{ t: "Grupo" }, { t: "Descrição" }, { t: "Produtos", n: 1 }, { t: "Peças", n: 1 }, { t: "Valor (custo)", n: 1 }, { t: "% do custo", n: 1 }, { t: "Valor (venda)", n: 1 }, { t: "Sem custo", n: 1 }],
      g.map((x) => ({ cel: [grupoCod(x.chave), h(nomeGrupo(x.chave)), N(x.itens), Q(x.pecas), R(x.vCusto), pct(x.vCusto, tc), R(x.vVenda), x.semCusto ? N(x.semCusto) : ""] })),
      ["Total", "", N(l.length), Q(soma(l, "pecas")), R(tc), "100%", R(tv), N(soma(l, "semCusto"))])}
    <div class="dica">Custo = preço de compra do cadastro (sem ele, o custo médio). Estoque negativo não entra.</div>`;
}

async function relEstoqueParado() {
  const dias = Number($("#f-dias").value), limite = somaDias(hoje(), -dias);
  const l = (await produtosEstoque()).filter((p) => Number(p.estoque_atual) > 0 && (!p.data_ultima_venda || p.data_ultima_venda < limite));
  for (const p of l) { p.pecas = Number(p.estoque_atual); p.vCusto = p.pecas * custoDe(p); }
  l.sort((a, b) => b.vCusto - a.vCusto);
  return `${indicadores(
      indicador("produtos", "laranja", `Parados há mais de ${dias} dias`, N(l.length), `${Q(soma(l, "pecas"))} peças`),
      indicador("contas-pagar", "vermelho", "Valor parado (custo)", R(soma(l, "vCusto"))))}
    ${tabela([{ t: "Código" }, { t: "Produto", q: 1 }, { t: "Grupo" }, { t: "Estoque", n: 1 }, { t: "Custo", n: 1 }, { t: "Valor parado", n: 1 }, { t: "Últ. venda" }, { t: "Últ. compra" }],
      l.slice(0, 500).map((p) => ({ cel: [`<span class="mono">${h(p.codigo)}</span>`, h(p.descricao), h(nomeGrupo(p.grupo_id)), Q(p.pecas), R(custoDe(p)), R(p.vCusto),
        p.data_ultima_venda ? D(p.data_ultima_venda) : `<span class="dica">nunca</span>`, D(p.data_ultima_compra)] })),
      null, `Produtos <span class="dica">${l.length > 500 ? "500 de maior valor, de " + N(l.length) : N(l.length)}</span>`)}`;
}

async function relEstoqueNegativo() {
  const l = await produtosEstoque();
  const neg = l.filter((p) => Number(p.estoque_atual) < 0).sort((a, b) => a.estoque_atual - b.estoque_atual);
  const min = l.filter((p) => Number(p.estoque_minimo) > 0 && Number(p.estoque_atual) >= 0 && Number(p.estoque_atual) <= Number(p.estoque_minimo))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
  const lin = (p) => ({ cel: [`<span class="mono">${h(p.codigo)}</span>`, h(p.descricao), h(nomeGrupo(p.grupo_id)), Q(p.estoque_atual), p.estoque_minimo ? Q(p.estoque_minimo) : "", D(p.data_ultima_venda), D(p.data_ultima_compra)] });
  const cols = [{ t: "Código" }, { t: "Produto", q: 1 }, { t: "Grupo" }, { t: "Estoque", n: 1 }, { t: "Mínimo", n: 1 }, { t: "Últ. venda" }, { t: "Últ. compra" }];
  return `${indicadores(indicador("alerta", "vermelho", "Estoque negativo", N(neg.length)), indicador("produtos", "laranja", "No mínimo ou abaixo", N(min.length)))}
    ${tabela(cols, neg.slice(0, 500).map(lin), null, `Estoque negativo <span class="dica">corrija com acerto de estoque ou inventário</span>`)}
    ${tabela(cols, min.slice(0, 500).map(lin), null, "No estoque mínimo ou abaixo")}`;
}
