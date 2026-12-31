"""
Testes das Missões Guiadas, com dados inventados (sem rede).
"""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from fast_start import datasphere, missoes  # noqa: E402
import preparar_missoes  # noqa: E402

Col = datasphere.Col
LISTA = {"mes": "202701", "metas": {"R1": 2.1, "R2": 0.7}, "oportunidades": {"R1": 3, "R2": 1},
         "missoes": {"1004": [11, 12], "3076": [11], "B2B": [21]}}
CAMPOS = {"CLIENTE_BASE": "CLI_B", "CLIENTE_FAT": "CLI_F", "PRODUTO_FAT": "PROD", "ORIGEM_FAT": "ORIG"}


def venda(cliente, produto=None, origem=None, nf="Acertado", volume=1.0, pedido=None, hoje=0):
    return {"CLI_F": cliente, "PROD": produto, "ORIG": origem, Col.STATUS_NF: nf, Col.VOLUME: volume,
            Col.SITUACAO: pedido, Col.HOJE: hoje}


class TestApuracao(unittest.TestCase):
    def rodar(self, vendas_produto, vendas_origem, clientes=None):
        clientes = clientes or [("11", "R1"), ("12", "R1"), ("21", "R2")]
        base = [{"CLI_B": c, Col.ROTA: r, Col.QTD_CLIENTES: 1} for c, r in clientes]

        def falsa(tarefas):
            return {n: base if n == "clientes" else vendas_produto if n.startswith("produto") else vendas_origem
                    for n in tarefas}
        with mock.patch.multiple(Col, **CAMPOS), mock.patch.object(datasphere, "consultar_varias", falsa):
            res, avisos = datasphere.buscar_missoes({"202701": LISTA})
        return res["202701"], avisos

    def test_conta_uma_vez_e_ignora_o_que_nao_vale(self):
        res, avisos = self.rodar(
            [venda("0000000011", "001004"), venda(11, 1004), venda("12", "1004", nf="Cancelado"),   # repetida e NF inválida
             venda("12", "1004", volume=0), venda("11", "9999"), venda("12", "3076")],               # sem volume e fora da lista
            [venda("21", origem="ORIGEM B2B"), venda("11", origem="Origem B2B"), venda("21", origem="Vendedor")])
        self.assertEqual(res, {"R1": {"meta": 2.1, "realizado": 1}, "R2": {"meta": 0.7, "realizado": 1}})
        self.assertEqual(avisos, [])

    def test_pedido_sem_nota_vale_menos_cancelado_e_reprovado(self):
        def feitas(**campos):
            return self.rodar([venda("11", "1004", **campos)], [])[0]["R1"]["realizado"]
        so_pedido = {"nf": None, "volume": 0, "hoje": 5}
        self.assertEqual(feitas(**so_pedido, pedido="Inc. e Exp."), 1)
        self.assertEqual(feitas(**so_pedido, pedido="Em análise"), 1)
        for situacao in ("Cancelado", "REPROVADO", "Reprovação crédito"):
            self.assertEqual(feitas(**so_pedido, pedido=situacao), 0, situacao)
        self.assertEqual(feitas(nf="Cancelada", pedido="Inc. e Exp."), 0)
        self.assertEqual(feitas(nf="Em Aberto"), 1)

    def test_outra_origem_nao_cumpre_digitalizacao(self):
        res, avisos = self.rodar([venda("11", "1004")], [venda("21", origem="Vendedor")])
        self.assertEqual(res["R2"]["realizado"], 0)
        self.assertIn("Digitalização", avisos[0])

    def test_avisos_sem_codigo_de_cliente(self):
        # 12 saiu da base e 21 mudou para uma rota sem meta
        res, avisos = self.rodar([venda("12", "1004")], [venda("21", origem="Origem B2B")], [("11", "R1"), ("21", "R9")])
        self.assertEqual([r["realizado"] for r in res.values()], [0, 0])
        texto = " ".join(avisos)
        self.assertIn("1 missões de clientes sem rota", texto)
        self.assertIn("1 missões caíram em rotas sem meta", texto)
        self.assertIn("R1 (2 de 3), R2 (0 de 1)", texto)

    def test_sem_campos_preenchidos_nao_consulta(self):
        with mock.patch.multiple(Col, **{**CAMPOS, "ORIGEM_FAT": None}), \
                mock.patch.object(datasphere, "consultar_varias", side_effect=AssertionError):
            res, avisos = datasphere.buscar_missoes({"202701": LISTA})
        self.assertEqual(res, {})
        self.assertIn("ORIGEM_FAT", avisos[0])
        self.assertEqual(datasphere.buscar_missoes({}), ({}, []))


class TestLista(unittest.TestCase):
    def test_segredo_ida_e_volta(self):
        with mock.patch.dict(os.environ, {"MISSOES_202701": missoes.compactar(LISTA), "MISSOES_202702": "xx"}):
            self.assertEqual(missoes.carregar("202701"), LISTA)
            with self.assertRaises(SystemExit):
                missoes.carregar("202702")

    def test_planilha(self):
        livro = openpyxl.Workbook()
        fs = livro.active
        fs.title = "FAST START"
        for linha in [("Missão", "Tarefa/Produto", "Cód. Produto", "Cód. Cliente", "Cód. Chave"),
                      ("A", "x", 1004, 11, 100411), ("A", "x", 1004, 12, 100412), ("D", "Positivação B2B", "Origem B2B", 21, None)]:
            fs.append(linha)
        mr = livro.create_sheet("META ROTA")
        for linha in [(None, None, "OPORTUNIDADE", "META"), ("ROTA", "Seg", "FAST START"), (111, "Mista", 2, 1.4), ("t35", "Mista", 1, 0.7)]:
            mr.append(linha)
        with tempfile.TemporaryDirectory() as pasta:
            caminho = str(Path(pasta) / "p.xlsx")
            livro.save(caminho)
            lista = preparar_missoes.ler(caminho, "202701")
        self.assertEqual(lista["missoes"], {"1004": [11, 12], "B2B": [21]})
        self.assertEqual(lista["metas"], {"111": 1.4, "T35": 0.7})


if __name__ == "__main__":
    unittest.main()
