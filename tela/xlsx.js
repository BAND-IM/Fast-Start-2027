// xlsx.js — gera um .xlsx sem biblioteca externa (ZIP sem compressão + XML).
// Mesmo gerador do mockup do Fast Start 2027. Uso: planilhaXlsx([{nome, colunas:[{rotulo,tipo,largura}], linhas:[{celulas:[...]}]}])
// tipo: 'texto' | 'volume' (1 casa) | 'pct' (0,00%) | 'inteiro'.
'use strict';
const XLSX_DATA = (47 << 9) | (1 << 5) | 1, XLSX_HORA = 0;
const XLSX_EST = { texto: 0, cabecalho: 1, volume: 2, pct: 3, inteiro: 4 };

const bytesUtf8 = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Buffer.from(String(s), 'utf8'));
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let XLSX_CRC_TAB = null;
function crcTabela() {
  if (XLSX_CRC_TAB) return XLSX_CRC_TAB;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return (XLSX_CRC_TAB = t);
}
/** CRC-32 (o do ZIP). */
function crc32(bytes) {
  const t = crcTabela();
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** ZIP com os arquivos "stored" (método 0): [{nome, bytes}] -> Uint8Array. */
function zipStored(arquivos) {
  const u16 = (v) => [v & 0xFF, (v >>> 8) & 0xFF];
  const u32 = (v) => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];
  const partes = [], central = [];
  let desloc = 0;
  for (const a of arquivos) {
    const nome = bytesUtf8(a.nome), n = a.bytes.length, crc = crc32(a.bytes);
    const comum = [].concat(u16(20), u16(0x0800), u16(0), u16(XLSX_HORA), u16(XLSX_DATA), u32(crc), u32(n), u32(n));
    const local = new Uint8Array([0x50, 0x4b, 0x03, 0x04].concat(comum, u16(nome.length), u16(0)));
    partes.push(local, nome, a.bytes);
    central.push(new Uint8Array([0x50, 0x4b, 0x01, 0x02].concat(u16(20), comum, u16(nome.length), u16(0), u16(0),
      u16(0), u16(0), u32(0), u32(desloc))), nome);
    desloc += local.length + nome.length + n;
  }
  const inicio = desloc;
  let tamCentral = 0;
  for (const p of central) tamCentral += p.length;
  const fim = new Uint8Array([0x50, 0x4b, 0x05, 0x06].concat(u16(0), u16(0), u16(arquivos.length), u16(arquivos.length),
    u32(tamCentral), u32(inicio), u16(0)));
  const todas = partes.concat(central, [fim]);
  let total = 0;
  for (const p of todas) total += p.length;
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of todas) { out.set(p, i); i += p.length; }
  return out;
}

/** 1 -> 'A', 27 -> 'AA' (coluna da planilha). */
function colunaXlsx(n) {
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - r - 1) / 26; }
  return s;
}
/** Nome de aba aceito pelo Excel: no máximo 31 caracteres, sem [ ] : * ? / \ */
const nomeAba = (s) => String(s).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Planilha';

const XLSX_ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="0.0000&quot;%&quot;"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>\
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>\
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>\
<xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>\
<xf numFmtId="1" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Célula: número vira <v> (com o formato do tipo); o resto vira texto embutido (inlineStr). Vazio não vira célula. */
function celulaXlsx(ref, valor, tipo) {
  if (valor === null || valor === undefined || valor === '') return '';
  const numerico = tipo === 'volume' || tipo === 'pct' || tipo === 'inteiro';
  if (numerico && typeof valor === 'number' && Number.isFinite(valor)) {
    // volume com 1 casa (o mesmo que o painel mostra): soma de floats não deixa 14476.900000000001 no arquivo.
    // O % vai exato, como a API entrega: aqui nada é arredondado.
    const v = tipo === 'volume' ? Math.round(valor * 10) / 10 : valor;
    return `<c r="${ref}" s="${XLSX_EST[tipo]}"><v>${v}</v></c>`;
  }
  return `<c r="${ref}" s="${XLSX_EST.texto}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(valor)}</t></is></c>`;
}

/** Uma aba: {nome, colunas:[{rotulo,tipo,largura}], linhas:[{celulas:[...]}]} -> XML da planilha. */
function abaXlsx(aba) {
  const cols = aba.colunas || [], linhas = aba.linhas || [];
  const nc = Math.max(1, cols.length), nl = linhas.length + 1;
  const ref = `A1:${colunaXlsx(nc)}${nl}`;
  const largs = cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura || 14}" customWidth="1"/>`).join('');
  let corpo = `<row r="1">${cols.map((c, i) => `<c r="${colunaXlsx(i + 1)}1" s="${XLSX_EST.cabecalho}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(c.rotulo)}</t></is></c>`).join('')}</row>`;
  linhas.forEach((l, i) => {
    const r = i + 2;
    corpo += `<row r="${r}">` + (l.celulas || []).map((v, j) => celulaXlsx(colunaXlsx(j + 1) + r, v, (cols[j] || {}).tipo)).join('') + '</row>';
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${ref}"/>`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="15"/>`
    + (largs ? `<cols>${largs}</cols>` : '')
    + `<sheetData>${corpo}</sheetData><autoFilter ref="A1:${colunaXlsx(nc)}1"/></worksheet>`;
}

/**
 * Abas -> arquivo .xlsx (Uint8Array). Cada aba: {nome, colunas, linhas}, no mesmo formato que a tela desenha.
 * Sem biblioteca externa e sem servidor: é só ZIP + XML.
 */
function planilhaXlsx(abas) {
  const lista = (abas || []).map((a, i) => Object.assign({}, a, { nome: nomeAba(a.nome || 'Aba ' + (i + 1)) }));
  if (!lista.length) throw new Error('planilhaXlsx: nenhuma aba');
  const n = lista.length;
  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
    + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
    + lista.map((a, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + `</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const livro = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<sheets>${lista.map((a, i) => `<sheet name="${xmlEsc(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  const relLivro = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + lista.map((a, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const arquivos = [
    { nome: '[Content_Types].xml', bytes: bytesUtf8(tipos) },
    { nome: '_rels/.rels', bytes: bytesUtf8(rels) },
    { nome: 'xl/workbook.xml', bytes: bytesUtf8(livro) },
    { nome: 'xl/_rels/workbook.xml.rels', bytes: bytesUtf8(relLivro) },
    { nome: 'xl/styles.xml', bytes: bytesUtf8(XLSX_ESTILOS) },
  ].concat(lista.map((a, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, bytes: bytesUtf8(abaXlsx(a)) })));
  return zipStored(arquivos);
}
