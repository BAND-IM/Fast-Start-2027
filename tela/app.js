// Fast Start 2027 — tela do incentivo.
// Lê os JSONs de ../api/v1/ (contrato em API.md) e só MOSTRA o que a API calculou: %, pontos, gatilhos e ranking
// vêm prontos do back-end. A tela não recalcula regra nenhuma. As únicas contas feitas aqui estão marcadas com
// "CÁLCULO NA TELA" (Dif, linha Total Band e ordenação do Detalhe dos líderes).
'use strict';

const BASE = '../api/v1/';
const ARQUIVOS = ['index', 'gerentes', 'supervisores', 'consultores', 'ranking', 'confrontos', 'volumes'];

// Cores por pilar (como no mockup / Desafio Q4): [cabeçalho, fundo das colunas, texto do cabeçalho]
const COR = {
  sabores: ['#0f7a37', 'rgba(34,177,76,.10)', '#fff'],
  retornaveis: ['#c4001f', 'rgba(228,0,43,.13)', '#fff'],
  refri_single: ['#c4001f', 'rgba(228,0,43,.13)', '#fff'],
  sucos: ['#ffc84a', 'rgba(255,200,74,.10)', '#3a2800'],
  powerade: ['#1a5fd0', 'rgba(29,123,255,.12)', '#fff'],
  aperitivos: ['#6a3fc8', 'rgba(123,63,228,.14)', '#fff'],
  missoes: ['#4b5265', 'rgba(150,160,185,.11)', '#fff'],
};
const COR_PADRAO = ['#4b5265', 'rgba(150,160,185,.11)', '#fff'];

// ---------------------------------------------------------------- estado
const S = { aba: 'rota', canal: 'mista', pg: 0, rk: { rt: 0, sv: 0, gc: 0 }, mesDet: null, nivelDet: 'gc', mesConf: null, nivelConf: 'gc', mesRk: null, expMsg: '' };
let D = null; // dados carregados

// ---------------------------------------------------------------- formatação (padrão brasileiro)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v) => (v === null || v === undefined || !Number.isFinite(v)) ? '–'
  : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Supervisão e Gerência (abas principais): volume sem casa decimal, para caber na largura da tela.
const n0 = (v) => (v === null || v === undefined || !Number.isFinite(v)) ? '–'
  : v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
// % truncado em 1 casa (Regras §3 e API.md: "sem arredondar no cálculo; truncar na tela"). A API manda o % exato.
// 89.9955 -> 89,9% (corta, não arredonda). O 1e-7 só absorve ruído de ponto flutuante (ex.: 104.69999999999 que é 104,7).
const pctT = (p) => {
  if (p === null || p === undefined || !Number.isFinite(p)) return '–';
  const t = Math.trunc(p * 10 + 1e-7) / 10;
  return t.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
};
const nomeCurto = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : (p[0] || ''); };
const dataHora = (iso) => {
  const d = new Date(iso); if (isNaN(d)) return esc(iso);
  const f = (o) => d.toLocaleString('pt-BR', Object.assign({ timeZone: 'America/Sao_Paulo' }, o));
  return f({ day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + f({ hour: '2-digit', minute: '2-digit' });
};
const MESES_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const mesLongo = (am) => MESES_PT[+am.slice(4) - 1] + '/' + am.slice(0, 4);
const ordinal = (n) => n + 'º';

// ---------------------------------------------------------------- carga
async function carregar() {
  const r = await Promise.all(ARQUIVOS.map((n) => fetch(BASE + n + '.json', { cache: 'no-cache' }).then((x) => {
    if (!x.ok) throw new Error(n + '.json: HTTP ' + x.status);
    return x.json();
  })));
  const [idx, ger, sup, con, rank, conf, vol] = r;
  const porId = (lista) => Object.fromEntries((lista || []).map((x) => [x.id, x]));
  D = {
    idx, rank, conf: conf.itens || [],
    ger: ger.itens || [], sup: sup.itens || [], con: con.itens || [],
    gerId: porId(ger.itens), supId: porId(sup.itens), conId: porId(con.itens),
    vol: { empresa: vol.empresa, gc: porId(vol.gerencias), sv: porId(vol.supervisores), rt: porId(vol.rotas) },
    meses: idx.meses || [],
    pil: Object.fromEntries((idx.pilares || []).map((p) => [p.id, p.nome.replace(/^Volume\s+/i, '')])),
    cargo: Object.fromEntries((idx.cargos || []).map((c) => [c.id, c])),
    gerNome: Object.fromEntries((idx.gerencias || []).map((g) => [g.id, g.nome])),
    // N de cada cargo = quantas posições têm prêmio em index.json (só usamos a contagem, nunca o prêmio)
    corte: Object.fromEntries(Object.entries(idx.premios || {}).map(([k, v]) => [k, Object.keys(v).length])),
  };
  D.mesAtual = D.meses.length ? D.meses[D.meses.length - 1].anomes : null;
  D.situacao = Object.fromEntries(D.meses.map((m) => [m.anomes, m.situacao]));
  D.rotulo = Object.fromEntries(D.meses.map((m) => [m.anomes, m.rotulo]));
  const p = idx.periodo || {};
  D.exemplo = D.meses.some((m) => (p.inicio && m.anomes < p.inicio) || (p.fim && m.anomes > p.fim));
  S.mesDet = D.mesAtual; S.mesConf = D.mesAtual; S.mesRk = D.mesAtual;
}

// ---------------------------------------------------------------- regras de exibição (só leem a API)
const ehLider = (u) => u.cargo && !u.cargo.startsWith('consultor');
const nivelDe = (u) => (u.cargo === 'gc' ? 'gc' : ehLider(u) ? 'sv' : 'rt');
const corteDe = (u) => D.corte[u.cargo] || 0;
// Ranking do participante: consultor é por mês; GC e SV, no participante.
const rankDe = (u, mes) => (ehLider(u) ? u.ranking : (u.meses[mes] || {}).ranking) || {};
// Gatilhos: consultor por mês; GC e SV no acumulado.
const gatDe = (u, mes) => (ehLider(u) ? u.acumulado : u.meses[mes]) || {};
const refriPct = (u, mes) => (ehLider(u) ? ((u.acumulado || {}).refrigerantes || {}).pct : (((u.meses[mes] || {}).refrigerantes) || {}).pct);

function statusDe(u, mes) {
  if (!u.cargo) return { txt: 'Sem canal', cls: 'st-nada', premia: false };
  const g = gatDe(u, mes), r = rankDe(u, mes), n = corteDe(u);
  let s;
  if (g.elegivel) {
    s = (r.posicao_oficial && r.posicao_oficial <= n) ? { txt: 'Bateu!', cls: 'st-bateu', premia: true }
      : { txt: 'Bateu, fora do top ' + n, cls: 'st-fora', premia: false };
  } else if (g.gatilho_pontos && !g.gatilho_volume) s = { txt: 'Falta volume de refri', cls: 'st-falta', premia: false };
  else if (!g.gatilho_pontos && g.gatilho_volume) s = { txt: 'Faltam pontos gatilho', cls: 'st-falta', premia: false };
  else s = { txt: '–', cls: 'st-nada', premia: false };
  s.elegivel = !!g.elegivel;
  s.bonus = u.cargo === 'gc' && !!(u.acumulado || {}).acompanhante; // Regras §4: só "Bônus"
  return s;
}
const statusHtml = (s) => `<span class="status ${s.cls}">${esc(s.txt)}</span>${s.bonus ? '<span class="bonus">+ Bônus</span>' : ''}`;

// Pilares (ordem) de um cargo num mês: os do 1º participante do cargo com dado no mês (API: use os do participante).
function pilaresCabecalho(lista, mes, cargo) {
  const u = lista.find((x) => x.meses[mes] && x.meses[mes].pilares);
  if (u) return Object.keys(u.meses[mes].pilares);
  return ((D.cargo[cargo] || {}).pilares) || [];
}
// Rótulo do bloco: se alguém da lista troca o pilar nessa posição (ex.: GC AT), o cabeçalho avisa.
function rotulosBlocos(lista, mes, cab) {
  return cab.map((p, i) => {
    const trocas = {};
    lista.forEach((u) => {
      const k = Object.keys(((u.meses[mes] || {}).pilares) || {})[i];
      if (k && k !== p) (trocas[k] = trocas[k] || []).push(u.cargo === 'gc' ? 'GC ' + u.id : u.id);
    });
    const extra = Object.entries(trocas).map(([k, ids]) => ids.join(', ') + ': ' + (D.pil[k] || k)).join(' · ');
    return { id: p, nome: (D.pil[p] || p) + (extra ? ' · ' + extra : '') };
  });
}

function volDe(u, mes) {
  const nv = D.gerId[u.id] === u ? 'gc' : D.supId[u.id] === u ? 'sv' : 'rt';
  const v = D.vol[nv][u.id];
  return v && v.meses ? v.meses[mes] || {} : {};
}

// Uma célula de pilar (7 colunas no modo completo, 4 no Detalhe).
function celulas(pil, vol, completo, sep, mesParcial, fmt = n1) {
  const s = sep ? ' sep' : '';
  const ncol = completo ? 7 : 4;
  if (!pil) return `<td colspan="${ncol}" class="cinza${s}">–</td>`;
  if (pil.situacao === 'sem_meta' || pil.situacao === 'sem_dados' || pil.meta === null) {
    const r = pil.situacao === 'sem_dados' ? 'sem dados · não pontua' : 'sem meta · não pontua';
    return `<td colspan="${ncol}" class="cinza${s}">${r}</td>`;
  }
  const pts = pil.pontos, cls = pts === null || pts === undefined ? '' : 'p' + pts;
  const pctTd = `<td><span class="pct ${cls}">${pctT(pil.pct)}</span></td>`;
  const ptsTd = `<td>${pts === null || pts === undefined ? '<span class="cinza">–</span>' : `<span class="pts ${cls}">${pts}</span>`}</td>`;
  if (!completo) return `<td class="${s.trim()}">${fmt(pil.meta)}</td><td>${fmt(pil.realizado)}</td>` + pctTd + ptsTd;
  const temVol = vol && vol.meta_dia !== undefined;
  // M. dia: META_RECUPERAVEL_ROTA de hoje (volumes.json). Negativo = já passou da meta -> mostra 0,0 (como o mockup).
  const mdia = mesParcial && temVol ? fmt(Math.max(0, vol.meta_dia)) : '–';
  const hoje = mesParcial && temVol ? fmt(vol.hoje) : '–';
  // Hoje em verde quando passa a M. dia. Compara com a M. dia mostrada (negativa vira 0).
  const hojeCls = mesParcial && temVol && vol.hoje > Math.max(0, vol.meta_dia) ? 'pos' : '';
  const dif = pil.realizado - pil.meta; // CÁLCULO NA TELA: Real − Meta (sem o Hoje, igual ao % da API)
  return `<td class="${s.trim()}">${fmt(pil.meta)}</td><td>${mdia}</td><td>${fmt(pil.realizado)}</td><td class="${hojeCls}">${hoje}</td>`
    + `<td class="${dif < 0 ? 'neg' : 'difpos'}">${fmt(dif)}</td>` + pctTd + ptsTd;
}

// ---------------------------------------------------------------- abas
const ABAS = [['rota', 'Rota'], ['sup', 'Supervisão'], ['ger', 'Gerência'], ['rank', 'Ranking'], ['det', 'Detalhe do mês'], ['regras', 'Regras'], ['conf', '⚔ Confrontos']];

function desenharTopo() {
  const mesesTxt = D.meses.map((m) => esc(m.rotulo) + ' ' + (m.situacao === 'parcial' ? 'parcial (até ontem)' : 'fechado')).join(' · ');
  document.getElementById('corte').innerHTML =
    (D.exemplo ? '<span class="aviso">EXEMPLO · FORA DO PERÍODO DO INCENTIVO</span><br>' : '')
    + `Atualizado: <b>${dataHora(D.idx.atualizado_em)}</b>` + (D.mesAtual ? ` · Mês: <b>${mesLongo(D.mesAtual)}</b>` : '')
    + `<br>${mesesTxt}`;
  document.getElementById('abas').innerHTML = ABAS.map(([id, t]) =>
    `<button role="tab" data-aba="${id}" aria-selected="${S.aba === id}">${t}</button>`).join('');
  const verCanal = ['rota', 'sup', 'rank', 'det'].includes(S.aba) && !(S.aba === 'det' && S.nivelDet === 'gc');
  const c = document.getElementById('canais');
  c.hidden = !verCanal; c.style.display = verCanal ? '' : 'none';
  const semCanal = S.aba === 'rota' ? D.con.filter((u) => !u.cargo).length : S.aba === 'sup' ? D.sup.filter((u) => !u.cargo).length : 0;
  const ops = [['mista', 'Mista'], ['segmentada', 'Segmentada']].concat(semCanal ? [['sem', 'Sem canal (' + semCanal + ')']] : []);
  if (S.canal === 'sem' && !semCanal) S.canal = 'mista';
  c.innerHTML = ops.map(([id, t]) => `<button data-canal="${id}" class="${id === 'sem' ? 'semcanal' : ''}" aria-pressed="${S.canal === id}">${t}</button>`).join('');
  const nAv = (D.idx.avisos || []).length;
  document.getElementById('rodape').innerHTML = `Origem: API Fast Start (api/v1) · atualizada em <b>${dataHora(D.idx.atualizado_em)}</b>`
    + (nAv ? ` <button data-acao="avisos">Avisos da API (${nAv})</button>` : '');
}

// Quantas linhas cabem no quadro (paginação sem rolagem, como no mockup).
function linhasQueCabem(alturaLinha, reservado) {
  const q = document.getElementById('quadro');
  const h = q.clientHeight - reservado;
  return Math.max(5, Math.floor(h / alturaLinha));
}

function paginacao(total, por, nome, chave) {
  const tot = Math.max(1, Math.ceil(total / por));
  const p = Math.min(S[chave] || 0, tot - 1); S[chave] = p;
  const info = total ? `${p * por + 1} a ${Math.min(total, (p + 1) * por)} de ${total} ${nome}` : '';
  let bts = '';
  if (tot > 1) {
    const ini = Math.max(0, Math.min(p - 5, tot - 10)), fim = Math.min(tot, ini + 10);
    bts = `<button data-pg="${p - 1}" data-chave="${chave}" ${p === 0 ? 'disabled' : ''} aria-label="Página anterior">‹</button>`;
    for (let i = ini; i < fim; i++) bts += `<button data-pg="${i}" data-chave="${chave}" ${i === p ? 'aria-current="page"' : ''}>${i + 1}</button>`;
    bts += `<button data-pg="${p + 1}" data-chave="${chave}" ${p === tot - 1 ? 'disabled' : ''} aria-label="Próxima página">›</button>`;
  }
  return { p, html: `<div class="pag"><span>${info}</span><div class="bts">${bts}</div></div>` };
}

// ---------- Rota / Supervisão / Gerência ----------
function listaPrincipal() {
  const mes = D.mesAtual;
  if (S.aba === 'ger') return D.ger.slice().sort((a, b) => (a.ranking.posicao || 999) - (b.ranking.posicao || 999));
  const base = S.aba === 'rota' ? D.con : D.sup;
  const pref = S.aba === 'rota' ? 'consultor_' : 'sv_';
  return base.filter((u) => u.cargo === pref + S.canal)
    .sort((a, b) => ((rankDe(a, mes).posicao || 9999) - (rankDe(b, mes).posicao || 9999)));
}

function colUnidade(u, mes, nivel) {
  const r = rankDe(u, mes);
  // Só o código (rota, SV ou gerência). O nome fica no tooltip.
  return `<span class="pos">${r.posicao || ''}</span><span class="id" title="${esc(u.nome)}">${esc(u.id)}</span>`;
}

function desenharTabela() {
  const mes = D.mesAtual, parcial = D.situacao[mes] === 'parcial';
  if (S.canal === 'sem' && S.aba !== 'ger') return desenharSemCanal();
  const lista = listaPrincipal();
  const nivel = S.aba === 'ger' ? 'gc' : S.aba === 'sup' ? 'sv' : 'rt';
  const cargo = nivel === 'gc' ? 'gc' : (nivel === 'sv' ? 'sv_' : 'consultor_') + S.canal;
  const cab = pilaresCabecalho(lista, mes, cargo);
  const blocos = rotulosBlocos(lista, mes, cab);
  const lider = nivel !== 'rt';
  const POR = linhasQueCabem(31, 110 + (nivel === 'gc' ? 31 : 0));
  const pg = paginacao(lista.length, POR, nivel === 'rt' ? 'rotas' : nivel === 'sv' ? 'supervisões' : 'gerências', 'pg');
  const pagina = lista.slice(pg.p * POR, pg.p * POR + POR);
  const wUni = nivel === 'gc' ? 8.6 : 8.2, wFim = [3.8, 2.4, 2.4, 6.4], PESO = [1.3, 1.05, 1.3, 1.0, 1.25, 1.2, 0.65];
  const uPil = (100 - wUni - wFim.reduce((a, b) => a + b, 0)) / (cab.length * PESO.reduce((a, b) => a + b, 0));
  const fmt = nivel === 'rt' ? n1 : n0;
  const cols = `<colgroup><col style="width:${wUni}%">` + PESO.map((w) => `<col style="width:${(w * uPil).toFixed(3)}%">`).join('').repeat(cab.length) + wFim.map((w) => `<col style="width:${w}%">`).join('') + '</colgroup>';
  let h = `<div class="tabwrap"><table class="t">${cols}<thead><tr><th class="vazio"></th>`
    + blocos.map((b) => { const c = COR[b.id] || COR_PADRAO; return `<th colspan="7" class="bloco sep" style="background:${c[0]};color:${c[2]}" title="${esc(b.nome)}">${esc(b.nome)}</th>`; }).join('')
    + '<th colspan="4" class="vazio"></th></tr><tr>'
    + `<th class="esq">${nivel === 'rt' ? 'Rota' : nivel === 'sv' ? 'Supervisão' : 'Gerência'}</th>`
    + blocos.map((b) => { const t = (COR[b.id] || COR_PADRAO)[1]; return ['Meta', 'M. dia', 'Real', 'Hoje', 'Dif', '%', 'Pts'].map((x, i) => `<th class="${i ? '' : 'sep'}" style="background:${t}">${x}</th>`).join(''); }).join('')
    + `<th class="refri" title="${lider ? '% de Refrigerantes acumulado' : '% de Refrigerantes do mês'}">${lider ? 'Refri ac.' : 'Refri mês'}</th><th>Pts mês</th><th title="Pontos acumulados">Acum.</th><th>Status</th></tr></thead><tbody>`;
  pagina.forEach((u) => {
    const m = u.meses[mes] || { pilares: {} };
    const st = statusDe(u, mes);
    const keys = Object.keys(m.pilares || {});
    const refri = refriPct(u, mes);
    h += `<tr class="${st.premia ? 'premia' : ''}" data-id="${esc(u.id)}"><td class="uni">${colUnidade(u, mes, nivel)}</td>`
      + cab.map((_, i) => { const k = keys[i]; const vol = (volDe(u, mes) || {})[k]; return celulas(m.pilares[k], vol, true, true, parcial, fmt); }).join('')
      + `<td class="refri ${refri >= D.idx.gatilhos.volume_refrigerantes_pct ? 'pos' : 'neg'}">${pctT(refri)}</td>`
      + `<td style="font-size:13px">${m.pontos ?? '–'}</td>`
      + `<td>${lider ? ((u.acumulado || {}).pontos ?? '–') : '–'}</td>`
      + `<td>${statusHtml(st)}</td></tr>`;
  });
  if (nivel === 'gc') h += linhaTotalBand(cab, mes, parcial, fmt);
  h += '</tbody></table></div>' + pg.html;
  return h;
}

// CÁLCULO NA TELA: Total Band = volumes.json -> empresa. % = realizado ÷ meta (sem o Hoje, como no participante).
// A 2ª coluna usa Retornáveis (o GC AT usa Refri Single e fica fora dessa soma de pilar). Refri: acumulado dos meses.
function linhaTotalBand(cab, mes, parcial, fmt) {
  const e = (D.vol.empresa && D.vol.empresa.meses && D.vol.empresa.meses[mes]) || {};
  let h = '<tr class="total"><td class="esq">TOTAL BAND</td>';
  cab.forEach((k) => {
    const v = e[k];
    if (!v) { h += '<td colspan="7" class="sep cinza">–</td>'; return; }
    const pct = v.meta ? v.realizado / v.meta * 100 : null;
    const dif = v.realizado - v.meta;
    h += `<td class="sep">${fmt(v.meta)}</td><td>${parcial && v.meta_dia !== undefined ? fmt(Math.max(0, v.meta_dia)) : '–'}</td><td>${fmt(v.realizado)}</td>`
      + `<td class="${parcial && v.hoje !== undefined && v.hoje > Math.max(0, v.meta_dia || 0) ? 'pos' : ''}">${parcial && v.hoje !== undefined ? fmt(v.hoje) : '–'}</td><td class="${dif < 0 ? 'neg' : 'difpos'}">${fmt(dif)}</td><td>${pctT(pct)}</td><td></td>`;
  });
  let m = 0, r = 0;
  D.meses.forEach((x) => { const v = ((D.vol.empresa.meses || {})[x.anomes] || {}).refrigerantes; if (v) { m += v.meta; r += v.realizado; } });
  h += `<td class="refri">${pctT(m ? r / m * 100 : null)}</td><td></td><td></td><td></td></tr>`;
  return h;
}

// Sem canal: só volume (sem pontos e fora do ranking — API.md, cargo null).
function desenharSemCanal() {
  const mes = D.mesAtual;
  const base = S.aba === 'rota' ? D.con : D.sup;
  const lista = base.filter((u) => !u.cargo).sort((a, b) => a.id.localeCompare(b.id));
  const prods = (D.idx.produtos_volume || []).map((p) => p.id);
  const POR = linhasQueCabem(31, 110);
  const pg = paginacao(lista.length, POR, S.aba === 'rota' ? 'rotas sem canal' : 'supervisões sem canal', 'pg');
  let h = '<div class="tabwrap"><table class="t"><thead><tr><th class="vazio" style="width:16%"></th>'
    + prods.map((p) => { const c = COR[p] || COR_PADRAO; return `<th colspan="3" class="bloco sep" style="background:${c[0]};color:${c[2]};font-size:12px">${esc(D.pil[p] || (p === 'refrigerantes' ? 'Refrigerantes' : p))}</th>`; }).join('')
    + `</tr><tr><th class="esq">${S.aba === 'rota' ? 'Rota' : 'Supervisão'}</th>`
    + prods.map(() => '<th class="sep">Meta</th><th>Real</th><th>%</th>').join('') + '</tr></thead><tbody>';
  lista.slice(pg.p * POR, pg.p * POR + POR).forEach((u) => {
    const m = (u.meses[mes] || {}); const pil = Object.assign({}, m.pilares || {}, { refrigerantes: m.refrigerantes });
    h += `<tr><td class="uni"><span class="id" title="${esc(u.nome)}">${esc(u.id)}</span></td>`
      + prods.map((p) => { const v = pil[p]; return v ? `<td class="sep">${n1(v.meta)}</td><td>${n1(v.realizado)}</td><td>${pctT(v.pct)}</td>` : '<td class="sep cinza">–</td><td class="cinza">–</td><td class="cinza">–</td>'; }).join('')
      + '</tr>';
  });
  h += '</tbody></table></div>' + pg.html.replace('<span>', '<span>Sem pontos e fora do ranking (ver Avisos da API) · ');
  return h;
}

// ---------- Ranking ----------
function desenharRanking() {
  const mes = S.mesRk || D.mesAtual; // só muda o ranking dos consultores (GC e SV são acumulados)
  const canal = S.canal === 'sem' ? 'mista' : S.canal;
  const rk = D.rank;
  const paineis = [
    ['rt', 'Consultores', (rk['consultor_' + canal] || {})[mes] || [], 'consultor_' + canal, 'Mensal · mín. ' + D.idx.gatilhos.pontos['consultor_' + canal] + ' pts', 2, D.conId],
    ['sv', 'Supervisores', rk['sv_' + canal] || [], 'sv_' + canal, 'Acumulado · mín. ' + D.idx.gatilhos.pontos['sv_' + canal] + ' pts', 1, D.supId],
    ['gc', 'Gerentes', rk.gc || [], 'gc', 'Acumulado · mín. ' + D.idx.gatilhos.pontos.gc + ' pts', 1, D.gerId],
  ];
  const ALT = 23;
  const porCol = Math.max(5, Math.floor((document.getElementById('quadro').clientHeight - 300) / ALT));
  const MED = [['#ffc84a', 'rgba(255,200,74,.20)'], ['#c9d1de', 'rgba(201,209,222,.15)'], ['#e09a5a', 'rgba(224,154,90,.16)']];
  let h = '<div class="rank">';
  paineis.forEach(([k, tit, lista, cargo, regra, nc, mapa]) => {
    const n = D.corte[cargo] || 0;
    const info = (e) => {
      const u = mapa[e.id] || { meses: {}, id: e.id, nome: e.nome, cargo };
      const pts = k === 'rt' ? ((u.meses[mes] || {}).pontos) : ((u.acumulado || {}).pontos);
      return { e, u, pts, refri: refriPct(u, mes), st: statusDe(u, mes) };
    };
    const todos = lista.map(info);
    const podio = [1, 0, 2].filter((i) => todos[i]).map((i) => {
      const x = todos[i];
      return `<div class="degrau ${i === 0 ? 'd1' : ''} ${x.st.elegivel ? '' : 'inelegivel'}" style="--cor:${MED[i][0]};--fundo:${MED[i][1]}">`
        + `<div class="lug">${ordinal(x.e.posicao)}</div><div class="id">${esc(k === 'gc' ? x.u.nome || x.e.nome : x.e.id)}</div>`
        + `<div class="nm" title="${esc(x.e.nome)}">${esc(k === 'gc' ? x.e.id : nomeCurto(x.e.nome))}</div>`
        + `<div class="pp">${x.pts ?? '–'}<small>pts</small></div><div class="rf">Refri ${pctT(x.refri)}</div>`
        + `<div style="margin-top:3px">${statusHtml(x.st)}</div></div>`;
    }).join('');
    const resto = todos.slice(3);
    const cap = porCol * nc, tot = Math.max(1, Math.ceil(resto.length / cap));
    const p = Math.min(S.rk[k] || 0, tot - 1); S.rk[k] = p;
    const fatia = resto.slice(p * cap, p * cap + cap);
    let cols = '';
    for (let c = 0; c < nc; c++) {
      const linhas = fatia.slice(c * porCol, (c + 1) * porCol);
      if (!linhas.length) { cols += '<div></div>'; continue; }
      cols += '<div><table class="r"><thead><tr><th>Pos</th><th>Unidade</th><th class="n">Pts</th><th class="n">Refri</th><th class="c">Status</th></tr></thead><tbody>'
        + linhas.map((x) => `<tr class="${x.st.premia ? 'premia' : x.st.elegivel ? '' : 'fora'} ${x.e.posicao_oficial === n && n ? 'corte' : ''}">`
          + `<td>${ordinal(x.e.posicao)}</td><td title="${esc(x.e.nome)}">${esc(k === 'gc' ? x.u.nome || x.e.nome : x.e.id)} <span class="nm">${esc(k === 'gc' ? x.e.id : nomeCurto(x.e.nome))}</span></td>`
          + `<td class="n">${x.pts ?? '–'}</td><td class="n ${x.refri >= D.idx.gatilhos.volume_refrigerantes_pct ? 'pos' : 'neg'}">${pctT(x.refri)}</td><td class="c">${statusHtml(x.st)}</td></tr>`).join('')
        + '</tbody></table></div>';
    }
    const elegiveis = todos.filter((x) => x.st.elegivel).length;
    const meses = k === 'rt' && D.meses.length > 1 ? '<span class="mesesrk">' + D.meses.map((m) => `<button data-mesrk="${m.anomes}" aria-pressed="${m.anomes === mes}">${esc(m.rotulo)}</button>`).join('') + '</span>' : '';
    h += `<section class="painel"><div class="cab"><h2>${tit}</h2>${meses}<div class="regra"><b>Premiados: 1º ao ${n}º</b><br>${regra} · ${lista.length} no total<br>${elegiveis} bateram os 2 gatilhos</div></div>`
      + (lista.length ? `<div class="podio">${podio}</div><div class="listas" style="grid-template-columns:repeat(${nc},minmax(0,1fr))">${cols}</div>`
        : '<div class="vazio-msg">Sem ranking neste mês.</div>')
      + (tot > 1 ? `<div class="nav"><button data-rk="${k}" data-pg="${p - 1}" ${p === 0 ? 'disabled' : ''} aria-label="Anterior">‹</button>${p + 1} / ${tot}<button data-rk="${k}" data-pg="${p + 1}" ${p === tot - 1 ? 'disabled' : ''} aria-label="Próxima">›</button></div>` : '')
      + '</section>';
  });
  return h + '</div>';
}

// ---------- Detalhe do mês ----------
function listaDetalhe(mes) {
  const nv = S.nivelDet;
  if (nv === 'rt') {
    return D.con.filter((u) => u.cargo === 'consultor_' + (S.canal === 'sem' ? 'mista' : S.canal) && u.meses[mes])
      .sort((a, b) => (rankDe(a, mes).posicao || 9999) - (rankDe(b, mes).posicao || 9999));
  }
  const base = nv === 'gc' ? D.ger : D.sup.filter((u) => u.cargo === 'sv_' + (S.canal === 'sem' ? 'mista' : S.canal));
  // CÁLCULO NA TELA (só ordenação): líderes por pontos do mês e, no empate, % de Refri do mês.
  return base.filter((u) => u.meses[mes]).sort((a, b) => ((b.meses[mes].pontos || 0) - (a.meses[mes].pontos || 0))
    || ((b.meses[mes].refrigerantes || {}).pct || 0) - ((a.meses[mes].refrigerantes || {}).pct || 0));
}

function desenharDetalhe() {
  const mes = S.mesDet, nv = S.nivelDet, parcial = D.situacao[mes] === 'parcial';
  const lista = listaDetalhe(mes);
  const cargo = nv === 'gc' ? 'gc' : (nv === 'sv' ? 'sv_' : 'consultor_') + (S.canal === 'sem' ? 'mista' : S.canal);
  const cab = pilaresCabecalho(lista, mes, cargo);
  const blocos = rotulosBlocos(lista, mes, cab);
  const cons = nv === 'rt';
  const POR = linhasQueCabem(31, 150);
  const pg = paginacao(lista.length, POR, nv === 'rt' ? 'rotas' : nv === 'sv' ? 'supervisões' : 'gerências', 'pg');
  let h = '<div class="ferr"><div class="grupo">'
    + D.meses.map((m) => `<button class="op" data-mesdet="${m.anomes}" aria-pressed="${m.anomes === mes}">${esc(m.rotulo)} · ${m.situacao === 'parcial' ? 'parcial' : 'fechado'}</button>`).join('')
    + '</div><div class="grupo">'
    + [['gc', 'Gerência'], ['sv', 'Supervisão'], ['rt', 'Rota']].map(([id, t]) => `<button class="op" data-nivel="${id}" aria-pressed="${nv === id}">${t}</button>`).join('')
    + `</div><div class="exp"><span>${esc(S.expMsg)}</span><button data-acao="exportar">Exportar Excel</button></div></div>`;
  const fim = cons ? ['Pts pilares', 'Confronto', 'Pts mês', 'Refri mês', 'Status'] : ['Pts pilares', 'Confronto', 'Pts mês', 'Refri mês'];
  h += '<div class="tabwrap"><table class="t d"><thead><tr><th class="vazio" style="width:12%"></th>'
    + blocos.map((b) => { const c = COR[b.id] || COR_PADRAO; return `<th colspan="4" class="bloco sep" style="background:${c[0]};color:${c[2]}" title="${esc(b.nome)}">${esc(b.nome)}</th>`; }).join('')
    + `<th colspan="${fim.length}" class="vazio"></th></tr><tr><th class="esq">${nv === 'rt' ? 'Rota' : nv === 'sv' ? 'Supervisão' : 'Gerência'}</th>`
    + blocos.map((b) => { const t = (COR[b.id] || COR_PADRAO)[1]; return ['Meta', 'Real', '%', 'Pts'].map((x, i) => `<th class="${i ? '' : 'sep'}" style="background:${t}">${x}</th>`).join(''); }).join('')
    + fim.map((x) => `<th class="${x === 'Refri mês' ? 'refri' : ''}" style="width:${x === 'Status' ? 8 : 4.5}%">${x}</th>`).join('') + '</tr></thead><tbody>';
  lista.slice(pg.p * POR, pg.p * POR + POR).forEach((u) => {
    const m = u.meses[mes]; const keys = Object.keys(m.pilares || {});
    const st = cons ? statusDe(u, mes) : null;
    const rf = (m.refrigerantes || {}).pct;
    h += `<tr class="${st && st.premia ? 'premia' : ''}"><td class="uni">${colUnidade(u, mes, nv).replace(/<span class="pos">[^<]*<\/span>/, cons ? '$&' : '<span class="pos"></span>')}</td>`
      + cab.map((_, i) => celulas(m.pilares[keys[i]], null, false, true, parcial)).join('')
      + `<td>${m.pontos_pilares ?? '–'}</td><td>${m.pontos_confrontos ?? '–'}</td><td style="font-size:13px">${m.pontos ?? '–'}</td>`
      + `<td class="refri ${rf >= D.idx.gatilhos.volume_refrigerantes_pct ? 'pos' : 'neg'}">${pctT(rf)}</td>`
      + (cons ? `<td>${statusHtml(st)}</td>` : '') + '</tr>';
  });
  h += '</tbody></table></div>' + pg.html.replace('<span>', `<span>${parcial ? 'Mês parcial: Real até ontem; o Hoje vai separado no Excel · ' : ''}${cons ? '' : 'Ordem: pontos do mês e Refri do mês · '}`);
  return h;
}

function exportarDetalhe() {
  const mes = S.mesDet, nv = S.nivelDet, parcial = D.situacao[mes] === 'parcial';
  const lista = listaDetalhe(mes);
  const canal = nv === 'gc' ? 'todos' : (S.canal === 'sem' ? 'mista' : S.canal);
  const cargo = nv === 'gc' ? 'gc' : (nv === 'sv' ? 'sv_' : 'consultor_') + canal;
  const cab = pilaresCabecalho(lista, mes, cargo);
  const uni = nv === 'rt' ? 'Rota' : nv === 'sv' ? 'Supervisão' : 'Gerência';
  const colunas = [{ rotulo: uni, tipo: 'texto', largura: 12 }, { rotulo: 'Nome', tipo: 'texto', largura: 34 }, { rotulo: nv === 'rt' ? 'SV' : 'Gerência', tipo: 'texto', largura: 12 }];
  const sub = parcial ? [['Meta', 'volume'], ['Real', 'volume'], ['Hoje', 'volume'], ['%', 'pct'], ['Pts', 'inteiro'], ['Situação', 'texto']]
    : [['Meta', 'volume'], ['Real', 'volume'], ['%', 'pct'], ['Pts', 'inteiro'], ['Situação', 'texto']];
  cab.forEach((p, i) => sub.forEach(([s, tipo]) => colunas.push({ rotulo: 'P' + (i + 1) + ' ' + (D.pil[p] || p) + ' · ' + s, tipo, largura: 16 })));
  colunas.push({ rotulo: 'Pts pilares', tipo: 'inteiro', largura: 11 }, { rotulo: 'Confronto', tipo: 'inteiro', largura: 10 }, { rotulo: 'Pts mês', tipo: 'inteiro', largura: 9 },
    { rotulo: '% Refri mês', tipo: 'pct', largura: 11 });
  if (nv === 'rt') colunas.push({ rotulo: 'Posição', tipo: 'inteiro', largura: 9 }, { rotulo: 'Status', tipo: 'texto', largura: 24 });
  const linhas = lista.map((u) => {
    const m = u.meses[mes]; const keys = Object.keys(m.pilares || {}); const vol = volDe(u, mes);
    const cs = [u.id, u.nome, nv === 'rt' ? u.sv : u.gc];
    cab.forEach((_, i) => {
      const k = keys[i], p = m.pilares[k] || {};
      const pilNome = k !== cab[i] ? ' (' + (D.pil[k] || k) + ')' : '';
      cs.push(p.meta, p.realizado);
      if (parcial) cs.push(vol[k] ? vol[k].hoje : null);
      cs.push(p.pct, p.pontos, (p.situacao || '') + pilNome);
    });
    cs.push(m.pontos_pilares, m.pontos_confrontos, m.pontos, (m.refrigerantes || {}).pct);
    if (nv === 'rt') { const st = statusDe(u, mes); cs.push(rankDe(u, mes).posicao, st.txt); }
    return { celulas: cs };
  });
  const bytes = planilhaXlsx([{ nome: (D.rotulo[mes] || mes).replace('/', '-') + ' ' + uni, colunas, linhas }]);
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fast-start_${mes}_${{ gc: 'gerencia', sv: 'supervisao', rt: 'rota' }[nv]}_${canal}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  S.expMsg = `Arquivo gerado (${linhas.length} linhas)`;
}

// ---------- Regras ----------
// Faixas lidas de index.json -> faixas (a_partir_de_pct, inclusive).
function faixasHtml() {
  const f = (D.idx.faixas || []).slice().sort((a, b) => a.a_partir_de_pct - b.a_partir_de_pct);
  const num = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return f.map((x, i) => {
    const prox = f[i + 1];
    const txt = !x.a_partir_de_pct ? `Abaixo de <b>${num(prox.a_partir_de_pct)}%</b>`
      : prox ? `De <b>${num(x.a_partir_de_pct)}%</b> a menos de <b>${num(prox.a_partir_de_pct)}%</b>` : `<b>${num(x.a_partir_de_pct)}%</b> ou mais`;
    return `<li>${txt}: <b>${x.pontos}</b> pontos</li>`;
  }).join('');
}
function desenharRegras() {
  const g = D.idx.gatilhos, c = D.corte;
  const pil = (id) => (D.cargo[id] ? D.cargo[id].pilares.map((p) => D.pil[p] || p).join(', ') : '–');
  return `<div class="regras">
  <section><h3>Pontuação por pilar</h3><ul>
    ${faixasHtml()}
    <li>% = Real ÷ Meta do mês, sem arredondar; na tela, truncado em 1 casa (89,99% aparece 89,9% e vale 0).</li></ul></section>
  <section><h3>Gatilhos</h3><ul>
    <li>Gerente e Supervisor: <b>${g.pontos.gc}</b> pontos acumulados e Refrigerantes ≥ <b>${n1(g.volume_refrigerantes_pct).replace(',0', '')}%</b> no acumulado.</li>
    <li>Consultor: <b>${g.pontos.consultor_mista}</b> pontos no mês e Refrigerantes ≥ <b>${n1(g.volume_refrigerantes_pct).replace(',0', '')}%</b> no mês.</li>
    <li>Desempate: % de Refrigerantes.</li><li>Bônus do Gerente: <b>${g.pontos_acompanhante_gc}</b> pontos acumulados.</li></ul></section>
  <section><h3>Posições premiadas</h3><ul>
    <li>Consultor Mista: 1º ao ${c.consultor_mista}º (mensal)</li><li>Consultor Segmentada: 1º ao ${c.consultor_segmentada}º (mensal)</li>
    <li>Supervisor Mista: 1º ao ${c.sv_mista}º</li><li>Supervisor Segmentada: 1º ao ${c.sv_segmentada}º</li>
    <li>Gerente: 1º ao ${c.gc}º, sem separar canal</li></ul></section>
  <section><h3>Pilares</h3><ul>
    <li>Gerente: ${pil('gc')} (GC At: Refri Single no lugar de Retornáveis).</li>
    <li>Supervisor Mista: ${pil('sv_mista')}.</li><li>Supervisor Segmentada: ${pil('sv_segmentada')}.</li>
    <li>Consultor: os pilares chegam todo mês; o quinto é Missões Guiadas. Sem resultado informado, "sem dados" e não pontua.</li></ul></section>
  <section><h3>Confrontos</h3><ul>
    <li>Vencedor ganha <b>+${D.idx.pontos_confronto}</b> pontos, só depois da virada do mês; pode mudar até o fechamento do flash.</li>
    <li>Só nos pilares de volume do cargo, pelo maior % sobre a meta do mês. Com % igual, vence o maior % de Refrigerantes do mês.</li>
    <li>GC At desafia ou é desafiado apenas nos pilares em comum com as mistas: Sabores, Sucos, Powerade e Aperitivos.</li></ul></section>
  <section><h3>Fechamento</h3><ul>
    <li>Mês em prévia até o Back Office marcar o flash de vendas.</li>
    <li>Mês parcial: o realizado vai até ontem; a coluna Hoje mostra os pedidos de hoje, que ainda não entram no % nem nos pontos.</li></ul></section>
  </div>`;
}

// ---------- Confrontos ----------
function desenharConfrontos() {
  const mes = S.mesConf, sit = D.situacao[mes];
  const doMes = D.conf.filter((c) => c.mes === mes);
  const nGc = doMes.filter((c) => c.nivel === 'gc').length, nSv = doMes.filter((c) => c.nivel === 'sv').length;
  const fil = doMes.filter((c) => c.nivel === S.nivelConf);
  const tit = sit === 'parcial' ? `${esc(D.rotulo[mes])} · parcial: os +${D.idx.pontos_confronto} entram só depois da virada do mês` : `${esc(D.rotulo[mes])} · fechado`;
  let h = '<div class="conf-top">' + D.meses.map((m) => `<button class="mesbt" data-mesconf="${m.anomes}" aria-pressed="${m.anomes === mes}">${esc(m.rotulo)}</button>`).join('')
    + `<span class="tit">${tit}</span><div class="dir ferr">`
    + `<button class="op" data-nivelconf="gc" aria-pressed="${S.nivelConf === 'gc'}">Gerentes (${nGc})</button>`
    + `<button class="op" data-nivelconf="sv" aria-pressed="${S.nivelConf === 'sv'}">Supervisores (${nSv})</button></div></div>`;
  if (!fil.length) return h + `<div class="vazio-msg">Nenhum confronto de ${S.nivelConf === 'gc' ? 'Gerentes' : 'Supervisores'} cadastrado em ${esc(D.rotulo[mes])}.</div>`;
  const POR = 15;
  const pg = paginacao(fil.length, POR, 'confrontos', 'pg');
  h += `<div class="duelos" style="grid-template-columns:repeat(${S.nivelConf === 'gc' ? 2 : 3},minmax(0,1fr))">`;
  fil.slice(pg.p * POR, pg.p * POR + POR).forEach((c) => {
    const cor = COR[c.pilar] || COR_PADRAO;
    const ganha = c.vencedor || c.liderando;
    const lado = (x) => `<div class="lado ${ganha && ganha === x.id ? 'vence' : ''}"><div class="id">${esc(x.id)}</div><div class="nm">${esc(nomeCurto(x.nome))}</div><div class="pc">${pctT(x.pct)}</div>${c.criterio === 'refrigerantes' && x.refrigerantes_pct != null ? `<div class="nm">Refri do mês ${pctT(x.refrigerantes_pct)}</div>` : ''}</div>`;
    const crit = c.criterio === 'refrigerantes' ? ' (desempate: % de Refri do mês)' : '';
    const res = { encerrado: 'Vencedor: ' + (c.vencedor || '') + crit, em_andamento: 'Vencendo: ' + (c.liderando || '–') + crit, empate: 'Empate: ninguém leva', sem_dados: 'Sem dados', invalido: 'Inválido: ' + (c.motivo || '') }[c.situacao] || c.situacao;
    const pts = c.situacao === 'encerrado' ? '+' + c.pontos + ' pts' : c.situacao === 'em_andamento' ? '+' + D.idx.pontos_confronto + ' no fechamento' : '';
    h += `<div class="duelo"><div class="l1"><span>${c.nivel === 'gc' ? 'Gerentes' : 'Supervisores'}</span><span class="pil" style="background:${cor[0]};color:${cor[2]}">${esc(D.pil[c.pilar] || c.pilar)}</span></div>`
      + `<div class="lados">${lado(c.desafiante)}<div class="vs">VS</div>${lado(c.desafiado)}</div>`
      + `<div class="l3"><span>${esc(res)}</span><span>${pts}</span></div></div>`;
  });
  return h + '</div>' + pg.html;
}

// ---------------------------------------------------------------- render e eventos
function render() {
  desenharTopo();
  const q = document.getElementById('quadro');
  q.innerHTML = '';
  let h;
  if (['rota', 'sup', 'ger'].includes(S.aba)) h = desenharTabela();
  else if (S.aba === 'rank') h = desenharRanking();
  else if (S.aba === 'det') h = desenharDetalhe();
  else if (S.aba === 'regras') h = desenharRegras();
  else h = desenharConfrontos();
  q.innerHTML = h;
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.aba) { S.aba = d.aba; S.pg = 0; S.expMsg = ''; }
  else if (d.canal) { S.canal = d.canal; S.pg = 0; S.rk = { rt: 0, sv: 0, gc: 0 }; }
  else if (d.rk) { S.rk[d.rk] = +d.pg; }
  else if (d.pg !== undefined && d.chave) { S[d.chave] = +d.pg; }
  else if (d.mesdet) { S.mesDet = d.mesdet; S.pg = 0; S.expMsg = ''; }
  else if (d.nivel) { S.nivelDet = d.nivel; S.pg = 0; S.expMsg = ''; }
  else if (d.mesconf) { S.mesConf = d.mesconf; S.pg = 0; }
  else if (d.mesrk) { S.mesRk = d.mesrk; S.rk.rt = 0; }
  else if (d.nivelconf) { S.nivelConf = d.nivelconf; S.pg = 0; }
  else if (d.acao === 'exportar') {
    try { exportarDetalhe(); } catch (e) { S.expMsg = 'Não foi possível exportar: ' + e.message; }
  } else if (d.acao === 'avisos') { abrirAvisos(); return; }
  else if (d.acao === 'fechar-avisos') { document.getElementById('avisos').hidden = true; return; }
  else return;
  render();
});

function abrirAvisos() {
  const a = document.getElementById('avisos');
  a.innerHTML = '<button class="fechar" data-acao="fechar-avisos" aria-label="Fechar">×</button><h3>Avisos da API</h3><ul>'
    + (D.idx.avisos || []).map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>';
  a.hidden = false;
}

// Zoom: a tela é desenhada para 1920 px de largura e acompanha a largura da janela (como um slide).
function ajustarZoom() { document.documentElement.style.setProperty('--z', Math.min(1.5, Math.max(0.5, window.innerWidth / 1920)).toFixed(4)); }
ajustarZoom();
let tRes;
window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(() => { ajustarZoom(); if (D) render(); }, 150); });

carregar().then(render).catch((e) => {
  document.getElementById('quadro').innerHTML = `<div class="erro"><b>Não foi possível ler a API.</b><br>${esc(e.message)}<br><br>`
    + 'Abrindo direto do disco (file://) o navegador bloqueia a leitura dos JSONs: use <code>python scripts\\servir.py</code> e abra /tela/.</div>';
  document.getElementById('corte').textContent = 'Sem dados';
});
