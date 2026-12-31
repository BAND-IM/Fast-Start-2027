"""
listar_campos.py — Mostra os NOMES das colunas de um modelo do Datasphere (não mostra nenhum valor).

Serve para descobrir o nome técnico de um campo antes de usá-lo em fast_start/datasphere.py.

Uso (de dentro da pasta backend, com o .venv ativo):
    python scripts\\listar_campos.py AM_FAT_BND_ANALISE_META                           # todas as colunas
    python scripts\\listar_campos.py AM_FAT_BND_ANALISE_META cliente produto origem    # só as que contêm essas palavras
    python scripts\\listar_campos.py AM_BND_BASE_CLIENTE cliente rota
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))   # deixa importar conexao/

from conexao.odata import consultar  # noqa: E402


def filtrar(colunas: list[str], palavras: list[str]) -> list[str]:
    """Colunas que contêm alguma das palavras (sem diferenciar maiúsculas); sem palavras, todas."""
    procuradas = [p.lower() for p in palavras]
    return sorted(c for c in colunas if not procuradas or any(p in c.lower() for p in procuradas))


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    modelo, palavras = sys.argv[1], sys.argv[2:]
    linhas = consultar(modelo, [], top=1)   # uma linha basta: só interessam os nomes das colunas
    if not linhas:
        raise SystemExit(f"{modelo} não devolveu nenhuma linha, então não dá para listar as colunas.")
    achadas = filtrar(list(linhas[0]), palavras)
    print(f"{modelo}: {len(achadas)} de {len(linhas[0])} colunas")
    for coluna in achadas:
        print(" ", coluna)


if __name__ == "__main__":
    main()
