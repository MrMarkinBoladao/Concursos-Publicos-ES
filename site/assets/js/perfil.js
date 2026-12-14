// "Meu perfil": compara os interesses da pessoa com os dados do edital.
// Nunca afirma elegibilidade: diz o que casa, o que nao casa e o que nao pode
// ser confirmado por falta de informacao no registro.

import { ROTULOS_NIVEL } from './modelo.js';
import { moedaCurta } from './util.js';

export const PERFIL_VAZIO = Object.freeze({
  escolaridade: '',          // fundamental | medio | tecnico | superior | pos
  areas: [],                 // grupos de area
  municipios: [],            // slugs; 'estadual' = aceita lotacao em todo o ES
  remuneracao_min: null,
  tipos: [],                 // concurso | seletivo
  regimes: [],               // estatutario | clt | designacao_temporaria
});

/**
 * Niveis de exigencia que a escolaridade da pessoa alcanca. Quem tem nivel
 * superior pode concorrer a cargo de nivel medio; cargo tecnico exige curso
 * tecnico, que nao decorre do nivel superior.
 */
export function niveisAlcancados(escolaridade) {
  switch (escolaridade) {
    case 'fundamental': return ['fundamental'];
    case 'medio': return ['fundamental', 'medio'];
    case 'tecnico': return ['fundamental', 'medio', 'tecnico'];
    case 'superior': return ['fundamental', 'medio', 'superior'];
    case 'pos': return ['fundamental', 'medio', 'superior', 'pos'];
    default: return [];
  }
}

export function perfilPreenchido(perfil) {
  if (!perfil) return false;
  return Boolean(perfil.escolaridade || perfil.areas?.length || perfil.municipios?.length ||
    perfil.remuneracao_min || perfil.tipos?.length || perfil.regimes?.length);
}

const ROTULO_REGIME = { estatutario: 'estatutário', clt: 'CLT', designacao_temporaria: 'designação temporária' };

/**
 * Compara um registro com o perfil. Devolve:
 *   estado: 'compativel' | 'parcial' | 'incompativel' | 'indeterminado'
 *   casa: motivos que casam; nao_casa: motivos que nao casam;
 *   sem_dado: criterios que o registro nao permite confirmar;
 *   cargos: indices dos cargos compativeis com escolaridade e area.
 */
export function compatibilidade(reg, perfil) {
  const casa = [];
  const naoCasa = [];
  const semDado = [];
  if (!perfilPreenchido(perfil)) return { estado: 'indeterminado', casa, nao_casa: naoCasa, sem_dado: semDado, cargos: [] };

  // Cargo a cargo: escolaridade e area precisam casar NO MESMO cargo.
  const alcance = niveisAlcancados(perfil.escolaridade);
  const cargos = reg.cargos || [];
  let cargosOk = cargos.map((_, i) => i);
  if (perfil.escolaridade) {
    const comNivel = cargos.map((c, i) => [c, i]).filter(([c]) => (c.niveis || []).length);
    const ok = comNivel.filter(([c]) => c.niveis.some((n) => alcance.includes(n))).map(([, i]) => i);
    if (ok.length) {
      casa.push(`escolaridade (${ROTULOS_NIVEL[perfil.escolaridade].toLowerCase()})`);
      const semNivel = cargos.map((c, i) => [c, i]).filter(([c]) => !(c.niveis || []).length).map(([, i]) => i);
      cargosOk = [...ok, ...semNivel];
    } else if (comNivel.length) {
      naoCasa.push('escolaridade exigida acima ou diferente da sua');
      cargosOk = [];
    } else {
      semDado.push('escolaridade não informada no edital');
    }
  }
  if (perfil.areas?.length) {
    const comArea = cargosOk.filter((i) => cargos[i].area_grupo);
    const ok = comArea.filter((i) => perfil.areas.includes(cargos[i].area_grupo));
    if (ok.length) {
      const nomes = [...new Set(ok.map((i) => cargos[i].area_grupo))];
      casa.push(`área ${nomes.slice(0, 2).join(' e ')}`);
      cargosOk = ok.concat(cargosOk.filter((i) => !cargos[i].area_grupo));
    } else if (comArea.length) {
      naoCasa.push('área diferente das que você escolheu');
    } else {
      semDado.push('área do cargo não informada');
    }
  }
  if (perfil.municipios?.length) {
    if (reg.municipio_slug && perfil.municipios.includes(reg.municipio_slug)) casa.push(`município ${reg.municipio}`);
    else if (reg.abrangencia === 'estadual' && perfil.municipios.includes('estadual')) casa.push('lotação em todo o estado');
    else if (reg.abrangencia === 'diversos' || reg.abrangencia === 'indeterminado') semDado.push('lotação em vários municípios ou não definida');
    else naoCasa.push('município fora da sua lista');
  }
  if (perfil.remuneracao_min) {
    const r = reg.remuneracao_filtro || {};
    const teto = r.maxima ?? r.minima ?? null;
    if (teto === null) semDado.push('remuneração não informada');
    else if (teto >= perfil.remuneracao_min) casa.push(`remuneração a partir de ${moedaCurta(perfil.remuneracao_min)}`);
    else naoCasa.push(`remuneração abaixo de ${moedaCurta(perfil.remuneracao_min)}`);
  }
  if (perfil.tipos?.length) {
    const t = reg.tipo === 'concurso_publico' ? 'concurso' : 'seletivo';
    if (perfil.tipos.includes(t)) casa.push(t === 'concurso' ? 'concurso público' : 'processo seletivo');
    else naoCasa.push(t === 'concurso' ? 'é concurso público' : 'é processo seletivo');
  }
  if (perfil.regimes?.length) {
    if (!reg.regime || reg.regime === 'nao_informado') semDado.push('regime de contratação não informado');
    else if (perfil.regimes.includes(reg.regime)) casa.push(`regime ${ROTULO_REGIME[reg.regime] || reg.regime}`);
    else naoCasa.push(`regime ${ROTULO_REGIME[reg.regime] || reg.regime}`);
  }

  // Um criterio que nao casa basta para tirar a oportunidade dos seus
  // interesses; criterio sem dado so impede a confirmacao completa.
  let estado;
  if (naoCasa.length) estado = 'incompativel';
  else if (casa.length && !semDado.length) estado = 'compativel';
  else if (casa.length) estado = 'parcial';
  else estado = 'indeterminado';
  return { estado, casa, nao_casa: naoCasa, sem_dado: semDado, cargos: cargosOk };
}

/** Frase para a interface: "Compatível com seus interesses: nível superior, área ... e município ...". */
export function fraseCompatibilidade(resultado) {
  const lista = (itens) => (itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);
  if (resultado.estado === 'compativel') return `Compatível com seus interesses: ${lista(resultado.casa)}.`;
  if (resultado.estado === 'parcial') {
    return `Compatível em parte: ${lista(resultado.casa)}. Não foi possível confirmar: ${lista(resultado.sem_dado)}.`;
  }
  if (resultado.estado === 'incompativel') return `Fora dos seus interesses: ${lista(resultado.nao_casa)}.`;
  return 'Não foi possível confirmar a compatibilidade com os dados disponíveis.';
}
