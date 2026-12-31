"""
missoes.py — Missões Guiadas (pilar 5 dos consultores): meta e realizado de cada rota.

A lista do mês sai do planificador (só a aba FAST START conta) e tem CÓDIGO DE CLIENTE. O repositório é
público, então a lista NUNCA vai para o Git: ela chega compactada, em texto, por um destes caminhos:
  - GitHub Actions: segredo MISSOES_AAAAMM (ex.: MISSOES_202701);
  - no seu computador: arquivo backend/privado/missoes_AAAAMM.txt (a pasta está no .gitignore).
Quem gera esse texto é o scripts/preparar_missoes.py.

Regra: cada par produto x cliente da lista é UMA missão, contada no máximo uma vez.
  - produto: cumprida se o cliente comprou o produto no mês (uma compra basta, qualquer volume);
  - Digitalização: cumprida se o cliente teve compra no mês com origem "Origem B2B".
  - o pedido já vale, mesmo sem nota; só não valem pedido cancelado/reprovado e nota cancelada.
Meta da rota = coluna META do FAST START (pode ser fracionada). A rota do cliente vem da base de clientes.

Os avisos vão para o index.json, que é público: só rotas e quantidades, nunca código de cliente.
"""
import base64
import json
import lzma
import os
from collections import Counter, defaultdict
from pathlib import Path

PASTA_PRIVADA = Path(__file__).resolve().parents[1] / "privado"
B2B = "B2B"                    # "produto" usado na lista para as missões de Digitalização
ORIGEM_B2B = "ORIGEM B2B"      # valor do campo de origem do pedido, sem diferenciar maiúsculas


def codigo(valor) -> str:
    """Código de cliente ou produto como texto, sem zeros à esquerda: 1004, 1004.0, '0001004' -> '1004'."""
    if isinstance(valor, float) and valor.is_integer():
        valor = int(valor)
    return str(valor if valor is not None else "").strip().upper().lstrip("0")


# ------------------------------------------------------------------ lista do mês
def compactar(lista: dict) -> str:
    return base64.b64encode(lzma.compress(json.dumps(lista, separators=(",", ":")).encode())).decode()


def descompactar(texto: str) -> dict:
    return json.loads(lzma.decompress(base64.b64decode(texto)))


def carregar(mes: str) -> dict | None:
    """Lista do mês (segredo ou arquivo local), ou None quando não há lista."""
    texto = (os.getenv(f"MISSOES_{mes}") or "").strip()
    arquivo = PASTA_PRIVADA / f"missoes_{mes}.txt"
    if not texto and arquivo.exists():
        texto = arquivo.read_text(encoding="utf-8").strip()
    if not texto:
        return None
    try:
        lista = descompactar(texto)
    except Exception:   # não mostra o conteúdo no log
        raise SystemExit(f"MISSOES_{mes} está incompleto ou corrompido: gere de novo com preparar_missoes.py.") from None
    if lista.get("mes") != mes:
        raise SystemExit(f"A lista em MISSOES_{mes} é do mês {lista.get('mes')}.")
    return lista


# ------------------------------------------------------------------ apuração
def rota_dos_clientes(linhas: list[tuple]) -> tuple[dict[str, str], int]:
    """[(cliente, rota, qtd)] -> ({cliente: rota}, quantos clientes têm mais de uma rota).
    Com mais de uma, fica a de maior quantidade na base (empate: a primeira em ordem alfabética)."""
    votos: dict[str, Counter] = defaultdict(Counter)
    for cliente, rota, qtd in linhas:
        cliente, rota = codigo(cliente), str(rota or "").strip().upper()
        if cliente and rota and not rota.startswith("EV"):
            votos[cliente][rota] += qtd or 1
    escolhida = {c: min(v, key=lambda r: (-v[r], r)) for c, v in votos.items()}
    return escolhida, sum(len(v) > 1 for v in votos.values())


def apurar(lista: dict, rotas: dict[str, str], cumpridas: set[tuple[str, str]]) -> tuple[dict, list[str]]:
    """({rota: {"meta", "realizado"}}, avisos). cumpridas = {(produto ou "B2B", cliente)}."""
    na_lista, feitas, sem_rota = Counter(), Counter(), 0
    for produto, clientes in lista["missoes"].items():
        for cliente in set(clientes):
            rota = rotas.get(codigo(cliente))
            if not rota:
                sem_rota += 1
                continue
            na_lista[rota] += 1
            feitas[rota] += (produto, codigo(cliente)) in cumpridas
    resultado = {r: {"meta": meta, "realizado": feitas[r]} for r, meta in lista["metas"].items()}

    mes, avisos = lista["mes"], []
    if sem_rota:
        avisos.append(f"Missões {mes}: {sem_rota} missões de clientes sem rota na base de clientes ativos (não contam)")
    fora = sum(n for r, n in na_lista.items() if r not in lista["metas"])
    if fora:
        avisos.append(f"Missões {mes}: {fora} missões caíram em rotas sem meta (não contam)")
    diferentes = [f"{r} ({na_lista[r]} de {op})" for r, op in lista["oportunidades"].items() if na_lista[r] != op]
    if diferentes:
        avisos.append(f"Missões {mes}: quantidade de missões diferente da OPORTUNIDADE do planificador em "
                      f"{len(diferentes)} rotas: " + ", ".join(diferentes))
    return resultado, avisos
