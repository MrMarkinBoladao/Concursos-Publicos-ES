// Calendario de inscricoes, provas e etapas: mes, semana e lista, com
// exportacao .ics. Datas nao confirmadas em fonte primaria aparecem
// tracejadas e sao marcadas no arquivo exportado.

import {
  icone, escapar, linhaData, vazio, toast, baixarArquivo, cabecalhoPagina, aviso,
} from '../ui.js';
import { eventosCalendario, tituloCargos, nomeCurtoOrgao } from '../modelo.js';
import { gerarICS } from '../ics.js';
import { store } from '../sessao.js';
import { urlBaseSite } from '../dados.js';
import {
  MESES, DIAS_CURTOS, somarDias, diaDaSemana, dataExtensa, dataValida, plural, diasEntre,
} from '../util.js';

const TIPOS = {
  inscricao_inicio: 'Início das inscrições',
  inscricao_fim: 'Fim das inscrições',
  prova: 'Prova',
  etapa: 'Outras etapas',
};

function iso(a, m, d) {
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function diasNoMes(a, m) {
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

function rotuloEvento(e) {
  const base = e.tipo === 'etapa' ? e.titulo : TIPOS[e.tipo];
  return `${base}: ${nomeCurtoOrgao(e.reg)} · ${tituloCargos(e.reg, 1)}${e.confirmada ? '' : ' (não confirmada)'}`;
}

function chipEvento(e) {
  const curto = `${nomeCurtoOrgao(e.reg)} · ${tituloCargos(e.reg, 1)}`;
  return `<a class="ev ev--${e.tipo} ${e.confirmada ? '' : 'ev--incerta'}" href="#/oportunidade/${encodeURIComponent(e.reg.id)}" title="${escapar(rotuloEvento(e))}">${escapar(curto)}</a>`;
}

export async function renderizar(alvo, ctx, rota) {
  const hoje = ctx.hoje;
  const p = rota.params;
  const estreito = matchMedia('(max-width: 720px)').matches;
  const estado = {
    vista: ['mes', 'semana', 'lista'].includes(p.get('vista')) ? p.get('vista') : (estreito ? 'lista' : 'mes'),
    data: dataValida(p.get('data')) ? p.get('data') : hoje,
    tipos: (p.get('tipos') || '').split(',').filter((t) => TIPOS[t]),
    favoritos: p.get('so') === 'favoritos',
    passados: p.get('passados') === '1',
    selecionado: null,
  };
  if (!estado.tipos.length) estado.tipos = Object.keys(TIPOS);
  const todos = eventosCalendario(ctx.registros);

  const filtrados = () => todos.filter((e) => estado.tipos.includes(e.tipo) && (!estado.favoritos || store.ehFavorito(e.reg.id)));

  const rotaAtual = () => {
    const q = new URLSearchParams();
    q.set('vista', estado.vista);
    if (estado.data !== hoje) q.set('data', estado.data);
    if (estado.tipos.length !== Object.keys(TIPOS).length) q.set('tipos', estado.tipos.join(','));
    if (estado.favoritos) q.set('so', 'favoritos');
    if (estado.passados) q.set('passados', '1');
    return `#/calendario?${q}`;
  };

  alvo.innerHTML = `
    ${cabecalhoPagina({
    titulo: 'Calendário',
    descricao: 'Inscrições, provas e outras etapas de todas as oportunidades. Datas tracejadas são previstas ou não confirmadas em fonte oficial.',
    acoes: `<button type="button" class="botao botao--primario" data-exportar>${icone('baixar', 'ic--p')}Exportar para a agenda (.ics)</button>`,
  })}
    <div class="cal-barra">
      <div class="abas" role="tablist" aria-label="Visualização">
        <button type="button" role="tab" class="aba" data-vista="mes">${icone('grade', 'ic--p')}Mês</button>
        <button type="button" role="tab" class="aba" data-vista="semana">${icone('semana', 'ic--p')}Semana</button>
        <button type="button" role="tab" class="aba" data-vista="lista">${icone('lista', 'ic--p')}Lista</button>
      </div>
      <div class="cal-barra__mes" id="navegar-periodo">
        <button type="button" class="botao-icone" data-mover="-1" aria-label="Período anterior">${icone('esquerda')}</button>
        <h2 id="titulo-periodo" aria-live="polite"></h2>
        <button type="button" class="botao-icone" data-mover="1" aria-label="Próximo período">${icone('direita')}</button>
        <button type="button" class="botao botao--p" data-hoje>Hoje</button>
      </div>
      <label class="marcador" style="margin-left:auto"><input type="checkbox" data-favoritos ${estado.favoritos ? 'checked' : ''}><span>Só favoritos</span></label>
    </div>
    <div class="cal-legenda" role="group" aria-label="Tipos de data">
      ${Object.entries(TIPOS).map(([t, r]) => `<label class="opcao"><input type="checkbox" data-tipo="${t}" ${estado.tipos.includes(t) ? 'checked' : ''}><span><i class="leg-${t}" style="width:10px;height:10px;border-radius:3px;display:inline-block"></i>${escapar(r)}</span></label>`).join('')}
      <span><i class="leg-incerta"></i>Data não confirmada</span>
    </div>
    <div id="cal-corpo"></div>
    <div id="cal-dia" class="mt"></div>
    <div class="mt-g">${aviso('neutro', '<p>O arquivo .ics funciona no Google Agenda, Outlook e no calendário do celular. Ele traz lembretes um dia antes do fim das inscrições e das provas. Datas não confirmadas vão marcadas como <b>[NÃO CONFIRMADA]</b>. Confirme sempre no edital.</p>', 'calendario')}</div>`;

  const corpo = alvo.querySelector('#cal-corpo');
  const painelDia = alvo.querySelector('#cal-dia');

  function porDia(eventos) {
    const m = new Map();
    for (const e of eventos) {
      if (!m.has(e.data)) m.set(e.data, []);
      m.get(e.data).push(e);
    }
    return m;
  }

  function mostrarDia(dia, mapa) {
    estado.selecionado = dia;
    const lista = mapa.get(dia) || [];
    painelDia.innerHTML = `<div class="cartao cartao--sem-padding"><div style="padding:14px 16px 6px"><h3 style="text-transform:capitalize">${escapar(dataExtensa(dia))}</h3></div>
      ${lista.length ? `<div class="linhas">${lista.map((e) => linhaData(e.reg, ctx, e.data, `${e.tipo === 'etapa' ? e.titulo : TIPOS[e.tipo]}${e.confirmada ? '' : ' (não confirmada)'}`, e.tipo === 'inscricao_fim' ? 'alerta' : '')).join('')}</div>` : `<p class="discreto" style="padding:0 16px 14px">Nenhuma data neste dia.</p>`}</div>`;
    corpo.querySelectorAll('[data-dia]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dia === dia)));
  }

  function celulaDia(dia, mapa, fora, limite) {
    const lista = mapa.get(dia) || [];
    const n = Number(dia.slice(8));
    const ehHoje = dia === hoje;
    const visiveis = lista.slice(0, limite);
    return `<div class="cal-dia ${fora ? 'cal-dia--fora' : ''} ${ehHoje ? 'cal-dia--hoje' : ''}">
      <button type="button" class="cal-dia__n botao-icone" style="width:26px;height:26px;border-radius:50%" data-dia="${dia}" aria-label="${escapar(dataExtensa(dia))}: ${plural(lista.length, 'data')}">${n}</button>
      ${visiveis.map(chipEvento).join('')}
      ${lista.length > limite ? `<button type="button" class="ev ev--mais" data-dia="${dia}">+${lista.length - limite} mais</button>` : ''}
    </div>`;
  }

  function desenharMes(mapa) {
    const [a, m] = estado.data.split('-').map(Number);
    const primeiro = iso(a, m, 1);
    const inicio = somarDias(primeiro, -diaDaSemana(primeiro));
    const ultimo = iso(a, m, diasNoMes(a, m));
    const fim = somarDias(ultimo, 6 - diaDaSemana(ultimo));
    alvo.querySelector('#titulo-periodo').textContent = `${MESES[m - 1]} de ${a}`;
    let html = DIAS_CURTOS.map((d) => `<div class="cal-mes__dia-semana">${d}</div>`).join('');
    for (let d = inicio; d <= fim; d = somarDias(d, 1)) {
      html += celulaDia(d, mapa, d.slice(0, 7) !== estado.data.slice(0, 7), 3);
    }
    corpo.innerHTML = `<div class="cal-mes" role="grid" aria-label="${escapar(MESES[m - 1])} de ${a}">${html}</div>`;
    const doMes = [...mapa.keys()].filter((d) => d.startsWith(estado.data.slice(0, 7))).length;
    if (!doMes) corpo.insertAdjacentHTML('beforeend', `<p class="discreto mt">Nenhuma data neste mês com os filtros escolhidos.</p>`);
  }

  function desenharSemana(mapa) {
    const inicio = somarDias(estado.data, -diaDaSemana(estado.data));
    const fim = somarDias(inicio, 6);
    alvo.querySelector('#titulo-periodo').textContent = `${Number(inicio.slice(8))}/${inicio.slice(5, 7)} a ${Number(fim.slice(8))}/${fim.slice(5, 7)}`;
    let html = '';
    for (let i = 0; i < 7; i += 1) {
      const d = somarDias(inicio, i);
      const lista = mapa.get(d) || [];
      html += `<div class="cal-dia ${d === hoje ? 'cal-dia--hoje' : ''}"><div class="cal-dia__cab"><span class="cal-dia__n">${Number(d.slice(8))}</span>${DIAS_CURTOS[i]}</div>${lista.map(chipEvento).join('') || '<span class="discreto" style="font-size:12px">—</span>'}</div>`;
    }
    corpo.innerHTML = `<div class="cal-semana">${html}</div>`;
  }

  function desenharLista(eventos) {
    alvo.querySelector('#titulo-periodo').textContent = estado.passados ? 'Todas as datas' : 'A partir de hoje';
    const lista = estado.passados ? eventos : eventos.filter((e) => e.data >= hoje);
    if (!lista.length) {
      corpo.innerHTML = `<div class="cartao">${vazio({ icone: 'calendario', titulo: 'Nenhuma data encontrada', texto: estado.favoritos ? 'Seus favoritos não têm datas futuras registradas.' : 'Não há datas futuras com os filtros escolhidos.' })}</div>`;
      return;
    }
    const mapa = porDia(lista);
    corpo.innerHTML = [...mapa.entries()].map(([dia, evs]) => `<section class="cal-lista__dia ${dia === hoje ? 'cal-lista__dia--hoje' : ''}">
      <h3>${dia === hoje ? 'Hoje, ' : diasEntre(hoje, dia) === 1 ? 'Amanhã, ' : ''}${escapar(dataExtensa(dia))}</h3>
      <div class="cartao cartao--sem-padding"><div class="linhas">${evs.map((e) => linhaData(e.reg, ctx, e.data, `${e.tipo === 'etapa' ? e.titulo : TIPOS[e.tipo]}${e.confirmada ? '' : ' (não confirmada)'}`, e.tipo === 'inscricao_fim' ? 'alerta' : '')).join('')}</div></div>
    </section>`).join('') + `<p class="mt"><button type="button" class="botao botao--p" data-passados>${estado.passados ? 'Esconder datas passadas' : 'Mostrar também datas passadas'}</button></p>`;
  }

  function desenhar() {
    const eventos = filtrados();
    const mapa = porDia(eventos);
    alvo.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vista === estado.vista)));
    alvo.querySelector('[data-hoje]').hidden = estado.vista === 'lista';
    alvo.querySelectorAll('[data-mover]').forEach((b) => { b.hidden = estado.vista === 'lista'; });
    painelDia.innerHTML = '';
    if (estado.vista === 'mes') desenharMes(mapa);
    else if (estado.vista === 'semana') desenharSemana(mapa);
    else desenharLista(eventos);
    if (estado.vista === 'mes' && estado.selecionado) mostrarDia(estado.selecionado, mapa);
    history.replaceState(null, '', rotaAtual());
    return mapa;
  }

  let mapaAtual = desenhar();

  alvo.addEventListener('click', (e) => {
    const t = e.target;
    const vista = t.closest('[data-vista]');
    if (vista) { estado.vista = vista.dataset.vista; mapaAtual = desenhar(); return; }
    const mover = t.closest('[data-mover]');
    if (mover) {
      const passo = Number(mover.dataset.mover);
      if (estado.vista === 'mes') {
        let [a, m] = estado.data.split('-').map(Number);
        m += passo;
        if (m < 1) { m = 12; a -= 1; }
        if (m > 12) { m = 1; a += 1; }
        estado.data = iso(a, m, 1);
      } else {
        estado.data = somarDias(estado.data, 7 * passo);
      }
      estado.selecionado = null;
      mapaAtual = desenhar();
      return;
    }
    if (t.closest('[data-hoje]')) { estado.data = hoje; estado.selecionado = hoje; mapaAtual = desenhar(); return; }
    if (t.closest('[data-passados]')) { estado.passados = !estado.passados; mapaAtual = desenhar(); return; }
    const dia = t.closest('[data-dia]');
    if (dia) { mostrarDia(dia.dataset.dia, mapaAtual); painelDia.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
    if (t.closest('[data-exportar]')) {
      const eventos = filtrados().filter((ev) => diasEntre(hoje, ev.data) >= -30);
      if (!eventos.length) { toast('Nenhuma data para exportar com estes filtros.', { icone: 'info' }); return; }
      const nome = estado.favoritos ? 'concursos-es-favoritos.ics' : 'concursos-es.ics';
      baixarArquivo(nome, gerarICS(eventos, { urlBase: urlBaseSite(), nome: estado.favoritos ? 'Concursos ES - favoritos' : 'Concursos ES' }), 'text/calendar;charset=utf-8');
      const incertas = eventos.filter((ev) => !ev.confirmada).length;
      toast(`${plural(eventos.length, 'data exportada', 'datas exportadas')}${incertas ? `, ${incertas} não confirmada${incertas === 1 ? '' : 's'}` : ''}`, { icone: 'calendario' });
    }
  });

  alvo.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-favoritos]')) { estado.favoritos = t.checked; mapaAtual = desenhar(); }
    if (t.matches('[data-tipo]')) {
      estado.tipos = [...alvo.querySelectorAll('[data-tipo]:checked')].map((x) => x.dataset.tipo);
      mapaAtual = desenhar();
    }
  });

  return { titulo: 'Calendário' };
}
