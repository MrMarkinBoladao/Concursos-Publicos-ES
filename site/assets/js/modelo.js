// Regras de negocio puras do portal: situacao, indicadores, busca, filtros e
// ordenacao. Nada aqui toca o DOM, para rodar igual no navegador e nos testes.
//
// As regras de situacao e de indicadores sao as MESMAS de
// ferramentas/gerar_site.py e ferramentas/comum.py; os testes conferem os dois
// lados com os mesmos dados.

import {
  normalizar, ausente, diasEntre, dataValida, lerValor, AUSENTE,
} from './util.js';

export const JANELA_ENCERRANDO = 7;
export const JANELA_RECENTE = 30;

export const ROTULOS_STATUS = {
  previsto: 'Previsto',
  autorizado: 'Autorizado',
  edital_publicado: 'Edital publicado',
  inscricoes_abertas: 'Inscrições abertas',
  inscricoes_encerradas: 'Inscrições encerradas',
  prova_realizada: 'Prova realizada',
  homologado: 'Homologado',
  cancelado: 'Cancelado',
};
export const ORDEM_STATUS = Object.keys(ROTULOS_STATUS);

export const ROTULOS_TIPO = {
  concurso_publico: 'Concurso público',
  processo_seletivo_simplificado: 'Processo seletivo',
};
export const ROTULOS_ESFERA = {
  federal: 'Federal', estadual: 'Estadual', municipal: 'Municipal', intermunicipal: 'Intermunicipal',
};
export const ROTULOS_REGIME = {
  estatutario: 'Estatutário', clt: 'CLT (celetista)', designacao_temporaria: 'Designação temporária', nao_informado: 'Não informado',
};
export const ROTULOS_NIVEL = {
  fundamental: 'Ensino fundamental',
  medio: 'Ensino médio',
  tecnico: 'Ensino técnico',
  superior: 'Ensino superior',
  pos: 'Pós-graduação',
  nao_informado: 'Não informado no edital',
};
export const ORDEM_NIVEL = ['fundamental', 'medio', 'tecnico', 'superior', 'pos'];
export const ROTULOS_FONTE = {
  oficial: 'Fonte oficial',
  diario_oficial: 'Diário oficial',
  banca: 'Banca organizadora',
  portal_concursos: 'Portal de concursos',
  imprensa: 'Imprensa',
};

// ----------------------------------------------------------- situacao

/**
 * Situacao efetiva na data de hoje. Repete a transicao mecanica de
 * ferramentas/atualizar_prazos.py: o dado publicado pode ter sido gerado
 * ontem, e um prazo que venceu hoje cedo nao pode aparecer como aberto.
 */
export function situacao(reg, hoje) {
  const st = reg.status;
  if (st !== 'edital_publicado' && st !== 'inscricoes_abertas') return st;
  const ini = reg.inscricoes?.inicio;
  const fim = reg.inscricoes?.fim;
  if (dataValida(fim) && diasEntre(hoje, fim) < 0) return 'inscricoes_encerradas';
  if (st === 'edital_publicado' && dataValida(ini) && diasEntre(ini, hoje) >= 0) return 'inscricoes_abertas';
  if (st === 'inscricoes_abertas' && dataValida(ini) && diasEntre(hoje, ini) > 0) return 'edital_publicado';
  return st;
}

/** Mesma regra de comum.esta_aberto(): inscricoes em curso na data. */
export function estaAberto(reg, hoje) {
  if (reg.status !== 'inscricoes_abertas' && reg.status !== 'edital_publicado') return false;
  const fim = reg.inscricoes?.fim;
  if (!dataValida(fim)) return reg.status === 'inscricoes_abertas';
  return diasEntre(hoje, fim) >= 0;
}

/** Inscricoes efetivamente abertas hoje (ja comecaram e nao acabaram). */
export function inscricoesAbertas(reg, hoje) {
  return situacao(reg, hoje) === 'inscricoes_abertas' && estaAberto(reg, hoje);
}

export function diasParaEncerrar(reg, hoje) {
  const fim = reg.inscricoes?.fim;
  return dataValida(fim) ? diasEntre(hoje, fim) : null;
}

export function diasParaProva(reg, hoje) {
  const p = reg.prova?.objetiva;
  return dataValida(p) ? diasEntre(hoje, p) : null;
}

/** 'critico' (ate 3 dias), 'alerta' (ate 7), 'normal' ou null. */
export function urgencia(reg, hoje) {
  if (!estaAberto(reg, hoje)) return null;
  const d = diasParaEncerrar(reg, hoje);
  if (d === null) return null;
  if (d <= 3) return 'critico';
  if (d <= JANELA_ENCERRANDO) return 'alerta';
  return 'normal';
}

export function ehEncerrado(reg, hoje) {
  return ['inscricoes_encerradas', 'prova_realizada', 'homologado', 'cancelado'].includes(situacao(reg, hoje));
}

/** Data de entrada no radar: publicacao do edital ou primeiro registro. */
export function dataNovidade(reg) {
  if (dataValida(reg.publicacao)) return reg.publicacao;
  if (dataValida(reg.primeiro_registro)) return reg.primeiro_registro;
  return null;
}

export function ehRecente(reg, hoje, janela = JANELA_RECENTE) {
  if (reg.status === 'previsto' || reg.status === 'autorizado') return false;
  const d = dataNovidade(reg);
  return d !== null && diasEntre(d, hoje) <= janela;
}

export function temProvaFutura(reg, hoje) {
  if (reg.status === 'cancelado') return false;
  const d = diasParaProva(reg, hoje);
  return d !== null && d >= 0;
}

// --------------------------------------------------------- indicadores

/** Mesmos numeros de gerar_site.indicadores(), calculados na data 'hoje'. */
export function indicadores(registros, hoje) {
  const abertos = registros.filter((r) => estaAberto(r, hoje));
  const encerrando = abertos.filter((r) => {
    const d = diasParaEncerrar(r, hoje);
    return d !== null && d >= 0 && d <= JANELA_ENCERRANDO;
  });
  const concursos = registros.filter((r) => r.tipo === 'concurso_publico');
  return {
    concursos_abertos: abertos.filter((r) => r.tipo === 'concurso_publico').length,
    seletivos_abertos: abertos.filter((r) => r.tipo === 'processo_seletivo_simplificado').length,
    encerrando_7_dias: encerrando.length,
    editais_recentes: registros.filter((r) => ehRecente(r, hoje)).length,
    autorizados: concursos.filter((r) => r.status === 'autorizado').length,
    previstos: concursos.filter((r) => r.status === 'previsto').length,
    vagas_imediatas_abertas: abertos.reduce((s, r) => s + (r.vagas_imediatas_total || 0), 0),
    proximas_provas: registros.filter((r) => temProvaFutura(r, hoje)).length,
    total_registros: registros.length,
  };
}

// ------------------------------------------------------------- busca

const SINONIMOS = {
  prof: ['professor'],
  // Siglas curtas como 'pm' e 'pc' ficam de fora: a busca casa por prefixo e
  // elas achariam qualquer 'PMxx' (prefeituras).
  policia: ['policia', 'policial', 'seguranca publica', 'pmes', 'pces'],
  policial: ['policia', 'policial', 'seguranca publica'],
  ti: ['tecnologia da informacao', 'informatica', 'desenvolvedor', 'sistemas'],
  informatica: ['informatica', 'tecnologia da informacao'],
  medico: ['medico', 'medicina'],
  saude: ['saude', 'medicina', 'enfermagem'],
  adm: ['administrativo', 'administracao', 'administrativa'],
  administrativo: ['administrativo', 'administrativa', 'administracao'],
  enfermeiro: ['enfermeiro', 'enfermagem'],
  advogado: ['advogado', 'juridica', 'procurador'],
  engenheiro: ['engenheiro', 'engenharia'],
  bombeiro: ['bombeiro', 'cbmes'],
};

// Frases que viram restricao de escolaridade (e saem do texto). So frases com
// "nivel", "ensino" ou "escolaridade": "técnico" sozinho e nome de cargo.
const FRASES_NIVEL = [
  [/\b(nivel|ensino|escolaridade) (fundamental)\b|\b1o grau\b/, 'fundamental'],
  [/\b(nivel|ensino|escolaridade) (medio)\b|\b2o grau\b/, 'medio'],
  [/\b(nivel|ensino|escolaridade|curso) (tecnico)\b/, 'tecnico'],
  [/\b(nivel|ensino|escolaridade) (superior)\b|\bgraduacao\b|\bfaculdade\b/, 'superior'],
  [/\bpos graduacao\b|\bpos\b/, 'pos'],
];

const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'a', 'o', 'as', 'os', 'no', 'na', 'com', 'por']);

/** Reducao simples de plural: professores->professor, aprovacoes->aprovacao. */
export function radical(palavra) {
  let p = palavra;
  if (p.length <= 3) return p;
  if (p.endsWith('oes') || p.endsWith('aes')) return `${p.slice(0, -3)}ao`;
  if (p.endsWith('ais')) return `${p.slice(0, -3)}al`;
  if (p.endsWith('eis')) return `${p.slice(0, -3)}el`;
  if (/(r|s|z)es$/.test(p)) return p.slice(0, -2);
  if (p.endsWith('s') && !p.endsWith('ss')) p = p.slice(0, -1);
  return p;
}

function palavras(textoNorm) {
  return textoNorm.split(' ').filter(Boolean);
}

/**
 * Interpreta a consulta digitada. Devolve:
 *  termos    grupos de alternativas (cada grupo precisa casar; dentro dele, qualquer alternativa)
 *  salarioMin  numero quando a consulta cita um valor em reais
 *  niveis    niveis de escolaridade citados por frase ("nível médio")
 *  destaque  radicais para realcar nos resultados
 */
export function interpretarConsulta(consulta) {
  let q = String(consulta ?? '');
  let salarioMin = null;
  // So e valor salarial quando tem cara de dinheiro: "R$", "mil", "acima de"
  // ou separador de milhar. "edital 2026" continua sendo texto de busca.
  const re = /(?:r\$\s*|acima de\s+|a partir de\s+|minimo de\s+|mínimo de\s+)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{4,6}(?:,\d{1,2})?|\d+(?:,\d)?\s*(?:mil|k))\b/gi;
  for (const valor of q.matchAll(re)) {
    if (/r\$/i.test(valor[0]) || /mil|k/i.test(valor[1]) || /acima|partir|m[ií]nimo/i.test(valor[0]) || /\./.test(valor[1])) {
      salarioMin = lerValor(valor[1]);
      q = q.replace(valor[0], ' ');
      break;
    }
  }
  let norm = normalizar(q);
  const niveis = [];
  for (const [re, nivel] of FRASES_NIVEL) {
    if (re.test(norm)) {
      niveis.push(nivel);
      norm = norm.replace(re, ' ');
    }
  }
  const termos = [];
  const destaque = new Set();
  for (const p of palavras(norm)) {
    if (PALAVRAS_VAZIAS.has(p) || p === '$') continue;
    const alternativas = new Set([radical(p)]);
    for (const s of SINONIMOS[p] || []) alternativas.add(s.split(' ').map(radical).join(' '));
    termos.push([...alternativas]);
    alternativas.forEach((a) => destaque.add(a));
  }
  return { termos, salarioMin, niveis, destaque: [...destaque], vazia: !termos.length && salarioMin === null && !niveis.length };
}

const PESOS = {
  cargo: 6, orgao: 5, sigla: 6, municipio: 5, area: 3, nivel: 2, banca: 3, edital: 3, requisitos: 1, texto: 1,
};

function campoBusca(textoBruto) {
  const n = normalizar(textoBruto);
  return { norm: ` ${palavras(n).map(radical).join(' ')} ` };
}

/** Indice de busca de um registro (pre-calculado uma vez por registro). */
export function indexar(reg) {
  const cargos = (reg.cargos || []).map((c) => ({
    nome: campoBusca(c.nome),
    resto: campoBusca([c.area, c.area_grupo, c.escolaridade, c.requisitos, c.jornada].join(' ')),
  }));
  return {
    cargos,
    orgao: campoBusca(reg.orgao),
    sigla: campoBusca(reg.orgao_sigla),
    municipio: campoBusca(`${reg.municipio} ${reg.abrangencia === 'estadual' ? 'estadual espirito santo' : ''}`),
    area: campoBusca([...(reg.areas || []), ...(reg.area_grupos || [])].join(' ')),
    nivel: campoBusca([reg.escolaridade, ...(reg.niveis || []).map((n) => ROTULOS_NIVEL[n])].join(' ')),
    banca: campoBusca(reg.banca),
    edital: campoBusca(`${reg.edital_numero} ${reg.id}`),
    requisitos: campoBusca((reg.cargos || []).map((c) => c.requisitos).join(' ')),
    texto: campoBusca([reg.observacoes, reg.remuneracao?.descricao, reg.jornada, reg.inscricoes?.observacao,
      ROTULOS_TIPO[reg.tipo], ROTULOS_ESFERA[reg.esfera], (reg.beneficios || []).join(' ')].join(' ')),
  };
}

function contem(campo, alternativa) {
  // Casa no inicio de palavra (prefixo): "profess" acha "professor".
  return campo.norm.includes(` ${alternativa}`);
}

/**
 * Pontua um registro para a consulta. Devolve null quando algum termo nao
 * casa em lugar nenhum (busca E entre termos), senao {pontos, cargos}, onde
 * 'cargos' sao os indices dos cargos que casaram com algum termo.
 */
export function pontuar(indice, consulta) {
  if (!consulta.termos.length) return { pontos: 0, cargos: [] };
  let total = 0;
  const cargosCasados = new Set();
  for (const grupo of consulta.termos) {
    let melhor = 0;
    for (const alt of grupo) {
      for (const [campo, peso] of Object.entries(PESOS)) {
        if (campo === 'cargo') {
          indice.cargos.forEach((c, i) => {
            if (contem(c.nome, alt)) { melhor = Math.max(melhor, peso); cargosCasados.add(i); } else if (contem(c.resto, alt)) { melhor = Math.max(melhor, 2); cargosCasados.add(i); }
          });
        } else if (contem(indice[campo], alt)) {
          melhor = Math.max(melhor, peso);
        }
      }
    }
    if (melhor === 0) return null;
    total += melhor;
  }
  return { pontos: total, cargos: [...cargosCasados].sort((a, b) => a - b) };
}

/** Envolve em <mark> as palavras que casam com os radicais. Recebe texto JA escapado? Nao: recebe cru e escapa. */
export function realcar(textoCru, radicais, escapar) {
  const t = String(textoCru ?? '');
  if (!radicais?.length) return escapar(t);
  const simples = radicais.filter((r) => !r.includes(' '));
  const frases = radicais.filter((r) => r.includes(' ')).map((f) => f.split(' '));
  const partes = t.split(/([\p{L}\p{N}]+)/u);
  const norms = partes.map((p, i) => (i % 2 === 1 ? radical(normalizar(p)) : null));
  const marcar = new Array(partes.length).fill(false);
  for (let i = 1; i < partes.length; i += 2) {
    const n = norms[i];
    if (simples.some((r) => n.startsWith(r))) marcar[i] = true;
    for (const f of frases) {
      let j = i; let ok = true;
      for (const w of f) {
        if (j >= partes.length || !norms[j] || !norms[j].startsWith(w)) { ok = false; break; }
        j += 2;
      }
      if (ok) for (let k = i; k < j; k += 2) marcar[k] = true;
    }
  }
  return partes.map((p, i) => (marcar[i] ? `<mark>${escapar(p)}</mark>` : escapar(p))).join('');
}

// ------------------------------------------------------------ filtros

export const FILTROS_VAZIOS = Object.freeze({
  q: '',
  tipo: [],
  situacao: [],
  mun: [],
  nivel: [],
  esfera: [],
  area: [],
  banca: [],
  regime: [],
  cargo: '',
  sal_min: null,
  sal_max: null,
  vagas_min: null,
  cr: '',
  insc_de: '',
  insc_ate: '',
  prova_de: '',
  prova_ate: '',
  ord: '',
});

const LISTAS = ['tipo', 'situacao', 'mun', 'nivel', 'esfera', 'area', 'banca', 'regime'];
const NUMEROS = ['sal_min', 'sal_max', 'vagas_min'];
const TEXTOS = ['q', 'cargo', 'cr', 'insc_de', 'insc_ate', 'prova_de', 'prova_ate', 'ord'];

/** URLSearchParams (ou string) -> objeto de filtros. */
export function lerFiltros(params) {
  const p = typeof params === 'string' ? new URLSearchParams(params) : params;
  const f = { ...FILTROS_VAZIOS };
  for (const k of LISTAS) f[k] = (p.get(k) || '').split(',').map((v) => v.trim()).filter(Boolean);
  for (const k of NUMEROS) {
    const v = p.get(k);
    f[k] = v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
  }
  for (const k of TEXTOS) f[k] = (p.get(k) || '').trim();
  return f;
}

/** Objeto de filtros -> query string estavel (so o que esta preenchido). */
export function escreverFiltros(f) {
  const p = new URLSearchParams();
  for (const k of Object.keys(FILTROS_VAZIOS)) {
    const v = f[k];
    if (Array.isArray(v)) { if (v.length) p.set(k, v.join(',')); } else if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  }
  return p.toString();
}

export function contarFiltrosAtivos(f, ignorar = []) {
  let n = 0;
  for (const k of Object.keys(FILTROS_VAZIOS)) {
    if (k === 'q' || k === 'ord' || ignorar.includes(k)) continue;
    const v = f[k];
    if (Array.isArray(v) ? v.length : (v !== null && v !== '')) n += 1;
  }
  return n;
}

function intersecta(lista, alvo) {
  return lista.some((v) => alvo.includes(v));
}

/** Remuneracao usada no filtro: maxima, ou minima quando so ela existe. */
function tetoSalarial(reg) {
  const r = reg.remuneracao_filtro || {};
  return r.maxima ?? r.minima ?? null;
}
function pisoSalarial(reg) {
  const r = reg.remuneracao_filtro || {};
  return r.minima ?? r.maxima ?? null;
}

/**
 * Aplica filtros e busca. Devolve [{reg, pontos, cargos}] ja ordenado.
 * 'indices' e um Map id->indice de busca (indexar()).
 */
export function filtrar(registros, f, hoje, indices) {
  const consulta = interpretarConsulta(f.q);
  const niveis = [...new Set([...f.nivel, ...consulta.niveis])];
  const salMin = f.sal_min ?? consulta.salarioMin;
  const cargoTexto = normalizar(f.cargo);
  const saida = [];
  for (const reg of registros) {
    const sit = situacao(reg, hoje);
    if (f.tipo.length) {
      const t = reg.tipo === 'concurso_publico' ? 'concurso' : 'seletivo';
      if (!f.tipo.includes(t)) continue;
    }
    if (f.situacao.length && !f.situacao.includes(sit)) continue;
    if (f.mun.length) {
      const ok = (reg.municipio_slug && f.mun.includes(reg.municipio_slug)) ||
        (f.mun.includes('estadual') && reg.abrangencia === 'estadual') ||
        (f.mun.includes('diversos') && reg.abrangencia === 'diversos');
      if (!ok) continue;
    }
    if (niveis.length) {
      const nivelReg = reg.niveis?.length ? reg.niveis : ['nao_informado'];
      if (!intersecta(niveis, nivelReg)) continue;
    }
    if (f.esfera.length && !f.esfera.includes(reg.esfera)) continue;
    if (f.area.length && !intersecta(f.area, reg.area_grupos || [])) continue;
    if (f.banca.length && !f.banca.includes(normalizar(reg.banca) === 'nao informado' ? 'nao_informado' : reg.banca)) continue;
    if (f.regime.length && !f.regime.includes(reg.regime || 'nao_informado')) continue;
    if (cargoTexto && !(reg.cargos || []).some((c) => normalizar(c.nome).includes(cargoTexto))) continue;
    if (salMin !== null) {
      const teto = tetoSalarial(reg);
      if (teto === null || teto < salMin) continue;
    }
    if (f.sal_max !== null) {
      const piso = pisoSalarial(reg);
      if (piso === null || piso > f.sal_max) continue;
    }
    if (f.vagas_min !== null && !((reg.vagas_imediatas_total ?? -1) >= f.vagas_min)) continue;
    if (f.cr === 'sim' && reg.cadastro_reserva !== true) continue;
    if (f.cr === 'nao' && reg.cadastro_reserva !== false) continue;
    if (f.insc_de || f.insc_ate) {
      const fim = reg.inscricoes?.fim;
      if (!dataValida(fim)) continue;
      if (f.insc_de && diasEntre(f.insc_de, fim) < 0) continue;
      if (f.insc_ate && diasEntre(fim, f.insc_ate) < 0) continue;
    }
    if (f.prova_de || f.prova_ate) {
      const p = reg.prova?.objetiva;
      if (!dataValida(p)) continue;
      if (f.prova_de && diasEntre(f.prova_de, p) < 0) continue;
      if (f.prova_ate && diasEntre(p, f.prova_ate) < 0) continue;
    }
    let resultado = { reg, pontos: 0, cargos: [] };
    if (consulta.termos.length) {
      const indice = indices?.get(reg.id) || indexar(reg);
      const r = pontuar(indice, consulta);
      if (!r) continue;
      resultado = { reg, ...r };
    }
    saida.push(resultado);
  }
  ordenar(saida, f.ord || (consulta.termos.length ? 'relevancia' : 'padrao'), hoje);
  return { itens: saida, consulta };
}

// ----------------------------------------------------------- ordenacao

export const ORDENACOES = {
  padrao: 'Situação e prazo',
  relevancia: 'Mais relevantes',
  prazo: 'Prazo de inscrição mais próximo',
  maior_salario: 'Maior remuneração',
  menor_salario: 'Menor remuneração',
  vagas: 'Mais vagas',
  recentes: 'Mais recentes',
  atualizacao: 'Última atualização',
  prova: 'Próxima prova',
};

const PESO_SITUACAO = {
  inscricoes_abertas: 0, edital_publicado: 1, autorizado: 2, previsto: 3,
  inscricoes_encerradas: 4, prova_realizada: 5, homologado: 6, cancelado: 7,
};

function porNulos(a, b, cmp) {
  // Valores ausentes sempre no fim, em qualquer direcao.
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return cmp(a, b);
}

export function ordenar(itens, criterio, hoje) {
  const desempate = (a, b) => String(a.reg.id).localeCompare(String(b.reg.id));
  const prazo = (r) => {
    if (!estaAberto(r, hoje)) return null;
    return diasParaEncerrar(r, hoje);
  };
  const prova = (r) => {
    const d = diasParaProva(r, hoje);
    return d !== null && d >= 0 ? d : null;
  };
  const cmps = {
    relevancia: (a, b) => b.pontos - a.pontos || cmps.padrao(a, b),
    padrao: (a, b) => (PESO_SITUACAO[situacao(a.reg, hoje)] ?? 9) - (PESO_SITUACAO[situacao(b.reg, hoje)] ?? 9) ||
      porNulos(prazo(a.reg), prazo(b.reg), (x, y) => x - y) ||
      porNulos(dataNovidade(b.reg), dataNovidade(a.reg), (x, y) => x.localeCompare(y)) || desempate(a, b),
    prazo: (a, b) => porNulos(prazo(a.reg), prazo(b.reg), (x, y) => x - y) || cmps.padrao(a, b),
    maior_salario: (a, b) => porNulos(tetoSalarial(a.reg), tetoSalarial(b.reg), (x, y) => y - x) || desempate(a, b),
    menor_salario: (a, b) => porNulos(pisoSalarial(a.reg), pisoSalarial(b.reg), (x, y) => x - y) || desempate(a, b),
    vagas: (a, b) => porNulos(a.reg.vagas_imediatas_total ?? null, b.reg.vagas_imediatas_total ?? null, (x, y) => y - x) || desempate(a, b),
    recentes: (a, b) => porNulos(dataNovidade(a.reg), dataNovidade(b.reg), (x, y) => y.localeCompare(x)) || desempate(a, b),
    atualizacao: (a, b) => porNulos(a.reg.ultima_atualizacao || null, b.reg.ultima_atualizacao || null, (x, y) => y.localeCompare(x)) || desempate(a, b),
    prova: (a, b) => porNulos(prova(a.reg), prova(b.reg), (x, y) => x - y) || desempate(a, b),
  };
  itens.sort(cmps[criterio] || cmps.padrao);
  return itens;
}

// --------------------------------------------------------------- facetas

/** Valores disponiveis para os filtros, com contagem, a partir dos dados. */
export function facetas(registros, hoje) {
  const conta = (mapa, chave) => mapa.set(chave, (mapa.get(chave) || 0) + 1);
  const f = {
    situacao: new Map(), nivel: new Map(), esfera: new Map(), area: new Map(), banca: new Map(), regime: new Map(), mun: new Map(),
  };
  for (const r of registros) {
    conta(f.situacao, situacao(r, hoje));
    (r.niveis?.length ? r.niveis : ['nao_informado']).forEach((n) => conta(f.nivel, n));
    conta(f.esfera, r.esfera);
    (r.area_grupos || []).forEach((a) => conta(f.area, a));
    conta(f.banca, normalizar(r.banca) === 'nao informado' ? 'nao_informado' : r.banca);
    conta(f.regime, r.regime || 'nao_informado');
    if (r.municipio_slug) conta(f.mun, r.municipio_slug);
    else if (r.abrangencia === 'estadual') conta(f.mun, 'estadual');
    else if (r.abrangencia === 'diversos') conta(f.mun, 'diversos');
  }
  return f;
}

// ------------------------------------------------------------- resumos

/** Titulo curto do registro: cargos principais. */
export function tituloCargos(reg, limite = 2) {
  const nomes = (reg.cargos || []).map((c) => c.nome).filter((n) => !ausente(n));
  if (!nomes.length) return 'Cargos não informados';
  if (nomes.length <= limite) return nomes.join(' · ');
  return `${nomes.slice(0, limite).join(' · ')} e mais ${nomes.length - limite}`;
}

export function resumoVagas(reg) {
  const total = reg.vagas_imediatas_total;
  const cr = reg.cadastro_reserva;
  if (total === null || total === undefined) return cr ? 'Cadastro de reserva' : 'Não informado';
  if (total === 0) return cr ? 'Cadastro de reserva' : '0 vagas';
  return `${total.toLocaleString('pt-BR')} ${total === 1 ? 'vaga' : 'vagas'}${cr ? ' + CR' : ''}`;
}

export function nomeCurtoOrgao(reg) {
  return ausente(reg.orgao_sigla) ? reg.orgao : reg.orgao_sigla;
}

/** Eventos de calendario de todos os registros, com o registro anexado. */
export function eventosCalendario(registros) {
  const saida = [];
  for (const reg of registros) {
    for (const e of reg.eventos || []) saida.push({ ...e, reg });
  }
  return saida.sort((a, b) => a.data.localeCompare(b.data) || a.reg.id.localeCompare(b.reg.id));
}

/** Link da fonte primaria do edital, com o tipo da fonte que o sustenta. */
export function classificarLink(reg, url) {
  if (!url) return null;
  const f = (reg.fontes || []).find((x) => x.url === url);
  return f ? f.tipo : null;
}

export { AUSENTE };
