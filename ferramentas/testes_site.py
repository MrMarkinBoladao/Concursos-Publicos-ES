"""Testes do gerador do portal (ferramentas/gerar_site.py) e do site montado.

Mesmas regras de testes.py: unittest da biblioteca padrao, sem rede. Roda
sozinho ou junto com a suite principal (testes.py importa este modulo):

    python3 ferramentas/testes_site.py

Os testes do JavaScript (busca, filtros, ordenacao, prazos, perfil, .ics)
ficam em site/testes/ e rodam com `node --test "site/testes/*.test.mjs"`.
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import coletar  # noqa: E402
import comum  # noqa: E402
import gerar_site  # noqa: E402

AUSENTE = comum.AUSENTE
REF = dt.date(2026, 3, 10)


def registro_base(**extra):
    """Registro minimo valido pelo esquema, para testes de conversao."""
    reg = {
        "id": "pmx-2026-teste",
        "orgao": "Prefeitura Municipal de Teste",
        "orgao_sigla": "PMT",
        "esfera": "municipal",
        "municipio": "Vitória",
        "uf": "ES",
        "tipo": "concurso_publico",
        "cargos": [{
            "nome": "Professor",
            "area": "Educação",
            "vagas_imediatas": 3,
            "cadastro_reserva": True,
            "escolaridade": "Ensino superior em Pedagogia",
            "requisitos": AUSENTE,
            "remuneracao": "R$ 4.500,00",
            "jornada": "25h semanais",
        }],
        "vagas_imediatas_total": 3,
        "cadastro_reserva": True,
        "escolaridade": "Superior",
        "remuneracao": {"minima": None, "maxima": None, "descricao": AUSENTE},
        "beneficios": [],
        "jornada": "25h",
        "edital_numero": "001/2026",
        "publicacao": "2026-03-01",
        "inscricoes": {"inicio": "2026-03-02", "fim": "2026-03-20", "taxa": "R$ 90,00",
                       "local": AUSENTE, "isencao": AUSENTE, "observacao": AUSENTE},
        "prova": {"objetiva": "2026-04-19", "outras_etapas": [], "observacao": AUSENTE},
        "banca": "Banca X",
        "status": "inscricoes_abertas",
        "regime": "estatutario",
        "validade": "2 anos",
        "links": {"edital": "https://exemplo.es.gov.br/edital.pdf", "pagina_oficial": AUSENTE, "banca": AUSENTE},
        "fontes": [{"titulo": "Edital", "url": "https://exemplo.es.gov.br/edital.pdf", "tipo": "oficial", "consultado_em": "2026-03-05"}],
        "historico_status": [{"data": "2026-03-01", "status": "edital_publicado", "observacao": "x"}],
        "ultima_verificacao": "2026-03-05",
        "ultima_atualizacao": "2026-03-05",
        "observacoes": AUSENTE,
    }
    reg.update(extra)
    return reg


def converter(reg):
    return gerar_site.converter_registro(
        "concursos/abertos/%s.json" % reg["id"], reg, comum.indice_municipios()
    )


class TesteDerivados(unittest.TestCase):
    def test_niveis_de_escolaridade(self):
        casos = {
            "Ensino médio completo": ["medio"],
            "Nível superior em Pedagogia": ["superior"],
            "Ensino fundamental incompleto": ["fundamental"],
            "Ensino médio com curso técnico em Enfermagem": ["medio", "tecnico"],
            # "pós-graduação" contem "graduação", mas nao vira superior por acidente
            "Pós-graduação em Gestão": ["pos"],
            AUSENTE: [],
            "": [],
            None: [],
        }
        for texto, esperado in casos.items():
            with self.subTest(texto=texto):
                self.assertEqual(gerar_site.niveis_escolaridade(texto), esperado)

    def test_valores_de_remuneracao(self):
        casos = {
            "R$ 2.500,00": (2500.0, 2500.0),
            "De R$ 1.800,00 a R$ 3.200,50": (1800.0, 3200.5),
            "Até R$ 4.000,00": (None, 4000.0),
            AUSENTE: (None, None),
            "Não informado — faixa do certame de R$ 1.000 a R$ 9.000": (None, None),
            "R$ 3.000,00 (valor do último edital)": (None, None),
            "a combinar": (None, None),
        }
        for texto, esperado in casos.items():
            with self.subTest(texto=texto):
                self.assertEqual(gerar_site.valores_remuneracao(texto), esperado)

    def test_grupo_de_area(self):
        self.assertEqual(gerar_site.grupo_area("Educação infantil"), "Educação")
        self.assertEqual(gerar_site.grupo_area("Saúde da família"), "Saúde")
        self.assertEqual(gerar_site.grupo_area("Algo muito específico"), gerar_site.GRUPO_AREA_OUTRAS)
        self.assertIsNone(gerar_site.grupo_area(AUSENTE))


class TesteConversao(unittest.TestCase):
    def test_campos_originais_preservados_e_derivados_a_parte(self):
        reg = registro_base()
        conv = converter(reg)
        self.assertEqual(conv["id"], reg["id"])
        self.assertEqual(conv["arquivo"], "dados/concursos/abertos/pmx-2026-teste.json")
        self.assertEqual(conv["cargos"][0]["remuneracao"], "R$ 4.500,00")  # texto do edital intacto
        self.assertEqual(conv["cargos"][0]["remuneracao_min"], 4500.0)
        self.assertEqual(conv["remuneracao"]["minima"], None)  # numero curado nao e inventado
        self.assertEqual(conv["remuneracao_filtro"], {"minima": 4500.0, "maxima": 4500.0})
        self.assertEqual(conv["niveis"], ["superior"])
        self.assertEqual(conv["municipio_slug"], "vitoria")
        self.assertEqual(conv["abrangencia"], "municipal")
        self.assertEqual(conv["fontes"][0]["precedencia"], 1)

    def test_dado_ausente_continua_nao_informado(self):
        reg = registro_base(banca=None, validade="", jornada=None, orgao_sigla=None)
        reg["cargos"][0]["escolaridade"] = AUSENTE
        reg["escolaridade"] = AUSENTE
        conv = converter(reg)
        for campo in ("banca", "validade", "jornada", "orgao_sigla"):
            self.assertEqual(conv[campo], AUSENTE, campo)
        # Escolaridade nao informada nao vira nenhum nivel presumido.
        self.assertEqual(conv["niveis"], [])
        self.assertEqual(conv["cargos"][0]["niveis"], [])

    def test_remuneracao_de_outro_certame_fica_fora_do_filtro(self):
        reg = registro_base(status="previsto")
        reg["remuneracao"] = {"minima": 3000, "maxima": 5000, "descricao": "Valores do último edital (2019)."}
        conv = converter(reg)
        self.assertEqual(conv["remuneracao_filtro"], {"minima": None, "maxima": None})
        self.assertIn("remuneracao_referencia", [a["tipo"] for a in conv["alertas"]])

    def test_minimo_curado_sem_maximo_nao_recorre_aos_cargos(self):
        reg = registro_base()
        reg["remuneracao"] = {"minima": 2000, "maxima": None, "descricao": "x"}
        self.assertEqual(converter(reg)["remuneracao_filtro"], {"minima": 2000, "maxima": None})

    def test_abrangencia_estadual_e_diversos(self):
        self.assertEqual(converter(registro_base(municipio="Âmbito estadual (ES)"))["abrangencia"], "estadual")
        self.assertEqual(converter(registro_base(municipio="Diversos (ES)"))["abrangencia"], "diversos")


class TesteEventosEAlertas(unittest.TestCase):
    def test_eventos_confirmados_so_com_fonte_primaria(self):
        conv = converter(registro_base())
        tipos = [(e["tipo"], e["confirmada"]) for e in conv["eventos"]]
        self.assertEqual(tipos, [
            ("inscricao_inicio", True), ("inscricao_fim", True), ("prova", True),
        ])
        so_portal = registro_base(fontes=[{"titulo": "Portal", "url": "https://p.com", "tipo": "portal_concursos", "consultado_em": "2026-03-05"}])
        self.assertTrue(all(not e["confirmada"] for e in converter(so_portal)["eventos"]))

    def test_data_com_ressalva_nao_e_confirmada(self):
        reg = registro_base()
        reg["prova"]["observacao"] = "Data prevista no cronograma, sujeita a alteração"
        prova = [e for e in converter(reg)["eventos"] if e["tipo"] == "prova"][0]
        self.assertFalse(prova["confirmada"])

    def test_previsto_nunca_tem_data_confirmada(self):
        conv = converter(registro_base(status="previsto"))
        self.assertTrue(conv["eventos"])
        self.assertTrue(all(not e["confirmada"] for e in conv["eventos"]))

    def test_etapas_em_texto_livre_viram_eventos_nao_confirmados(self):
        reg = registro_base()
        reg["prova"]["outras_etapas"] = ["Prova de títulos em 10/05/2026", "Data inválida 31/02/2026"]
        etapas = [e for e in converter(reg)["eventos"] if e["tipo"] == "etapa"]
        self.assertEqual([e["data"] for e in etapas], ["2026-05-10"])
        self.assertFalse(etapas[0]["confirmada"])

    def test_sem_data_nao_ha_evento_inventado(self):
        reg = registro_base()
        reg["inscricoes"].update({"inicio": None, "fim": AUSENTE})
        reg["prova"]["objetiva"] = None
        self.assertEqual(converter(reg)["eventos"], [])

    def test_alerta_sem_fonte_primaria_e_divergencia(self):
        reg = registro_base(
            fontes=[{"titulo": "Jornal", "url": "https://j.com", "tipo": "imprensa", "consultado_em": "2026-03-05"}],
            observacoes="Há divergência entre o portal e o jornal quanto às vagas.",
        )
        tipos = {a["tipo"] for a in converter(reg)["alertas"]}
        self.assertEqual(tipos, {"sem_fonte_primaria", "divergencia"})
        self.assertEqual(converter(registro_base())["alertas"], [])


class TesteIndicadores(unittest.TestCase):
    def test_contagens_na_data_de_referencia(self):
        aberto = converter(registro_base())  # fim 20/03: encerra em 10 dias
        encerrando = converter(registro_base(id="b"))
        encerrando["inscricoes"]["fim"] = "2026-03-15"
        seletivo = converter(registro_base(id="c", tipo="processo_seletivo_simplificado"))
        seletivo["vagas_imediatas_total"] = None
        encerrado = converter(registro_base(id="d", status="inscricoes_encerradas"))
        encerrado["inscricoes"]["fim"] = "2026-02-01"
        encerrado["prova"]["objetiva"] = "2026-02-20"
        previsto = converter(registro_base(id="e", status="previsto", publicacao=None))
        autorizado = converter(registro_base(id="f", status="autorizado", publicacao=None))
        venceu = converter(registro_base(id="g"))  # status aberto, mas o prazo passou
        venceu["inscricoes"]["fim"] = "2026-03-09"
        r = gerar_site.indicadores([aberto, encerrando, seletivo, encerrado, previsto, autorizado, venceu], REF)
        self.assertEqual(r["concursos_abertos"], 2)
        self.assertEqual(r["seletivos_abertos"], 1)
        self.assertEqual(r["encerrando_7_dias"], 1)
        self.assertEqual(r["previstos"], 1)
        self.assertEqual(r["autorizados"], 1)
        self.assertEqual(r["vagas_imediatas_abertas"], 6)  # seletivo sem total nao soma nada
        # Prova no futuro de todos menos o encerrado (20/02).
        self.assertEqual(r["proximas_provas"], 6)
        self.assertEqual(r["total_registros"], 7)


class TesteDescobertasNoSite(unittest.TestCase):
    def test_situacoes_e_quarentena(self):
        bruto = {
            "gerado_em": "2026-03-10T11:00:00+00:00",
            "janela_dias": 90,
            "achados": [
                {"chave": "a", "categoria": "oportunidade", "titulo": "Novo", "ultima_deteccao": "2026-03-10"},
                {"chave": "b", "categoria": "oportunidade", "no_repositorio": True, "registro_repositorio": "existe", "ultima_deteccao": "2026-03-09"},
                {"chave": "c", "categoria": "oportunidade", "no_repositorio": True, "registro_repositorio": "sumiu"},
                {"chave": "d", "categoria": "oportunidade", "ausente_na_fonte": True},
                {"chave": "e", "categoria": "ato_diario", "ausente_na_fonte": True},
                {"chave": "f", "categoria": "ato_diario", "titulo": "x" * 500},
            ],
        }
        r = gerar_site.resumir_descobertas(bruto, REF, {"existe"})
        por_chave = {i["chave"]: i for i in r["itens"]}
        self.assertEqual(por_chave["a"]["situacao"], "pendente")
        self.assertEqual(por_chave["b"]["situacao"], "relacionado")
        self.assertEqual(por_chave["b"]["registro_repositorio"], "existe")
        self.assertIsNone(por_chave["c"]["registro_repositorio"])  # sem link quebrado
        self.assertEqual(por_chave["d"]["situacao"], "ausente")
        self.assertNotIn("e", por_chave)  # ato que saiu da fonte: so na contagem
        self.assertEqual(r["contagem"]["ato_diario"], {"ausente": 1, "pendente": 1})
        self.assertLessEqual(len(por_chave["f"]["titulo"]), gerar_site.LIMITE_TITULO_ACHADO)
        self.assertEqual(r["itens"][0]["chave"], "a")  # pendentes primeiro
        self.assertIn("Não são dados conferidos", r["aviso"])

    def test_nenhum_achado_vira_registro(self):
        dados = gerar_site.gerar_dados(REF, com_git=False)
        ids = {r["id"] for nome in ("concursos.json", "processos-seletivos.json") for r in dados[nome]["registros"]}
        chaves = {i["chave"] for i in dados["descobertas.json"]["itens"]}
        self.assertFalse(ids & chaves)
        self.assertEqual(len(ids), len(comum.carregar_registros()))


class TesteConsultaOkDoColetor(unittest.TestCase):
    def test_data_da_ultima_consulta_boa_e_herdada(self):
        anterior = {
            "gerado_em": "2026-03-09",
            "fontes_consultadas": [
                {"id": "a", "status": "ok"},
                {"id": "b", "status": "erro", "ultima_consulta_ok": "2026-03-01"},
                {"id": "c", "status": "erro"},
                {"id": "d", "status": "ok", "ultima_consulta_ok": "2026-03-08"},
                "lixo",
            ],
        }
        self.assertEqual(
            coletar.consultas_ok_anteriores(anterior),
            {"a": "2026-03-09", "b": "2026-03-01", "d": "2026-03-08"},
        )
        self.assertEqual(coletar.consultas_ok_anteriores({}), {})
        self.assertEqual(coletar.consultas_ok_anteriores(None), {})


class TesteDadosReais(unittest.TestCase):
    """Os JSONs gerados a partir do repositorio de verdade."""

    @classmethod
    def setUpClass(cls):
        cls.ref = comum.hoje()
        cls.dados = gerar_site.gerar_dados(cls.ref, com_git=False)
        cls.registros = cls.dados["concursos.json"]["registros"] + cls.dados["processos-seletivos.json"]["registros"]

    def test_ids_unicos_e_campos_derivados(self):
        ids = [r["id"] for r in self.registros]
        self.assertEqual(len(ids), len(set(ids)))
        obrigatorios = {"arquivo", "abrangencia", "niveis", "area_grupos", "remuneracao_filtro", "eventos", "alertas", "cargos", "fontes"}
        for r in self.registros:
            self.assertFalse(obrigatorios - set(r), r["id"])
            self.assertTrue(os.path.exists(os.path.join(comum.RAIZ, r["arquivo"])), r["arquivo"])

    def test_json_serializavel_e_versionado(self):
        for nome, conteudo in self.dados.items():
            with self.subTest(nome=nome):
                texto = json.dumps(conteudo, ensure_ascii=False)
                self.assertEqual(json.loads(texto), conteudo)
                self.assertEqual(conteudo.get("versao"), gerar_site.VERSAO_FORMATO)

    def test_resumo_bate_com_os_registros(self):
        resumo = self.dados["resumo.json"]
        abertos = [r for r in self.registros if comum.esta_aberto(r, self.ref)]
        self.assertEqual(resumo["concursos_abertos"] + resumo["seletivos_abertos"], len(abertos))
        self.assertEqual(resumo["total_registros"], len(self.registros))

    def test_links_dos_registros_sao_http(self):
        for r in self.registros:
            for url in [*(r["links"] or {}).values(), *(f["url"] for f in r["fontes"])]:
                if url and url != AUSENTE:
                    self.assertRegex(url, r"^https?://", r["id"])

    def test_atualizacao_distingue_as_datas(self):
        at = self.dados["atualizacao.json"]
        for chave in ("gerado_em", "ultima_coleta", "verificacao_mais_recente", "fontes_coleta", "catalogo", "cobertura_municipios"):
            self.assertIn(chave, at)
        self.assertEqual(at["catalogo"]["total"], len(at["catalogo"]["fontes"]))
        precedencias = [f["precedencia"] for f in at["catalogo"]["fontes"]]
        self.assertEqual(precedencias, sorted(precedencias))

    def test_sem_credenciais_nos_dados(self):
        texto = json.dumps(self.dados, ensure_ascii=False)
        padrao = re.compile(r"SMTP_|password|ghp_[A-Za-z0-9]|github_pat_|secrets\.|api[_-]?key", re.I)
        achado = padrao.search(texto)
        self.assertIsNone(achado, achado and texto[max(0, achado.start() - 60):achado.end() + 60])


class TesteSiteMontado(unittest.TestCase):
    """O site completo, montado num diretorio temporario."""

    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp(prefix="site-teste-")
        cls.saida = os.path.join(cls.dir, "_site")
        cls.versao = "202603101100-teste123"
        dados = gerar_site.gerar_dados(REF, com_git=False)
        gerar_site.montar_site(cls.saida, dados, cls.versao)
        with open(os.path.join(cls.saida, "index.html"), encoding="utf-8") as fh:
            cls.index = fh.read()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def arquivos(self, *extensoes):
        for pasta, _, nomes in os.walk(self.saida):
            for nome in nomes:
                if nome.endswith(extensoes):
                    yield os.path.join(pasta, nome)

    def test_marcadores_substituidos(self):
        for marcador in ("__VERSAO__", "__IMPORTMAP__", "__HASHES_SCRIPTS__"):
            self.assertNotIn(marcador, self.index)
        with open(os.path.join(self.saida, "sw.js"), encoding="utf-8") as fh:
            sw = fh.read()
        self.assertNotIn("__VERSAO__", sw)
        self.assertIn(self.versao, sw)

    def test_hashes_da_csp_batem_com_os_scripts(self):
        csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', self.index).group(1)
        corpos = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", self.index, flags=re.S)
        self.assertGreaterEqual(len(corpos), 2)  # tema inicial + import map
        for corpo in corpos:
            h = base64.b64encode(hashlib.sha256(corpo.encode("utf-8")).digest()).decode()
            self.assertIn("'sha256-%s'" % h, csp)
        self.assertNotIn("unsafe-inline' 'unsafe-eval", csp)
        self.assertNotIn("script-src 'self' 'unsafe-inline'", csp)

    def test_import_map_cobre_todos_os_modulos(self):
        mapa = json.loads(re.search(r'<script type="importmap">(.*?)</script>', self.index, re.S).group(1))
        modulos = {
            "./" + os.path.relpath(p, self.saida).replace(os.sep, "/")
            for p in self.arquivos(".js") if "/assets/js/" in p.replace(os.sep, "/")
        }
        self.assertEqual(set(mapa["imports"]), modulos)
        for destino in mapa["imports"].values():
            self.assertTrue(destino.endswith("?v=" + self.versao))

    def test_importacoes_relativas_existem(self):
        padrao = re.compile(r"""(?:from\s+|import\s*\(\s*)['"](\.{1,2}/[^'"]+)['"]""")
        for caminho in self.arquivos(".js"):
            with open(caminho, encoding="utf-8") as fh:
                texto = fh.read()
            for rel in padrao.findall(texto):
                alvo = os.path.normpath(os.path.join(os.path.dirname(caminho), rel))
                self.assertTrue(os.path.exists(alvo), "%s importa %s" % (caminho, rel))

    def test_caminhos_relativos_para_pages_de_projeto(self):
        # O site sai em https://<usuario>.github.io/<repositorio>/: caminho que
        # comeca com "/" apontaria para a raiz do dominio e quebraria.
        absoluto = re.compile(r"""(?:src|href|action)=["']/(?!/)|url\(\s*['"]?/(?!/)|fetch\(\s*['"]/(?!/)|register\(\s*['"]/""")
        for caminho in self.arquivos(".html", ".js", ".css", ".webmanifest"):
            with open(caminho, encoding="utf-8") as fh:
                texto = fh.read()
            self.assertIsNone(absoluto.search(texto), caminho)
        with open(os.path.join(self.saida, "manifest.webmanifest"), encoding="utf-8") as fh:
            manifesto = json.load(fh)
        self.assertEqual(manifesto["start_url"], "./")
        self.assertEqual(manifesto["scope"], "./")

    def test_arquivos_de_desenvolvimento_fora_do_site(self):
        self.assertFalse(os.path.exists(os.path.join(self.saida, "testes")))
        self.assertFalse(os.path.exists(os.path.join(self.saida, "README.md")))
        self.assertTrue(os.path.exists(os.path.join(self.saida, ".nojekyll")))
        for nome in ("concursos.json", "processos-seletivos.json", "resumo.json", "atualizacao.json",
                     "municipios.json", "descobertas.json", "alteracoes.json"):
            self.assertTrue(os.path.exists(os.path.join(self.saida, "dados", nome)), nome)

    def test_todas_as_telas_da_navegacao_existem(self):
        with open(os.path.join(self.saida, "assets", "js", "app.js"), encoding="utf-8") as fh:
            app = fh.read()
        telas = set(re.findall(r"import\('\./telas/([a-z-]+)\.js'\)", app))
        self.assertGreaterEqual(len(telas), 10)
        for tela in telas:
            self.assertTrue(os.path.exists(os.path.join(self.saida, "assets", "js", "telas", tela + ".js")), tela)

    def test_frontend_nao_le_o_readme_nem_apis_externas(self):
        externo = re.compile(r"""fetch\(\s*['"`]https?://""")
        for caminho in self.arquivos(".js"):
            with open(caminho, encoding="utf-8") as fh:
                texto = fh.read()
            self.assertNotIn("README.md", texto.replace("README.md do repositório", ""), caminho)
            self.assertIsNone(externo.search(texto), caminho)


class TesteWorkflowDoSite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(comum.RAIZ, ".github", "workflows", "site.yml"), encoding="utf-8") as fh:
            cls.texto = fh.read()
        with open(os.path.join(comum.RAIZ, ".github", "workflows", "monitoramento.yml"), encoding="utf-8") as fh:
            cls.monitoramento = fh.read()

    def test_publica_depois_do_monitoramento(self):
        nome = re.search(r"^name:\s*(.+)$", self.monitoramento, re.M).group(1).strip()
        self.assertIn('workflows: ["%s"]' % nome, self.texto)
        self.assertIn("github.event.workflow_run.conclusion == 'success'", self.texto)
        self.assertIn("actions/deploy-pages@", self.texto)
        self.assertIn("python3 ferramentas/gerar_site.py", self.texto)
        self.assertIn('node --test "site/testes/*.test.mjs"', self.texto)

    def test_permissoes_minimas_e_sem_segredos(self):
        self.assertIn("pages: write", self.texto)
        self.assertIn("id-token: write", self.texto)
        self.assertNotIn("contents: write", self.texto)
        self.assertNotIn("secrets.", self.texto)


if __name__ == "__main__":
    unittest.main(verbosity=2)
