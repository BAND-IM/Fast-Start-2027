"""
preparar_missoes.py — Lê o planificador do mês (.xlsx) e gera o texto compactado das Missões Guiadas.

Uso (de dentro da pasta backend, com o .venv ativo):
    python scripts\\preparar_missoes.py "C:\\caminho\\Planificador Missões 202701.xlsx" 202701

Grava backend/privado/missoes_202701.txt (pasta fora do Git). Para o GitHub Actions, copie o conteúdo do
arquivo para um segredo chamado MISSOES_202701 (Settings > Secrets and variables > Actions > New repository secret).
O texto é só compactado, não é criptografado: trate como a própria planilha.

Usa só a aba FAST START e o bloco FAST START da aba META ROTA (colunas A a D).
"""
import sys
from collections import defaultdict
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))   # deixa importar fast_start/

from fast_start import missoes  # noqa: E402

LIMITE_SEGREDO = 48_000   # limite do GitHub por segredo (48 KB)
CABECALHO = ("Missão", "Tarefa/Produto", "Cód. Produto", "Cód. Cliente")


def ler(caminho: str, mes: str) -> dict:
    livro = openpyxl.load_workbook(caminho, data_only=True)   # data_only: valor das fórmulas, não a fórmula
    linhas = livro["FAST START"].iter_rows(values_only=True)
    if tuple(next(linhas)[:4]) != CABECALHO:
        raise SystemExit(f"A aba FAST START mudou: as 4 primeiras colunas deveriam ser {CABECALHO}.")
    pares: dict[str, set] = defaultdict(set)
    total = 0
    for _, _, produto, cliente, *_ in linhas:
        if produto is None and cliente is None:
            continue
        origem_b2b = " ".join(str(produto).split()).upper() == missoes.ORIGEM_B2B
        if not origem_b2b and not missoes.codigo(produto).isdigit():
            raise SystemExit(f"Cód. Produto não reconhecido na aba FAST START: {produto!r}")
        pares[missoes.B2B if origem_b2b else missoes.codigo(produto)].add(int(cliente))
        total += 1
    if total != sum(map(len, pares.values())):
        raise SystemExit("A aba FAST START tem missões repetidas (mesmo produto e cliente).")

    aba = livro["META ROTA"]
    if aba["C2"].value != "FAST START" or aba["D1"].value != "META":
        raise SystemExit("A aba META ROTA mudou: o bloco FAST START deveria estar nas colunas C e D.")
    metas, oportunidades = {}, {}
    for rota, _, oportunidade, meta, *_ in aba.iter_rows(min_row=3, values_only=True):
        if rota is None:
            continue
        rota = str(rota).strip().upper()
        if meta is None or rota in metas:
            raise SystemExit(f"META ROTA: rota {rota} repetida ou sem meta calculada (abra e salve no Excel).")
        metas[rota], oportunidades[rota] = round(meta, 6), oportunidade   # round só tira ruído do float (16,799999…)
    return {"mes": mes, "metas": metas, "oportunidades": oportunidades,
            "missoes": {p: sorted(c) for p, c in sorted(pares.items())}}


def main() -> None:
    if len(sys.argv) != 3 or not (sys.argv[2].isdigit() and len(sys.argv[2]) == 6):
        raise SystemExit(__doc__)
    lista = ler(sys.argv[1], sys.argv[2])
    texto = missoes.compactar(lista)
    missoes.PASTA_PRIVADA.mkdir(exist_ok=True)
    destino = missoes.PASTA_PRIVADA / f"missoes_{lista['mes']}.txt"
    destino.write_text(texto, encoding="utf-8")
    print(f"{destino}: {sum(map(len, lista['missoes'].values()))} missões, {len(lista['metas'])} rotas, "
          f"soma das oportunidades {sum(lista['oportunidades'].values())}, "
          f"soma das metas {sum(lista['metas'].values()):.1f}, {len(texto)} caracteres")
    if len(texto) > LIMITE_SEGREDO:
        print("ATENÇÃO: passou do limite de 48 KB de um segredo do GitHub.")


if __name__ == "__main__":
    main()
