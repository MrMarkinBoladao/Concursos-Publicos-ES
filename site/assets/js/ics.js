// Exportacao de calendario no formato iCalendar (RFC 5545), compativel com
// Google Agenda, Outlook e Calendario da Apple. Funcao pura: recebe eventos e
// devolve o texto do arquivo .ics.

import { somarDias, dataBR } from './util.js';
import { nomeCurtoOrgao, tituloCargos } from './modelo.js';

const ROTULO_EVENTO = {
  inscricao_inicio: 'Início das inscrições',
  inscricao_fim: 'Fim das inscrições',
  prova: 'Prova objetiva',
  etapa: 'Etapa',
};

/** Escapa texto de propriedade iCalendar. */
export function escaparICS(texto) {
  return String(texto ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Dobra linhas em 75 octetos (UTF-8), como manda a RFC 5545. */
export function dobrar(linha) {
  const enc = new TextEncoder();
  if (enc.encode(linha).length <= 75) return linha;
  const partes = [];
  let atual = '';
  let tam = 0;
  for (const ch of linha) {
    const n = enc.encode(ch).length;
    const limite = partes.length ? 74 : 75; // continuacao comeca com espaco
    if (tam + n > limite) {
      partes.push(atual);
      atual = '';
      tam = 0;
    }
    atual += ch;
    tam += n;
  }
  partes.push(atual);
  return partes.map((p, i) => (i ? ` ${p}` : p)).join('\r\n');
}

function compacta(iso) {
  return iso.replace(/-/g, '');
}

function carimbo(agora) {
  return agora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * eventos: [{data, tipo, titulo, confirmada, reg}]
 * opcoes: {urlBase, agora, nome, alarmeDias}
 */
export function gerarICS(eventos, opcoes = {}) {
  const agora = opcoes.agora || new Date();
  const urlBase = opcoes.urlBase || '';
  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Concursos ES//Painel de concursos do Espirito Santo//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaparICS(opcoes.nome || 'Concursos ES')}`,
    'X-WR-TIMEZONE:America/Sao_Paulo',
  ];
  for (const e of eventos) {
    const reg = e.reg;
    const rotulo = ROTULO_EVENTO[e.tipo] || 'Etapa';
    const prefixo = e.confirmada ? '' : '[NÃO CONFIRMADA] ';
    const titulo = `${prefixo}${rotulo}: ${nomeCurtoOrgao(reg)} - ${tituloCargos(reg, 1)}`;
    const url = urlBase ? `${urlBase}#/oportunidade/${encodeURIComponent(reg.id)}` : '';
    const descricao = [
      e.tipo === 'etapa' ? e.titulo : rotulo,
      `${reg.orgao}${reg.municipio ? ` (${reg.municipio})` : ''}`,
      e.confirmada
        ? 'Data registrada com base em fonte oficial, diário oficial ou banca.'
        : 'ATENÇÃO: data prevista ou não confirmada no edital oficial. Confira antes de se programar.',
      `Edital: ${reg.edital_numero || 'não informado'}`,
      `Última verificação das fontes: ${dataBR(reg.ultima_verificacao)}`,
      'Confirme sempre no edital e nos canais oficiais.',
      url,
    ].filter(Boolean).join('\n');
    linhas.push(
      'BEGIN:VEVENT',
      `UID:${reg.id}-${e.tipo}-${compacta(e.data)}@concursos-es`,
      `DTSTAMP:${carimbo(agora)}`,
      `DTSTART;VALUE=DATE:${compacta(e.data)}`,
      `DTEND;VALUE=DATE:${compacta(somarDias(e.data, 1))}`,
      `SUMMARY:${escaparICS(titulo)}`,
      `DESCRIPTION:${escaparICS(descricao)}`,
      `CATEGORIES:${escaparICS(rotulo)}`,
      `STATUS:${e.confirmada ? 'CONFIRMED' : 'TENTATIVE'}`,
      'TRANSP:TRANSPARENT',
    );
    if (url) linhas.push(`URL:${url}`);
    const alarme = opcoes.alarmeDias ?? 1;
    if (alarme > 0 && (e.tipo === 'inscricao_fim' || e.tipo === 'prova')) {
      linhas.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escaparICS(titulo)}`,
        // Lembrete as 9h do dia anterior (evento de dia inteiro comeca 0h).
        `TRIGGER:-PT${alarme * 24 - 9}H`,
        'END:VALARM',
      );
    }
    linhas.push('END:VEVENT');
  }
  linhas.push('END:VCALENDAR');
  return `${linhas.map(dobrar).join('\r\n')}\r\n`;
}
