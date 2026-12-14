"""Gera o portal estatico (GitHub Pages) a partir dos registros de dados/.

O site nao tem backend: e uma aplicacao estatica em site/ que le arquivos JSON
gerados aqui. Esta ferramenta e o UNICO ponto que transforma o dado curado em
dado de interface, e por isso segue as mesmas regras do resto do repositorio:

* a fonte da verdade continua sendo dados/ (um arquivo por oportunidade). Nada
  aqui inventa informacao: campo ausente continua "não informado" ou null, e o
  que e derivado (nivel de escolaridade, grupo de area, valor numerico de um
  salario escrito por extenso) vem marcado como derivado e nunca substitui o
  texto original, que segue indo para a interface;
* descobertas/ continua sendo QUARENTENA. O resumo gerado para o site mantem a
  separacao entre registro conferido e achado automatico, e nenhum achado vira
  oportunidade;
* nenhuma dependencia externa: biblioteca padrao do Python 3.

Uso:

    python3 ferramentas/gerar_site.py                 # monta _site/ completo
    python3 ferramentas/gerar_site.py --saida /tmp/x  # outro diretorio
    python3 ferramentas/gerar_site.py --somente-dados # so _site/dados/*.json

Arquivos de dados gerados (em <saida>/dados/):

    concursos.json            registros de concurso publico, ja convertidos
    processos-seletivos.json  registros de processo seletivo simplificado
    descobertas.json          resumo da quarentena (sem o historico bruto)
    resumo.json               indicadores calculados na data de referencia
    atualizacao.json          quando e como a base foi atualizada, por fonte
    municipios.json           cadastro enxuto dos 78 municipios, para filtros
    alteracoes.json           mudancas de campo apuradas no historico do git
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import comum  # noqa: E402

DIR_SITE = os.path.join(comum.RAIZ, "site")
CAMINHO_DESCOBERTAS = os.path.join(comum.RAIZ, "descobertas", "descobertas.json")
CAMINHO_FONTES = os.path.join(comum.RAIZ, "fontes", "fontes.json")
SAIDA_PADRAO = os.path.join(comum.RAIZ, "_site")

# Versao do formato dos JSONs do site. O frontend confere este numero e avisa
# quando o dado e de um formato que ele nao conhece (cache velho de navegador).
VERSAO_FORMATO = 1

# Ordem de precedencia das fontes, a mesma de dados/ESQUEMA.md e do README:
# oficial, diario oficial, banca, portal de concursos, imprensa.
PRECEDENCIA_FONTE = {
    "oficial": 1,
    "diario_oficial": 2,
    "banca": 3,
    "portal_concursos": 4,
    "imprensa": 5,
}
TIPOS_FONTE_PRIMARIA = {"oficial", "diario_oficial", "banca"}

ROTULOS_STATUS = {
    "previsto": "Previsto",
    "autorizado": "Autorizado",
    "edital_publicado": "Edital publicado",
    "inscricoes_abertas": "Inscrições abertas",
    "inscricoes_encerradas": "Inscrições encerradas",
    "prova_realizada": "Prova realizada",
    "homologado": "Homologado",
    "cancelado": "Cancelado",
}

# Janela, em dias, dos indicadores calculados aqui. O frontend recalcula os
# mesmos indicadores com a data do navegador; estes valores existem para o
# resumo.json ser conferivel e para os testes.
JANELA_ENCERRANDO = 7
JANELA_RECENTE = 30

# Quantos dias sem nova coleta tornam o dado "desatualizado" na interface.
DIAS_PARA_DESATUALIZADO = 2

# Titulos de ato de diario sao trechos de texto corrido: corta para a lista.
LIMITE_TITULO_ACHADO = 220

# Historico do git: ate quantos dias para tras e quantas alteracoes no maximo.
JANELA_ALTERACOES = 180
LIMITE_ALTERACOES = 600

# --------------------------------------------------------------- derivacoes

# Nivel de escolaridade a partir do texto do edital. Uma lista, porque um
# cargo pode aceitar mais de um nivel ("nível médio/técnico"). Texto que nao
# casa com nada resulta em lista VAZIA: o filtro trata como "não informado" e
# nunca presume um nivel.
_PADROES_NIVEL = [
    ("pos", re.compile(r"\bpos[- ]?gradua|especializa|mestrado|doutorado|residencia (medica|multi)")),
    ("superior", re.compile(r"\bsuperior\b|graduad|graduacao|licenciatura|bacharel|tecnolog")),
    ("tecnico", re.compile(r"\btecnic")),
    ("medio", re.compile(r"\bmedio\b|\bnormal\b|magisterio")),
    ("fundamental", re.compile(r"fundamental|\bseries iniciais\b|\d\S* serie\b|alfabetizad")),
]
ROTULOS_NIVEL = {
    "fundamental": "Ensino fundamental",
    "medio": "Ensino médio",
    "tecnico": "Ensino técnico",
    "superior": "Ensino superior",
    "pos": "Pós-graduação",
}
ORDEM_NIVEL = ["fundamental", "medio", "tecnico", "superior", "pos"]


def niveis_escolaridade(texto) -> list:
    """Niveis citados no texto de escolaridade, na ordem do mais baixo ao mais
    alto. 'não informado', vazio ou texto sem nivel reconhecivel -> []."""
    if not texto or texto == comum.AUSENTE:
        return []
    norm = comum.normalizar(texto)
    # "pos-graduacao" contem "graduacao": sem tirar o trecho de pos antes,
    # todo cargo de especialista ganharia "superior" duas vezes por acidente
    # (o que e verdade, mas por motivo errado). Superior continua valendo
    # quando o texto cita graduacao fora do trecho de pos.
    achados = set()
    for nivel, padrao in _PADROES_NIVEL:
        if padrao.search(norm):
            achados.add(nivel)
            if nivel == "pos":
                norm = re.sub(r"\bpos[- ]?graduac\w*", " ", norm)
    # "nível médio técnico" e "médio com curso técnico" descrevem o ensino
    # tecnico de nivel medio: os dois niveis ficam, e o filtro por "técnico"
    # e por "médio" encontram o cargo — que e o que o candidato espera.
    return [n for n in ORDEM_NIVEL if n in achados]


# Grupo de area: as 85 areas livres dos registros viram ~15 grupos estaveis
# para o filtro. A area original continua no registro e na busca.
_GRUPOS_AREA = [
    ("Educação", r"educa|ensino|pedagog|escolar|magisterio|alfabetiza"),
    ("Saúde", r"saude|medicin|enfermag|odonto|farmac|nutri|psicolog|fisioter|laborat|samu|emulti|urgencia|hospital"),
    ("Segurança pública", r"seguranca publica|policia|pericia|defesa civil|bombeiro|guarda|investiga|prisional"),
    ("Tecnologia da informação", r"tecnologia da informacao|\bti\b|informatica|sistemas|desenvolv"),
    ("Assistência social", r"assistencia social|servico social|social"),
    ("Jurídica", r"juridic|direito|procurad|advoca"),
    ("Fiscalização e tributação", r"fiscaliza|tribut|auditor|controle interno|regulacao|defesa do consumidor"),
    ("Finanças e contabilidade", r"contab|financ|bancari|credito|seguros|previdenc|orcament"),
    ("Engenharia e obras", r"engenharia|obras|infraestrutura|manutencao predial|ordenamento urbano|arquitet"),
    ("Meio ambiente e agricultura", r"meio ambiente|ambiental|agricult|agropecu|veterinari|florest"),
    ("Saneamento", r"saneamento|agua|esgoto"),
    ("Transporte e trânsito", r"transporte|transito|motorista|condutor"),
    ("Serviços gerais e urbanos", r"servicos gerais|servicos urbanos|limpeza|conservacao|manutencao|zeladoria"),
    ("Administração", r"administra|gestao|recursos humanos|legislativ|atendimento|comunicacao|secretari"),
    ("Esporte e cultura", r"esporte|cultura|turismo|lazer"),
]
_GRUPOS_AREA = [(nome, re.compile(p)) for nome, p in _GRUPOS_AREA]
GRUPO_AREA_OUTRAS = "Outras áreas"


def grupo_area(area) -> str | None:
    """Grupo estavel da area de um cargo, ou None quando a area nao e informada."""
    if not area or area == comum.AUSENTE:
        return None
    norm = comum.normalizar(area)
    for nome, padrao in _GRUPOS_AREA:
        if padrao.search(norm):
            return nome
    return GRUPO_AREA_OUTRAS


_PADRAO_REAIS = re.compile(r"R\$\s*([0-9]{1,3}(?:\.[0-9]{3})*(?:,[0-9]{1,2})?|[0-9]+(?:,[0-9]{1,2})?)")
# Remuneracao que o proprio registro marca como NAO sendo do certame: o valor
# fica fora de qualquer filtro numerico (o texto segue visivel na pagina).
_REMUNERACAO_ALHEIA = re.compile(r"ultimo edital|edital anterior|certame anterior|referencia anterior")


def valores_remuneracao(texto):
    """(minimo, maximo) numericos citados no texto de remuneracao de um CARGO.

    Serve so para filtrar e ordenar: o texto do edital continua sendo o que a
    interface mostra. Devolve (None, None) quando nao ha valor em reais ou
    quando o texto declara que o valor e de outro certame. "Até R$ X" devolve
    (None, X): nao ha piso conhecido.
    """
    if not texto or texto == comum.AUSENTE:
        return (None, None)
    norm = comum.normalizar(texto)
    # "não informado — faixa do certame de R$ X a R$ Y": o valor DO CARGO nao
    # e informado, e a faixa citada e de outro recorte. Fica fora do filtro.
    if _REMUNERACAO_ALHEIA.search(norm) or norm.startswith("nao informado"):
        return (None, None)
    valores = []
    for bruto in _PADRAO_REAIS.findall(texto):
        try:
            valores.append(float(bruto.replace(".", "").replace(",", ".")))
        except ValueError:
            continue
    valores = [v for v in valores if v >= 100]  # descarta "R$ 1" de ruido
    if not valores:
        return (None, None)
    if norm.startswith("ate "):
        return (None, max(valores))
    return (valores[0], max(valores))


def abrangencia(registro, indice):
    """('municipal'|'estadual'|'diversos'|'indeterminado', slug|None)."""
    municipio = registro.get("municipio") or ""
    if municipio.startswith("Âmbito estadual"):
        return ("estadual", None)
    if municipio.startswith("Diversos (ES)"):
        return ("diversos", None)
    if not municipio or municipio == comum.AUSENTE:
        return ("indeterminado", None)
    s, _origem = comum.resolver_municipio(municipio, indice)
    return ("municipal", s) if s else ("indeterminado", None)


_DATA_BR = re.compile(r"\b([0-3]?\d)/([01]?\d)/(20\d\d)\b")
# Palavras que, no texto de observacao, indicam que a data nao foi conferida
# no edital oficial ou e apenas prevista.
_RESSALVA_DATA = re.compile(
    r"previst|provavel|estimad|nao conferid|nao confirmad|a confirmar|segundo (o )?portal|"
    r"informad[ao] por portal|sujeit[ao] a alteracao|aguarda|indicativ"
)


def _data_confirmada(registro, observacao) -> bool:
    if not any(f.get("tipo") in TIPOS_FONTE_PRIMARIA for f in registro.get("fontes") or []):
        return False
    return not _RESSALVA_DATA.search(comum.normalizar(observacao or ""))


def eventos(registro):
    """Datas do calendario de um registro. So datas que estao no registro:
    inscricoes.inicio, inscricoes.fim, prova.objetiva e datas dd/mm/aaaa
    escritas em prova.outras_etapas. Estas ultimas sao sempre 'não confirmada',
    porque vem de texto livre."""
    ins = registro.get("inscricoes") or {}
    prova = registro.get("prova") or {}
    status = registro.get("status")
    previsto = status in {"previsto", "autorizado"}
    saida = []
    if comum.data_ou_none(ins.get("inicio")):
        saida.append({
            "data": ins["inicio"],
            "tipo": "inscricao_inicio",
            "titulo": "Início das inscrições",
            "confirmada": (not previsto) and _data_confirmada(registro, ins.get("observacao")),
        })
    if comum.data_ou_none(ins.get("fim")):
        saida.append({
            "data": ins["fim"],
            "tipo": "inscricao_fim",
            "titulo": "Fim das inscrições",
            "confirmada": (not previsto) and _data_confirmada(registro, ins.get("observacao")),
        })
    if comum.data_ou_none(prova.get("objetiva")):
        saida.append({
            "data": prova["objetiva"],
            "tipo": "prova",
            "titulo": "Prova objetiva",
            "confirmada": (not previsto) and _data_confirmada(registro, prova.get("observacao")),
        })
    vistos = {e["data"] for e in saida}
    for etapa in prova.get("outras_etapas") or []:
        for dia, mes, ano in _DATA_BR.findall(etapa or ""):
            try:
                data = dt.date(int(ano), int(mes), int(dia)).isoformat()
            except ValueError:
                continue
            if data in vistos:
                continue
            vistos.add(data)
            titulo = etapa if len(etapa) <= 120 else etapa[:117].rstrip() + "..."
            saida.append({
                "data": data,
                "tipo": "etapa",
                "titulo": titulo,
                "confirmada": False,
            })
    return sorted(saida, key=lambda e: e["data"])


def alertas(registro):
    """Avisos de transparencia exibidos na pagina da oportunidade. Nenhum deles
    altera o dado: so dizem ao leitor o quanto confiar nele."""
    saida = []
    fontes = registro.get("fontes") or []
    if not any(f.get("tipo") in TIPOS_FONTE_PRIMARIA for f in fontes):
        saida.append({
            "tipo": "sem_fonte_primaria",
            "texto": "Nenhuma fonte oficial, de diário oficial ou de banca: os dados vêm apenas de portais ou da imprensa. Confira no edital antes de se inscrever.",
        })
    obs = comum.normalizar(registro.get("observacoes") or "")
    if re.search(r"diverg|discrep|conflit|diferente d|nao bate|inconsisten", obs):
        saida.append({
            "tipo": "divergencia",
            "texto": "Há divergência entre fontes registrada nas observações deste registro.",
        })
    if re.search(r"nao conferid|nao confirmad|a confirmar|conferir no", obs):
        saida.append({
            "tipo": "nao_conferido",
            "texto": "Parte das informações ainda não foi conferida no edital oficial (detalhes nas observações).",
        })
    if remuneracao_alheia(registro):
        saida.append({
            "tipo": "remuneracao_referencia",
            "texto": "A remuneração indicada é de referência (de edital anterior), não do certame anunciado.",
        })
    return saida


def remuneracao_alheia(registro) -> bool:
    """True quando o proprio registro diz que a remuneracao citada e de outro
    certame (ex.: valor do ultimo edital, para um concurso apenas previsto)."""
    rem = comum.normalizar((registro.get("remuneracao") or {}).get("descricao") or "")
    return bool(_REMUNERACAO_ALHEIA.search(rem))


def remuneracao_filtro(registro, cargos):
    """(minimo, maximo) usados SO para filtrar e ordenar por salario.

    Usa remuneracao.minima/maxima do registro (numeros curados). Quando o
    registro nao os tem, usa os valores lidos do texto de cada cargo. Quando o
    registro declara que o valor e de outro certame, nao ha valor: um concurso
    previsto nao pode aparecer num filtro "a partir de R$ 4.000" por causa do
    salario do edital anterior.
    """
    if remuneracao_alheia(registro):
        return {"minima": None, "maxima": None}
    rem = registro.get("remuneracao") or {}
    minimo, maximo = rem.get("minima"), rem.get("maxima")
    # So recorre aos cargos quando o registro nao tem NENHUM dos dois: um
    # maximo null ao lado de um minimo preenchido pode ser decisao de curadoria
    # (ex.: teto da fonte com erro tipografico, descartado de proposito).
    if minimo is None and maximo is None:
        minimos = [c["remuneracao_min"] for c in cargos if c["remuneracao_min"] is not None]
        maximos = [c["remuneracao_max"] for c in cargos if c["remuneracao_max"] is not None]
        minimo = min(minimos) if minimos else None
        maximo = max(maximos) if maximos else None
    return {"minima": minimo, "maxima": maximo}


def _fonte_site(fonte):
    tipo = fonte.get("tipo")
    return {
        "titulo": fonte.get("titulo") or comum.AUSENTE,
        "url": fonte.get("url") or "",
        "tipo": tipo,
        "precedencia": PRECEDENCIA_FONTE.get(tipo, 9),
        "consultado_em": fonte.get("consultado_em"),
    }


def converter_registro(caminho_relativo, registro, indice):
    """Registro de dados/ -> registro de interface.

    Os campos do esquema seguem com os mesmos nomes e valores (o frontend
    mostra 'não informado' onde o registro diz isso). O que e derivado vai
    em campos com nome proprio, nunca sobrescrevendo o original.
    """
    escopo, mun_slug = abrangencia(registro, indice)
    cargos = []
    for cargo in registro.get("cargos") or []:
        minimo, maximo = valores_remuneracao(cargo.get("remuneracao"))
        cargos.append({
            "nome": cargo.get("nome") or comum.AUSENTE,
            "area": cargo.get("area") or comum.AUSENTE,
            "area_grupo": grupo_area(cargo.get("area")),
            "vagas_imediatas": cargo.get("vagas_imediatas"),
            "cadastro_reserva": cargo.get("cadastro_reserva"),
            "escolaridade": cargo.get("escolaridade") or comum.AUSENTE,
            "niveis": niveis_escolaridade(cargo.get("escolaridade")),
            "requisitos": cargo.get("requisitos") or comum.AUSENTE,
            "remuneracao": cargo.get("remuneracao") or comum.AUSENTE,
            "remuneracao_min": minimo,
            "remuneracao_max": maximo,
            "jornada": cargo.get("jornada") or comum.AUSENTE,
        })

    niveis = set(niveis_escolaridade(registro.get("escolaridade")))
    for cargo in cargos:
        niveis.update(cargo["niveis"])
    grupos = sorted({c["area_grupo"] for c in cargos if c["area_grupo"]})

    fontes = sorted(
        (_fonte_site(f) for f in registro.get("fontes") or []),
        key=lambda f: (f["precedencia"], f["titulo"]),
    )

    return {
        "id": registro.get("id"),
        "arquivo": "dados/" + caminho_relativo.replace(os.sep, "/"),
        "tipo": registro.get("tipo"),
        "orgao": registro.get("orgao") or comum.AUSENTE,
        "orgao_sigla": registro.get("orgao_sigla") or comum.AUSENTE,
        "esfera": registro.get("esfera"),
        "municipio": registro.get("municipio") or comum.AUSENTE,
        "municipio_slug": mun_slug,
        "abrangencia": escopo,
        "status": registro.get("status"),
        "status_rotulo": ROTULOS_STATUS.get(registro.get("status"), comum.AUSENTE),
        "regime": registro.get("regime") or "nao_informado",
        "banca": registro.get("banca") or comum.AUSENTE,
        "edital_numero": registro.get("edital_numero") or comum.AUSENTE,
        "publicacao": registro.get("publicacao"),
        "validade": registro.get("validade") or comum.AUSENTE,
        "escolaridade": registro.get("escolaridade") or comum.AUSENTE,
        "niveis": [n for n in ORDEM_NIVEL if n in niveis],
        "areas": sorted({c["area"] for c in cargos if c["area"] != comum.AUSENTE}),
        "area_grupos": grupos,
        "vagas_imediatas_total": registro.get("vagas_imediatas_total"),
        "cadastro_reserva": registro.get("cadastro_reserva"),
        "remuneracao": {
            "minima": (registro.get("remuneracao") or {}).get("minima"),
            "maxima": (registro.get("remuneracao") or {}).get("maxima"),
            "descricao": (registro.get("remuneracao") or {}).get("descricao") or comum.AUSENTE,
        },
        "remuneracao_filtro": remuneracao_filtro(registro, cargos),
        "beneficios": list(registro.get("beneficios") or []),
        "jornada": registro.get("jornada") or comum.AUSENTE,
        "inscricoes": dict(registro.get("inscricoes") or {}),
        "prova": {
            "objetiva": (registro.get("prova") or {}).get("objetiva"),
            "outras_etapas": list((registro.get("prova") or {}).get("outras_etapas") or []),
            "observacao": (registro.get("prova") or {}).get("observacao") or comum.AUSENTE,
        },
        "links": dict(registro.get("links") or {}),
        "fontes": fontes,
        "historico_status": list(registro.get("historico_status") or []),
        "ultima_verificacao": registro.get("ultima_verificacao"),
        "ultima_atualizacao": registro.get("ultima_atualizacao"),
        "observacoes": registro.get("observacoes") or comum.AUSENTE,
        "cargos": cargos,
        "eventos": eventos(registro),
        "alertas": alertas(registro),
        "primeiro_registro": _primeiro_registro(registro),
    }


def _primeiro_registro(registro):
    """Data mais antiga da trilha historico_status: quando a oportunidade
    entrou no radar do repositorio (ou do certame, para previstos)."""
    datas = sorted(
        h.get("data") for h in registro.get("historico_status") or [] if h.get("data")
    )
    return datas[0] if datas else registro.get("ultima_atualizacao")


# ------------------------------------------------------------- indicadores


def esta_aberto(reg, referencia) -> bool:
    """Mesma regra de comum.esta_aberto, sobre o registro convertido."""
    return comum.esta_aberto(reg, referencia)


def indicadores(registros, referencia):
    """Numeros da pagina inicial na data de referencia. O frontend recalcula
    com a data do navegador usando EXATAMENTE as mesmas regras (ver
    site/assets/js/modelo.js, funcao indicadores); os testes conferem os dois lados."""
    concursos = [r for r in registros if r["tipo"] == "concurso_publico"]
    seletivos = [r for r in registros if r["tipo"] == "processo_seletivo_simplificado"]
    abertos = [r for r in registros if esta_aberto(r, referencia)]

    def encerra_em(r):
        return comum.dias_para_encerrar(r, referencia)

    encerrando = [r for r in abertos if encerra_em(r) is not None and 0 <= encerra_em(r) <= JANELA_ENCERRANDO]
    limite_recente = referencia - dt.timedelta(days=JANELA_RECENTE)
    recentes = [
        r for r in registros
        if r["status"] not in {"previsto", "autorizado"}
        and (comum.data_ou_none(r.get("publicacao")) or comum.data_ou_none(r.get("primeiro_registro")) or dt.date.min) >= limite_recente
    ]
    proximas_provas = [
        r for r in registros
        if r["status"] != "cancelado"
        and comum.data_ou_none(r["prova"].get("objetiva"))
        and comum.data_ou_none(r["prova"]["objetiva"]) >= referencia
    ]
    vagas = sum(r.get("vagas_imediatas_total") or 0 for r in abertos)
    return {
        "referencia": referencia.isoformat(),
        "concursos_abertos": sum(1 for r in abertos if r["tipo"] == "concurso_publico"),
        "seletivos_abertos": sum(1 for r in abertos if r["tipo"] == "processo_seletivo_simplificado"),
        "encerrando_7_dias": len(encerrando),
        "editais_recentes": len(recentes),
        "autorizados": sum(1 for r in concursos if r["status"] == "autorizado"),
        "previstos": sum(1 for r in concursos if r["status"] == "previsto"),
        "vagas_imediatas_abertas": vagas,
        "proximas_provas": len(proximas_provas),
        "total_registros": len(registros),
        "total_concursos": len(concursos),
        "total_seletivos": len(seletivos),
    }


# ------------------------------------------------------------- descobertas


def carregar_descobertas():
    try:
        with open(CAMINHO_DESCOBERTAS, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def situacao_achado(achado) -> str:
    """Um dos quatro estados que a interface distingue para um achado:

    relacionado   casou com um registro curado de dados/
    ausente       a fonte respondeu e ja nao lista o achado
    pendente      aguardando conferencia humana
    """
    if achado.get("no_repositorio"):
        return "relacionado"
    if achado.get("ausente_na_fonte"):
        return "ausente"
    return "pendente"


def _texto_curto(texto, limite=LIMITE_TITULO_ACHADO):
    texto = re.sub(r"\s+", " ", texto or "").strip()
    return texto if len(texto) <= limite else texto[: limite - 3].rstrip() + "..."


def resumir_descobertas(dados, referencia, ids_conhecidos):
    """Versao da quarentena adequada a interface.

    O arquivo completo tem milhares de atos de diario oficial (4 MB). O site
    recebe todas as pistas de OPORTUNIDADE (sao poucas e sao o que interessa)
    e os atos de diario que a fonte ainda lista. Dos atos que sairam da fonte
    vai so a contagem. O arquivo completo continua no repositorio.
    """
    itens = []
    contagem = {"oportunidade": {}, "ato_diario": {}}
    for achado in dados.get("achados") or []:
        categoria = achado.get("categoria") or "oportunidade"
        situacao = situacao_achado(achado)
        bloco = contagem.setdefault(categoria, {})
        bloco[situacao] = bloco.get(situacao, 0) + 1
        # Ato de diario que a fonte ja nao lista fica so no arquivo completo:
        # sao milhares, e a interface mostra deles apenas a contagem.
        if categoria == "ato_diario" and situacao == "ausente":
            continue
        registro = achado.get("registro_repositorio")
        itens.append({
            "chave": achado.get("chave"),
            "categoria": categoria,
            "situacao": situacao,
            "titulo": _texto_curto(achado.get("titulo")),
            "orgao": achado.get("orgao") or comum.AUSENTE,
            "orgao_sigla": achado.get("orgao_sigla") or comum.AUSENTE,
            "municipio": achado.get("municipio"),
            "municipio_slug": achado.get("municipio_slug"),
            "fonte_id": achado.get("fonte_id"),
            "fonte_tipo": achado.get("fonte_tipo"),
            "url": achado.get("url") or "",
            "inscricoes": {
                "inicio": (achado.get("inscricoes") or {}).get("inicio"),
                "fim": (achado.get("inscricoes") or {}).get("fim"),
            },
            "vagas_informadas": achado.get("vagas_informadas"),
            "status_estimado": achado.get("status_estimado"),
            "tipo": achado.get("tipo"),
            "data_publicacao_ato": achado.get("data_publicacao_ato"),
            "editais_citados": list(achado.get("editais_citados") or []),
            "primeira_deteccao": achado.get("primeira_deteccao"),
            "ultima_deteccao": achado.get("ultima_deteccao"),
            # So aponta para registro que de fato existe no site: um id que
            # sumiu de dados/ nao pode virar link quebrado.
            "registro_repositorio": registro if registro in ids_conhecidos else None,
        })
    # Dentro de cada grupo, mais recente primeiro.
    itens.sort(key=lambda a: a["ultima_deteccao"] or "", reverse=True)
    itens.sort(key=lambda a: (
        {"pendente": 0, "relacionado": 1, "ausente": 2}[a["situacao"]],
        0 if a["categoria"] == "oportunidade" else 1,
    ))
    return {
        "versao": VERSAO_FORMATO,
        "gerado_em": dados.get("gerado_em"),
        "aviso": (
            "Achados da coleta automática. Não são dados conferidos: cada item "
            "traz apenas o que a fonte informou e precisa ser confirmado no edital oficial."
        ),
        "janela_dias": dados.get("janela_dias"),
        "total_no_arquivo": len(dados.get("achados") or []),
        "contagem": contagem,
        "itens": itens,
    }


# ------------------------------------------------------- atualizacao/fontes


def carregar_catalogo_fontes():
    try:
        with open(CAMINHO_FONTES, encoding="utf-8") as fh:
            return json.load(fh).get("fontes") or []
    except (OSError, ValueError):
        return []


def _git(*args, cwd=None):
    """Saida de um comando git, ou None se git nao estiver disponivel ou o
    diretorio nao for um repositorio. Nunca levanta: o site precisa ser gerado
    mesmo fora de um clone (pacote baixado, teste em diretorio temporario)."""
    try:
        resultado = subprocess.run(
            ["git", *args],
            cwd=cwd or comum.RAIZ,
            capture_output=True,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return None
    return resultado.stdout.decode("utf-8", "replace")


def info_git():
    commit = (_git("rev-parse", "HEAD") or "").strip() or None
    data_dados = (_git("log", "-1", "--format=%cI", "--", "dados/") or "").strip() or None
    data_commit = (_git("log", "-1", "--format=%cI") or "").strip() or None
    return {"commit": commit, "dados_alterados_em": data_dados, "ultimo_commit_em": data_commit}


REPOSITORIO_PADRAO = "https://github.com/MrMarkinBoladao/Concursos-Publicos-ES"


def url_repositorio():
    """Endereco do repositorio no GitHub (para links "ver dados" no site)."""
    nome = os.environ.get("GITHUB_REPOSITORY", "").strip()
    if re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", nome):
        return "https://github.com/" + nome
    return REPOSITORIO_PADRAO


def atualizacao(registros, descobertas, referencia, agora):
    catalogo = carregar_catalogo_fontes()
    por_tipo = {}
    for fonte in catalogo:
        por_tipo[fonte.get("tipo")] = por_tipo.get(fonte.get("tipo"), 0) + 1
    coleta = []
    for fonte in descobertas.get("fontes_consultadas") or []:
        coleta.append({
            "id": fonte.get("id"),
            "nome": fonte.get("nome") or fonte.get("id"),
            "tipo": fonte.get("tipo"),
            "status": fonte.get("status"),
            "achados": fonte.get("achados"),
            "erro": fonte.get("erro"),
            "consultado_em": fonte.get("consultado_em") or descobertas.get("gerado_em"),
            # Arquivo anterior a este campo: so da para afirmar a data da
            # coleta quando ela foi bem-sucedida; com erro, fica desconhecida.
            "ultima_consulta_ok": fonte.get("ultima_consulta_ok")
            or (descobertas.get("gerado_em") if fonte.get("status") == "ok" else None),
            "suspeita_extracao_vazia": bool(fonte.get("suspeita_extracao_vazia")),
        })
    verificacoes = sorted(r["ultima_verificacao"] for r in registros if r.get("ultima_verificacao"))
    cobertura = descobertas.get("cobertura_municipios") or {}
    return {
        "versao": VERSAO_FORMATO,
        "gerado_em": agora.isoformat(timespec="seconds"),
        "referencia": referencia.isoformat(),
        "ultima_coleta": descobertas.get("gerado_em"),
        "verificacao_mais_recente": verificacoes[-1] if verificacoes else None,
        "dias_para_desatualizado": DIAS_PARA_DESATUALIZADO,
        "fontes_coleta": coleta,
        "fontes_coleta_ok": sum(1 for f in coleta if f["status"] == "ok"),
        "fontes_coleta_erro": sum(1 for f in coleta if f["status"] != "ok"),
        "catalogo": {
            "total": len(catalogo),
            "por_tipo": por_tipo,
            "fontes": [
                {
                    "nome": f.get("nome"),
                    "url": f.get("url"),
                    "tipo": f.get("tipo"),
                    "esfera": f.get("esfera"),
                    "prioridade": f.get("prioridade"),
                    "precedencia": PRECEDENCIA_FONTE.get(f.get("tipo"), 9),
                }
                for f in sorted(catalogo, key=lambda f: (PRECEDENCIA_FONTE.get(f.get("tipo"), 9), f.get("nome") or ""))
            ],
        },
        "cobertura_municipios": {
            "total": cobertura.get("total_municipios"),
            "com_registro_curado": cobertura.get("com_registro_curado"),
            "com_achado_na_janela": cobertura.get("com_achado_na_janela"),
            "sem_sinal_algum": cobertura.get("sem_sinal_algum"),
        },
        "git": info_git(),
        "repositorio": url_repositorio(),
        "total_registros": len(registros),
    }


def municipios_site():
    cadastro = comum.carregar_municipios()
    return [
        {
            "nome": m.get("nome"),
            "slug": m.get("slug"),
            "codigo_ibge": m.get("codigo_ibge"),
            "microrregiao": m.get("microrregiao"),
            "aliases": list(m.get("aliases") or []),
        }
        for m in sorted(cadastro.get("municipios") or [], key=lambda m: comum.normalizar(m.get("nome")))
    ]


# --------------------------------------------------- alteracoes pelo git

# Campos acompanhados no historico. A chave e o caminho no registro; o rotulo
# e o que a interface mostra.
CAMPOS_ACOMPANHADOS = [
    (("status",), "Situação"),
    (("inscricoes", "inicio"), "Início das inscrições"),
    (("inscricoes", "fim"), "Fim das inscrições"),
    (("prova", "objetiva"), "Data da prova objetiva"),
    (("vagas_imediatas_total",), "Vagas imediatas"),
    (("cadastro_reserva",), "Cadastro de reserva"),
    (("remuneracao", "minima"), "Remuneração mínima"),
    (("remuneracao", "maxima"), "Remuneração máxima"),
    (("banca",), "Banca"),
    (("edital_numero",), "Número do edital"),
    (("inscricoes", "taxa"), "Taxa de inscrição"),
    (("links", "edital"), "Link do edital"),
]


def _valor(registro, caminho):
    atual = registro
    for parte in caminho:
        if not isinstance(atual, dict):
            return None
        atual = atual.get(parte)
    return atual


def comparar_registros(antes, depois):
    """Lista de mudancas de campo acompanhado entre duas versoes."""
    saida = []
    for caminho, rotulo in CAMPOS_ACOMPANHADOS:
        a, d = _valor(antes, caminho), _valor(depois, caminho)
        if a != d:
            saida.append({"campo": ".".join(caminho), "rotulo": rotulo, "de": a, "para": d})
    if len(antes.get("cargos") or []) != len(depois.get("cargos") or []):
        saida.append({
            "campo": "cargos",
            "rotulo": "Quantidade de cargos",
            "de": len(antes.get("cargos") or []),
            "para": len(depois.get("cargos") or []),
        })
    return saida


def _ler_blobs(objetos):
    """Conteudo de varios objetos git numa unica chamada (cat-file --batch)."""
    if not objetos:
        return {}
    entrada = "".join(o + "\n" for o in objetos).encode()
    try:
        proc = subprocess.run(
            ["git", "cat-file", "--batch"],
            cwd=comum.RAIZ, input=entrada, capture_output=True, check=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return {}
    saida, dados, pos = {}, proc.stdout, 0
    for objeto in objetos:
        fim_cab = dados.index(b"\n", pos)
        cabecalho = dados[pos:fim_cab].decode()
        pos = fim_cab + 1
        if cabecalho.endswith("missing"):
            continue
        tamanho = int(cabecalho.split()[2])
        saida[objeto] = dados[pos:pos + tamanho]
        pos += tamanho + 1
    return saida


def alteracoes_git(referencia, janela=JANELA_ALTERACOES, limite=LIMITE_ALTERACOES):
    """Mudancas de campo nos registros de dados/, apuradas commit a commit.

    A data e a do COMMIT que gravou a mudanca no repositorio, e a interface diz
    isso: nao e a data do edital nem a da conferencia da fonte. Um registro que
    muda de diretorio (mudanca de status) e seguido pelo 'id', nao pelo
    caminho. Sem git, ou num clone raso sem o historico da janela, devolve o
    que conseguir apurar e marca 'completo: false'.
    """
    desde = (referencia - dt.timedelta(days=janela)).isoformat()
    log = _git(
        "log", "--reverse", "--no-renames", "--format=@@%H\t%cs",
        "--name-status", "--since=" + desde, "--", "dados/",
    )
    if log is None:
        return {"versao": VERSAO_FORMATO, "completo": False, "motivo": "git indisponivel", "itens": []}
    commits = []
    for bloco in log.split("@@")[1:]:
        linhas = [l for l in bloco.strip().splitlines() if l.strip()]
        sha, data = linhas[0].split("\t")
        arquivos = []
        for linha in linhas[1:]:
            partes = linha.split("\t")
            if len(partes) == 2 and partes[1].endswith(".json") and partes[0] in {"A", "M"}:
                arquivos.append(partes[1])
        commits.append((sha, data, arquivos))
    if not commits:
        return {"versao": VERSAO_FORMATO, "completo": True, "itens": []}

    # Estado inicial: todos os registros como estavam ANTES do primeiro commit
    # da janela. Se o primeiro commit nao tem pai (inicio do repositorio) ou o
    # clone e raso, o estado comeca vazio e o primeiro aparecimento de cada
    # registro conta como "novo registro".
    estado = {}
    completo = True
    pai = (_git("rev-parse", "--verify", "--quiet", commits[0][0] + "^") or "").strip()
    raso = (_git("rev-parse", "--is-shallow-repository") or "").strip() == "true"
    if pai:
        arvore = _git("ls-tree", "-r", "--format=%(objectname)\t%(path)", pai, "--", "dados/") or ""
        pares = [l.split("\t") for l in arvore.splitlines() if l.endswith(".json")]
        blobs = _ler_blobs([p[0] for p in pares])
        for objeto, _caminho in pares:
            try:
                reg = json.loads(blobs.get(objeto, b"{}"))
            except ValueError:
                continue
            if reg.get("id"):
                estado[reg["id"]] = reg
    elif raso:
        completo = False

    pedidos = [sha + ":" + arq for sha, _d, arqs in commits for arq in arqs]
    blobs = _ler_blobs(pedidos)
    itens = []
    for sha, data, arquivos in commits:
        for arquivo in arquivos:
            try:
                novo = json.loads(blobs.get(sha + ":" + arquivo, b"{}"))
            except ValueError:
                continue
            ident = novo.get("id")
            if not ident:
                continue
            antigo = estado.get(ident)
            if antigo is None:
                itens.append({
                    "data": data, "commit": sha[:12], "id": ident,
                    "tipo": "novo_registro", "mudancas": [],
                })
            else:
                mudancas = comparar_registros(antigo, novo)
                if mudancas:
                    itens.append({
                        "data": data, "commit": sha[:12], "id": ident,
                        "tipo": "alteracao", "mudancas": mudancas,
                    })
            estado[ident] = novo
    itens.reverse()  # mais recente primeiro
    return {
        "versao": VERSAO_FORMATO,
        "completo": completo,
        "janela_dias": janela,
        "itens": itens[:limite],
    }


# ------------------------------------------------------------------ saida


def gerar_dados(referencia=None, agora=None, com_git=True):
    """Todos os JSONs do site, como dict nome_do_arquivo -> conteudo."""
    referencia = referencia or comum.hoje()
    agora = agora or dt.datetime.now(dt.timezone.utc)
    indice = comum.indice_municipios()
    registros = [converter_registro(c, r, indice) for c, r in comum.carregar_registros()]
    registros.sort(key=lambda r: r["id"])
    ids = {r["id"] for r in registros}
    descobertas = carregar_descobertas()

    def envelope(lista):
        return {"versao": VERSAO_FORMATO, "referencia": referencia.isoformat(), "registros": lista}

    resumo = indicadores(registros, referencia)
    resumo["versao"] = VERSAO_FORMATO
    resumo["descobertas_pendentes"] = sum(
        1 for a in descobertas.get("achados") or []
        if a.get("categoria") != "ato_diario" and situacao_achado(a) == "pendente"
    )
    return {
        "concursos.json": envelope([r for r in registros if r["tipo"] == "concurso_publico"]),
        "processos-seletivos.json": envelope([r for r in registros if r["tipo"] != "concurso_publico"]),
        "descobertas.json": resumir_descobertas(descobertas, referencia, ids),
        "resumo.json": resumo,
        "atualizacao.json": atualizacao(registros, descobertas, referencia, agora),
        "municipios.json": {"versao": VERSAO_FORMATO, "municipios": municipios_site()},
        "alteracoes.json": alteracoes_git(referencia) if com_git else {
            "versao": VERSAO_FORMATO, "completo": False, "motivo": "desativado", "itens": [],
        },
    }


def gravar_json(caminho, conteudo):
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    with open(caminho, "w", encoding="utf-8") as fh:
        # Compacto: o site baixa estes arquivos no celular. O repositorio
        # nao versiona _site/, entao legibilidade em diff nao se aplica.
        json.dump(conteudo, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")


def mapa_de_modulos(saida, versao):
    """Import map que carimba a versao em todos os modulos JS.

    Os modulos se importam com caminhos relativos ("./util.js"); o mapa
    redireciona cada um para "...?v=<versao>", entao uma publicacao nova nunca
    mistura modulos em cache da anterior.
    """
    imports = {}
    raiz_js = os.path.join(saida, "assets", "js")
    for pasta, _, arquivos in os.walk(raiz_js):
        for nome in sorted(arquivos):
            if not nome.endswith(".js"):
                continue
            rel = os.path.relpath(os.path.join(pasta, nome), saida).replace(os.sep, "/")
            imports["./" + rel] = "./%s?v=%s" % (rel, versao)
    return {"imports": dict(sorted(imports.items()))}


def carimbar_index(texto, saida, versao):
    """Preenche o import map e os hashes de CSP dos scripts embutidos."""
    mapa = json.dumps(mapa_de_modulos(saida, versao), ensure_ascii=False, separators=(",", ":"))
    texto = texto.replace("__IMPORTMAP__", mapa).replace("__VERSAO__", versao)
    hashes = []
    for corpo in re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", texto, flags=re.S):
        digest = hashlib.sha256(corpo.encode("utf-8")).digest()
        hashes.append("'sha256-%s'" % base64.b64encode(digest).decode("ascii"))
    return texto.replace("__HASHES_SCRIPTS__", " ".join(hashes))


def montar_site(saida, dados, versao):
    """Copia site/ para a saida, carimba a versao e grava os dados."""
    if os.path.isdir(saida):
        shutil.rmtree(saida)
    shutil.copytree(
        DIR_SITE, saida,
        ignore=shutil.ignore_patterns("testes", "README.md", "*.test.mjs", "package.json"),
    )
    # Carimbo de versao: evita que o navegador use JS/CSS de uma publicacao
    # anterior com dados da nova (o service worker tambem usa o carimbo).
    for nome in ("index.html", "sw.js"):
        caminho = os.path.join(saida, nome)
        if os.path.exists(caminho):
            with open(caminho, encoding="utf-8") as fh:
                texto = fh.read()
            if nome == "index.html":
                texto = carimbar_index(texto, saida, versao)
            with open(caminho, "w", encoding="utf-8") as fh:
                fh.write(texto.replace("__VERSAO__", versao))
    # Sem Jekyll: o Pages serviria _site como esta, inclusive pastas com "_".
    with open(os.path.join(saida, ".nojekyll"), "w", encoding="utf-8") as fh:
        fh.write("")
    gravar_dados(saida, dados)


def gravar_dados(saida, dados):
    for nome, conteudo in dados.items():
        gravar_json(os.path.join(saida, "dados", nome), conteudo)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--saida", default=SAIDA_PADRAO, help="diretorio de saida (padrao: _site/)")
    parser.add_argument("--somente-dados", action="store_true", help="grava apenas <saida>/dados/*.json")
    parser.add_argument("--sem-git", action="store_true", help="nao apura alteracoes pelo historico do git")
    args = parser.parse_args(argv)

    referencia = comum.hoje()
    agora = dt.datetime.now(dt.timezone.utc)
    if os.environ.get("DATA_REFERENCIA"):
        # Execucao reproduzivel: o carimbo de hora segue a data fixada.
        agora = dt.datetime.combine(referencia, dt.time(11, 0), tzinfo=dt.timezone.utc)
    dados = gerar_dados(referencia, agora, com_git=not args.sem_git)
    commit = (dados["atualizacao.json"]["git"].get("commit") or "local")[:8]
    versao = "%s-%s" % (agora.strftime("%Y%m%d%H%M"), commit)

    if args.somente_dados:
        gravar_dados(args.saida, dados)
    else:
        montar_site(args.saida, dados, versao)

    resumo = dados["resumo.json"]
    tamanhos = {
        nome: os.path.getsize(os.path.join(args.saida, "dados", nome))
        for nome in dados
    }
    print("Site gerado em %s (versao %s)" % (os.path.relpath(args.saida, comum.RAIZ), versao))
    print(
        "  %d registros (%d concursos, %d processos seletivos); %d com inscricoes abertas"
        % (
            resumo["total_registros"], resumo["total_concursos"], resumo["total_seletivos"],
            resumo["concursos_abertos"] + resumo["seletivos_abertos"],
        )
    )
    print("  alteracoes apuradas no git: %d" % len(dados["alteracoes.json"]["itens"]))
    for nome, tamanho in sorted(tamanhos.items()):
        print("  dados/%-26s %7.1f KB" % (nome, tamanho / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
