// =====================================================================================
// compras.js — ENTRADA DE NOTA PELA WEB: PELO XML DA NF-e OU DIGITADA (nota só impressa) (fase 4, etapa 4)
// -------------------------------------------------------------------------------------
// O QUE FAZ: com a loja DESLIGADA, o proprietário escolhe o arquivo XML da nota do fornecedor. A página lê a nota
// aqui mesmo no navegador (mesmas regras do Servicos/NfeEntrada.cs do sistema), acha o fornecedor pelo CNPJ e liga
// cada item a um produto da loja (pelo código do produto NA NOTA daquele fornecedor, gravado nas entradas anteriores,
// ou pelo código de barras). O proprietário confere/liga os itens, a quantidade na unidade da loja, a margem e o
// preço novo, e lança as formas de pagamento (as duplicatas do XML já vêm como boleto). Ao enviar, vira um PEDIDO
// na fila "alteracao" (tipo COMPRA). Quando o sistema da loja liga, a entrada é gravada pela MESMA rotina de
// Compras › Entrada (Servicos/NuvemAlteracoes.cs › CompraLancarAsync -> CompraRepository.LancarAsync): compra,
// estoque, custo, preço de venda dos itens marcados, produto x fornecedor e contas a pagar.
// QUEM CHAMA: index.html (depois de app.js e alteracoes.js; usa sb, h, R, N, tabela, abrir, gravarPedido, avisar...).
// REGRAS (iguais às do sistema — wwwroot/js/entrada.js e Data/CompraRepository.cs):
//   - Custo da nota = (valor dos produtos − desconto + frete + outras + IPI + ICMS-ST) ÷ quantidade na unidade da loja.
//   - Margem inicial = a do cadastro (ou a que o preço atual dá sobre o custo antigo; sem nada, 100%); preço novo =
//     custo × (1 + margem). Só os itens com "Mudar preço" marcado mudam o preço de venda do produto.
//   - NOVO CUSTO (Felipe, 17/12/2026): o custo que fica no produto. Vem com o do CADASTRO como sugestão (os proprietários põem nele
//     um acréscimo para quebras, defeitos e perdas); se a nota ficou mais cara, vem o da nota. Pode ser mudado. Margem e preço novo
//     saem dele. Não mexe no total da nota nem nas contas a pagar.
//   - A soma das parcelas tem que fechar com o total da nota (ou desmarcar "Gerar contas a pagar").
//   - Nota já lançada (mesma chave) não entra de novo; nota já num pedido pendente também não (corrija aquele).
//   - CNPJ da nota fora do cadastro (Felipe, 17/12/2026): muitos fornecedores não têm CNPJ. A página sugere os parecidos e quem
//     envia escolhe: um que já existe ou cadastrar novo. No que já existe, a loja completa o cadastro com os dados da nota (CNPJ,
//     endereço, telefone...) ao lançar. O quadro mostra cadastro x nota, campo a campo, e só muda o que ficar marcado
//     (compararFornecedor = Servicos/FornecedorNota.cs da loja: mudou lá, mude aqui).
//   - TELA IGUAL À DA LOJA (Felipe, 17/12/2026): mesma ordem, textos e classes de Pages/Compras/Entrada.cshtml na nota por XML. Só
//     muda o fim: aqui "Enviar para a loja" cria o pedido; lá "Lançar entrada" grava na hora. Mudou lá, mude aqui.
//   - Fornecedor novo é cadastrado pela loja ao aplicar (se a loja já tiver o CNPJ, usa o de lá).
//   - Se o preço de venda de um item marcado mudou na loja depois que a web leu, a loja RECUSA o pedido inteiro.
//     Por isso "Mudar preço" fica travado no produto que já está em outro pedido pendente que mexe no preço
//     (reajuste ou alteração do produto): o reajuste/alteração seria aplicado antes e a nota seria recusada.
//   - A nota em andamento fica guardada neste navegador (rascunho) até enviar ou descartar.
// CORES (Felipe, 15 e 16/12/2026): toalha igual que só muda a cor é UM produto, com um código de barras por cor. Ao ligar
//   um item, a página acha as outras cores na nota e pergunta se liga ao mesmo produto (parecidos/ligarCores). O preço novo
//   é um só para todas. Quando a loja lança, grava o código de barras e o código do fornecedor de cada cor no produto.
// CONFERÊNCIA NOTA x SISTEMA (Felipe, 16/12/2026): na nota por XML, "Conferir e enviar" abre um quadro com cada item da nota ao lado
//   do cadastro; só envia com todos os itens marcados. Mesmas regras e avisos da loja (wwwroot/js/entrada.js, "conferência").
// NOTA DIGITADA (sem XML — Felipe, 11/12/2026: "tem casos que a nota é só impressa"): o proprietário escolhe o
//   fornecedor (já cadastrado), digita número/série/emissão, adiciona os produtos (código, barras ou descrição) com a
//   quantidade e o valor unitário da nota, e informa desconto, frete, outras despesas, IPI e ICMS-ST do total da nota;
//   esses valores são rateados entre os itens pelo valor de cada um (assim entram no custo, como no XML).
//   Vai para a loja com origem "DIGITADA"; a loja recusa se a mesma nota (fornecedor + número + série) já foi lançada.
// =====================================================================================
"use strict";

ABAS.compras = ["Entrada de mercadoria", abaCompras];
const RASCUNHO_NOTA = "loja.nota.rascunho";
const FORMAS_PAGAR = ["Boleto", "PIX", "Transferência", "Dinheiro", "Cheque", "Cartão de crédito", "Débito em conta"];
const PRAZO_PADRAO = { "Boleto": "30", "Cheque": "30", "Cartão de crédito": "30" };   // demais: 0 = à vista

let NOTA = null;             // nota em edição (ver novaNota)
let NOTA_PEDIDO = null;      // pedido escolhido em "Alterações para a loja" › Corrigir

const r4 = (v) => Math.round((v + Number.EPSILON) * 10000) / 10000;
const r2n = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

// ------------------------------------------------------------------ leitura do XML (igual Servicos/NfeEntrada.cs)
function lerNfe(texto) {
  const doc = new DOMParser().parseFromString(texto, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("O arquivo não é um XML válido.");
  const todos = (pai, nome) => (pai ? [...pai.children].filter((c) => c.localName === nome) : []);
  const el = (pai, nome) => todos(pai, nome)[0] || null;
  const T = (pai, nome) => (el(pai, nome)?.textContent || "").trim() || null;
  const V = (pai, nome) => Number(T(pai, nome)) || 0;
  const inf = [...doc.getElementsByTagName("*")].find((x) => x.localName === "infNFe");
  if (!inf) throw new Error("Este XML não é de uma NF-e (não achei o grupo infNFe). Confira se é o XML da nota do fornecedor.");
  const ide = el(inf, "ide");
  if (T(ide, "mod") === "65") throw new Error("Este XML é de uma NFC-e (cupom), não de uma NF-e de compra.");
  const emit = el(inf, "emit"), end = el(emit, "enderEmit"), dest = el(inf, "dest");
  const itens = todos(inf, "det").map((det, k) => {
    const p = el(det, "prod"), imp = el(det, "imposto");
    const icms = el(imp, "ICMS")?.children[0] || null;            // ICMS00, ICMS60, ICMSSN102...
    const ipi = el(el(imp, "IPI"), "IPITrib");
    let ean = T(p, "cEAN");
    if (!ean || !/^\d+$/.test(ean)) ean = null;                   // "SEM GTIN" ou vazio
    const cst = icms ? (T(icms, "orig") || "") + (T(icms, "CST") || T(icms, "CSOSN") || "") : "";
    return {
      numero: Number(det.getAttribute("nItem")) || k + 1, codigo_fornecedor: T(p, "cProd") || "", ean, descricao_nota: T(p, "xProd") || "",
      ncm: T(p, "NCM"), cfop: T(p, "CFOP"), unidade: T(p, "uCom"), quantidade_nota: V(p, "qCom"), valor_produtos: V(p, "vProd"),
      desconto: V(p, "vDesc"), frete: V(p, "vFrete"), outras: V(p, "vOutro"), ipi: V(ipi, "vIPI"), icms_st: V(icms, "vICMSST"),
      cst: cst || null, aliquota_icms: T(icms, "pICMS") != null ? V(icms, "pICMS") : null,
    };
  });
  if (!itens.length) throw new Error("A nota não tem itens.");
  const tot = el(el(inf, "total"), "ICMSTot");
  const dups = todos(el(inf, "cobr"), "dup").map((d) => ({ documento: T(d, "nDup"), vencimento: T(d, "dVenc"), valor: V(d, "vDup") }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.vencimento || "") && d.valor > 0);
  const chave = (inf.getAttribute("Id") || "").replace("NFe", "");
  return {
    chave: chave.length === 44 ? chave : null, numero_nota: T(ide, "nNF"), serie: T(ide, "serie"),
    emissao: (T(ide, "dhEmi") || T(ide, "dEmi") || "").slice(0, 10) || null, destinatario_cnpj: T(dest, "CNPJ"),
    emitente: {
      cnpj: T(emit, "CNPJ") || T(emit, "CPF"), nome: T(emit, "xNome") || "(sem nome)", nome_fantasia: T(emit, "xFant"), ie: T(emit, "IE"),
      endereco: [T(end, "xLgr"), T(end, "nro"), T(end, "xCpl")].filter(Boolean).join(", "), bairro: T(end, "xBairro"),
      cidade: T(end, "xMun"), uf: T(end, "UF"), cep: T(end, "CEP"), telefone: T(end, "fone"),
    },
    itens, total_nota: V(tot, "vNF"), duplicatas: dups,
  };
}

// ------------------------------------------------------------------ cálculo (igual entrada.js do sistema)
function custoItem(it) {
  if (!(it.quantidade > 0)) return 0;
  return r4((it.valor_produtos - it.desconto + it.frete + it.outras + it.ipi + it.icms_st) / it.quantidade);
}
// sugestão do novo custo: o do cadastro; se a nota ficou mais cara (ou o produto não tem custo), o da nota
const sugestaoCusto = (it) => Math.max(Number(it.produto?.preco_compra) || 0, custoItem(it));
// o custo que vai ficar no produto: o digitado ou a sugestão
const custoNovo = (it) => (it.custo_manual ? it.custo_digitado : sugestaoCusto(it));
// digitou um custo: vale se for diferente da sugestão; o produto tem um custo só, então vai para as outras cores também
function digitarCusto(it, v) {
  it.custo_manual = v > 0 && Math.abs(v - sugestaoCusto(it)) >= 0.005;
  it.custo_digitado = it.custo_manual ? r4(v) : null;
  for (const o of NOTA.itens) if (o.produto && o.produto.produto_id === it.produto.produto_id) {
    o.custo_manual = it.custo_manual; o.custo_digitado = it.custo_digitado;
    if (!o.atualizar) sugerirItem(o);
    else { const c = custoNovo(o); o.margem = c > 0 && o.preco_novo != null ? r2n((o.preco_novo / c - 1) * 100) : null; }
  }
}
const totalNota = () => r2n(NOTA.itens.reduce((s, it) => s + it.valor_produtos - it.desconto + it.frete + it.outras + it.ipi + it.icms_st, 0));
const somaParcelas = () => r2n(NOTA.parcelas.reduce((s, p) => s + (Number(p.valor) || 0), 0));
// margem inicial: a do cadastro (ou a que o preço atual dá sobre o custo antigo; sem nada, 100%); preço = custo x (1 + margem)
function sugerirItem(it) {
  const p = it.produto;
  if (!p) { it.margem = null; it.preco_novo = null; it.atualizar = false; return; }
  let m = p.margem_lucro;
  if (m == null && p.preco_compra > 0) m = (p.preco_venda / p.preco_compra - 1) * 100;
  it.margem = m == null ? 100 : r2n(m);
  it.preco_novo = r2n(custoNovo(it) * (1 + it.margem / 100));
}

// ------------------------------------------------------------------ cores do mesmo produto (igual entrada.js do sistema)
// Outros itens da nota SEM produto que parecem a mesma peça em outra cor: mesmo NCM, mesmo valor unitário, mesmas medidas
// (70X130) e mesmo começo da descrição. Nunca liga sozinho: a página pergunta.
const medidas = (s) => (String(s).toUpperCase().match(/\d+(?:[.,]\d+)?(?:\s*X\s*\d+(?:[.,]\d+)?)+/g) || []).map((x) => x.replace(/\s/g, "")).join(" ");
const comeco = (s) => String(s).toUpperCase().trim().split(/\s+/).slice(0, 4).join(" ");
const unitNota = (it) => it.valor_produtos / (it.quantidade_nota || 1);
function parecidos(it) {
  if (!it.descricao_nota) return [];
  return NOTA.itens.filter((o) => o !== it && !o.produto && o.descricao_nota && (o.ncm || "") === (it.ncm || "")
    && Math.abs(unitNota(o) - unitNota(it)) < 0.005
    && medidas(o.descricao_nota) === medidas(it.descricao_nota) && comeco(o.descricao_nota) === comeco(it.descricao_nota));
}
// O mesmo produto em mais de uma linha (cores): o preço de venda é um só. Copia o preço novo e o "Mudar preço" deste item.
function igualarPreco(it) {
  if (!it.produto) return;
  for (const o of NOTA.itens) {
    if (o === it || o.produto?.produto_id !== it.produto.produto_id) continue;
    const c = custoNovo(o);
    o.atualizar = it.atualizar; o.preco_novo = it.preco_novo;
    o.margem = c > 0 && it.preco_novo != null ? r2n((it.preco_novo / c - 1) * 100) : it.margem;
  }
}

// ------------------------------------------------------------------ conferência nota x sistema (igual CompraRepository.ConferirAsync)
// Só lê a nuvem. Para cada item da nota (na mesma ordem): como está o produto ligado, de quem é o código de barras
// (JA = deste produto, NOVO = será gravado nele, OUTRO = de outro produto, INVALIDO = dígito errado, SEM = não tem)
// e a que produto o código do fornecedor estava ligado.
async function conferirNota(n) {
  const ids = [...new Set(n.itens.map((i) => i.produto.produto_id))];
  const eans = [...new Set(n.itens.map((i) => i.ean).filter(Boolean))];
  const cods = [...new Set(n.itens.map((i) => i.codigo_fornecedor).filter(Boolean))];
  const nada = Promise.resolve([]);
  const [prods, principais, extras, extrasDos, codNovo, codAntigo] = await Promise.all([
    todas(() => sb.from("produto").select(SEL_PROD + ",ncm").in("produto_id", ids)),
    eans.length ? todas(() => sb.from("produto").select("produto_id,codigo_barras").in("codigo_barras", eans)) : nada,
    eans.length ? todas(() => sb.from("produto_codigo_barras").select("produto_id,codigo_barras").in("codigo_barras", eans)) : nada,
    todas(() => sb.from("produto_codigo_barras").select("produto_id,codigo_barras").in("produto_id", ids)),
    n.fornecedor_id && cods.length ? todas(() => sb.from("produto_fornecedor_codigo").select("produto_id,codigo_no_fornecedor").eq("fornecedor_id", n.fornecedor_id).in("codigo_no_fornecedor", cods)) : nada,
    n.fornecedor_id && cods.length ? todas(() => sb.from("produto_fornecedor").select("produto_id,codigo_no_fornecedor").eq("fornecedor_id", n.fornecedor_id).in("codigo_no_fornecedor", cods)) : nada,
  ]);
  const por = Object.fromEntries(prods.map((p) => [p.produto_id, p]));
  // dono de um código: se o próprio produto do item está entre os donos, vale ele
  const dono = (lista, campo, valor, id) => {
    const l = lista.filter((x) => x[campo] === valor).map((x) => x.produto_id);
    return l.includes(id) ? id : l[0] ?? null;
  };
  const saida = n.itens.map((i) => {
    const id = i.produto.produto_id, p = por[id];
    if (!p) throw new Error(`Produto ${i.produto.codigo} não encontrado.`);
    const db = i.ean ? dono([...principais, ...extras], "codigo_barras", i.ean, id) : null;
    const df = i.codigo_fornecedor ? dono(codNovo, "codigo_no_fornecedor", i.codigo_fornecedor, id) ?? dono(codAntigo, "codigo_no_fornecedor", i.codigo_fornecedor, id) : null;
    return { p, barras: (p.codigo_barras ? 1 : 0) + extrasDos.filter((x) => x.produto_id === id).length,
             situacao: !i.ean ? "SEM" : db ? (db === id ? "JA" : "OUTRO") : gtinValido(i.ean) ? "NOVO" : "INVALIDO",
             donoBarras: db && db !== id ? db : null, donoCodigo: df && df !== id ? df : null };
  });
  // nome dos outros produtos que apareceram nos avisos
  const outros = [...new Set(saida.flatMap((s) => [s.donoBarras, s.donoCodigo]).filter(Boolean))];
  const nome = outros.length ? Object.fromEntries((await todas(() => sb.from("produto").select("produto_id,codigo,descricao").in("produto_id", outros))).map((p) => [p.produto_id, `${p.codigo} ${p.descricao}`])) : {};
  for (const s of saida) { s.barrasDe = nome[s.donoBarras] || null; s.codigoDe = nome[s.donoCodigo] || null; }
  return saida;
}
const VARIACAO_CUSTO = 20;                          // % de mudança no custo que vira aviso (igual à loja)
const UNIDADE_SOLTA = ["UN", "UND", "UNI", "UNID", "PC", "PÇ", "PCA", "PEC", "PECA", "PEÇA"];   // 1 na nota = 1 na loja
// as duas descrições têm alguma palavra em comum (4 letras ou mais, sem acento)?
const palavras = (t) => new Set(String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().match(/[A-Z]{4,}/g) || []);
const palavrasIguais = (a, b) => { const x = palavras(a), y = palavras(b); return !x.size || !y.size || [...y].some((w) => x.has(w)); };
// Avisos de um item (s = resposta de conferirNota para ele). Não impedem o envio: quem confere olha e marca.
function avisosDe(it, s) {
  const a = [], c = custoItem(it), cn = custoNovo(it), un = String(it.unidade || "").toUpperCase(), id = it.produto.produto_id;
  if (!s.p.ativo) a.push("Produto inativo no sistema.");
  if (!palavrasIguais(it.descricao_nota, s.p.descricao)) a.push("A descrição da nota não lembra a do produto. Confira se é a mesma peça.");
  if (s.codigoDe) a.push(`Este código do fornecedor estava ligado a ${s.codigoDe}. Passará para este produto.`);
  if (s.situacao === "OUTRO") a.push(`O código de barras já é de ${s.barrasDe}. Confira se o produto está certo.`);
  if (s.situacao === "INVALIDO") a.push("Código de barras com dígito errado: não será gravado.");
  if (it.ean && NOTA.itens.some((o) => o !== it && o.ean === it.ean && o.produto.produto_id !== id)) a.push("O mesmo código de barras está em outro item da nota, ligado a outro produto.");
  if (it.ncm && s.p.ncm && it.ncm !== s.p.ncm) a.push(`NCM diferente: nota ${it.ncm}, sistema ${s.p.ncm}.`);
  if (un && !UNIDADE_SOLTA.includes(un) && it.quantidade === it.quantidade_nota) a.push(`A nota está em ${un}. Confira quantas peças entram na loja.`);
  if (NOTA.itens.some((o) => o.produto.produto_id === id && Math.abs(custoItem(o) - c) > 0.01)) a.push("Itens do mesmo produto com custos diferentes. Confira se são a mesma peça.");
  if (s.p.preco_compra > 0 && cn > 0) {
    const v = (cn / s.p.preco_compra - 1) * 100;
    if (Math.abs(v) > VARIACAO_CUSTO) a.push(`Custo ${v > 0 ? "subiu" : "caiu"} ${N(Math.abs(v))}%: era ${R(s.p.preco_compra)}.`);
  }
  const venda = it.atualizar ? it.preco_novo : s.p.preco_venda;
  if (venda <= cn) a.push(`Preço de venda (${R(venda)}) não passa do custo.`);
  return a;
}

// Nota digitada: rateia desconto/frete/outras/IPI/ST do total da nota entre os itens, pelo valor de cada item
// (o último leva os centavos). Também recalcula o valor dos produtos = quantidade × valor unitário.
const DESPESAS = [["desconto", "(-) Desconto"], ["frete", "(+) Frete"], ["outras", "(+) Outras despesas"], ["ipi", "(+) IPI"], ["icms_st", "(+) ICMS-ST"]];
function ratear(n) {
  if (!n.manual) return;
  for (const it of n.itens) { it.quantidade_nota = it.quantidade; it.valor_produtos = r2n((it.quantidade || 0) * (it.valor_unitario || 0)); }
  const base = n.itens.reduce((t, it) => t + it.valor_produtos, 0);
  for (const [k] of DESPESAS) {
    const total = r2n(Number(n.despesas?.[k]) || 0);
    let resto = total;
    n.itens.forEach((it, i) => {
      const parte = i === n.itens.length - 1 ? resto : base > 0 ? r2n(total * it.valor_produtos / base) : 0;
      it[k] = parte; resto = r2n(resto - parte);
    });
  }
}

// Nota digitada (sem XML): começa vazia
async function novaNotaManual() {
  const cats = await uma(sb.from("categoria_pagar").select("*").eq("ativo", true).order("descricao"));
  return {
    manual: true, pedido: null, chave: null, numero_nota: "", serie: "", emissao: hoje(), entrada: hoje(), total_nota: null,
    fornecedor_id: null, fornecedor_nome: "", novo_fornecedor: null, fornecedor_cnpj: "",
    categoria_pagar_id: (cats.find((c) => c.descricao.startsWith("Mercadoria")) || cats[0])?.categoria_pagar_id ?? null,
    gerar_contas: true, observacao: "", itens: [], parcelas: [],
    despesas: { desconto: 0, frete: 0, outras: 0, ipi: 0, icms_st: 0 },
  };
}

const SEL_PROD = "produto_id,codigo,descricao,unidade,preco_venda,preco_compra,margem_lucro,codigo_barras,estoque_atual,ativo";

function guardarNota() {
  if (!NOTA || NOTA.pedido) return;                 // correção de pedido não vira rascunho
  try { localStorage.setItem(RASCUNHO_NOTA, JSON.stringify(NOTA)); } catch { /* sem armazenamento */ }
}
function descartarRascunho() { try { localStorage.removeItem(RASCUNHO_NOTA); } catch { /* */ } }

// Abre a entrada para corrigir um pedido pendente (chamado por verPedidoCompra)
function corrigirNota(pedido) {
  NOTA_PEDIDO = pedido;
  $("#janela").close();
  if (location.hash === "#compras") mostrarAba("compras"); else location.hash = "#compras";
}

// ---- fornecedor da nota x cadastro
// Palavras comuns em razão social não identificam ninguém. Mesma lista e regra de Servicos/FornecedorNota.cs (mudou lá, mude aqui).
const PALAVRAS_COMUNS = new Set(("INDUSTRIA INDUSTRIAL INDUSTRIAS COMERCIO COMERCIAL LTDA EIRELI IMPORTACAO EXPORTACAO IMPORTADORA " +
  "IMPORTS IMPORT EXPORT DISTRIBUIDORA DISTRIBUICAO ATACADO ATACADISTA VAREJO PRODUTOS ARTIGOS BRASIL TEXTIL TEXTEIS TECIDOS CONFECCOES " +
  "CONFECCAO BRINQUEDOS BRINQ PLASTICOS PAPELARIA UTILIDADES UTIL DOMESTICAS DOMEST REPRESENTACOES SERVICOS GRUPO CASA PARA").split(" "));
const palavrasNome = (a, b) => new Set(`${a || ""} ${b || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/)
  .filter((p) => p.length >= 4 && !PALAVRAS_COMUNS.has(p) && !/^\d+$/.test(p)));
const SEL_FORN = "fornecedor_id,nome,nome_fantasia,cnpj,cidade,uf,ativo,inscricao_estadual,endereco,bairro,cep,telefone,ultima_compra";
// Até 6 fornecedores que podem ser o da nota: mesma empresa (8 primeiros dígitos do CNPJ) ou, sem CNPJ, com palavra do nome em
// comum; os de compra mais recente primeiro
function fornecedoresParecidos(emitente, forns) {
  const raiz = digitos(emitente.cnpj).length === 14 ? digitos(emitente.cnpj).slice(0, 8) : null;
  const nota = palavrasNome(emitente.nome, emitente.nome_fantasia);
  const pontos = (f) => (digitos(f.cnpj) ? (raiz && digitos(f.cnpj).startsWith(raiz) ? 100 : 0)
    : [...palavrasNome(f.nome, f.nome_fantasia)].filter((p) => nota.has(p)).length);
  return forns.filter((f) => f.ativo).map((f) => ({ f, p: pontos(f) })).filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || (b.f.ultima_compra || "").localeCompare(a.f.ultima_compra || "")).slice(0, 6).map((x) => x.f);
}
// O que a nota traz de diferente do cadastro (igual FornecedorNota.Comparar). campo = nome usado na gravação da loja; marcar = já vem
// marcado: vazio no cadastro, inscrição estadual e endereço. CNPJ e telefone já preenchidos, nome e fantasia nunca vêm marcados.
const simples = (x) => String(x || "").normalize("NFD").replace(/\p{Mn}/gu, "").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function compararFornecedor(cad, nota) {
  const lista = [];
  const ver = (campo, rotulo, tem, veio, tamanho, soDigitos, trocar, completar = true) => {
    veio = (soDigitos ? digitos(veio) : String(veio || "").trim()).slice(0, tamanho).trim();
    if (!veio) return;                                   // a nota não traz: não mexe
    const vazio = !String(tem || "").trim();
    if (!vazio && (soDigitos ? digitos(tem) === veio : simples(tem) === simples(veio))) return;
    lista.push({ campo, rotulo, cadastro: vazio ? null : tem, nota: veio, marcar: vazio ? completar : trocar });
  };
  ver("cnpj", "CNPJ", cad.cnpj, nota.cnpj, 14, true, false);
  ver("nome", "Nome (razão social)", cad.nome, nota.nome, 80, false, false, false);
  ver("nomeFantasia", "Nome fantasia", cad.nome_fantasia, nota.nome_fantasia, 80, false, false, false);
  ver("inscricaoEstadual", "Inscrição estadual", cad.inscricao_estadual, nota.ie, 20, true, true);
  ver("endereco", "Endereço", cad.endereco, nota.endereco, 80, false, true);
  ver("bairro", "Bairro", cad.bairro, nota.bairro, 50, false, true);
  ver("cidade", "Cidade", cad.cidade, nota.cidade, 60, false, true);
  ver("uf", "UF", cad.uf, nota.uf, 2, false, true);
  ver("cep", "CEP", cad.cep, nota.cep, 8, true, true);
  ver("telefone", "Telefone", cad.telefone, nota.telefone, 20, true, false);
  return lista;
}
const cnpjBr = (c) => { const d = digitos(c); return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : c || ""; };

// Produto da loja de cada item (na ordem dos itens; null = não achou): 1º código na nota deste fornecedor (entradas anteriores: a
// tabela que guarda o código de cada cor e, na falta, a antiga, com um código por produto), 2º código de barras (principal ou de outra cor)
async function produtosDosItens(itens, fornecedorId) {
  const porCodigo = new Map(), porEan = new Map();
  if (fornecedorId) {
    const codigos = [...new Set(itens.map((i) => i.codigo_fornecedor).filter(Boolean))];
    if (codigos.length) for (const tab of ["produto_fornecedor", "produto_fornecedor_codigo"])      // a 2ª vale mais: escreve por cima
      for (const x of await uma(sb.from(tab).select("produto_id,codigo_no_fornecedor").eq("fornecedor_id", fornecedorId).in("codigo_no_fornecedor", codigos)))
        porCodigo.set(x.codigo_no_fornecedor, x.produto_id);
  }
  const eans = [...new Set(itens.map((i) => i.ean).filter(Boolean))];
  if (eans.length) for (const x of await uma(sb.from("produto").select("produto_id,codigo_barras,ativo").in("codigo_barras", eans).order("ativo", { ascending: false })))
    if (!porEan.has(x.codigo_barras)) porEan.set(x.codigo_barras, x.produto_id);
  if (eans.length) for (const x of await uma(sb.from("produto_codigo_barras").select("produto_id,codigo_barras").in("codigo_barras", eans)))
    if (!porEan.has(x.codigo_barras)) porEan.set(x.codigo_barras, x.produto_id);
  const achados = itens.map((i) => porCodigo.get(i.codigo_fornecedor) ?? porEan.get(i.ean) ?? null);
  const ids = [...new Set(achados.filter(Boolean))];
  const prods = ids.length ? Object.fromEntries((await uma(sb.from("produto").select(SEL_PROD).in("produto_id", ids))).map((p) => [p.produto_id, p])) : {};
  return achados.map((id) => prods[id] || null);
}

// Monta a nota a partir do XML lido: fornecedor pelo CNPJ, itens ligados aos produtos, duplicatas como boleto
async function montarNota(nfe) {
  // já lançada? (a nuvem tem as compras dos últimos 2 meses; a loja confere de novo de qualquer jeito)
  if (nfe.chave) {
    const ja = await uma(sb.from("compra").select("compra_id").eq("chave_acesso", nfe.chave).eq("situacao", "LANCADA").limit(1));
    if (ja.length) throw new Error(`Esta nota (nº ${nfe.numero_nota}) já foi lançada na loja: compra ${ja[0].compra_id}.`);
    const pend = await uma(sb.from("alteracao").select("id").eq("tipo", "COMPRA").eq("situacao", "PENDENTE").eq("dados->>chave", nfe.chave).limit(1));
    if (pend.length) throw new Error(`Esta nota já está no pedido pendente nº ${pend[0].id}: corrija aquele pedido em "Alterações para a loja".`);
  }
  const cnpj = digitos(nfe.emitente.cnpj);
  const forns = await todas(() => sb.from("fornecedor").select("fornecedor_id,nome,nome_fantasia,cnpj,ativo"));
  const forn = forns.filter((f) => digitos(f.cnpj) === cnpj && cnpj).sort((a, b) => b.ativo - a.ativo || a.fornecedor_id - b.fornecedor_id)[0];

  const produtos = await produtosDosItens(nfe.itens, forn?.fornecedor_id);
  const cats = (await uma(sb.from("categoria_pagar").select("*").eq("ativo", true).order("descricao")));
  const nota = {
    pedido: null, chave: nfe.chave, numero_nota: nfe.numero_nota, serie: nfe.serie, emissao: nfe.emissao, entrada: hoje(),
    total_nota: nfe.total_nota, fornecedor_id: forn?.fornecedor_id ?? null, fornecedor_nome: forn ? forn.nome_fantasia || forn.nome : nfe.emitente.nome,
    // não achou pelo CNPJ: fica sem fornecedor até quem envia escolher um que já existe ou "cadastrar novo"
    novo_fornecedor: null, fornecedor_cnpj: cnpj, emitente: nfe.emitente, destinatario_cnpj: nfe.destinatario_cnpj,
    campos_fornecedor: null,        // campos do cadastro marcados para atualizar (null = os que já vêm marcados)
    categoria_pagar_id: (cats.find((c) => c.descricao.startsWith("Mercadoria")) || cats[0])?.categoria_pagar_id ?? null,
    gerar_contas: true, observacao: "",
    itens: nfe.itens.map((i, k) => {
      const it = { ...i, quantidade: i.quantidade_nota, produto: produtos[k], pela_escolha: !!produtos[k], atualizar: false };
      sugerirItem(it);
      return it;
    }),
    parcelas: nfe.duplicatas.map((d) => ({ forma: "Boleto", vencimento: d.vencimento, valor: d.valor, documento: d.documento || "" })),
  };
  return nota;
}

// Pedido pendente -> nota em edição (os produtos são lidos de novo, para o preço atual ficar em dia)
async function notaDoPedido(x) {
  const d = x.dados;
  const ids = [...new Set(d.itens.map((i) => i.produto_id).filter(Boolean))];
  const prods = ids.length ? Object.fromEntries((await uma(sb.from("produto").select(SEL_PROD).in("produto_id", ids))).map((p) => [p.produto_id, p])) : {};
  const manual = d.origem === "DIGITADA";
  const soma = (k) => r2n(d.itens.reduce((t, i) => t + (Number(i[k]) || 0), 0));
  return {
    manual, despesas: manual ? Object.fromEntries(DESPESAS.map(([k]) => [k, soma(k)])) : undefined,
    pedido: x, chave: d.chave, numero_nota: d.numero_nota, serie: d.serie, emissao: d.emissao, entrada: d.entrada, total_nota: d.total_nota,
    fornecedor_id: d.fornecedor_id ?? null, fornecedor_nome: d.fornecedor_nome, novo_fornecedor: d.novo_fornecedor ?? null, fornecedor_cnpj: d.fornecedor_cnpj,
    emitente: d.fornecedor_nota ?? d.novo_fornecedor ?? null, destinatario_cnpj: d.destinatario_cnpj ?? null,
    campos_fornecedor: d.atualizar_campos?.map((x) => x.campo) ?? (d.atualizar_fornecedor === false && d.fornecedor_nota ? [] : null),
    categoria_pagar_id: d.categoria_pagar_id, gerar_contas: d.gerar_contas !== false, observacao: d.observacao || "",
    itens: d.itens.map((i) => ({ ...i, produto: prods[i.produto_id] || null, margem: i.margem ?? null, preco_novo: i.preco_venda ?? null, atualizar: !!i.atualizar_preco,
      valor_unitario: manual && i.quantidade > 0 ? r4(i.valor_produtos / i.quantidade) : undefined })),
    parcelas: (d.parcelas || []).map((p) => ({ ...p, documento: p.documento || "" })),
  };
}

// ================================================================== TELA
async function abaCompras(c) {
  await atualizarPode();
  const sub = "Dá entrada no estoque, atualiza o custo (e o preço de venda, se você quiser) e gera o contas a pagar. A loja lança quando o sistema ligar.";
  if (!PODE) { c.innerHTML = `${cabecalho("Entrada de mercadoria", sub)}${avisoLigada()}`; return; }

  if (NOTA_PEDIDO) { const p = NOTA_PEDIDO; NOTA_PEDIDO = null; NOTA = await notaDoPedido(p); }
  else if (!NOTA || NOTA.pedido) {
    NOTA = null;
    try { NOTA = JSON.parse(localStorage.getItem(RASCUNHO_NOTA) || "null"); } catch { /* rascunho estragado */ }
  }
  if (!NOTA) return telaEscolherXml(c, sub);
  return telaNota(c, sub);
}

// ---- passo 1: escolher o arquivo XML ou digitar a nota
function telaEscolherXml(c, sub) {
  c.innerHTML = `
    ${cabecalho("Entrada de mercadoria", sub)}
    <div id="n-msg"></div>
    <div class="entrada-inicio">
      <form class="painel" id="n-form-xml">
        <div class="titulo-painel">${ico("compras", 20)} Importar o XML da NF-e</div>
        <p class="dica">O arquivo .xml que o fornecedor manda por e-mail (ou baixado no portal da NF-e). Os itens, o fornecedor e as duplicatas vêm sozinhos.</p>
        <input type="file" id="n-arquivo" accept=".xml,text/xml,application/xml" required aria-label="Arquivo XML da nota">
        <div class="regra-acoes"><button class="btn btn-primario" id="n-ler">Ler a nota</button></div>
      </form>
      <div class="painel">
        <div class="titulo-painel">${ico("produtos", 20)} Digitar a nota</div>
        <p class="dica">Para nota sem XML: escolha o fornecedor e vá incluindo os produtos com quantidade e valor.</p>
        <div class="regra-acoes"><button type="button" class="btn" id="n-manual">Digitar a nota</button></div>
      </div>
    </div>`;
  $("#n-manual").onclick = async () => { NOTA = await novaNotaManual(); guardarNota(); mostrarAba("compras"); };
  $("#n-form-xml").onsubmit = async (e) => {
    e.preventDefault();
    const f = $("#n-arquivo").files[0], b = $("#n-ler");
    if (!f) return;
    $("#n-msg").innerHTML = ""; b.disabled = true; b.textContent = "Lendo a nota…";
    try {
      NOTA = await montarNota(lerNfe(await f.text()));
      guardarNota();
      mostrarAba("compras");
    } catch (err) {
      $("#n-msg").innerHTML = `<div class="aviso aviso-erro">${ico("bloqueio", 18)}<span>${h(err.message || err)}</span></div>`;
      b.disabled = false; b.textContent = "Ler a nota";
    }
  };
}

// ---- passo 2: conferir e enviar
async function telaNota(c, sub) {
  const n = NOTA;
  if (!n.manual) n.emitente ??= n.novo_fornecedor;         // rascunho de antes de 17/12/2026
  const [cats, ocupadoTodos, forns, empresa] = await Promise.all([uma(sb.from("categoria_pagar").select("*").order("descricao")), produtosOcupados(n.pedido?.id),
    n.manual ? [] : todas(() => sb.from("fornecedor").select(SEL_FORN)), uma(sb.from("parametro").select("valor").eq("chave", "EMPRESA_CNPJ"))]);
  forns.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  // só interessa pedido de preço/produto (outra nota com o mesmo produto não atrapalha a atualização de preço desta)
  const pendTipo = Object.fromEntries((await uma(sb.from("alteracao").select("id,tipo").eq("situacao", "PENDENTE"))).map((x) => [x.id, x.tipo]));
  const ocupado = new Map([...ocupadoTodos].filter(([, id]) => pendTipo[id] !== "COMPRA"));
  for (const it of n.itens) if (it.produto && ocupado.has(it.produto.produto_id)) it.atualizar = false;
  const semLigar = () => n.itens.filter((i) => !i.produto).length;
  ratear(n);
  const cabNota = n.manual ? `
    <div class="painel"><div class="titulo-painel">Nota digitada (sem XML)</div><div class="grade">
      <div class="campo c3"><label for="n-forn">Fornecedor *</label>
        <input type="search" id="n-forn" autocomplete="off" placeholder="nome ou CNPJ + Enter" value="${h(n.fornecedor_nome || "")}"></div>
      <div class="campo c1"><label for="n-num">Nota nº *</label><input id="n-num" maxlength="20" autocomplete="off" value="${h(n.numero_nota || "")}"></div>
      <div class="campo c1"><label for="n-serie">Série</label><input id="n-serie" maxlength="3" autocomplete="off" value="${h(n.serie || "")}"></div>
      <div class="campo c1"><label for="n-emissao">Emissão</label><input type="date" id="n-emissao" value="${h(n.emissao || "")}"></div>
      <div class="campo c2"><label for="n-entrada">Data de entrada *</label><input type="date" id="n-entrada" value="${h(n.entrada || hoje())}"></div>
      <div class="campo c8" style="position:relative"><label for="n-add">Adicionar produto</label>
        <input type="search" id="n-add" autocomplete="off" placeholder="código (001-001), código de barras ou descrição"></div>
    </div></div>` : `
    <section class="painel">
      <div class="titulo-painel">Nota</div>
      <div class="grade">
        <div class="campo c1"><label for="n-emissao">Emissão</label><input id="n-emissao" type="date" readonly value="${h(n.emissao || "")}"></div>
        <div class="campo c4"><label for="n-forn-sel">Fornecedor *</label><select id="n-forn-sel"><option value="">— escolha o fornecedor —</option>
            ${n.emitente ? `<option value="novo">NOVO: ${h(n.emitente.nome)} (cadastrar)</option>` : ""}
            ${forns.filter((f) => f.ativo || f.fornecedor_id === n.fornecedor_id).map((f) => `<option value="${f.fornecedor_id}">${h(f.nome)}${f.nome_fantasia && f.nome_fantasia !== f.nome ? ` (${h(f.nome_fantasia)})` : ""}</option>`).join("")}</select>
          ${n.fornecedor_cnpj ? `<div class="dica">CNPJ na nota: ${h(cnpjBr(n.fornecedor_cnpj))}</div>` : ""}</div>
        <div class="campo c1"><label for="n-num">Nota fiscal</label><input id="n-num" class="mono" readonly value="${h(n.numero_nota || "")}"></div>
        <div class="campo c1"><label for="n-serie">Série</label><input id="n-serie" class="mono" readonly value="${h(n.serie || "")}"></div>
        <div class="campo c1"><label for="n-entrada">Entrada *</label><input id="n-entrada" type="date" value="${h(n.entrada || hoje())}"></div>
      </div>
      ${n.chave ? `<div class="dica mono">Chave de acesso: ${h(n.chave.replace(/(\d{4})/g, "$1 ").trim())}</div>` : ""}
      ${n.emitente ? `<div id="n-fornecedor" style="margin-top:12px"></div>` : ""}
    </section>`;
  // avisos no alto, como na loja
  const meu = digitos(empresa[0]?.valor), avisos = [];
  if (!n.manual && meu && digitos(n.destinatario_cnpj) && digitos(n.destinatario_cnpj) !== meu) avisos.push(`Atenção: o destinatário da nota (CNPJ ${cnpjBr(n.destinatario_cnpj)}) não é a loja.`);
  if (!n.manual && semLigar()) avisos.push(`${semLigar()} item(ns) sem produto da loja: ligue cada um (busque pelo código, código de barras ou descrição).`);
  c.innerHTML = `
    ${cabecalho("Entrada de mercadoria", sub)}
    ${n.pedido ? `<div class="nota">Corrigindo o pedido nº ${n.pedido.id}, ainda não aplicado na loja.</div>` : ""}
    ${avisos.map((a) => `<div class="aviso aviso-alerta" style="margin:0 0 10px">${ico("alerta", 18)}<span>${h(a)}</span></div>`).join("")}
    ${cabNota}
    <h2 class="titulo-secao">Itens <span class="dica" id="n-resumo-itens"></span></h2>
    <div class="painel painel-tabela"><div class="tabela-rolagem"><table class="tabela tabela-compacta tabela-entrada">
      <thead id="n-itens-cab"></thead><tbody id="n-itens"></tbody></table></div></div>
    <div class="entrada-rodape">
      <section class="painel"><div class="titulo-painel">Totais</div><table class="tabela tabela-compacta"><tbody id="n-totais"></tbody></table></section>
      <section class="painel">
        <div class="titulo-painel">Forma de pagamento</div>
        <div class="cp-entrada">
          <div class="campo"><label for="n-pforma">Forma</label><select id="n-pforma">${FORMAS_PAGAR.map((f) => `<option>${f}</option>`).join("")}</select></div>
          <div class="campo"><label for="n-pvalor">Valor R$</label><input id="n-pvalor" class="num" inputmode="decimal" autocomplete="off"></div>
          <div class="campo"><label for="n-pprazo">Prazos (dias)</label><input id="n-pprazo" autocomplete="off" placeholder="30/60/90 · 0 = à vista"></div>
          <button type="button" class="btn btn-primario" id="n-plancar">Lançar (Enter)</button>
        </div>
        <div class="tabela-rolagem"><table class="tabela tabela-compacta cp-lista" style="min-width:0">
          <thead><tr><th>#</th><th>Forma</th><th>Vencimento</th><th class="num">Valor</th><th>Documento</th><th></th></tr></thead>
          <tbody id="n-parcelas" data-parcelas></tbody></table></div>
        <div class="cp-resumo">
          <div><span>Total da nota</span><strong id="n-ptotal"></strong></div>
          <div><span>Lançado</span><strong id="n-plancado"></strong></div>
          <div class="cp-falta"><span id="n-pfalta-rotulo">Falta</span><strong id="n-pfalta"></strong></div>
        </div>
        <div class="grade" style="margin-top:12px">
          <div class="campo c4"><label for="n-cat">Categoria (contas a pagar)</label><select id="n-cat">${cats.filter((x) => x.ativo || x.categoria_pagar_id === n.categoria_pagar_id)
            .map((x) => `<option value="${x.categoria_pagar_id}" ${x.categoria_pagar_id === n.categoria_pagar_id ? "selected" : ""}>${h(x.descricao)}</option>`).join("")}</select></div>
          <div class="campo c4" style="align-self:end"><label class="check"><input type="checkbox" id="n-gerar" ${n.gerar_contas ? "checked" : ""}> Gerar contas a pagar</label>
            <span class="dica">Desmarque se a nota já foi paga e não deve entrar no contas a pagar.</span></div>
        </div>
        <div class="campo" style="margin-top:8px"><label for="n-obs">Observação</label><input id="n-obs" maxlength="400" value="${h(n.observacao || "")}"></div>
      </section>
    </div>
    <div class="entrada-acoes painel">
      <span id="n-msg" class="dica" role="status"></span>
      ${n.pedido ? `<button type="button" class="btn" id="n-cancelar-pedido">${ico("lixeira", 18)} Cancelar o pedido</button>` : ""}
      <button type="button" class="btn" id="n-descartar">${n.pedido ? "Sair da correção" : "Descartar esta nota"}</button>
      <button type="button" class="btn btn-primario" id="n-enviar">${n.pedido ? "Salvar correção" : "Enviar para a loja"} (F10)</button>
    </div>
    <dialog id="n-conf" class="dialogo conf-dialogo">
      <div class="dialogo-cab"><h2>Conferir a nota com o sistema</h2><button type="button" class="btn btn-pequeno" data-conf-fechar>Fechar</button></div>
      <div class="conf-resumo" data-conf-resumo></div>
      <div class="tabela-rolagem conf-lista"><table class="tabela tabela-compacta">
        <thead><tr><th class="centro">Conferido</th><th>#</th><th class="col-nome">Item da nota</th><th>Código de barras</th>
          <th class="num">Qtd. nota</th><th class="num">Entra na loja</th><th class="num">Novo custo</th><th>Atenção</th></tr></thead>
        <tbody data-conf-itens></tbody></table></div>
      <div class="conf-rodape">
        <button type="button" class="btn" data-conf-todos>Marcar os itens sem aviso</button>
        <span class="dica" data-conf-falta></span>
        <button type="button" class="btn" data-conf-fechar>Voltar e corrigir</button>
        <button type="button" class="btn btn-primario" data-conf-ok disabled>${n.pedido ? "Salvar correção" : "Enviar para a loja"} (F10)</button>
      </div>
      <div class="dica" data-conf-msg role="status"></div>
    </dialog>`;

  // mensagem ao lado do botão de enviar (erro = vermelho, ok = verde)
  const msg = (t, tipo) => { const m = $("#n-msg"); if (m) { m.textContent = t || ""; m.className = "dica " + (tipo === "erro" ? "negativo" : tipo === "ok" ? "positivo" : ""); } };
  const erro = (t) => msg(t, "erro");
  // ---- coluna "Novo custo": campo com a sugestão (ou o digitado) e, embaixo, o custo pela nota e o do cadastro
  const celulaCusto = (it, cu) => (it.produto ? `<input class="num n-custo" inputmode="decimal" value="${fmtNum(custoNovo(it), 4)}" aria-label="Novo custo do produto" title="O custo que vai ficar no produto. Não muda o total da nota.">` : "")
    + `<div class="dica">nota ${cu ? R(cu) : "—"}${it.produto?.preco_compra ? `<br>cadastro ${R(it.produto.preco_compra)}` : ""}</div>`;
  const DICA_CUSTO = "O custo que vai ficar no produto. Vem com o custo do cadastro (ou o da nota, se for maior) e pode ser mudado. Não muda o total da nota.";
  const thMudar = `<th title="Marcado: o produto passa a ter o Preço novo. Desmarcado: o preço de venda fica como está. Aqui marca ou desmarca todos."><label class="check"><input type="checkbox" id="n-todos"> Mudar preço</label></th>`;
  $("#n-itens-cab").innerHTML = n.manual
    ? `<tr><th>#</th><th class="col-nome">Produto da loja</th><th class="num">Qtd.</th><th class="num">Valor unit. nota</th><th class="num" title="${DICA_CUSTO}">Novo custo</th>
        <th class="num">Margem %</th><th class="num">Preço novo</th>${thMudar}<th></th></tr>`
    : `<tr><th>#</th><th class="col-nome">Item na nota</th><th class="col-nome">Produto da loja</th><th class="num">Qtd. loja</th>
        <th class="num" title="${DICA_CUSTO}">Novo custo</th><th class="num">Preço atual</th><th class="num">Margem %</th><th class="num">Preço novo</th>${thMudar}</tr>`;
  // "Mudar preço" de um item; travado se o preço do produto já está em outro pedido pendente
  const celulaMudar = (it) => { const p = it.produto, ped = p && ocupado.get(p.produto_id); return !p ? "" : ped
    ? `<span title="O preço deste produto já está no pedido pendente nº ${ped}">${ico("bloqueio", 16)} nº ${ped}</span>`
    : `<input type="checkbox" class="n-atu" ${it.atualizar ? "checked" : ""} aria-label="Mudar o preço de venda">`; };
  $("#n-todos").onchange = (e) => {
    for (const i of n.itens) if (i.produto && !ocupado.has(i.produto.produto_id)) i.atualizar = e.target.checked;
    [...n.itens].reverse().forEach(igualarPreco);          // por último vale o 1º item de cada produto
    mudou();
  };
  // Enter num campo da grade = próximo campo (como no sistema). Sair do campo redesenha a grade: guarda a posição antes.
  $("#n-itens").onkeydown = (e) => {
    if (e.key !== "Enter" || !e.target.matches("input.num")) return;
    e.preventDefault();
    const campos = () => [...$("#n-itens").querySelectorAll("input")];
    const k = campos().indexOf(e.target);
    e.target.blur();
    const prox = campos()[k + 1] || $("#n-pforma");
    prox.focus(); prox.select?.();
  };
  // ---- itens: nota x produto da loja
  function desenharItens() {
    const sem = semLigar();
    $("#n-resumo-itens").textContent = `${n.itens.length} item(ns)` + (sem ? ` · ${sem} sem produto da loja` : n.itens.length ? " · todos ligados" : "");
    if (n.manual) return desenharItensManual();
    $("#n-itens").innerHTML = n.itens.map((it, k) => {
      const p = it.produto, cu = custoItem(it);
      const nota = `<div><span class="mono">${h(it.codigo_fornecedor)}</span> ${h(it.descricao_nota)}</div>
        <div class="dica">${N(it.quantidade_nota, 3)} ${h(it.unidade || "")} × ${R(it.valor_produtos / (it.quantidade_nota || 1))} = ${R(it.valor_produtos)}
          ${it.ipi ? " · IPI " + R(it.ipi) : ""}${it.icms_st ? " · ST " + R(it.icms_st) : ""}${it.desconto ? " · desc. " + R(it.desconto) : ""}${it.ean ? " · EAN " + h(it.ean) : ""}</div>`;
      const prod = p
        ? `<div><span class="mono">${h(p.codigo)}</span> ${h(p.descricao)}${p.ativo ? "" : ' <span class="selo selo-cinza">inativo</span>'}</div>
           <div class="dica">estoque ${Q(p.estoque_atual)} ${h(p.unidade || "")} · <button type="button" class="link n-trocar">trocar</button></div>`
        : `<div class="ligar"><input type="search" class="n-ligar${it.erro ? " invalido" : ""}" placeholder="ligar: código, barras ou descrição" autocomplete="off" aria-label="Produto da loja do item ${k + 1}"></div>`;
      return `<tr data-n="${k}" class="${p ? "" : "sem-produto"}">
        <td class="num">${k + 1}</td><td>${nota}</td><td>${prod}</td>
        <td class="num"><input class="num qtd n-qtd" inputmode="decimal" value="${fmtNum(it.quantidade, 3)}" title="Quantidade na unidade da loja (ex.: caixa com 12 = 12)"></td>
        <td class="num">${celulaCusto(it, cu)}</td>
        <td class="num">${p ? R(p.preco_venda) : ""}</td>
        <td class="num">${p ? `<input class="num n-margem" inputmode="decimal" value="${it.margem == null ? "" : fmtNum(it.margem, 2)}" aria-label="Margem %">` : ""}</td>
        <td class="num">${p ? `<input class="num n-preco" inputmode="decimal" value="${it.preco_novo == null ? "" : fmtNum(it.preco_novo, 2)}" aria-label="Preço novo">` : ""}</td>
        <td class="centro">${celulaMudar(it)}</td></tr>`;
    }).join("");
    $("#n-itens").querySelectorAll("tr[data-n]").forEach((tr) => {
      const it = n.itens[Number(tr.dataset.n)];
      const q = (x) => tr.querySelector(x);
      const livre = it.produto && !ocupado.has(it.produto.produto_id);   // pode marcar "Mudar preço"
      // mudou a quantidade: o custo muda e o preço novo segue a margem, marcado ou não (igual à loja)
      q(".n-qtd").onchange = (e) => { it.quantidade = lerNumero(e.target.value) || 0; if (it.produto) it.preco_novo = r2n(custoNovo(it) * (1 + (it.margem || 0) / 100)); if (it.atualizar) igualarPreco(it); mudou(); };
      if (!it.produto) { ligarBusca(q(".n-ligar"), (p) => ligarItem(it, p)); return; }
      q(".n-margem").onchange = (e) => { it.margem = lerNumero(e.target.value) ?? 0; it.preco_novo = r2n(custoNovo(it) * (1 + it.margem / 100)); it.atualizar = livre; igualarPreco(it); mudou(); };
      q(".n-preco").onchange = (e) => { it.preco_novo = lerNumero(e.target.value); const cu = custoNovo(it); it.margem = cu > 0 && it.preco_novo ? r2n((it.preco_novo / cu - 1) * 100) : null; it.atualizar = livre; igualarPreco(it); mudou(); };
      if (q(".n-atu")) q(".n-atu").onchange = (e) => { it.atualizar = e.target.checked; igualarPreco(it); mudou(); };
      q(".n-custo").onchange = (e) => { digitarCusto(it, lerNumero(e.target.value) || 0); mudou(); };
      q(".n-trocar").onclick = () => { it.produto = null; it.pela_escolha = false; it.custo_manual = false; sugerirItem(it); mudou(); $(`#n-itens tr[data-n="${tr.dataset.n}"] .n-ligar`)?.focus(); };
    });
  }
  function mudou() { ratear(n); guardarNota(); desenharItens(); desenharTotais(); }

  // ---- nota digitada: itens = produtos da loja com quantidade e valor unitário da nota
  function desenharItensManual() {
    $("#n-itens").innerHTML = n.itens.map((it, k) => {
      const p = it.produto, cu = custoItem(it);
      return `<tr data-n="${k}"><td class="num">${k + 1}</td>
        <td><div><span class="mono">${h(p.codigo)}</span> ${h(p.descricao)}${p.ativo ? "" : ' <span class="selo selo-cinza">inativo</span>'}</div>
          <div class="dica">estoque ${Q(p.estoque_atual)} ${h(p.unidade || "")}</div></td>
        <td class="num"><input class="num qtd n-qtd" inputmode="decimal" value="${fmtNum(it.quantidade, 3)}" aria-label="Quantidade"></td>
        <td class="num"><input class="num n-vu" inputmode="decimal" value="${fmtNum(it.valor_unitario || 0, 2)}" aria-label="Valor unitário na nota"><div class="dica">= ${R(it.valor_produtos)}</div></td>
        <td class="num">${celulaCusto(it, cu)}</td>
        <td class="num"><input class="num n-margem" inputmode="decimal" value="${it.margem == null ? "" : fmtNum(it.margem, 2)}" aria-label="Margem %"></td>
        <td class="num"><input class="num n-preco" inputmode="decimal" value="${it.preco_novo == null ? "" : fmtNum(it.preco_novo, 2)}" aria-label="Preço novo"><div class="dica">atual ${R(p.preco_venda)}</div></td>
        <td class="centro">${celulaMudar(it)}</td>
        <td><button type="button" class="btn btn-pequeno n-tirar" title="Tirar o item">✕</button></td></tr>`;
    }).join("") || `<tr><td colspan="9" class="vazio">Nenhum produto ainda: use "Adicionar produto", acima.</td></tr>`;
    $("#n-itens").querySelectorAll("tr[data-n]").forEach((tr) => {
      const it = n.itens[Number(tr.dataset.n)], q = (x) => tr.querySelector(x);
      const livre = !ocupado.has(it.produto.produto_id);
      const reprecificar = () => { ratear(n); if (!it.atualizar) sugerirItem(it); else it.margem = custoNovo(it) > 0 ? r2n((it.preco_novo / custoNovo(it) - 1) * 100) : null; };
      q(".n-qtd").onchange = (e) => { it.quantidade = lerNumero(e.target.value) || 0; reprecificar(); mudou(); };
      q(".n-custo").onchange = (e) => { digitarCusto(it, lerNumero(e.target.value) || 0); mudou(); };
      q(".n-vu").onchange = (e) => { it.valor_unitario = r4(lerNumero(e.target.value) || 0); reprecificar(); mudou(); };
      q(".n-margem").onchange = (e) => { it.margem = lerNumero(e.target.value) ?? 0; it.preco_novo = r2n(custoNovo(it) * (1 + it.margem / 100)); it.atualizar = livre; mudou(); };
      q(".n-preco").onchange = (e) => { it.preco_novo = lerNumero(e.target.value); const cu = custoNovo(it); it.margem = cu > 0 && it.preco_novo ? r2n((it.preco_novo / cu - 1) * 100) : null; it.atualizar = livre; mudou(); };
      if (q(".n-atu")) q(".n-atu").onchange = (e) => { it.atualizar = e.target.checked; guardarNota(); };
      q(".n-tirar").onclick = () => { n.itens.splice(Number(tr.dataset.n), 1); mudou(); };
    });
  }

  // ---- nota digitada: adicionar produto (o mesmo produto de novo soma na quantidade)
  function adicionarProduto(p) {
    const ja = n.itens.find((i) => i.produto.produto_id === p.produto_id);
    if (ja) { ja.quantidade = r4(ja.quantidade + 1); ratear(n); if (!ja.atualizar) sugerirItem(ja); }
    else {
      const it = { numero: n.itens.length + 1, codigo_fornecedor: null, ean: p.codigo_barras || null, descricao_nota: p.descricao, ncm: null, cfop: null,
                   unidade: p.unidade || null, quantidade_nota: 1, quantidade: 1, valor_unitario: r4(p.preco_compra || 0), valor_produtos: 0,
                   desconto: 0, frete: 0, outras: 0, ipi: 0, icms_st: 0, cst: null, aliquota_icms: null, produto: p, atualizar: false };
      n.itens.push(it); ratear(n); sugerirItem(it);
    }
    mudou();
    const k = n.itens.findIndex((i) => i.produto.produto_id === p.produto_id);
    const campo = $(`#n-itens tr[data-n="${k}"] .n-qtd`); campo?.focus(); campo?.select();
  }

  // ---- nota por XML: fornecedor da nota x cadastro (igual ao bloco "fornecedor da nota" do entrada.js da loja)
  const selForn = $("#n-forn-sel");
  const fornDaNota = () => forns.find((f) => f.fornecedor_id === n.fornecedor_id) || null;
  let fornLendo = 0;         // procurando os produtos pelos códigos do fornecedor escolhido
  const diferencas = () => (fornDaNota() && n.emitente ? compararFornecedor(fornDaNota(), n.emitente) : []);
  const marcada = (d) => (n.campos_fornecedor ? n.campos_fornecedor.includes(d.campo) : d.marcar);
  function desenharFornecedor() {
    if (n.manual) return;
    selForn.value = n.fornecedor_id ? String(n.fornecedor_id) : n.novo_fornecedor ? "novo" : "";
    const q = $("#n-fornecedor");
    if (!q) return;
    const quem = `<b>${h(n.emitente.nome)}</b> (CNPJ ${h(cnpjBr(n.fornecedor_cnpj) || "não informado")})`, f = fornDaNota();
    if (!n.fornecedor_id && !n.novo_fornecedor) {
      const lista = fornecedoresParecidos(n.emitente, forns).map((p) => `<button type="button" class="btn" data-forn="${p.fornecedor_id}">${h(p.nome)}${p.nome_fantasia ? ` (${h(p.nome_fantasia)})` : ""}${p.ultima_compra ? ` · última compra ${D(p.ultima_compra)}` : ""}</button>`).join("");
      q.innerHTML = `<div class="aviso aviso-alerta"><span>O CNPJ desta nota não está no cadastro: ${quem}.
          Se a loja já tem este fornecedor com outro nome, escolha-o, para não cadastrar duas vezes.</span></div>
        <p class="dica">${lista ? "Parecidos no cadastro:" : "Não achei nenhum parecido. Procure na lista Fornecedor, acima, ou cadastre."}</p>
        <div class="caixa-acoes">${lista}<button type="button" class="btn" data-forn="novo">É novo: cadastrar</button></div>
        ${lista ? '<p class="dica">Se for outro, procure na lista Fornecedor, acima.</p>' : ""}`;
    } else if (n.novo_fornecedor) {
      q.innerHTML = `<div class="aviso aviso-alerta"><span>Fornecedor novo: ${quem} será cadastrado pela loja ao lançar.</span></div>
        <div class="caixa-acoes"><button type="button" class="btn" data-forn="">Já existe: escolher no cadastro</button></div>`;
    } else {
      const ds = diferencas();
      if (!f || !ds.length) { q.innerHTML = `<p class="dica">${f ? "O cadastro do fornecedor está igual à nota." : ""}</p>`; return; }
      const outroCnpj = ds.some((d) => d.campo === "cnpj" && d.cadastro);
      q.innerHTML = (outroCnpj ? `<div class="aviso aviso-alerta"><span>${h(f.nome)} já tem outro CNPJ no cadastro (${h(cnpjBr(f.cnpj))}). Confira se é o mesmo fornecedor ou uma filial.</span></div>` : "")
        + `<details ${ds.some(marcada) ? "open" : ""}><summary><b>Atualizar o cadastro de ${h(f.nome)}</b> com os dados da nota (<span id="n-forn-qtd"></span>)</summary>
        <div class="tabela-rolagem"><table class="tabela tabela-compacta"><thead><tr><th>Atualizar</th><th>Dado</th><th>No cadastro</th><th class="col-nome">Na nota</th></tr></thead><tbody>`
        + ds.map((d) => `<tr><td><input type="checkbox" data-forn-campo="${d.campo}" ${marcada(d) ? "checked" : ""} aria-label="Atualizar ${h(d.rotulo)}"></td><td>${h(d.rotulo)}</td>
            <td>${d.cadastro ? h(d.cadastro) : '<span class="dica">vazio</span>'}</td><td>${h(d.nota)}${d.campo === "nome" && !f.nome_fantasia
              ? `<div class="dica">Se marcar, "${h(f.nome)}" passa a ser o nome fantasia.</div>` : ""}</td></tr>`).join("")
        + `</tbody></table></div><p class="dica">O que estiver marcado é gravado pela loja junto com a nota.</p></details>`;
      const contar = () => { const x = diferencas().filter(marcada).length; $("#n-forn-qtd").textContent = x ? `${x} marcado(s)` : "nada marcado"; };
      q.querySelectorAll("[data-forn-campo]").forEach((x) => (x.onchange = () => {
        n.campos_fornecedor = [...q.querySelectorAll("[data-forn-campo]:checked")].map((y) => y.dataset.fornCampo);
        guardarNota(); contar();
      }));
      contar();
    }
    q.querySelectorAll("[data-forn]").forEach((b) => (b.onclick = () => { usarFornecedor(b.dataset.forn); if (!b.dataset.forn) selForn.focus(); }));
  }
  if (selForn) selForn.onchange = () => usarFornecedor(selForn.value);
  // v = código do fornecedor, "novo" ou "" (voltar a escolher)
  async function usarFornecedor(v) {
    const f = forns.find((x) => String(x.fornecedor_id) === v);
    n.fornecedor_id = f?.fornecedor_id ?? null;
    n.novo_fornecedor = v === "novo" ? n.emitente : null;
    n.fornecedor_nome = f ? f.nome_fantasia || f.nome : n.emitente?.nome || "";
    n.campos_fornecedor = null;
    erro("");
    // itens ligados pelos códigos do fornecedor anterior: desfaz e procura pelos códigos do escolhido
    for (const it of n.itens) if (it.pela_escolha) { it.produto = null; it.pela_escolha = false; it.atualizar = false; sugerirItem(it); }
    desenharFornecedor(); mudou();
    const vez = n.fornecedor_id;
    fornLendo++;
    try {
      const prods = await produtosDosItens(n.itens, n.fornecedor_id);
      if (vez !== n.fornecedor_id || !c.isConnected) return;             // escolheu outro (ou saiu da tela) enquanto lia
      n.itens.forEach((it, k) => { if (!it.produto && prods[k]) { it.produto = prods[k]; it.pela_escolha = true; it.erro = false; sugerirItem(it); } });
      mudou();
    } catch (e) { erro("Não consegui procurar os produtos deste fornecedor: " + (e.message || e)); }
    finally { fornLendo--; }
  }

  // ---- nota digitada: fornecedor (só os já cadastrados; fornecedor novo: cadastrar no sistema da loja ou usar o XML)
  async function buscarFornecedor(t) {
    if (t.length < 2) return;
    const dg = digitos(t);
    let q = sb.from("fornecedor").select("fornecedor_id,nome,nome_fantasia,cnpj,ativo");
    if (dg.length >= 8) q = q.ilike("cnpj", `%${dg}%`);
    else for (const w of t.replace(/[,().%*]/g, " ").split(/\s+/).filter(Boolean)) q = q.or(`nome.ilike.%${w}%,nome_fantasia.ilike.%${w}%`);
    const achou = await uma(q.order("ativo", { ascending: false }).order("nome").limit(30));
    const escolher = (f) => { n.fornecedor_id = f.fornecedor_id; n.fornecedor_nome = f.nome_fantasia || f.nome; n.fornecedor_cnpj = digitos(f.cnpj || "");
                              guardarNota(); $("#n-forn").value = n.fornecedor_nome; $("#n-num").focus(); };
    if (achou.length === 1) return escolher(achou[0]);
    abrir("Escolher o fornecedor", achou.length
      ? tabela([{ t: "Código" }, { t: "Fornecedor", q: 1 }, { t: "CNPJ" }],
          achou.map((f) => ({ cls: "clicavel", attr: `data-esc="${f.fornecedor_id}"`, cel: [f.fornecedor_id,
            h(f.nome_fantasia || f.nome) + (f.nome_fantasia && f.nome_fantasia !== f.nome ? `<div class="dica">${h(f.nome)}</div>` : "") + (f.ativo ? "" : ' <span class="selo selo-cinza">inativo</span>'),
            `<span class="mono">${h(f.cnpj || "")}</span>`] })), null, `${achou.length} encontrado(s) <span class="dica">clique para escolher</span>`)
      : `<p>Nenhum fornecedor para "${h(t)}". Fornecedor novo: cadastre no sistema da loja (ou, se tiver o XML, use a entrada pelo XML, que cadastra sozinha).</p>`);
    $("#janela-corpo").querySelectorAll("[data-esc]").forEach((tr) => (tr.onclick = () => { $("#janela").close(); escolher(achou.find((f) => f.fornecedor_id === Number(tr.dataset.esc))); }));
  }

  // ---- ligar um item da nota ao produto escolhido
  function ligarItem(it, p) {
    const k = n.itens.indexOf(it);
    it.produto = p; it.pela_escolha = false; it.erro = false; it.custo_manual = false; sugerirItem(it);
    msg("");
    ligarCores(it, p);
    // outra cor deste produto já estava com o preço novo marcado: vale para esta também
    const marcado = n.itens.find((o) => o.atualizar && o.produto?.produto_id === p.produto_id);
    if (marcado) igualarPreco(marcado);
    mudou();
    const campo = $(`#n-itens tr[data-n="${k}"] .n-qtd`); campo?.focus(); campo?.select();
  }
  // outras cores na nota: pergunta se liga ao mesmo produto (a quantidade segue a mesma conversão do item ligado)
  function ligarCores(it, p) {
    const outros = parecidos(it);
    if (!outros.length) return;
    if (!confirm(`Estes itens parecem ser o mesmo produto em outra cor:\n\n${outros.map((o) => `${n.itens.indexOf(o) + 1}. ${o.descricao_nota}`).join("\n")}\n\nLigar também a ${p.codigo} ${p.descricao}?`)) return;
    for (const o of outros) { o.produto = p; o.erro = false; o.custo_manual = false; o.quantidade = r4(o.quantidade_nota * (it.quantidade_nota ? it.quantidade / it.quantidade_nota : 1)); sugerirItem(o); }
    msg(`${outros.length + 1} itens ligados a ${p.codigo}. Os códigos de barras de cada cor serão gravados nele quando a loja lançar.`, "ok");
  }
  // Busca de produto num campo (igual à loja): a lista abre enquanto digita; setas marcam, Enter escolhe, Esc fecha.
  // Enter antes da lista aparecer (leitor de código de barras) ou com um resultado só: escolhe direto.
  async function procurarProdutos(t) {
    const cod = t.replace(/\s/g, ""), q = () => sb.from("produto").select(SEL_PROD);
    const fim = (x) => uma(x.order("ativo", { ascending: false }).order("descricao").limit(20));
    if (/^\d{1,3}-\d{1,4}$/.test(cod)) { const [g, s] = cod.split("-"); return { exato: true, lista: await fim(q().eq("grupo_id", Number(g)).eq("sequencia", Number(s))) }; }
    if (/^\d{8,14}$/.test(cod)) return { exato: true, lista: await fim(q().or(await filtroBarras(cod))) };
    let x = q();
    for (const w of t.replace(/[,()"\\]/g, " ").split(/\s+/).filter(Boolean)) x = x.or(`descricao.ilike.%${w}%,referencia.eq.${w}`);
    return { exato: false, lista: await fim(x) };
  }
  function ligarBusca(campo, escolher) {
    let timer = 0, vez = 0, aberta = null;                    // aberta = { t, lista, div, sel }
    const fechar = () => { aberta?.div.remove(); aberta = null; };
    const pegar = (p) => { vez++; clearTimeout(timer); fechar(); escolher(p); };
    const marcar = (k) => {
      const bs = aberta.div.querySelectorAll("button");
      if (!bs.length) return;
      aberta.sel = Math.max(0, Math.min(bs.length - 1, k));
      bs.forEach((b, i) => b.classList.toggle("sel", i === aberta.sel));
      bs[aberta.sel].scrollIntoView({ block: "nearest" });
    };
    async function buscar(auto) {
      const t = campo.value.trim(), minha = ++vez;
      if (t.length < 2) { fechar(); return; }
      let r;
      try { r = await procurarProdutos(t); } catch (e) { erro("Não consegui buscar o produto: " + (e.message || e)); return; }
      if (minha !== vez || !campo.isConnected) return;       // digitou mais ou saiu da tela: resposta atrasada
      fechar();
      if (auto && r.lista.length && (r.lista.length === 1 || r.exato)) { pegar(r.lista[0]); return; }
      const div = document.createElement("div");
      div.className = "lista-busca";
      div.innerHTML = r.lista.length
        ? r.lista.map((p, k) => `<button type="button" data-k="${k}"><span class="mono">${h(p.codigo)}</span> ${h(p.descricao)}${p.ativo ? "" : " (inativo)"}
            <span class="dica">${R(p.preco_venda)} · est. ${Q(p.estoque_atual)}${p.codigo_barras ? " · " + h(p.codigo_barras) : ""}</span></button>`).join("")
        : '<div class="dica" style="padding:8px">Nenhum produto. Se for produto novo, cadastre em Produtos › Novo produto; depois que a loja criar o código, ligue aqui.</div>';
      campo.insertAdjacentElement("afterend", div);
      aberta = { t, lista: r.lista, div, sel: 0 };
      marcar(0);
      div.onmousedown = (e) => { const b = e.target.closest("button"); if (b) { e.preventDefault(); pegar(r.lista[+b.dataset.k]); } };
    }
    campo.oninput = () => { clearTimeout(timer); vez++; timer = setTimeout(() => buscar(false), 300); };
    campo.onblur = () => { clearTimeout(timer); vez++; fechar(); };
    campo.onkeydown = (e) => {
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && aberta?.lista.length) { e.preventDefault(); marcar(aberta.sel + (e.key === "ArrowDown" ? 1 : -1)); }
      if (e.key === "Escape") fechar();
      if (e.key !== "Enter") return;
      e.preventDefault(); clearTimeout(timer);
      if (aberta?.lista.length && aberta.t === campo.value.trim()) pegar(aberta.lista[aberta.sel]); else buscar(true);
    };
  }

  // ---- totais e parcelas
  function desenharTotais() {
    const s = (k) => n.itens.reduce((t, it) => t + (Number(it[k]) || 0), 0);
    const linhas = [["Produtos", s("valor_produtos")], ["(-) Desconto", s("desconto")], ["(+) Frete", s("frete")],
                    ["(+) Outras despesas", s("outras")], ["(+) IPI", s("ipi")], ["(+) ICMS-ST", s("icms_st")]].filter(([, v], k) => k === 0 || Math.abs(v) > 0.001);
    const t = totalNota();
    if (n.manual) {
      // nota digitada: os valores do rodapé da nota impressa (rateados entre os itens)
      $("#n-totais").innerHTML = `<tr><td>Produtos</td><td class="num">${R(s("valor_produtos"))}</td></tr>`
        + DESPESAS.map(([k, a]) => `<tr><td>${a}</td><td class="num"><input class="num n-desp" data-k="${k}" inputmode="decimal" style="width:100px" value="${fmtNum(n.despesas[k] || 0, 2)}"></td></tr>`).join("")
        + `<tr class="total"><td><strong>Total da nota</strong></td><td class="num"><strong>${R(t)}</strong></td></tr>`
        + `<tr><td colspan="2" class="dica">Confira com o "valor total da nota" impresso.</td></tr>`;
      $("#n-totais").querySelectorAll(".n-desp").forEach((x) => (x.onchange = (e) => {
        n.despesas[x.dataset.k] = r2n(Math.max(0, lerNumero(e.target.value) || 0));
        ratear(n); for (const it of n.itens) if (!it.atualizar) sugerirItem(it);
        mudou();
      }));
      desenharParcelas();
      return;
    }
    $("#n-totais").innerHTML = linhas.map(([a, v]) => `<tr><td>${a}</td><td class="num">${R(v)}</td></tr>`).join("")
      + `<tr class="total"><td><strong>Total da nota</strong></td><td class="num"><strong>${R(t)}</strong></td></tr>`
      + (n.total_nota && Math.abs(n.total_nota - t) > 0.009 ? `<tr><td colspan="2" class="dica negativo">O XML diz ${R(n.total_nota)}: confira (pode haver imposto que não entra no custo).</td></tr>` : "");
    desenharParcelas();
  }
  function desenharParcelas() {
    const t = totalNota(), soma = somaParcelas(), falta = r2n(t - soma);
    $("#n-parcelas").innerHTML = n.parcelas.map((p, k) => `<tr data-p="${k}"><td class="num">${k + 1}</td><td>${h(p.forma)}</td>
        <td><input type="date" class="n-pvenc" value="${h(p.vencimento || "")}" aria-label="Vencimento"></td>
        <td class="num"><input class="num n-pval" inputmode="decimal" value="${fmtNum(p.valor, 2)}" aria-label="Valor"></td>
        <td><input class="n-pdoc" maxlength="30" placeholder="automático" value="${h(p.documento || "")}" aria-label="Documento"></td>
        <td><button type="button" class="btn btn-pequeno n-ptirar" title="Tirar">✕</button></td></tr>`).join("")
      || '<tr><td colspan="6" class="vazio">Nenhum pagamento lançado: escolha a forma e clique em Lançar.</td></tr>';
    $("#n-ptotal").textContent = R(t);
    $("#n-plancado").textContent = R(soma);
    $("#n-pfalta-rotulo").textContent = falta < 0 ? "Passou" : "Falta";
    $("#n-pfalta").textContent = R(Math.abs(falta));
    $("#n-pfalta").className = Math.abs(falta) > 0.009 ? "negativo" : "positivo";
    if (document.activeElement !== $("#n-pvalor")) $("#n-pvalor").value = falta > 0.009 ? fmtNum(falta, 2) : "";
    $("#n-parcelas").querySelectorAll("tr[data-p]").forEach((tr) => {
      const p = n.parcelas[Number(tr.dataset.p)];
      tr.querySelector(".n-pvenc").onchange = (e) => { p.vencimento = e.target.value; n.parcelas.sort((a, b) => (a.vencimento || "").localeCompare(b.vencimento || "")); guardarNota(); desenharParcelas(); };
      tr.querySelector(".n-pval").onchange = (e) => { p.valor = r2n(lerNumero(e.target.value) || 0); guardarNota(); desenharParcelas(); };
      tr.querySelector(".n-pdoc").onchange = (e) => { p.documento = e.target.value.trim(); guardarNota(); };
      tr.querySelector(".n-ptirar").onclick = () => { n.parcelas.splice(Number(tr.dataset.p), 1); guardarNota(); desenharParcelas(); };
    });
  }
  // Forma + valor + prazos (30/60/90 = 3 parcelas a partir da emissão; 0 = à vista). O último leva os centavos.
  function lancarPagamento() {
    erro("");
    const forma = $("#n-pforma").value, valor = r2n(lerNumero($("#n-pvalor").value) || 0);
    if (!(valor > 0)) { erro("Informe o valor do pagamento."); $("#n-pvalor").focus(); return; }
    let dias = $("#n-pprazo").value.split(/[^\d]+/).filter((x) => x !== "").map(Number);
    if (!dias.length) dias = [0];
    if (dias.length > 48) { erro("No máximo 48 parcelas."); return; }
    const parte = r2n(valor / dias.length), base = n.emissao || $("#n-entrada").value || hoje();
    dias.forEach((d, k) => n.parcelas.push({ forma, vencimento: somaDias(base, d), documento: "",
      valor: k === dias.length - 1 ? r2n(valor - parte * (dias.length - 1)) : parte }));
    n.parcelas.sort((a, b) => (a.vencimento || "").localeCompare(b.vencimento || ""));
    guardarNota(); desenharParcelas();
    if (r2n(totalNota() - somaParcelas()) > 0.009) $("#n-pforma").focus(); else $("#n-enviar").focus();
  }
  $("#n-pforma").onchange = () => ($("#n-pprazo").value = PRAZO_PADRAO[$("#n-pforma").value] ?? "0");
  $("#n-pprazo").value = PRAZO_PADRAO[$("#n-pforma").value] ?? "0";
  $("#n-plancar").onclick = lancarPagamento;
  // Enter: Forma → Valor → Prazos → lança
  ["n-pforma", "n-pvalor", "n-pprazo"].forEach((id, k, ordem) => ($("#" + id).onkeydown = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (k === ordem.length - 1) lancarPagamento(); else { const p = $("#" + ordem[k + 1]); p.focus(); p.select?.(); }
  }));
  $("#n-gerar").onchange = (e) => { n.gerar_contas = e.target.checked; guardarNota(); desenharParcelas(); };
  $("#n-cat").onchange = (e) => { n.categoria_pagar_id = Number(e.target.value); guardarNota(); };
  $("#n-entrada").onchange = (e) => { n.entrada = e.target.value; guardarNota(); };
  if (n.manual) {
    $("#n-forn").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); buscarFornecedor(e.target.value.trim()); } };
    $("#n-forn").onchange = (e) => { if (e.target.value.trim() !== (n.fornecedor_nome || "")) { n.fornecedor_id = null; n.fornecedor_nome = ""; n.fornecedor_cnpj = ""; guardarNota(); } };
    $("#n-num").onchange = (e) => { n.numero_nota = e.target.value.trim(); guardarNota(); };
    $("#n-serie").onchange = (e) => { n.serie = e.target.value.trim(); guardarNota(); };
    $("#n-emissao").onchange = (e) => { n.emissao = e.target.value || null; guardarNota(); };
    ligarBusca($("#n-add"), (p) => { $("#n-add").value = ""; adicionarProduto(p); });
  }
  $("#n-obs").oninput = (e) => { n.observacao = e.target.value; guardarNota(); };

  $("#n-descartar").onclick = () => {
    if (n.pedido) { NOTA = null; mostrarAba("compras"); return; }
    if (!confirm("Descartar esta nota? (nada foi enviado para a loja)")) return;
    NOTA = null; descartarRascunho(); mostrarAba("compras");
  };
  if (n.pedido) $("#n-cancelar-pedido").onclick = () => { const id = n.pedido.id; NOTA = null; cancelarPedido(id, true); };

  // ---- conferência NOTA x SISTEMA (nota por XML): um quadro por produto da loja, com os itens (cores) ligados a ele
  const conf = $("#n-conf"), cq = (s) => conf.querySelector(s);
  let sis = [];                                  // resposta de conferirNota, na ordem dos itens
  let leitura = 0;                               // nº da última leitura de código: resposta atrasada de uma anterior é ignorada
  async function abrirConferencia() {
    sis = await conferirNota(n);
    for (const i of n.itens) i.conferido = false;             // mudou algo na tela? confere de novo
    cq("[data-conf-msg]").textContent = "";
    desenharConferencia();
    conf.showModal();
  }
  function desenharConferencia() {
    const texto = { JA: "já é deste produto", NOVO: "será gravado neste produto", OUTRO: "é de outro produto", INVALIDO: "dígito errado" };
    const ids = [...new Set(n.itens.map((i) => i.produto.produto_id))];
    cq("[data-conf-itens]").innerHTML = ids.map((id) => {
      const ks = n.itens.map((_, k) => k).filter((k) => n.itens[k].produto.produto_id === id);
      const s = sis[ks[0]], it0 = n.itens[ks[0]], est = Number(s.p.estoque_atual) || 0;
      const entra = ks.reduce((t, k) => t + n.itens[k].quantidade, 0);
      const novos = new Set(ks.filter((k) => sis[k].situacao === "NOVO").map((k) => n.itens[k].ean)).size;
      return `<tr class="conf-produto"><td colspan="8"><strong><span class="mono">${h(s.p.codigo)}</span> ${h(s.p.descricao)}</strong>
          <span>${ks.length > 1 ? ks.length + " itens da nota neste produto · " : ""}estoque ${Q(est)} → <b>${Q(est + entra)}</b>
          · venda ${R(s.p.preco_venda)}${it0.atualizar ? ` → <b>${R(it0.preco_novo)}</b>` : " (não muda)"}
          · códigos de barras ${s.barras}${novos ? ` → <b>${s.barras + novos}</b>` : ""}</span></td></tr>`
        + ks.map((k) => {
          const it = n.itens[k], av = avisosDe(it, sis[k]);
          const ean = it.ean && !it.ean_digitado ? `<span class="mono">${h(it.ean)}</span>`
            : `<input class="mono" data-conf-ean="${k}" value="${h(it.ean || "")}" maxlength="14" inputmode="numeric" autocomplete="off" placeholder="passe o leitor" aria-label="Código de barras do item ${k + 1}">`;
          return `<tr class="${av.length ? "conf-aviso" : ""}${it.conferido ? " conf-ok" : ""}">
            <td class="centro"><input type="checkbox" data-conf-item="${k}" ${it.conferido ? "checked" : ""} aria-label="Item ${k + 1} conferido"></td>
            <td class="num">${k + 1}</td>
            <td>${h(it.descricao_nota)}<div class="dica mono">${h(it.codigo_fornecedor)}</div></td>
            <td>${ean}<div class="dica">${texto[sis[k].situacao] || "a nota não traz"}</div></td>
            <td class="num">${Q(it.quantidade_nota)} ${h(it.unidade || "")}</td><td class="num">${Q(it.quantidade)}</td><td class="num">${R(custoNovo(it))}${Math.abs(custoNovo(it) - custoItem(it)) >= 0.005 ? `<div class="dica">nota ${R(custoItem(it))}</div>` : ""}</td>
            <td>${av.length ? av.map((x) => `<div class="conf-texto">${h(x)}</div>`).join("") : '<span class="dica">nada a apontar</span>'}</td></tr>`;
        }).join("");
    }).join("");
    const t = totalNota(), bate = !n.total_nota || Math.abs(n.total_nota - t) <= 0.009;
    cq("[data-conf-resumo]").innerHTML = `<span>${n.itens.length} itens na nota, ${ids.length} produtos na loja</span>
      <span>Total da nota ${R(n.total_nota || t)} · calculado ${R(t)} <b class="${bate ? "positivo" : "negativo"}">${bate ? "confere" : "não confere"}</b></span>`;
    contarConferidos();
  }
  function contarConferidos() {
    const falta = n.itens.filter((i) => !i.conferido).length;
    cq("[data-conf-falta]").textContent = falta ? `Falta conferir ${falta} de ${n.itens.length}` : "Tudo conferido";
    cq("[data-conf-ok]").disabled = falta > 0;
  }
  conf.onchange = async (ev) => {
    const t = ev.target;
    if (t.dataset.confItem !== undefined) {
      n.itens[+t.dataset.confItem].conferido = t.checked;
      t.closest("tr").classList.toggle("conf-ok", t.checked);
      contarConferidos();
    }
    if (t.dataset.confEan !== undefined) {       // código lido na mercadoria: de quem é?
      const k = +t.dataset.confEan, it = n.itens[k];
      it.ean = digitos(t.value) || null; it.ean_digitado = true; it.conferido = false;
      guardarNota();
      cq("[data-conf-ok]").disabled = true;
      const vez = ++leitura;
      cq("[data-conf-msg]").textContent = "Conferindo o código…";
      try {
        const r = await conferirNota(n);
        if (vez !== leitura) return;             // outro código foi lido enquanto isso: vale a resposta dele
        sis = r; cq("[data-conf-msg]").textContent = "";
      } catch (e) { cq("[data-conf-msg]").textContent = "Não consegui conferir o código: " + (e.message || e); return; }
      desenharConferencia();
      const campos = [...conf.querySelectorAll("[data-conf-ean]")];      // o leitor segue para o próximo item sem código
      (campos.find((x) => +x.dataset.confEan > k && !x.value) || campos.find((x) => !x.value) || cq("[data-conf-todos]")).focus();
    }
  };
  conf.onkeydown = (ev) => {
    if (ev.key === "Enter" && ev.target.dataset.confEan !== undefined) { ev.preventDefault(); ev.target.blur(); }
    if (ev.key === "F10") { ev.preventDefault(); if (!cq("[data-conf-ok]").disabled) cq("[data-conf-ok]").click(); }
  };
  conf.onclick = (ev) => {
    if (ev.target.closest("[data-conf-fechar]")) conf.close();
    if (ev.target.closest("[data-conf-todos]")) { n.itens.forEach((it, k) => { if (!avisosDe(it, sis[k]).length) it.conferido = true; }); desenharConferencia(); }
    if (ev.target.closest("[data-conf-ok]")) { conf.close(); enviarNota(); }
  };

  // ---- enviar (mesmas conferências do "Lançar" do sistema; a loja confere tudo de novo)
  // Nota por XML: 1º o preenchimento, 2º a conferência nota x sistema, e o botão de lá chama enviarNota().
  const b = $("#n-enviar");
  b.onclick = async () => {
    erro("");
    ratear(n);
    if (n.manual) try {
      if (!n.fornecedor_id) { erro("Escolha o fornecedor (digite o nome ou o CNPJ e Enter)."); $("#n-forn").focus(); return; }
      if (!n.numero_nota) { erro("Informe o número da nota."); $("#n-num").focus(); return; }
      if (!n.itens.length) { erro("Adicione os produtos da nota."); $("#n-add").focus(); return; }
      if (n.itens.some((i) => !(i.valor_unitario > 0))) { erro("Há item sem o valor unitário da nota."); return; }
      // a mesma nota já lançada (últimos 2 meses na nuvem) ou já num pedido pendente? (a loja confere tudo de novo)
      const serie = n.serie || "";
      const ja = (await uma(sb.from("compra").select("compra_id,serie").eq("fornecedor_id", n.fornecedor_id).eq("numero_nota", n.numero_nota).eq("situacao", "LANCADA")))
        .filter((x) => (x.serie || "").trim() === serie);
      if (ja.length) { erro(`A nota ${n.numero_nota} deste fornecedor já foi lançada na loja (compra ${ja[0].compra_id}).`); return; }
      const pend = (await uma(sb.from("alteracao").select("id,dados").eq("tipo", "COMPRA").eq("situacao", "PENDENTE")))
        .filter((x) => x.id !== n.pedido?.id && x.dados?.fornecedor_id === n.fornecedor_id && x.dados?.numero_nota === n.numero_nota && (x.dados?.serie || "") === serie);
      if (pend.length) { erro(`Esta nota já está no pedido pendente nº ${pend[0].id}: corrija aquele pedido em "Alterações para a loja".`); return; }
    } catch (e) { erro(msgErro(e)); return; }
    if (!n.fornecedor_id && !n.novo_fornecedor) { erro("Escolha o fornecedor: um que já existe ou cadastrar novo (quadro no alto da tela)."); selForn?.focus(); return; }
    if (fornLendo) { erro("Aguarde: procurando os produtos deste fornecedor."); return; }
    const sem = semLigar();
    if (sem) { for (const i of n.itens) i.erro = !i.produto; desenharItens(); erro(`Ligue os ${sem} item(ns) sem produto da loja.`); return; }
    if (n.itens.some((i) => !(i.quantidade > 0))) { erro("Há item com quantidade zero."); return; }
    if (n.itens.some((i) => i.atualizar && !(i.preco_novo > 0))) { erro("Informe o preço novo nos itens marcados para mudar o preço."); return; }
    if (!n.entrada) { erro("Informe a data de entrada."); return; }
    const total = totalNota();
    if (!(total > 0)) { erro("O total da nota ficou zero."); return; }
    if (n.gerar_contas) {
      if (!n.parcelas.length) { erro('Lance a forma de pagamento (ou desmarque "Gerar contas a pagar").'); $("#n-pforma").focus(); return; }
      if (n.parcelas.some((p) => !p.vencimento || !(p.valor > 0))) { erro("Há parcela sem vencimento ou com valor zero."); return; }
      if (Math.abs(somaParcelas() - total) > 0.009) { erro(`Os pagamentos lançados (${R(somaParcelas())}) não fecham com o total da nota (${R(total)}).`); return; }
      if (!n.categoria_pagar_id) { erro("Escolha a categoria das contas a pagar."); return; }
    }
    if (n.manual) { enviarNota(); return; }
    b.disabled = true; msg("Conferindo…");
    try { await abrirConferencia(); msg(""); } catch (e) { erro("Não consegui conferir: " + (e.message || e)); }
    b.disabled = false;
  };
  async function enviarNota() {
    const f = fornDaNota(), mudam = n.manual ? [] : diferencas().filter(marcada);      // o que muda no cadastro do fornecedor
    const total = totalNota();
    const cont = {};
    n.parcelas.forEach((p) => (cont[p.forma] = (cont[p.forma] || 0) + 1));
    const formas = Object.entries(cont).map(([f, q]) => (q > 1 ? `${f} ${q}x` : f)).join(" + ").slice(0, 40) || null;
    const dados = {
      fornecedor_id: n.fornecedor_id, fornecedor_nome: n.fornecedor_nome, fornecedor_cnpj: n.fornecedor_cnpj,
      novo_fornecedor: n.fornecedor_id ? null : n.novo_fornecedor,
      fornecedor_nota: !n.manual && n.fornecedor_id ? n.emitente ?? null : null, atualizar_fornecedor: mudam.length > 0,
      // campos marcados e o que a web viu em cada um: se na loja já mudou, a loja não passa por cima
      atualizar_campos: f ? mudam.map((x) => ({ campo: x.campo, cadastro: x.cadastro })) : undefined, destinatario_cnpj: n.destinatario_cnpj ?? undefined,
      origem: n.manual ? "DIGITADA" : "XML",
      numero_nota: n.numero_nota, serie: n.serie || null, chave: n.chave, emissao: n.emissao, entrada: n.entrada, total_nota: total,
      observacao: n.observacao?.trim() || null, forma_pagamento: n.gerar_contas ? formas : null,
      gerar_contas: n.gerar_contas, categoria_pagar_id: n.categoria_pagar_id,
      parcelas: n.gerar_contas ? n.parcelas.map((p) => ({ vencimento: p.vencimento, valor: r2n(p.valor), documento: p.documento || null, forma: p.forma })) : [],
      itens: n.itens.map((i) => ({
        produto_id: i.produto.produto_id, codigo: i.produto.codigo, descricao: i.produto.descricao,
        codigo_fornecedor: i.codigo_fornecedor || null, descricao_nota: i.descricao_nota || null, ean: i.ean || null, ean_digitado: i.ean_digitado || undefined, ncm: i.ncm || null,
        cfop: i.cfop || null, cst: i.cst || null, unidade: i.unidade || null, quantidade_nota: i.quantidade_nota, quantidade: i.quantidade,
        valor_produtos: r2n(i.valor_produtos), desconto: r2n(i.desconto), frete: r2n(i.frete), outras: r2n(i.outras), ipi: r2n(i.ipi),
        icms_st: r2n(i.icms_st), aliquota_icms: i.aliquota_icms ?? null, margem: i.margem,
        custo_novo: r4(custoNovo(i)), custo_manual: !!i.custo_manual, custo_digitado: i.custo_digitado ?? null,
        atualizar_preco: !!i.atualizar, preco_venda: i.atualizar ? i.preco_novo : null, preco_antes: i.produto.preco_venda,
      })),
    };
    const pedido = { tipo: "COMPRA", acao: "LANCAR", chave: null, anterior: null, dados,
      resumo: `NF ${n.numero_nota || "?"}${n.manual ? " (digitada)" : ""} · ${n.fornecedor_nome} · ${n.itens.length} item(ns) · ${R(total)}` };
    // nota digitada: só pergunta; nota por XML: já passou pela conferência
    if (n.manual && !confirm(`Enviar a entrada da NF ${n.numero_nota} (${n.itens.length} item(ns), ${R(total)}) para a loja?`)) return;
    b.disabled = true;
    try {
      const m = await gravarPedido(n.pedido, pedido);
      const corrigindo = !!n.pedido;
      NOTA = null; if (!corrigindo) descartarRascunho();
      avisar(m || (corrigindo ? "Nota corrigida." : `Nota ${dados.numero_nota} enviada. Será lançada quando a loja ligar.`));
      location.hash = "#alteracoes";
    } catch (e) { erro(msgErro(e)); b.disabled = false; }
  }

  desenharFornecedor();
  desenharItens();
  desenharTotais();
}

// F10 = Enviar para a loja (de qualquer campo da tela). Com a conferência aberta, quem responde é ela.
document.addEventListener("keydown", (e) => {
  const b = $("#n-enviar");
  if (e.key !== "F10" || !b || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  document.activeElement?.blur();                 // grava o campo que está sendo digitado
  if (!b.disabled) b.click();
});

// Detalhe de uma entrada de nota (chamado por verPedido em alteracoes.js)
function verPedidoCompra(x) {
  const d = x.dados, itens = d.itens || [];
  const pendente = x.situacao === "PENDENTE";
  abrir(`Pedido nº ${x.id} — entrada da NF ${d.numero_nota || ""}`, `
    <div class="sub" style="margin:0 0 12px">${h(x.criado_nome || "")} em ${new Date(x.criado_em).toLocaleString("pt-BR")} ·
      <b>${h(d.fornecedor_nome || "")}</b>${d.novo_fornecedor ? " (fornecedor novo)" : ""}${d.origem === "DIGITADA" ? " · nota digitada (sem XML)" : ""} · emissão ${D(d.emissao)} · entrada ${D(d.entrada)} · total <b>${R(d.total_nota)}</b></div>
    ${x.resultado ? `<div class="aviso ${x.situacao === "APLICADA" ? "aviso-ok" : "aviso-erro"}">${ico(x.situacao === "APLICADA" ? "ok" : "bloqueio", 18)}<span>${h(x.resultado)}</span></div>` : ""}
    ${tabela([{ t: "Item na nota", q: 1 }, { t: "Produto da loja", q: 1 }, { t: "Qtd.", n: 1 }, { t: "Total", n: 1 }, { t: "Preço de venda", n: 1 }],
      itens.map((i) => ({ cel: [h(i.descricao_nota || ""), `<span class="mono">${h(i.codigo)}</span> ${h(i.descricao)}`, Q(i.quantidade),
        R(i.valor_produtos - i.desconto + i.frete + i.outras + i.ipi + i.icms_st),
        i.atualizar_preco ? `${R(i.preco_antes)} → <b>${R(i.preco_venda)}</b>` : `<span class="dica">não muda</span>`] })),
      [`${itens.length} item(ns)`, "", "", R(d.total_nota), ""], "Itens")}
    ${d.gerar_contas ? tabela([{ t: "Forma" }, { t: "Vencimento" }, { t: "Valor", n: 1 }, { t: "Documento" }],
      (d.parcelas || []).map((p) => ({ cel: [h(p.forma || ""), D(p.vencimento), R(p.valor), h(p.documento || "automático")] })), null, "Contas a pagar")
      : `<p class="dica">Sem contas a pagar.</p>`}
    ${pendente && PODE ? `<div class="dialogo-acoes"><button class="btn" id="pd-cancelar">${ico("lixeira", 18)} Cancelar o pedido</button>
       <button class="btn btn-primario" id="pd-corrigir">${ico("editar", 18)} Corrigir</button></div>` : ""}`);
  if (pendente && PODE) {
    $("#pd-cancelar").onclick = () => cancelarPedido(x.id, true);
    $("#pd-corrigir").onclick = () => corrigirNota(x);
  }
}
