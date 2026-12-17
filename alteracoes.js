// =====================================================================================
// alteracoes.js — ALTERAÇÕES PELA WEB (fase 4, etapa 1: GRUPOS e PRODUTOS; e a fila de todos os pedidos)
// -------------------------------------------------------------------------------------
// O QUE FAZ: com a loja DESLIGADA, o proprietário cadastra/altera grupos e produtos pela web. Nada é gravado
// direto nos dados: cada alteração vira um PEDIDO na tabela "alteracao" da nuvem, com o valor antigo e o novo
// de cada campo. Quando o servidor da loja liga, o sistema aplica os pedidos (Servicos/NuvemAlteracoes.cs) e
// devolve o resultado (APLICADA com o código gerado, ou RECUSADA com o motivo) — tela "Alterações para a loja".
// QUEM CHAMA: index.html (carregado depois de app.js; usa as peças de app.js: sb, h, R, tabela, abrir...).
// REGRAS:
//   - Só com a loja desligada: o próprio banco recusa o pedido se a loja estiver ligada (pode_alterar(),
//     nuvem/supabase/02_alteracoes_web.sql). A página só esconde os botões para avisar antes.
//   - Um pedido pendente por produto/grupo: alterar de novo o mesmo produto CORRIGE o pedido que já existe.
//   - Validações iguais às da ficha do sistema (Pages/Produtos/Editar.cshtml.cs). A loja confere tudo de novo.
//   - Código do produto novo: dado pela loja ao aplicar (GGG-SSS), como na ficha do sistema.
//   - Estoque atual não se altera aqui (só por movimento: acerto de estoque em estoque.js, entrada de nota em compras.js).
//   - Os outros pedidos têm tela própria: estoque.js (acerto), precos.js (reajuste), compras.js (entrada de nota).
// =====================================================================================
"use strict";


Object.assign(ABAS, {
  grupos: ["Grupos de produtos", abaGrupos],
  alteracoes: ["Alterações para a loja", abaAlteracoes],
});

// ------------------------------------------------------------------ pode alterar? (loja desligada)
let PODE = false;
async function atualizarPode() {
  try {
    const { data, error } = await sb.rpc("pode_alterar");
    PODE = !error && data === true;
  } catch { PODE = false; }
  // contador de pedidos pendentes no menu
  try {
    const { count } = await sb.from("alteracao").select("id", { count: "exact", head: true }).eq("situacao", "PENDENTE");
    const b = $("#qtd-pendentes");
    if (b) { b.textContent = count || ""; b.hidden = !count; }
  } catch { /* sem contador */ }
  return PODE;
}
const avisoLigada = () => `<div class="aviso aviso-alerta">${ico("alerta", 18)}<span>A loja está <b>ligada</b>: alterações pela web só com a loja desligada. Aqui fica só a consulta.</span></div>`;
const MSG_LIGADA = "A loja está ligada: as alterações pela web só podem ser feitas com a loja desligada.";
// erro devolvido pelo banco ao gravar: a regra de segurança (RLS) recusa quando a loja está ligada
const msgErro = (e) => (/row-level security|violates|permission/i.test(e?.message || "") ? MSG_LIGADA : "Não foi possível gravar: " + (e?.message || e));

// ------------------------------------------------------------------ campos do produto (nome na nuvem)
// t: texto (M = maiúsculas, como o sistema grava) · n: número (d = casas) · d: data · b: sim/não · o: origem
const ORIGENS = ["0 – Nacional", "1 – Estrangeira, importação direta", "2 – Estrangeira, adquirida no mercado interno",
  "3 – Nacional, conteúdo de importação > 40% e ≤ 70%", "4 – Nacional, processos produtivos básicos",
  "5 – Nacional, conteúdo de importação ≤ 40%", "6 – Estrangeira, importação direta, sem similar nacional",
  "7 – Estrangeira, mercado interno, sem similar nacional", "8 – Nacional, conteúdo de importação > 70%"];
const CAMPOS = [
  { k: "descricao", rot: "Descrição *", t: "t", M: 1, max: 120, guia: "principal", c: "c4" },
  { k: "codigo_barras", rot: "Código de barras", t: "t", max: 14, guia: "principal", c: "c2", mono: 1, num: 1 },
  { k: "unidade", rot: "Unidade", t: "t", M: 1, max: 6, guia: "principal", c: "c1" },
  { k: "preco_venda", rot: "Preço de venda (R$) *", t: "n", d: 2, guia: "principal", c: "c2" },
  { k: "desconto_a_vista", rot: "Desc. à vista (%)", t: "n", d: 2, guia: "principal", c: "c2" },
  { k: "preco_a_vista", rot: "Preço à vista (R$)", t: "n", d: 2, guia: "principal", c: "c2" },
  { k: "desconto_maximo", rot: "Desc. máximo (%)", t: "n", d: 2, guia: "principal", c: "c2" },
  { k: "referencia", rot: "Referência", t: "t", M: 1, max: 30, guia: "principal", c: "c2" },
  { k: "marca", rot: "Marca", t: "t", M: 1, max: 60, guia: "principal", c: "c2" },
  { k: "preco_compra", rot: "Preço de compra (R$)", t: "n", d: 4, guia: "precos", c: "c2" },
  { k: "margem_lucro", rot: "Margem de lucro (%)", t: "n", d: 2, guia: "precos", c: "c2" },
  { k: "comissao", rot: "Comissão (%)", t: "n", d: 2, guia: "precos", c: "c2" },
  { k: "preco_promocao", rot: "Preço de promoção (R$)", t: "n", d: 2, guia: "promocao", c: "c2" },
  { k: "promocao_inicio", rot: "Início", t: "d", guia: "promocao", c: "c2" },
  { k: "promocao_fim", rot: "Fim", t: "d", guia: "promocao", c: "c2" },
  { k: "estoque_minimo", rot: "Estoque mínimo", t: "n", d: 3, guia: "estoque", c: "c2" },
  { k: "estoque_maximo", rot: "Estoque máximo", t: "n", d: 3, guia: "estoque", c: "c2" },
  { k: "ncm", rot: "NCM", t: "t", max: 10, guia: "fiscal", c: "c2", mono: 1, num: 1 },
  { k: "cest", rot: "CEST", t: "t", max: 9, guia: "fiscal", c: "c2", mono: 1, num: 1 },
  { k: "cfop", rot: "CFOP", t: "t", max: 4, guia: "fiscal", c: "c1", mono: 1, num: 1 },
  { k: "origem", rot: "Origem da mercadoria", t: "o", guia: "fiscal", c: "c3" },
  { k: "cst_csosn", rot: "CST/CSOSN", t: "t", max: 4, guia: "fiscal", c: "c1", mono: 1, num: 1 },
  { k: "aliquota_icms", rot: "ICMS (%)", t: "n", d: 2, guia: "fiscal", c: "c1" },
  { k: "informacoes_adicionais", rot: "Informações adicionais (saem na nota)", t: "t", max: 255, guia: "fiscal", c: "c8", area: 1 },
  { k: "ativo", rot: "Produto ativo (aparece na venda)", t: "b", guia: "principal", c: "c8" },
];
const CAMPO = Object.fromEntries(CAMPOS.map((c) => [c.k, c]));
const GUIAS = [["principal", "Principal"], ["precos", "Preços"], ["promocao", "Promoção"], ["estoque", "Estoque"], ["fiscal", "Fiscal"]];
const ROTULO = (k) => (CAMPO[k]?.rot || k).replace(" *", "").replace(/ \(.*\)$/, "").replace("Produto ativo", "Situação");

// número digitado no padrão brasileiro ("1.234,56" ou "59,9") -> 1234.56 ; vazio -> null
function lerNumero(s) {
  s = String(s ?? "").trim();
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
const fmtNum = (v, d) => (v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d, useGrouping: false }));
const digitos = (s) => String(s ?? "").replace(/\D/g, "");

// valor "normalizado" para comparar o que estava com o que ficou (null = vazio)
function normal(c, v) {
  if (c.t === "n" || c.t === "o") return v == null || v === "" ? null : Number(v);
  if (c.t === "b") return !!v;
  if (c.t === "d") return v ? String(v).slice(0, 10) : null;
  const s = String(v ?? "").trim();
  return s ? (c.M ? s.toUpperCase() : s) : null;
}
const mostrar = (c, v) => {
  if (v == null || v === "") return "vazio";
  if (c.t === "b") return v ? "ativo" : "inativo";
  if (c.t === "d") return D(v);
  if (c.t === "n") return N(v, c.d > 2 ? (Number(v) % 1 ? c.d : 0) : c.d);
  if (c.t === "o") return String(v);
  return String(v);
};

// Código de barras (EAN/GTIN 8, 12, 13 ou 14): confere o dígito verificador (igual Documento.GtinValido do sistema)
function gtinValido(c) {
  if (!/^\d+$/.test(c) || ![8, 12, 13, 14].includes(c.length)) return false;
  const d = c.split("").map(Number), dv = d.pop();
  const s = d.reverse().reduce((t, x, i) => t + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10 === dv;
}

// ------------------------------------------------------------------ pedidos pendentes
const pendenteDe = async (tipo, chave) =>
  (await uma(sb.from("alteracao").select("*").eq("tipo", tipo).eq("acao", "ALTERAR").eq("chave", chave).eq("situacao", "PENDENTE").limit(1)))[0];

// Grava o pedido: novo (insert) ou corrige o pendente (update). Sem nada alterado: cancela o pendente.
async function gravarPedido(pend, pedido) {
  const vazio = !Object.keys(pedido.dados).length;
  let r;
  if (pend) r = await sb.from("alteracao").update(vazio ? { situacao: "CANCELADA" } : { dados: pedido.dados, anterior: pedido.anterior, resumo: pedido.resumo }).eq("id", pend.id).select("id");
  else if (vazio) return "Nada foi alterado.";
  else r = await sb.from("alteracao").insert(pedido).select("id");
  if (r.error) throw r.error;
  if (!r.data?.length) throw new Error(MSG_LIGADA);   // a regra do banco filtrou (loja ligou no meio tempo)
  atualizarPode();
  return vazio ? "Nada mais a alterar: o pedido pendente foi cancelado." : null;
}

const listaMudancas = (dados, anterior, max = 3) => {
  const l = Object.keys(dados).filter((k) => CAMPO[k]).map((k) => `${ROTULO(k).toLowerCase()} ${mostrar(CAMPO[k], anterior?.[k])} → ${mostrar(CAMPO[k], dados[k])}`);
  return l.slice(0, max).join("; ") + (l.length > max ? ` e mais ${l.length - max}` : "");
};

// ================================================================== FICHA DO PRODUTO (janela)
// p: produto como está na nuvem (null = produto novo) · pend: pedido pendente deste produto (para corrigir)
async function fichaProduto(p, pend = null) {
  if (!(await atualizarPode())) { abrir("Alterar produto", avisoLigada()); return; }
  const novo = !p;
  if (!novo && !pend) pend = await pendenteDe("PRODUTO", p.produto_id);
  const base = novo ? { unidade: "UN", cfop: "5102", origem: 0, ativo: true } : p;
  const val = { ...base, ...(pend?.dados || {}) };                // valores na tela = nuvem + o que já foi pedido
  const gruposAtivos = await uma(sb.from("grupo_produto").select("grupo_id,descricao,ativo").eq("ativo", true).order("grupo_id"));
  // grupos novos ainda pendentes também aparecem: a loja aplica os pedidos na ordem (o grupo é criado antes do produto)
  if (novo) for (const g of await uma(sb.from("alteracao").select("dados").eq("tipo", "GRUPO").eq("acao", "INCLUIR").eq("situacao", "PENDENTE")))
    gruposAtivos.push({ grupo_id: Number(g.dados.grupo_id), descricao: g.dados.descricao + " (grupo novo, pendente)" });
  gruposAtivos.sort((a, b) => a.grupo_id - b.grupo_id);

  const campo = (c) => {
    const v = val[c.k];
    if (c.t === "b") return `<div class="campo ${c.c}"><label class="check alto"><input type="checkbox" data-k="${c.k}" ${v ? "checked" : ""}> ${h(c.rot)}</label></div>`;
    let input;
    if (c.t === "o") input = `<select data-k="${c.k}">${ORIGENS.map((o, i) => `<option value="${i}" ${Number(v) === i ? "selected" : ""}>${h(o)}</option>`).join("")}</select>`;
    else if (c.area) input = `<textarea data-k="${c.k}" rows="2" maxlength="${c.max}">${h(v ?? "")}</textarea>`;
    else if (c.t === "d") input = `<input type="date" data-k="${c.k}" value="${h(v ? String(v).slice(0, 10) : "")}">`;
    else if (c.t === "n") input = `<input data-k="${c.k}" class="num" inputmode="decimal" autocomplete="off" value="${h(fmtNum(v, c.d))}">`;
    else input = `<input data-k="${c.k}" ${c.mono ? 'class="mono"' : ""} ${c.num ? 'inputmode="numeric"' : ""} maxlength="${c.max}" autocomplete="off" value="${h(v ?? "")}">`;
    return `<div class="campo ${c.c}"><label>${h(c.rot)}</label>${input}<span class="erro" data-erro="${c.k}"></span></div>`;
  };

  const cab = novo
    ? `<div class="campo c4"><label>Grupo *</label><select data-k="grupo_id"><option value="">Selecione o grupo...</option>
         ${gruposAtivos.map((g) => `<option value="${g.grupo_id}" ${Number(val.grupo_id) === g.grupo_id ? "selected" : ""}>${String(g.grupo_id).padStart(3, "0")} – ${h(g.descricao)}</option>`).join("")}</select>
         <span class="erro" data-erro="grupo_id"></span></div>
       <div class="campo c2 campo-codigo"><label>Código do produto</label><span class="codigo-produto vazio">dado pela loja</span>
         <span class="codigo-dica">O código (GGG-SSS) é gerado quando a loja ligar.</span></div>`
    : `<div class="campo c4"><label>Grupo</label><input value="${String(p.grupo_id).padStart(3, "0")} – ${h(nomeGrupo(p.grupo_id))}" readonly tabindex="-1"></div>
       <div class="campo c2 campo-codigo"><label>Código do produto</label><span class="codigo-produto">${h(p.codigo)}</span></div>
       <div class="campo c2"><label>Estoque</label><input class="num" value="${Q(p.estoque_atual)}" readonly tabindex="-1" title="O estoque muda só por movimento (venda, compra, acerto)"></div>`;

  abrir(novo ? (pend ? `Produto novo — pedido nº ${pend.id}` : "Novo produto") : `Alterar ${p.codigo} — ${p.descricao}`, `
    <form id="ficha" novalidate>
      <div class="nota">${pend ? `Corrigindo o pedido nº ${pend.id}, ainda não aplicado na loja. ` : ""}A alteração fica <b>pendente</b> e é aplicada no sistema da loja quando ele for ligado.</div>
      <div class="painel"><div class="grade">${cab}</div></div>
      <div class="abas" role="tablist">${GUIAS.map(([g, t], i) => `<button type="button" data-guia="${g}" class="${i ? "" : "ativa"}">${t}</button>`).join("")}</div>
      ${GUIAS.map(([g], i) => `<section class="painel" data-guia-painel="${g}" ${i ? "hidden" : ""}><div class="grade">${CAMPOS.filter((c) => c.guia === g).map(campo).join("")}</div>
        ${g === "principal" ? `<div class="dica" id="info-vista" style="margin-top:8px"></div>` : ""}
        ${g === "precos" ? `<div class="dica" style="margin-top:8px">Margem = lucro sobre o preço de compra: venda = compra × (1 + margem/100). O preço de venda fica na aba Principal.</div>` : ""}</section>`).join("")}
      <div class="aviso aviso-erro" id="ficha-erro" hidden></div>
      <div class="dialogo-acoes">
        ${pend ? `<button type="button" class="btn" id="ficha-cancelar-pedido">${ico("lixeira", 18)} Cancelar o pedido</button>` : ""}
        <button type="button" class="btn" id="ficha-fechar">Fechar</button>
        <button type="submit" class="btn btn-primario">${pend ? "Salvar correção" : "Enviar para a loja"}</button>
      </div>
    </form>`);

  const f = $("#ficha");
  const el = (k) => f.querySelector(`[data-k="${k}"]`);
  f.querySelectorAll("[data-guia]").forEach((b) => (b.onclick = () => {
    f.querySelectorAll("[data-guia]").forEach((x) => x.classList.toggle("ativa", x === b));
    f.querySelectorAll("[data-guia-painel]").forEach((s) => (s.hidden = s.dataset.guiaPainel !== b.dataset.guia));
  }));
  $("#ficha-fechar").onclick = () => $("#janela").close();
  if (pend) $("#ficha-cancelar-pedido").onclick = () => cancelarPedido(pend.id, true);

  // compra x margem x venda (mesma conta do produto.js do sistema)
  const ler = (k) => lerNumero(el(k).value);
  el("margem_lucro").onchange = () => { const c = ler("preco_compra"), m = ler("margem_lucro"); if (c > 0 && m != null && !isNaN(m)) el("preco_venda").value = fmtNum(Math.round(c * (1 + m / 100) * 100) / 100, 2); vista(); };
  const recalcMargem = () => { const c = ler("preco_compra"), v = ler("preco_venda"); if (c > 0 && v > 0) el("margem_lucro").value = fmtNum(Math.round((v / c - 1) * 10000) / 100, 2); };
  el("preco_compra").onchange = recalcMargem;
  el("preco_venda").addEventListener("change", recalcMargem);
  // quanto fica à vista (mesma regra do caixa)
  const vista = () => {
    const v = ler("preco_venda"), d = ler("desconto_a_vista") || 0, pv = ler("preco_a_vista");
    const calc = v > 0 ? Math.round(v * (1 - d / 100) * 100) / 100 : null;
    $("#info-vista").textContent = pv > 0 && v > 0 && pv < v ? `À vista vale ${R(pv)} (${N((1 - pv / v) * 100, 2)}% abaixo do preço de venda).`
      : calc == null ? "" : `À vista no caixa: ${R(calc)} (venda − ${N(d, 2)}%).`;
  };
  f.addEventListener("input", vista); vista();

  f.onsubmit = async (e) => {
    e.preventDefault();
    f.querySelectorAll("[data-erro]").forEach((s) => (s.textContent = ""));
    $("#ficha-erro").hidden = true;
    // lê a tela
    const v = {};
    for (const c of CAMPOS) {
      const i = el(c.k);
      v[c.k] = c.t === "b" ? i.checked : c.t === "n" ? lerNumero(i.value) : c.t === "o" ? Number(i.value) : normal(c, i.value);
    }
    v.codigo_barras = v.codigo_barras ? String(v.codigo_barras).trim() : null;
    if (v.ncm) v.ncm = digitos(v.ncm) || v.ncm;
    if (v.cest) v.cest = digitos(v.cest) || v.cest;
    const grupo = novo ? Number(el("grupo_id").value) || null : p.grupo_id;

    const erros = await validarProduto(v, novo ? null : p, grupo, novo, pend);
    if (Object.keys(erros).length) {
      for (const [k, m] of Object.entries(erros)) {
        const s = f.querySelector(`[data-erro="${k}"]`);
        if (s) s.textContent = m;
      }
      const prim = Object.keys(erros)[0];
      const g = CAMPO[prim]?.guia; if (g) f.querySelector(`[data-guia="${g}"]`).click();
      $("#ficha-erro").innerHTML = `${ico("bloqueio", 18)}<span>Confira os campos marcados: ${h(Object.values(erros).join(" "))}</span>`;
      $("#ficha-erro").hidden = false;
      return;
    }

    // monta o pedido: produto novo = todos os campos preenchidos; alteração = só o que mudou (com o valor antigo)
    const dados = {}, anterior = {};
    for (const c of CAMPOS) {
      const novoV = normal(c, v[c.k]);
      if (novo) { if (novoV !== null) dados[c.k] = novoV; continue; }
      const antes = normal(c, p[c.k]);
      if (novoV !== antes) { dados[c.k] = novoV; anterior[c.k] = antes; }
    }
    if (novo) dados.grupo_id = grupo;
    const pedido = novo
      ? { tipo: "PRODUTO", acao: "INCLUIR", chave: null, dados, anterior: null,
          resumo: `Novo produto no grupo ${String(grupo).padStart(3, "0")} · ${dados.descricao} · ${R(dados.preco_venda)}` }
      : { tipo: "PRODUTO", acao: "ALTERAR", chave: p.produto_id, dados, anterior,
          resumo: `${p.codigo} ${p.descricao} · ${listaMudancas(dados, anterior)}` };
    const btn = e.submitter; if (btn) btn.disabled = true;
    try {
      const msg = await gravarPedido(pend, pedido);
      $("#janela").close();
      avisar(msg || (pend ? "Pedido corrigido." : "Pedido enviado. Será aplicado quando a loja ligar."));
      if (location.hash === "#alteracoes") mostrarAba("alteracoes");
    } catch (err) {
      $("#ficha-erro").innerHTML = `${ico("bloqueio", 18)}<span>${h(msgErro(err))}</span>`;
      $("#ficha-erro").hidden = false;
    } finally { if (btn) btn.disabled = false; }
  };
}

// Mesmas regras da ficha do sistema (Pages/Produtos/Editar.cshtml.cs, ValidarAsync). Devolve {campo: mensagem}.
async function validarProduto(v, p, grupo, novo, pend) {
  const e = {};
  if (novo && !grupo) e.grupo_id = "Selecione o grupo.";
  if (!v.descricao) e.descricao = "Informe a descrição.";
  for (const c of CAMPOS) if (c.t === "n" && Number.isNaN(v[c.k])) e[c.k] = "Número inválido.";
  for (const c of CAMPOS) if (c.t === "n" && v[c.k] < 0) e[c.k] ??= "Não pode ser negativo.";
  if (!e.preco_venda && v.ativo && !(v.preco_venda > 0)) e.preco_venda = "Informe o preço de venda.";
  for (const k of ["desconto_a_vista", "desconto_maximo", "comissao", "aliquota_icms"]) if (v[k] > 100) e[k] = "Vai de 0 a 100%.";
  if (v.preco_promocao > 0 && v.preco_promocao >= v.preco_venda) e.preco_promocao = "O preço de promoção deve ser menor que o preço de venda.";
  if (v.promocao_inicio && v.promocao_fim && v.promocao_fim < v.promocao_inicio) e.promocao_fim = "O fim da promoção é antes do início.";
  if (v.estoque_minimo != null && v.estoque_maximo != null && v.estoque_maximo < v.estoque_minimo) e.estoque_maximo = "O estoque máximo é menor que o mínimo.";
  if (v.ncm && digitos(v.ncm).length !== 8) e.ncm = "NCM tem 8 dígitos.";
  if (v.cest && digitos(v.cest).length !== 7) e.cest = "CEST tem 7 dígitos.";
  if (!/^\d{4}$/.test(v.cfop || "")) e.cfop = "CFOP tem 4 dígitos.";
  const b = v.codigo_barras;
  if (b) {
    if (!/^\d+$/.test(b)) e.codigo_barras = "Código de barras só pode ter números.";
    else if (b !== (p?.codigo_barras || "") && !gtinValido(b)) e.codigo_barras = "Código de barras inválido (confira o número; EAN tem 8, 12, 13 ou 14 dígitos).";
    else {
      // já está em outro produto (na cópia da loja) ou em outro pedido pendente?
      let q = sb.from("produto").select("codigo").eq("codigo_barras", b).limit(1);
      if (p) q = q.neq("produto_id", p.produto_id);
      let [outro] = await uma(q);
      if (!outro) {                       // também pode ser um dos outros códigos (cores) de outro produto
        const [cor] = await uma(sb.from("produto_codigo_barras").select("produto_id").eq("codigo_barras", b).neq("produto_id", p?.produto_id ?? 0).limit(1));
        if (cor) [outro] = await uma(sb.from("produto").select("codigo").eq("produto_id", cor.produto_id));
      }
      if (outro) e.codigo_barras = `Este código de barras já está no produto ${outro.codigo}.`;
      else {
        let qp = sb.from("alteracao").select("id").eq("tipo", "PRODUTO").eq("situacao", "PENDENTE").eq("dados->>codigo_barras", b).limit(1);
        if (pend) qp = qp.neq("id", pend.id);
        const [ped] = await uma(qp);
        if (ped) e.codigo_barras = `Este código de barras já está no pedido pendente nº ${ped.id}.`;
      }
    }
  }
  return e;
}

// ================================================================== GRUPOS
async function abaGrupos(c) {
  await atualizarPode();
  const [grupos, pend] = await Promise.all([
    todas(() => sb.from("grupo_produto").select("*").order("grupo_id")),
    todas(() => sb.from("alteracao").select("*").eq("tipo", "GRUPO").eq("situacao", "PENDENTE")),
  ]);
  const pendPor = Object.fromEntries(pend.filter((x) => x.acao === "ALTERAR").map((x) => [x.chave, x]));
  const novos = pend.filter((x) => x.acao === "INCLUIR");
  c.innerHTML = `
    ${cabecalho("Grupos de produtos", "O código do grupo é o GGG do código dos produtos (075-123).")}
    ${PODE ? "" : avisoLigada()}
    <div class="painel barra-busca">
      <div class="campo-busca">${ico("busca")}<input id="g-busca" type="search" placeholder="Código ou descrição" autocomplete="off"></div>
      <label class="check"><input type="checkbox" id="g-inativos"> Mostrar inativos</label>
      ${PODE ? `<button class="btn btn-primario" id="g-novo">${ico("mais", 18)} Novo grupo</button>` : ""}
    </div>
    <div id="g-tab"></div>`;
  const desenhar = () => {
    const t = $("#g-busca").value.trim().toUpperCase(), ina = $("#g-inativos").checked;
    const ok = (cod, desc) => !t || String(cod).padStart(3, "0").startsWith(t) || String(cod) === t || desc.toUpperCase().includes(t);
    const linhas = [
      ...novos.filter((x) => ok(x.dados.grupo_id, x.dados.descricao || "")).map((x) => ({ cls: "clicavel", attr: `data-pedido="${x.id}"`,
        cel: [`<span class="mono">${String(x.dados.grupo_id).padStart(3, "0")}</span>`, h(x.dados.descricao), "", selo("Novo — pendente", "laranja")] })),
      ...grupos.filter((g) => (ina || g.ativo) && ok(g.grupo_id, g.descricao)).map((g) => ({ cls: "clicavel", attr: `data-grupo="${g.grupo_id}"`,
        cel: [`<span class="mono">${String(g.grupo_id).padStart(3, "0")}</span>`, h(g.descricao),
              g.ultima_sequencia ? `<span class="mono">${String(g.grupo_id).padStart(3, "0")}-${String(g.ultima_sequencia).padStart(3, "0")}</span>` : "",
              (g.ativo ? selo("Ativo", "verde") : selo("Inativo", "cinza")) + (pendPor[g.grupo_id] ? " " + selo("Alteração pendente", "laranja") : "")] })),
    ];
    $("#g-tab").innerHTML = tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Último produto" }, { t: "Situação" }], linhas,
      null, PODE ? `${linhas.length} grupo(s) <span class="dica">clique para alterar</span>` : `${linhas.length} grupo(s)`);
    if (!PODE) return;
    $("#g-tab").querySelectorAll("[data-grupo]").forEach((tr) => (tr.onclick = () => fichaGrupo(grupos.find((g) => g.grupo_id === Number(tr.dataset.grupo)), grupos, novos)));
    $("#g-tab").querySelectorAll("[data-pedido]").forEach((tr) => (tr.onclick = () => fichaGrupo(null, grupos, novos, novos.find((x) => x.id === Number(tr.dataset.pedido)))));
  };
  $("#g-busca").oninput = desenhar;
  $("#g-inativos").onchange = desenhar;
  if (PODE) $("#g-novo").onclick = () => fichaGrupo(null, grupos, novos);
  desenhar();
}

// g: grupo como está na nuvem (null = novo) · pend: pedido pendente (para corrigir)
async function fichaGrupo(g, grupos, novosPend, pend = null) {
  if (!(await atualizarPode())) { abrir("Grupo", avisoLigada()); return; }
  const novo = !g;
  if (!novo && !pend) pend = await pendenteDe("GRUPO", g.grupo_id);
  const usados = new Set([...grupos.map((x) => x.grupo_id), ...novosPend.filter((x) => x.id !== pend?.id).map((x) => Number(x.dados.grupo_id))]);
  // sugestão de código: o seguinte ao maior (ou o primeiro livre se chegou a 999), como no sistema
  const max = Math.max(0, ...usados);
  let sugestao = max < 999 ? max + 1 : 1; while (usados.has(sugestao) && sugestao < 999) sugestao++;
  const val = { ...(g || { grupo_id: sugestao, descricao: "", ativo: true }), ...(pend?.dados || {}) };

  abrir(novo ? (pend ? `Grupo novo — pedido nº ${pend.id}` : "Novo grupo") : `Grupo ${String(g.grupo_id).padStart(3, "0")}`, `
    <form id="ficha-grupo" novalidate>
      <div class="nota">${pend ? `Corrigindo o pedido nº ${pend.id}. ` : ""}A alteração fica <b>pendente</b> e é aplicada no sistema da loja quando ele for ligado.</div>
      <div class="painel"><div class="grade">
        <div class="campo c2"><label>Código *</label><input id="fg-cod" class="mono num" inputmode="numeric" maxlength="3" value="${val.grupo_id}" ${novo ? "" : "readonly tabindex='-1'"}><span class="erro" id="fg-cod-erro"></span></div>
        <div class="campo c4"><label>Descrição *</label><input id="fg-desc" maxlength="60" autocomplete="off" value="${h(val.descricao)}"><span class="erro" id="fg-desc-erro"></span></div>
        <div class="campo c2"><label class="check alto"><input type="checkbox" id="fg-ativo" ${val.ativo ? "checked" : ""}> Ativo</label></div>
      </div></div>
      <div class="aviso aviso-erro" id="fg-erro" hidden></div>
      <div class="dialogo-acoes">
        ${pend ? `<button type="button" class="btn" id="fg-cancelar-pedido">${ico("lixeira", 18)} Cancelar o pedido</button>` : ""}
        <button type="button" class="btn" id="fg-fechar">Fechar</button>
        <button type="submit" class="btn btn-primario">${pend ? "Salvar correção" : "Enviar para a loja"}</button>
      </div>
    </form>`);
  $("#fg-fechar").onclick = () => $("#janela").close();
  if (pend) $("#fg-cancelar-pedido").onclick = () => cancelarPedido(pend.id, true);
  $("#fg-desc").focus();
  $("#ficha-grupo").onsubmit = async (e) => {
    e.preventDefault();
    const cod = Number($("#fg-cod").value), desc = $("#fg-desc").value.trim().toUpperCase(), ativo = $("#fg-ativo").checked;
    $("#fg-cod-erro").textContent = $("#fg-desc-erro").textContent = ""; $("#fg-erro").hidden = true;
    let erro = false;
    if (novo && !(Number.isInteger(cod) && cod >= 1 && cod <= 999)) { $("#fg-cod-erro").textContent = "O código do grupo vai de 1 a 999."; erro = true; }
    else if (novo && usados.has(cod)) { $("#fg-cod-erro").textContent = `Já existe o grupo ${String(cod).padStart(3, "0")}.`; erro = true; }
    if (!desc) { $("#fg-desc-erro").textContent = "Informe a descrição do grupo."; erro = true; }
    if (erro) return;
    let pedido;
    if (novo) pedido = { tipo: "GRUPO", acao: "INCLUIR", chave: cod, dados: { grupo_id: cod, descricao: desc, ativo }, anterior: null,
                         resumo: `Novo grupo ${String(cod).padStart(3, "0")} · ${desc}` };
    else {
      const dados = {}, anterior = {};
      if (desc !== g.descricao) { dados.descricao = desc; anterior.descricao = g.descricao; }
      if (ativo !== g.ativo) { dados.ativo = ativo; anterior.ativo = g.ativo; }
      const m = [dados.descricao != null ? `descrição ${anterior.descricao} → ${desc}` : "", dados.ativo != null ? (ativo ? "reativar" : "inativar") : ""].filter(Boolean).join("; ");
      pedido = { tipo: "GRUPO", acao: "ALTERAR", chave: g.grupo_id, dados, anterior, resumo: `Grupo ${String(g.grupo_id).padStart(3, "0")} ${g.descricao} · ${m}` };
    }
    const btn = e.submitter; if (btn) btn.disabled = true;
    try {
      const msg = await gravarPedido(pend, pedido);
      $("#janela").close();
      avisar(msg || (pend ? "Pedido corrigido." : "Pedido enviado. Será aplicado quando a loja ligar."));
      mostrarAba(location.hash.slice(1) || "grupos");
    } catch (err) {
      $("#fg-erro").innerHTML = `${ico("bloqueio", 18)}<span>${h(msgErro(err))}</span>`; $("#fg-erro").hidden = false;
    } finally { if (btn) btn.disabled = false; }
  };
}

// ================================================================== ALTERAÇÕES PARA A LOJA (a fila)
async function abaAlteracoes(c) {
  await atualizarPode();
  const desde = somaDias(hoje(), -60);
  const [pend, outras] = await Promise.all([
    todas(() => sb.from("alteracao").select("*").eq("situacao", "PENDENTE").order("id")),
    todas(() => sb.from("alteracao").select("*").neq("situacao", "PENDENTE").gte("criado_em", desde).order("id", { ascending: false })),
  ]);
  const cor = { PENDENTE: "laranja", APLICADA: "verde", RECUSADA: "vermelho", CANCELADA: "cinza" };
  const nomeSit = { PENDENTE: "Pendente", APLICADA: "Aplicada", RECUSADA: "Recusada", CANCELADA: "Cancelada" };
  const linha = (x) => ({ cls: "clicavel", attr: `data-ver="${x.id}"`,
    cel: [`<span class="mono">${x.id}</span>`, DH(new Date(x.criado_em).toLocaleString("sv-SE")), h(x.criado_nome || ""),
          h(({ GRUPO: "Grupo", PRODUTO: "Produto", ESTOQUE: "Acerto de estoque", PRECO: "Reajuste de preços", COMPRA: "Entrada de nota" }[x.tipo] || x.tipo) + (x.acao === "INCLUIR" ? " novo" : "")), h(x.resumo || ""),
          selo(nomeSit[x.situacao], cor[x.situacao]),
          h(x.resultado || "") + (x.aplicada_em ? ` <span class="dica">${DH(new Date(x.aplicada_em).toLocaleString("sv-SE"))}</span>` : "")] });
  const cols = [{ t: "Nº" }, { t: "Pedido em" }, { t: "Por" }, { t: "Tipo" }, { t: "O que muda", q: 1 }, { t: "Situação" }, { t: "Resultado na loja", q: 1 }];
  c.innerHTML = `
    ${cabecalho("Alterações para a loja", "Pedidos feitos pela web com a loja desligada. O sistema da loja aplica tudo quando for ligado.")}
    ${PODE ? `<div class="aviso aviso-ok">${ico("ok", 18)}<span>A loja está desligada: alterações liberadas. Os pedidos serão aplicados quando o sistema da loja ligar.</span></div>` : avisoLigada()}
    ${indicadores(
      indicador("relogio", "laranja", "Pendentes", N(pend.length), "aguardando a loja ligar"),
      indicador("ok", "verde", "Aplicadas (60 dias)", N(outras.filter((x) => x.situacao === "APLICADA").length)),
      indicador("bloqueio", "vermelho", "Recusadas (60 dias)", N(outras.filter((x) => x.situacao === "RECUSADA").length), "veja o motivo e refaça"))}
    <div class="painel barra-busca">
      ${PODE ? `<button class="btn btn-primario" id="a-novo-prod">${ico("mais", 18)} Novo produto</button>
                <button class="btn" id="a-novo-grupo">${ico("mais", 18)} Novo grupo</button>
                <a class="btn" href="#estoque">${ico("conferencia-estoque", 18)} Acerto de estoque</a>
                <a class="btn" href="#precos">${ico("reajuste", 18)} Reajuste de preços</a>
                <a class="btn" href="#compras">${ico("compras", 18)} Entrada de mercadoria</a>` : ""}
      <span class="dica">Clique num pedido para ver campo a campo${PODE ? ", corrigir ou cancelar" : ""}.</span>
    </div>
    ${tabela(cols, pend.map(linha), null, "Pendentes")}
    ${tabela(cols, outras.map(linha), null, "Já tratados pela loja e cancelados <span class=\"dica\">últimos 60 dias</span>")}`;
  const todos = Object.fromEntries(pend.concat(outras).map((x) => [x.id, x]));
  c.querySelectorAll("[data-ver]").forEach((tr) => (tr.onclick = () => verPedido(todos[tr.dataset.ver])));
  if (PODE) {
    $("#a-novo-prod").onclick = () => fichaProduto(null);
    $("#a-novo-grupo").onclick = async () => {
      const [grupos, novos] = await Promise.all([todas(() => sb.from("grupo_produto").select("*")),
        todas(() => sb.from("alteracao").select("*").eq("tipo", "GRUPO").eq("acao", "INCLUIR").eq("situacao", "PENDENTE"))]);
      fichaGrupo(null, grupos, novos);
    };
  }
}

// Detalhe do pedido: campo a campo (antes → depois) e botões Corrigir / Cancelar
async function verPedido(x) {
  if (x.tipo === "ESTOQUE") return verPedidoEstoque(x);
  if (x.tipo === "PRECO") return verPedidoPreco(x);       // precos.js
  if (x.tipo === "COMPRA") return verPedidoCompra(x);     // compras.js
  const campos = x.tipo === "GRUPO" ? { grupo_id: { rot: "Código", t: "n", d: 0 }, descricao: { rot: "Descrição", t: "t" }, ativo: { rot: "Situação", t: "b" } } : { ...CAMPO, grupo_id: { rot: "Grupo", t: "n", d: 0 } };
  const linhas = Object.keys(x.dados).map((k) => {
    const c = campos[k] || { rot: k, t: "t" };
    return { cel: [h(String(c.rot).replace(" *", "")), x.anterior ? h(mostrar(c, x.anterior[k])) : "", `<b>${h(mostrar(c, x.dados[k]))}</b>`] };
  });
  const pendente = x.situacao === "PENDENTE";
  abrir(`Pedido nº ${x.id}`, `
    <div class="sub" style="margin:0 0 12px">${h(x.criado_nome || "")} em ${new Date(x.criado_em).toLocaleString("pt-BR")} · ${h(x.resumo || "")}</div>
    ${x.resultado ? `<div class="aviso ${x.situacao === "APLICADA" ? "aviso-ok" : "aviso-erro"}">${ico(x.situacao === "APLICADA" ? "ok" : "bloqueio", 18)}<span>${h(x.resultado)}</span></div>` : ""}
    ${tabela([{ t: "Campo" }, { t: x.acao === "INCLUIR" ? "" : "Antes" }, { t: x.acao === "INCLUIR" ? "Valor" : "Depois" }], linhas)}
    ${pendente && PODE ? `<div class="dialogo-acoes"><button class="btn" id="pd-cancelar">${ico("lixeira", 18)} Cancelar o pedido</button>
       <button class="btn btn-primario" id="pd-corrigir">${ico("editar", 18)} Corrigir</button></div>` : ""}
    ${x.situacao === "RECUSADA" && PODE && x.chave && x.acao === "ALTERAR" && x.tipo === "PRODUTO" ? `<div class="dialogo-acoes"><button class="btn btn-primario" id="pd-refazer">${ico("editar", 18)} Abrir o produto para refazer</button></div>` : ""}`);
  if (pendente && PODE) {
    $("#pd-cancelar").onclick = () => cancelarPedido(x.id, true);
    $("#pd-corrigir").onclick = async () => {
      if (x.tipo === "PRODUTO") {
        const p = x.acao === "ALTERAR" ? (await uma(sb.from("produto").select("*").eq("produto_id", x.chave)))[0] : null;
        fichaProduto(p, x);
      } else {
        const [grupos, novos] = await Promise.all([todas(() => sb.from("grupo_produto").select("*")),
          todas(() => sb.from("alteracao").select("*").eq("tipo", "GRUPO").eq("acao", "INCLUIR").eq("situacao", "PENDENTE"))]);
        fichaGrupo(x.acao === "ALTERAR" ? grupos.find((g) => g.grupo_id === x.chave) : null, grupos, novos, x);
      }
    };
  }
  const refazer = $("#pd-refazer");
  if (refazer) refazer.onclick = async () => fichaProduto((await uma(sb.from("produto").select("*").eq("produto_id", x.chave)))[0]);
}

// Detalhe de um acerto de estoque: produto, estoque que a web via, contado e diferença
function verPedidoEstoque(x) {
  const itens = x.dados.itens || [];
  const pendente = x.situacao === "PENDENTE";
  abrir(`Pedido nº ${x.id} — acerto de estoque`, `
    <div class="sub" style="margin:0 0 12px">${h(x.criado_nome || "")} em ${new Date(x.criado_em).toLocaleString("pt-BR")} · motivo: ${h(x.dados.motivo || "")}</div>
    ${x.resultado ? `<div class="aviso ${x.situacao === "APLICADA" ? "aviso-ok" : "aviso-erro"}">${ico(x.situacao === "APLICADA" ? "ok" : "bloqueio", 18)}<span>${h(x.resultado)}</span></div>` : ""}
    ${tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Estoque", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }],
      itens.map((i) => { const d = i.contado - i.antes;
        return { cel: [`<span class="mono">${h(i.codigo)}</span>`, h(i.descricao), Q(i.antes), `<b>${Q(i.contado)}</b>`,
          `<span class="${d < 0 ? "negativo" : "positivo"}">${d > 0 ? "+" : ""}${Q(d)}</span>`] }; }),
      [`${itens.length} produto(s)`, "", "", "", ""])}
    ${pendente && PODE ? `<div class="dialogo-acoes"><button class="btn" id="pd-cancelar">${ico("lixeira", 18)} Cancelar o pedido</button>
       <button class="btn btn-primario" id="pd-corrigir">${ico("editar", 18)} Corrigir</button></div>` : ""}`);
  if (pendente && PODE) {
    $("#pd-cancelar").onclick = () => cancelarPedido(x.id, true);
    $("#pd-corrigir").onclick = () => corrigirAcerto(x);
  }
}

async function cancelarPedido(id, recarregar) {
  if (!confirm(`Cancelar o pedido nº ${id}? Ele não será aplicado na loja.`)) return;
  const { data, error } = await sb.from("alteracao").update({ situacao: "CANCELADA" }).eq("id", id).eq("situacao", "PENDENTE").select("id");
  if (error || !data?.length) { alert(error ? msgErro(error) : "Não foi possível cancelar: o pedido já foi tratado pela loja ou a loja está ligada."); return; }
  $("#janela").close();
  avisar(`Pedido nº ${id} cancelado.`);
  atualizarPode();
  if (recarregar) mostrarAba(location.hash.slice(1) || "alteracoes");
}

// mensagem rápida no canto da tela (some sozinha)
function avisar(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast-web"; document.body.append(t); }
  t.textContent = msg; t.classList.add("visivel");
  clearTimeout(avisar.tempo); avisar.tempo = setTimeout(() => t.classList.remove("visivel"), 4000);
}
