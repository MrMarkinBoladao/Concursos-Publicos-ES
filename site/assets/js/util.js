// Utilitarios puros (sem DOM): texto, datas e moeda.
// Este modulo e importado tambem pelos testes em Node (site/testes/).

export const AUSENTE = 'não informado';
export const NAO_INFORMADO = 'Não informado';
export const FUSO = 'America/Sao_Paulo';

/** Minusculas, sem acento, pontuacao vira espaco, espacos colapsados. */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9$]+/g, ' ')
    .trim();
}

/** True quando o valor representa dado ausente no esquema do repositorio. */
export function ausente(valor) {
  return valor === null || valor === undefined || valor === '' ||
    (typeof valor === 'string' && normalizar(valor) === 'nao informado');
}

/** Texto para exibir: "Não informado" quando ausente. */
export function texto(valor) {
  if (ausente(valor)) return NAO_INFORMADO;
  if (typeof valor === 'string' && normalizar(valor).startsWith('nao informado')) {
    // "não informado — o edital não fixa valor" -> mantém a ressalva, com maiúscula.
    return valor.charAt(0).toUpperCase() + valor.slice(1);
  }
  return String(valor);
}

const MAPA_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapar(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => MAPA_ESCAPE[c]);
}

/** URL segura para href: so http(s). Qualquer outra coisa vira ''. */
export function urlSegura(valor) {
  if (typeof valor !== 'string') return '';
  const v = valor.trim();
  return /^https?:\/\//i.test(v) ? v : '';
}

export function dominio(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// ------------------------------------------------------------------ datas

/** Data de hoje no fuso de Brasilia, como 'AAAA-MM-DD'. */
export function hojeISO(agora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(agora);
  const v = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}`;
}

/** 'AAAA-MM-DD' valida -> numero de dias desde a epoca; senao null. */
export function diaNumero(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [a, m, d] = iso.split('-').map(Number);
  const t = Date.UTC(a, m - 1, d);
  const data = new Date(t);
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== m - 1 || data.getUTCDate() !== d) return null;
  return Math.round(t / 86400000);
}

export function dataValida(iso) {
  return diaNumero(iso) !== null;
}

/** Dias de 'de' ate 'ate' (ate - de), ou null se alguma data faltar. */
export function diasEntre(de, ate) {
  const a = diaNumero(de);
  const b = diaNumero(ate);
  return a === null || b === null ? null : b - a;
}

export function somarDias(iso, n) {
  const base = diaNumero(iso);
  if (base === null) return null;
  return new Date((base + n) * 86400000).toISOString().slice(0, 10);
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export { MESES, MESES_CURTOS, DIAS_SEMANA, DIAS_CURTOS };

/** 'AAAA-MM-DD' -> 'DD/MM/AAAA', ou 'Não informado'. */
export function dataBR(iso) {
  if (!dataValida(iso)) return NAO_INFORMADO;
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/** 'AAAA-MM-DD' -> '18 dez 2026'. */
export function dataCurta(iso, comAno = true) {
  if (!dataValida(iso)) return NAO_INFORMADO;
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES_CURTOS[m - 1]}${comAno ? ` ${a}` : ''}`;
}

export function dataExtensa(iso) {
  if (!dataValida(iso)) return NAO_INFORMADO;
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

export function diaDaSemana(iso) {
  const n = diaNumero(iso);
  if (n === null) return 0;
  // 1970-01-01 foi quinta-feira (4).
  return (((n + 4) % 7) + 7) % 7;
}

/** Texto relativo: 'hoje', 'amanhã', 'em 3 dias', 'há 2 dias'. */
export function relativo(iso, hoje) {
  const d = diasEntre(hoje, iso);
  if (d === null) return '';
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  if (d > 1) return `em ${d} dias`;
  return `há ${-d} dias`;
}

/** Data e hora ISO com fuso -> 'DD/MM/AAAA às HH:MM' em Brasilia. */
export function dataHoraBR(isoCompleto) {
  if (!isoCompleto) return NAO_INFORMADO;
  const data = new Date(isoCompleto);
  if (Number.isNaN(data.getTime())) return NAO_INFORMADO;
  const f = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  return f.format(data).replace(',', ' às');
}

// ------------------------------------------------------------------ moeda

export function moeda(valor) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return NAO_INFORMADO;
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Moeda sem centavos quando redonda: 'R$ 5.000' / 'R$ 3.319,02'. */
export function moedaCurta(valor) {
  if (valor === null || valor === undefined) return NAO_INFORMADO;
  const n = Number(valor);
  const inteiro = Math.abs(n - Math.round(n)) < 0.005;
  return n.toLocaleString('pt-BR', {
    style: 'currency', currency: 'BRL',
    minimumFractionDigits: inteiro ? 0 : 2, maximumFractionDigits: inteiro ? 0 : 2,
  });
}

/** Faixa de remuneracao de um registro, como no README. */
export function faixa(min, max) {
  if (min == null && max == null) return NAO_INFORMADO;
  if (min != null && max != null) {
    if (Math.abs(min - max) < 0.01) return moedaCurta(min);
    return `${moedaCurta(min)} a ${moedaCurta(max)}`;
  }
  return max != null ? `até ${moedaCurta(max)}` : `a partir de ${moedaCurta(min)}`;
}

/** Converte 'R$ 5.000', '5 mil', '5000,50' em numero; null se nao der. */
export function lerValor(textoValor) {
  const t = String(textoValor ?? '').toLowerCase().replace(/r\$\s*/g, '').trim();
  const m = t.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*(mil|k)?$/);
  if (!m) return null;
  let n = Number(m[1].replace(/\./g, '') + (m[2] ? `.${m[2]}` : ''));
  if (m[3]) n *= 1000;
  return Number.isFinite(n) ? n : null;
}

export function plural(n, singular, pluralTxt) {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? singular : (pluralTxt || `${singular}s`)}`;
}

export function debounce(fn, ms = 120) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
