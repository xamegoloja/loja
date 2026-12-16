// =====================================================================================
// precos.js — REAJUSTE DE PREÇOS EM LOTE PELA WEB (fase 4, etapa 2)
// -------------------------------------------------------------------------------------
// O QUE FAZ: com a loja DESLIGADA, o proprietário filtra produtos (grupo, código, descrição, marca...), marca os
// que quer, escolhe a regra e vê a PRÉVIA (preço antes → depois). Ao enviar, vira um PEDIDO na fila "alteracao"
// (tipo PRECO). Quando o sistema da loja liga, grava um reajuste igual ao de Produtos › Reajuste (aba Preços):
// histórico e "Desfazer" no sistema (Servicos/NuvemAlteracoes.cs › PrecoReajustarAsync).
// QUEM CHAMA: index.html (depois de app.js e alteracoes.js; usa sb, h, R, tabela, gravarPedido, avisar...).
// REGRAS (as mesmas do sistema — Data/AjusteProdutoRepository.cs, CalcularPreco e ValidarPreco):
//   - Aumentar/diminuir %  ou  somar/tirar R$: no preço de venda (e no preço à vista fixo, se marcado);
//     a margem acompanha o preço novo quando o produto tem preço de compra.
//   - Recalcular pela margem: preço = compra × (1 + margem); margem informada ou a do cadastro.
//   - Promoção: preço de promoção = venda − desconto %, com início e fim. Tirar promoção: limpa os três campos.
//   - Arredondamento: 2 casas pela 3ª (0,985 → 0,99).
//   - A LOJA RECALCULA com a mesma regra ao aplicar; a prévia daqui é só para conferir. Se o preço de algum
//     produto mudou na loja depois que a web leu, o pedido INTEIRO é recusado.
//   - Produto que já está em outro pedido pendente (reajuste, alteração do produto ou entrada de nota — a nota muda
//     o preço de compra) não entra: o segundo pedido seria recusado na loja.
// =====================================================================================
"use strict";

ABAS.precos = ["Reajuste de preços", abaPrecos];
const MAX_REAJUSTE = 1500;                                  // igual AjusteProdutoRepository.Maximo do sistema
const MODOS_PRECO = [
  ["PERCENTUAL", "Aumentar ou diminuir %", "Percentual (ex.: 8 ou -10)"],
  ["VALOR", "Somar ou tirar R$", "Valor em R$ (ex.: 5 ou -2,50)"],
  ["MARGEM", "Recalcular pela margem", "Margem % (vazio = a do cadastro)"],
  ["PROMOCAO", "Promoção em lote", "Desconto da promoção %"],
  ["TIRAR_PROMOCAO", "Tirar a promoção", ""],
];
const CAMPOS_PRECO = ["preco_venda", "preco_a_vista", "preco_compra", "margem_lucro", "preco_promocao", "promocao_inicio", "promocao_fim"];

// 2 casas arredondando pela 3ª, "para longe do zero" (igual Math.Round(..., MidpointRounding.AwayFromZero) do C#)
const arred2 = (v) => Math.sign(v) * Math.round((Math.abs(v) + 1e-9) * 100) / 100;
const num0 = (v) => (v == null || v === "" ? null : Number(v));

// Confere a regra e devolve [erro, descrição] — mesmas mensagens de AjusteProdutoRepository.ValidarPreco
function validarRegraPreco(r) {
  const n = r.numero, f = (v) => N(Math.abs(v), 2);
  const vista = r.tambem_avista ? " (também o preço à vista fixo)" : "";
  switch (r.modo) {
    case "PERCENTUAL":
      if (n == null || n === 0 || n <= -100) return ["Informe o percentual (ex.: 8 para +8% ou -10 para -10%).", null];
      return [null, `Preço de venda ${n > 0 ? "+" : "-"}${f(n)}%${vista}`];
    case "VALOR":
      if (n == null || n === 0) return ["Informe o valor em R$ (ex.: 5 para +R$ 5,00 ou -2,50).", null];
      return [null, `Preço de venda ${n > 0 ? "+" : "-"}R$ ${f(n)}${vista}`];
    case "MARGEM":
      if (n != null && n < -99) return ["Margem inválida.", null];
      return [null, n == null ? "Preço de venda recalculado pela margem do cadastro" : `Margem ${N(n, 2)}% sobre o preço de compra`];
    case "PROMOCAO":
      if (n == null || n <= 0 || n >= 100) return ["Informe o desconto da promoção em % (ex.: 20).", null];
      if (!r.inicio || !r.fim || r.fim < r.inicio) return ["Informe o início e o fim da promoção.", null];
      return [null, `Promoção ${N(n, 2)}% de ${D(r.inicio)} a ${D(r.fim)}`];
    case "TIRAR_PROMOCAO": return [null, "Promoção retirada"];
    default: return ["Escolha o tipo de reajuste.", null];
  }
}

// Prévia de um produto: { depois: {campos que mudam}, problema, aviso } — mesma conta de CalcularPreco
function calcularPreco(p, r) {
  const depois = {};
  const mudar = (k, v) => { if ((num0(p[k]) ?? p[k] ?? null) !== (v ?? null)) depois[k] = v ?? null; };
  const aplicar = (preco) => (r.modo === "PERCENTUAL" ? arred2(preco * (100 + r.numero) / 100) : arred2(preco + r.numero));
  const venda = Number(p.preco_venda) || 0, compra = num0(p.preco_compra);
  switch (r.modo) {
    case "PERCENTUAL": case "VALOR": {
      const novo = aplicar(venda);
      if (novo <= 0) return { depois, problema: "o preço ficaria zero ou negativo" };
      mudar("preco_venda", novo);
      if (r.tambem_avista && num0(p.preco_a_vista) > 0) { const v = aplicar(Number(p.preco_a_vista)); if (v > 0) mudar("preco_a_vista", v); }
      if (compra > 0) mudar("margem_lucro", arred2((novo / compra - 1) * 100));
      break;
    }
    case "MARGEM": {
      if (!(compra > 0)) return { depois, problema: "sem preço de compra" };
      const margem = r.numero ?? num0(p.margem_lucro);
      if (margem == null) return { depois, problema: "sem margem no cadastro (informe uma margem)" };
      const novo = arred2(compra * (100 + margem) / 100);
      if (novo <= 0) return { depois, problema: "o preço ficaria zero ou negativo" };
      mudar("preco_venda", novo);
      mudar("margem_lucro", arred2(margem));
      break;
    }
    case "PROMOCAO": {
      const promo = arred2(venda * (100 - r.numero) / 100);
      if (promo <= 0) return { depois, problema: "o preço de promoção ficaria zero" };
      mudar("preco_promocao", promo);
      if ((p.promocao_inicio || null) !== r.inicio) depois.promocao_inicio = r.inicio;
      if ((p.promocao_fim || null) !== r.fim) depois.promocao_fim = r.fim;
      break;
    }
    case "TIRAR_PROMOCAO":
      for (const k of ["preco_promocao", "promocao_inicio", "promocao_fim"]) if (p[k] != null) depois[k] = null;
      break;
  }
  const aviso = depois.preco_venda != null && compra > 0 && depois.preco_venda < compra ? "abaixo do preço de compra" : null;
  return { depois, problema: null, aviso };
}

// Produtos que já estão em algum pedido pendente que mexe em preço: reajuste, alteração do produto ou entrada de
// nota (muda o preço de compra/custo). Usado pelo reajuste (não entram) e pela nota ("Mudar preço" travado).
// exceto = nº do pedido que está sendo corrigido (não conta).
async function produtosOcupados(exceto = null) {
  const pend = await todas(() => sb.from("alteracao").select("id,tipo,acao,chave,dados").eq("situacao", "PENDENTE").in("tipo", ["PRECO", "PRODUTO", "COMPRA"]));
  const oc = new Map();
  for (const x of pend) {
    if (x.id === exceto) continue;
    if (x.tipo === "PRODUTO" && x.acao === "ALTERAR") oc.set(x.chave, x.id);
    if (x.tipo === "PRECO") for (const i of x.dados.itens || []) oc.set(i.produto_id, x.id);
    if (x.tipo === "COMPRA") for (const i of x.dados.itens || []) oc.set(i.produto_id, x.id);
  }
  return oc;
}

// ================================================================== TELA
async function abaPrecos(c) {
  await atualizarPode();
  if (!PODE) {
    c.innerHTML = `${cabecalho("Reajuste de preços", "Reajuste em lote, aplicado na loja quando o sistema ligar.")}${avisoLigada()}`;
    return;
  }
  await cadastros();
  const grupos = Object.values(CAD.grupo).sort((a, b) => a.grupo_id - b.grupo_id);
  const ocupado = await produtosOcupados();
  let lista = [];                 // produtos do filtro
  const marcados = new Set();     // produto_id marcados

  c.innerHTML = `
    ${cabecalho("Reajuste de preços", "Filtre, marque os produtos, escolha a regra e confira a prévia. A loja grava quando o sistema ligar (dá para desfazer lá).")}
    <div class="painel barra-busca">
      <label class="campo-inline">Grupo <select id="r-grupo"><option value="">— todos —</option>
        ${grupos.map((g) => `<option value="${g.grupo_id}">${String(g.grupo_id).padStart(3, "0")} – ${h(g.descricao)}</option>`).join("")}</select></label>
      <div class="campo-busca">${ico("busca")}<input id="r-texto" type="search" placeholder="Código, descrição, marca, referência ou código de barras" autocomplete="off"></div>
      <label class="check"><input type="checkbox" id="r-inativos"> Incluir inativos</label>
      <button class="btn" id="r-buscar">${ico("busca", 18)} Buscar</button>
    </div>
    <div id="r-msg"></div>
    <div id="r-lista"></div>
    <div class="painel" style="margin-top:16px"><div class="grade">
      <div class="campo c3"><label>Regra *</label><select id="r-modo">${MODOS_PRECO.map(([k, t]) => `<option value="${k}">${h(t)}</option>`).join("")}</select></div>
      <div class="campo c2" id="r-num-campo"><label id="r-num-rot"></label><input id="r-num" class="num" inputmode="decimal" autocomplete="off"></div>
      <div class="campo c2" id="r-ini-campo"><label>Início</label><input type="date" id="r-ini"></div>
      <div class="campo c2" id="r-fim-campo"><label>Fim</label><input type="date" id="r-fim"></div>
      <label class="check c3" id="r-vista-campo"><input type="checkbox" id="r-vista"> Também o preço à vista fixo</label>
      <div class="campo c5"><label>Motivo (opcional)</label><input id="r-motivo" maxlength="200" placeholder="ex.: reajuste do fornecedor, liquidação de verão..."></div>
    </div></div>
    <div id="r-previa"></div>
    <div class="aviso aviso-erro" id="r-erro" hidden></div>
    <div class="rodape-form">
      <button class="btn" id="r-ver">Ver prévia</button>
      <button class="btn btn-primario" id="r-enviar" disabled>Enviar para a loja</button>
    </div>`;

  const msg = (t, tipo = "erro") => ($("#r-msg").innerHTML = t ? `<div class="aviso aviso-${tipo}">${ico(tipo === "ok" ? "ok" : "alerta", 18)}<span>${t}</span></div>` : "");
  const erro = (t) => { $("#r-erro").innerHTML = t ? `${ico("bloqueio", 18)}<span>${h(t)}</span>` : ""; $("#r-erro").hidden = !t; };
  let previa = null;              // { regra, descricao, itens } da última prévia (o "Enviar" usa esta)
  const invalidar = () => { previa = null; $("#r-previa").innerHTML = ""; $("#r-enviar").disabled = true; };

  // ---- campos da regra conforme o modo
  function mostrarCampos() {
    const modo = $("#r-modo").value, def = MODOS_PRECO.find((m) => m[0] === modo);
    $("#r-num-campo").hidden = modo === "TIRAR_PROMOCAO";
    $("#r-num-rot").textContent = def[2];
    $("#r-ini-campo").hidden = $("#r-fim-campo").hidden = modo !== "PROMOCAO";
    $("#r-vista-campo").hidden = !["PERCENTUAL", "VALOR"].includes(modo);
    invalidar();
  }
  $("#r-modo").onchange = mostrarCampos;
  ["#r-num", "#r-ini", "#r-fim", "#r-vista"].forEach((s) => ($(s).onchange = invalidar));
  mostrarCampos();

  // ---- busca (mesmo filtro da tela do sistema: código, descrição, marca, referência, código de barras)
  async function buscar() {
    msg(""); invalidar();
    const g = Number($("#r-grupo").value) || null, t = $("#r-texto").value.trim();
    if (!g && !t) { msg("Escolha um grupo ou digite o que procurar."); return; }
    let q = sb.from("produto").select("produto_id,codigo,descricao,marca,grupo_id,ativo," + CAMPOS_PRECO.join(","));
    if (g) q = q.eq("grupo_id", g);
    if (!$("#r-inativos").checked) q = q.eq("ativo", true);
    if (t) {
      const cod = t.replace(/\s/g, "");
      if (/^\d{1,3}-\d{1,4}$/.test(cod)) { const [gg, ss] = cod.split("-"); q = q.eq("grupo_id", Number(gg)).eq("sequencia", Number(ss)); }
      else if (/^\d{8,14}$/.test(cod)) q = q.or(await filtroBarras(cod));
      else { const e = t.replace(/[,()]/g, " "); q = q.or(`descricao.ilike.%${e}%,marca.ilike.%${e}%,referencia.ilike.${e}%`); }
    }
    $("#r-lista").innerHTML = `<div class="carregando">Buscando…</div>`;
    lista = await uma(q.order("codigo").limit(MAX_REAJUSTE + 1));
    marcados.clear();
    for (const p of lista) if (!ocupado.has(p.produto_id)) marcados.add(p.produto_id);
    desenharLista();
  }
  $("#r-buscar").onclick = buscar;
  $("#r-texto").onkeydown = (e) => { if (e.key === "Enter") buscar(); };
  $("#r-grupo").onchange = buscar;

  function desenharLista() {
    const passou = lista.length > MAX_REAJUSTE;
    if (passou) lista = lista.slice(0, MAX_REAJUSTE);
    $("#r-lista").innerHTML = (passou ? `<div class="aviso aviso-alerta">${ico("alerta", 18)}<span>Mais de ${MAX_REAJUSTE} produtos: só os ${MAX_REAJUSTE} primeiros. Filtre mais (por grupo ou texto).</span></div>` : "") +
      tabela([{ t: "" }, { t: "Código" }, { t: "Descrição", q: 1 },
              { t: "Compra", n: 1 }, { t: "Margem %", n: 1 }, { t: "Venda", n: 1 }, { t: "À vista", n: 1 }, { t: "Promoção", n: 1 }],
        lista.map((p) => {
          const oc = ocupado.get(p.produto_id);
          return { cls: p.ativo ? "" : "cancelada", attr: `data-p="${p.produto_id}"`, cel: [
            oc ? `<span title="Já está no pedido pendente nº ${oc}">${ico("bloqueio", 16)}</span>` : `<input type="checkbox" class="r-marca" ${marcados.has(p.produto_id) ? "checked" : ""}>`,
            `<span class="mono">${h(p.codigo)}</span>`, h(p.descricao) + (oc ? ` <span class="dica">(no pedido nº ${oc})</span>` : ""),
            p.preco_compra == null ? "" : N(p.preco_compra, 2), p.margem_lucro == null ? "" : N(p.margem_lucro, 2), R(p.preco_venda),
            p.preco_a_vista == null ? "" : R(p.preco_a_vista),
            p.preco_promocao == null ? "" : `${R(p.preco_promocao)}<div class="dica">${D(p.promocao_inicio)} a ${D(p.promocao_fim)}</div>`] };
        }),
        [`<span id="r-qtd">${marcados.size}</span> marcado(s)`, `${lista.length} produto(s)`, "", "", "", "", "", ""], "Produtos");
    // o cabeçalho da tabela (app.js) só aceita texto: o "marcar todos" entra aqui
    const th = $("#r-lista thead th"); if (th) th.innerHTML = `<input type="checkbox" id="r-todos" ${marcados.size ? "checked" : ""} aria-label="Marcar todos">`;
    $("#r-lista").querySelectorAll("tr[data-p] .r-marca").forEach((cb) => (cb.onchange = () => {
      const id = Number(cb.closest("tr").dataset.p);
      cb.checked ? marcados.add(id) : marcados.delete(id);
      $("#r-qtd").textContent = marcados.size; invalidar();
    }));
    $("#r-todos").onchange = (e) => {
      marcados.clear();
      if (e.target.checked) for (const p of lista) if (!ocupado.has(p.produto_id)) marcados.add(p.produto_id);
      desenharLista(); invalidar();
    };
    if (ocupado.size && lista.some((p) => ocupado.has(p.produto_id)))
      msg(`Produto com ${ico("bloqueio", 14)} já está em outro pedido pendente e não entra neste reajuste (o segundo seria recusado na loja).`, "alerta");
  }

  // ---- regra digitada
  const regraTela = () => ({
    modo: $("#r-modo").value, numero: $("#r-modo").value === "TIRAR_PROMOCAO" ? null : lerNumero($("#r-num").value),
    tambem_avista: ["PERCENTUAL", "VALOR"].includes($("#r-modo").value) && $("#r-vista").checked,
    inicio: $("#r-modo").value === "PROMOCAO" ? $("#r-ini").value || null : null,
    fim: $("#r-modo").value === "PROMOCAO" ? $("#r-fim").value || null : null,
  });

  // ---- prévia: antes → depois de cada produto marcado
  $("#r-ver").onclick = () => {
    erro("");
    const regra = regraTela();
    if (Number.isNaN(regra.numero)) { erro("Número inválido."); return; }
    const [e, descricao] = validarRegraPreco(regra);
    if (e) { erro(e); return; }
    const escolhidos = lista.filter((p) => marcados.has(p.produto_id));
    if (!escolhidos.length) { erro("Marque pelo menos um produto."); return; }
    const calc = escolhidos.map((p) => ({ p, ...calcularPreco(p, regra) }));
    const vao = calc.filter((x) => !x.problema && Object.keys(x.depois).length);
    const fora = calc.filter((x) => x.problema);
    const campoTxt = { preco_venda: "venda", preco_a_vista: "à vista", margem_lucro: "margem", preco_promocao: "promoção", promocao_inicio: "início", promocao_fim: "fim" };
    const valor = (k, v) => (v == null ? "vazio" : k.startsWith("promocao_") ? D(v) : k === "margem_lucro" ? N(v, 2) + "%" : R(v));
    $("#r-previa").innerHTML = tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "O que muda (antes → depois)", q: 1 }, { t: "" }],
      calc.map((x) => ({ cls: x.problema || !Object.keys(x.depois).length ? "cancelada" : "", cel: [
        `<span class="mono">${h(x.p.codigo)}</span>`, h(x.p.descricao),
        x.problema ? `<span class="dica">fica de fora: ${h(x.problema)}</span>` : !Object.keys(x.depois).length ? `<span class="dica">não muda</span>`
          : Object.entries(x.depois).map(([k, v]) => `${campoTxt[k] || k} ${valor(k, x.p[k])} → <b>${valor(k, v)}</b>`).join(" · "),
        x.aviso ? `<span class="negativo">${h(x.aviso)}</span>` : ""] })),
      [`${vao.length} produto(s) mudam`, fora.length ? `${fora.length} ficam de fora` : "", "", ""], `Prévia: ${h(descricao)}`);
    if (!vao.length) { erro("Nenhum produto muda com esta regra."); return; }
    previa = { regra, descricao, itens: vao.map((x) => ({
      produto_id: x.p.produto_id, codigo: x.p.codigo, descricao: x.p.descricao,
      antes: Object.fromEntries(CAMPOS_PRECO.map((k) => [k, x.p[k] ?? null])), depois: x.depois })) };
    $("#r-enviar").disabled = false;
    $("#r-enviar").scrollIntoView({ block: "nearest" });
  };

  // ---- enviar
  $("#r-enviar").onclick = async (ev) => {
    if (!previa) return;
    erro("");
    const motivo = $("#r-motivo").value.trim() || null;
    if (!confirm(`Enviar o reajuste de ${previa.itens.length} produto(s) para a loja?\n${previa.descricao}`)) return;
    const pedido = { tipo: "PRECO", acao: "REAJUSTAR", chave: null, anterior: null,
      dados: { regra: previa.regra, descricao: previa.descricao, motivo, itens: previa.itens },
      resumo: `Reajuste de preços · ${previa.itens.length} produto(s) · ${previa.descricao}` };
    const b = ev.currentTarget; b.disabled = true;
    try {
      await gravarPedido(null, pedido);
      avisar(`Reajuste enviado (${previa.itens.length} produto(s)). Será gravado quando a loja ligar.`);
      location.hash = "#alteracoes";
    } catch (e) { erro(msgErro(e)); b.disabled = false; }
  };
}

// Detalhe de um reajuste (chamado por verPedido em alteracoes.js): regra e preço antes → depois de cada produto
function verPedidoPreco(x) {
  const itens = x.dados.itens || [];
  const pendente = x.situacao === "PENDENTE";
  const campoTxt = { preco_venda: "venda", preco_a_vista: "à vista", margem_lucro: "margem", preco_promocao: "promoção", promocao_inicio: "início", promocao_fim: "fim" };
  const valor = (k, v) => (v == null ? "vazio" : k.startsWith("promocao_") ? D(v) : k === "margem_lucro" ? N(v, 2) + "%" : R(v));
  abrir(`Pedido nº ${x.id} — reajuste de preços`, `
    <div class="sub" style="margin:0 0 12px">${h(x.criado_nome || "")} em ${new Date(x.criado_em).toLocaleString("pt-BR")} · <b>${h(x.dados.descricao || "")}</b>${x.dados.motivo ? ` · motivo: ${h(x.dados.motivo)}` : ""}</div>
    ${x.resultado ? `<div class="aviso ${x.situacao === "APLICADA" ? "aviso-ok" : "aviso-erro"}">${ico(x.situacao === "APLICADA" ? "ok" : "bloqueio", 18)}<span>${h(x.resultado)}</span></div>` : ""}
    ${tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Antes → depois (prévia da web)", q: 1 }],
      itens.map((i) => ({ cel: [`<span class="mono">${h(i.codigo)}</span>`, h(i.descricao),
        Object.entries(i.depois || {}).map(([k, v]) => `${campoTxt[k] || k} ${valor(k, i.antes?.[k])} → <b>${valor(k, v)}</b>`).join(" · ")] })),
      [`${itens.length} produto(s)`, "", ""])}
    <p class="dica">A loja recalcula com a mesma regra ao aplicar. Para mudar a regra ou os produtos, cancele e faça de novo.</p>
    ${pendente && PODE ? `<div class="dialogo-acoes"><button class="btn" id="pd-cancelar">${ico("lixeira", 18)} Cancelar o pedido</button></div>` : ""}`);
  if (pendente && PODE) $("#pd-cancelar").onclick = () => cancelarPedido(x.id, true);
}
