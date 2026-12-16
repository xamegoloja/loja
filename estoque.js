// =====================================================================================
// estoque.js — ACERTO DE ESTOQUE PELA WEB (fase 4, etapa 3)
// -------------------------------------------------------------------------------------
// O QUE FAZ: com a loja DESLIGADA, o proprietário monta uma lista de produtos com o SALDO CONTADO (digitando,
// bipando o código de barras ou carregando um grupo inteiro) e o motivo. Ao enviar, vira um PEDIDO na fila
// "alteracao" (tipo ESTOQUE). Quando o sistema da loja liga, grava um acerto igual ao de Produtos › Reajuste
// (aba Estoque): movimento AJUSTE para cada produto, histórico e "Desfazer" no sistema (Servicos/NuvemAlteracoes.cs).
// QUEM CHAMA: index.html (depois de app.js e alteracoes.js; usa sb, h, Q, tabela, gravarPedido, avisar...).
// REGRAS:
//   - Só com a loja desligada (o banco recusa o pedido com a loja ligada).
//   - Vai só o produto cujo contado é DIFERENTE do estoque atual (campo vazio = não contado, não vai).
//   - Cada item leva o estoque que a web via ("antes"). Se na loja estiver diferente ao aplicar (ex.: a internet
//     da loja caiu e ela continuou vendendo), o pedido inteiro é recusado — nada é gravado pela metade.
//   - Um produto não pode estar em dois acertos pendentes (o segundo seria recusado): corrija o pedido que já existe.
//   - A lista fica guardada neste navegador (rascunho) até enviar ou limpar.
// =====================================================================================
"use strict";

ABAS.estoque = ["Acerto de estoque", abaEstoque];
const MAX_ACERTO = 1500;                                   // igual AjusteProdutoRepository.Maximo do sistema
const MOTIVOS = ["Inventário / contagem", "Avaria", "Perda", "Furto / roubo", "Correção de lançamento", "Outro"];
const RASCUNHO = "loja.acerto.rascunho";

let ACERTO = null;               // { pedido: pedido pendente sendo corrigido ou null, motivo, compl, itens: Map }
let ESTOQUE_PEDIDO = null;       // pedido escolhido em "Alterações para a loja" › Corrigir

function guardarRascunho() {
  if (!ACERTO || ACERTO.pedido) return;            // correção de pedido não vira rascunho
  try {
    localStorage.setItem(RASCUNHO, JSON.stringify({ motivo: ACERTO.motivo, compl: ACERTO.compl, itens: [...ACERTO.itens.values()] }));
  } catch { /* navegador sem armazenamento */ }
}
function novoAcerto() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(RASCUNHO) || "null"); } catch { /* rascunho estragado */ }
  return { pedido: null, motivo: r?.motivo || MOTIVOS[0], compl: r?.compl || "", itens: new Map((r?.itens || []).map((i) => [i.produto_id, i])) };
}
// motivo gravado: "Inventário / contagem — prateleira 3"
const textoMotivo = () => [ACERTO.motivo === "Outro" ? "" : ACERTO.motivo, ACERTO.compl.trim()].filter(Boolean).join(" — ");

// Abre o acerto para corrigir um pedido pendente (chamado por verPedido em alteracoes.js)
function corrigirAcerto(pedido) {
  ESTOQUE_PEDIDO = pedido;
  $("#janela").close();
  if (location.hash === "#estoque") mostrarAba("estoque"); else location.hash = "#estoque";
}

// ================================================================== TELA
async function abaEstoque(c) {
  await atualizarPode();
  if (!PODE) {
    c.innerHTML = `${cabecalho("Acerto de estoque", "Saldo contado de cada produto, aplicado na loja quando o sistema ligar.")}${avisoLigada()}`;
    return;
  }
  if (ESTOQUE_PEDIDO) {
    const p = ESTOQUE_PEDIDO; ESTOQUE_PEDIDO = null;
    const [mot, ...resto] = String(p.dados.motivo || "").split(" — ");
    ACERTO = { pedido: p, motivo: MOTIVOS.includes(mot) ? mot : "Outro", compl: MOTIVOS.includes(mot) ? resto.join(" — ") : p.dados.motivo || "",
               itens: new Map(p.dados.itens.map((i) => [i.produto_id, { ...i }])) };
  } else if (!ACERTO || ACERTO.pedido) ACERTO = novoAcerto();

  // produtos que já estão em OUTRO acerto pendente (não podem entrar neste)
  const outros = await todas(() => sb.from("alteracao").select("id,dados").eq("tipo", "ESTOQUE").eq("situacao", "PENDENTE"));
  const ocupado = new Map();
  for (const o of outros) if (o.id !== ACERTO.pedido?.id) for (const i of o.dados.itens || []) ocupado.set(i.produto_id, o.id);
  const grupos = Object.values(CAD.grupo).sort((a, b) => a.grupo_id - b.grupo_id);

  c.innerHTML = `
    ${cabecalho("Acerto de estoque", "Informe o saldo CONTADO de cada produto. Vai só o que for diferente do estoque atual; a loja grava quando o sistema ligar.")}
    ${ACERTO.pedido ? `<div class="nota">Corrigindo o pedido nº ${ACERTO.pedido.id}, ainda não aplicado na loja.</div>` : ""}
    ${outros.length && !ACERTO.pedido ? `<div class="nota">Já existe(m) ${outros.length} acerto(s) pendente(s) (nº ${outros.map((o) => o.id).join(", ")}). Produto que está em um deles não entra aqui — corrija aquele pedido em "Alterações para a loja".</div>` : ""}
    <div class="painel barra-busca">
      <div class="campo-busca">${ico("busca")}<input id="e-busca" type="search" placeholder="Código de barras, código (001-001) ou descrição + Enter" autocomplete="off"></div>
      <label class="check" title="Para contar passando os produtos no leitor"><input type="checkbox" id="e-bipe"> Cada leitura soma 1</label>
      <label class="campo-inline">Grupo <select id="e-grupo"><option value="">— carregar um grupo inteiro —</option>
        ${grupos.map((g) => `<option value="${g.grupo_id}">${String(g.grupo_id).padStart(3, "0")} – ${h(g.descricao)}</option>`).join("")}</select></label>
    </div>
    <div id="e-msg"></div>
    <div id="e-achados"></div>
    <div id="e-lista"></div>
    <div class="painel" style="margin-top:16px"><div class="grade">
      <div class="campo c2"><label>Motivo *</label><select id="e-motivo">${MOTIVOS.map((m) => `<option ${m === ACERTO.motivo ? "selected" : ""}>${h(m)}</option>`).join("")}</select></div>
      <div class="campo c4"><label>Complemento do motivo</label><input id="e-compl" maxlength="150" value="${h(ACERTO.compl)}" placeholder="ex.: contagem da vitrine, peça rasgada..."></div>
      <span class="erro c8" id="e-motivo-erro"></span>
    </div></div>
    <div class="aviso aviso-erro" id="e-erro" hidden></div>
    <div class="rodape-form">
      ${ACERTO.pedido ? `<button class="btn" id="e-cancelar-pedido">${ico("lixeira", 18)} Cancelar o pedido</button>` : ""}
      <button class="btn" id="e-limpar">${ACERTO.pedido ? "Sair da correção" : "Limpar a lista"}</button>
      <button class="btn btn-primario" id="e-enviar">${ACERTO.pedido ? "Salvar correção" : "Enviar para a loja"}</button>
    </div>`;

  const msg = (t, tipo = "erro") => ($("#e-msg").innerHTML = t ? `<div class="aviso aviso-${tipo}">${ico(tipo === "ok" ? "ok" : "alerta", 18)}<span>${t}</span></div>` : "");

  // ---- incluir produto na lista
  function incluir(p, somar) {
    if (ocupado.has(p.produto_id)) { msg(`${h(p.codigo)} já está no acerto pendente nº ${ocupado.get(p.produto_id)}.`); return false; }
    let i = ACERTO.itens.get(p.produto_id);
    if (!i) {
      if (ACERTO.itens.size >= MAX_ACERTO) { msg(`No máximo ${MAX_ACERTO} produtos por acerto.`); return false; }
      i = { produto_id: p.produto_id, codigo: p.codigo, descricao: p.descricao, antes: Number(p.estoque_atual), contado: null };
      ACERTO.itens.set(p.produto_id, i);
    }
    if (somar) i.contado = (i.contado ?? 0) + 1;
    return true;
  }

  // ---- busca: código de barras / código exato entra direto; descrição mostra a lista para escolher
  $("#e-busca").onkeydown = async (e) => {
    if (e.key !== "Enter") return;
    const t = e.target.value.trim(); if (!t) return;
    msg(""); $("#e-achados").innerHTML = "";
    const cod = t.replace(/\s/g, "");
    let q = sb.from("produto").select("produto_id,codigo,descricao,estoque_atual,ativo");
    let exato = true;
    if (/^\d{1,3}-\d{1,4}$/.test(cod)) { const [g, s] = cod.split("-"); q = q.eq("grupo_id", Number(g)).eq("sequencia", Number(s)); }
    else if (/^\d{8,14}$/.test(cod)) q = q.or(await filtroBarras(cod));
    else { exato = false; for (const w of t.split(/\s+/)) q = q.ilike("descricao", `%${w}%`); q = q.eq("ativo", true); }
    const achou = await uma(q.order("descricao").limit(50));
    if (!achou.length) { msg(`Nenhum produto encontrado para "${h(t)}".`); return; }
    if (exato && achou.length === 1) {
      if (incluir(achou[0], $("#e-bipe").checked)) { e.target.value = ""; desenhar(achou[0].produto_id); }
      return;
    }
    $("#e-achados").innerHTML = tabela([{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Estoque", n: 1 }],
      achou.map((p) => ({ cls: "clicavel", attr: `data-add="${p.produto_id}"`, cel: [`<span class="mono">${h(p.codigo)}</span>`, h(p.descricao), Q(p.estoque_atual)] })),
      null, `${achou.length === 50 ? "50 primeiros" : achou.length + " encontrado(s)"} <span class="dica">clique para incluir na contagem</span>`);
    $("#e-achados").querySelectorAll("[data-add]").forEach((tr) => (tr.onclick = () => {
      const p = achou.find((x) => x.produto_id === Number(tr.dataset.add));
      if (incluir(p, false)) { tr.remove(); desenhar(p.produto_id); }
    }));
  };

  // ---- carregar um grupo inteiro (produtos ativos)
  $("#e-grupo").onchange = async (e) => {
    const g = Number(e.target.value); e.target.value = ""; if (!g) return;
    msg(""); $("#e-achados").innerHTML = "";
    const l = await todas(() => sb.from("produto").select("produto_id,codigo,descricao,estoque_atual").eq("grupo_id", g).eq("ativo", true).order("sequencia"));
    let n = 0, pulados = 0;
    for (const p of l) { if (ocupado.has(p.produto_id)) { pulados++; continue; } if (ACERTO.itens.size >= MAX_ACERTO) break; if (!ACERTO.itens.has(p.produto_id)) { incluir(p, false); n++; } }
    msg(`${n} produto(s) do grupo ${String(g).padStart(3, "0")} incluído(s)${pulados ? `; ${pulados} já estão em outro acerto pendente` : ""}. Preencha o contado só dos que você contou.`, "ok");
    desenhar();
  };

  // ---- lista da contagem
  // foco: produto cujo campo "Contado" recebe o cursor ao redesenhar (null = cursor na busca).
  const celDif = (i) => {
    const d = i.contado == null ? null : i.contado - i.antes;
    return d == null ? `<span class="dica">não contado</span>` : d === 0 ? `<span class="dica">igual</span>`
      : `<span class="${d < 0 ? "negativo" : "positivo"}">${d > 0 ? "+" : ""}${Q(d)}</span>`;
  };
  const rodapeDif = () => `${[...ACERTO.itens.values()].filter((i) => i.contado != null && i.contado !== i.antes).length} com diferença (vão para a loja)`;
  function desenhar(foco) {
    const itens = [...ACERTO.itens.values()];
    $("#e-lista").innerHTML = tabela(
      [{ t: "Código" }, { t: "Descrição", q: 1 }, { t: "Estoque", n: 1 }, { t: "Contado", n: 1 }, { t: "Diferença", n: 1 }, { t: "" }],
      itens.map((i) => ({ attr: `data-item="${i.produto_id}"`, cel: [`<span class="mono">${h(i.codigo)}</span>`, h(i.descricao), Q(i.antes),
        `<input class="num e-contado" inputmode="decimal" style="width:90px" value="${i.contado == null ? "" : String(i.contado).replace(".", ",")}">`,
        celDif(i),
        `<button class="btn btn-pequeno e-tirar" title="Tirar da lista">${ico("lixeira", 16)}</button>`] })),
      [`${itens.length} produto(s)`, rodapeDif(), "", "", "", ""],
      "Contagem");
    const campos = [...$("#e-lista").querySelectorAll(".e-contado")];
    $("#e-lista").querySelectorAll("tr[data-item]").forEach((tr, n) => {
      const id = Number(tr.dataset.item), i = ACERTO.itens.get(id);
      const inp = campos[n];
      // Ao mudar o contado, atualiza só a linha e o rodapé (sem redesenhar a lista, para o cursor não se perder).
      inp.onchange = () => {
        const v = lerNumero(inp.value); i.contado = v == null || Number.isNaN(v) ? null : v;
        tr.children[4].innerHTML = celDif(i);
        $("#e-lista tfoot th:nth-child(2)").textContent = rodapeDif();
        guardarRascunho();
      };
      // Enter grava e leva o cursor ao "Contado" do PRÓXIMO produto (pedido do Felipe, 09/12/2026:
      // o operador digita as quantidades em sequência sem pegar no mouse). No último, volta para a busca.
      inp.onkeydown = (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const prox = campos[n + 1];
        if (prox) { prox.focus(); prox.select(); } else $("#e-busca").focus();   // o foco sair dispara o onchange
      };
      tr.querySelector(".e-tirar").onclick = () => { ACERTO.itens.delete(id); guardarRascunho(); desenhar(); };
      if (id === foco && !$("#e-bipe").checked) { inp.focus(); inp.select(); }
    });
    if ($("#e-bipe").checked || foco == null) $("#e-busca").focus();
    guardarRascunho();
  }

  $("#e-motivo").onchange = (e) => { ACERTO.motivo = e.target.value; guardarRascunho(); };
  $("#e-compl").oninput = (e) => { ACERTO.compl = e.target.value; guardarRascunho(); };
  $("#e-limpar").onclick = () => {
    if (ACERTO.pedido) { ACERTO = novoAcerto(); mostrarAba("estoque"); return; }
    if (ACERTO.itens.size && !confirm("Limpar a lista da contagem?")) return;
    ACERTO.itens.clear(); ACERTO.compl = ""; guardarRascunho(); desenhar();
  };
  if (ACERTO.pedido) $("#e-cancelar-pedido").onclick = () => { const id = ACERTO.pedido.id; ACERTO = novoAcerto(); cancelarPedido(id, true); };

  // ---- enviar: só os produtos com contado diferente do estoque
  $("#e-enviar").onclick = async (ev) => {
    $("#e-erro").hidden = true; $("#e-motivo-erro").textContent = "";
    const ruins = [...ACERTO.itens.values()].filter((i) => i.contado != null && (Number.isNaN(i.contado) || i.contado < 0));
    const itens = [...ACERTO.itens.values()].filter((i) => i.contado != null && i.contado !== i.antes)
      .map(({ produto_id, codigo, descricao, antes, contado }) => ({ produto_id, codigo, descricao, antes, contado }));
    const motivo = textoMotivo();
    let erro = "";
    if (ruins.length) erro = `Saldo contado inválido ou negativo: ${ruins.map((i) => i.codigo).join(", ")}.`;
    else if (!itens.length && !ACERTO.pedido) erro = "Nenhum produto com saldo contado diferente do estoque atual.";
    if (!motivo) { $("#e-motivo-erro").textContent = "Informe o motivo (escolha um ou escreva no complemento)."; erro ||= "Informe o motivo."; }
    if (erro) { $("#e-erro").innerHTML = `${ico("bloqueio", 18)}<span>${h(erro)}</span>`; $("#e-erro").hidden = false; return; }

    const pedido = { tipo: "ESTOQUE", acao: "AJUSTAR", chave: null, dados: { motivo, itens }, anterior: null,
      resumo: `Acerto de estoque · ${itens.length} produto(s) · ${motivo}` };
    if (ACERTO.pedido && !itens.length) pedido.dados = {};                // correção sem nada: cancela o pedido
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const m = await gravarPedido(ACERTO.pedido, pedido);
      const corrigindo = !!ACERTO.pedido;
      try { if (!corrigindo) localStorage.removeItem(RASCUNHO); } catch { /* */ }
      ACERTO = novoAcerto();
      avisar(m || (corrigindo ? "Acerto corrigido." : `Acerto enviado (${itens.length} produto(s)). Será gravado quando a loja ligar.`));
      location.hash = "#alteracoes";
    } catch (err) {
      $("#e-erro").innerHTML = `${ico("bloqueio", 18)}<span>${h(msgErro(err))}</span>`; $("#e-erro").hidden = false;
    } finally { btn.disabled = false; }
  };

  desenhar();
}
