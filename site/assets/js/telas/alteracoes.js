// "Alteracoes registradas": mudancas de prazo, vagas, remuneracao, status e
// links apuradas no historico do git, agrupadas por dia.

import { icone, escapar, vazio, cabecalhoPagina } from '../ui.js';
import { carregarExtra } from '../dados.js';
import { itemAlteracao } from './mudancas.js';
import { dataExtensa, normalizar, plural, debounce } from '../util.js';

const FILTROS = {
  todas: { rotulo: 'Todas', teste: () => true },
  prazos: { rotulo: 'Prazos', teste: (it) => it.mudancas?.some((m) => /inscricoes\.|prova\./.test(m.campo)) },
  status: { rotulo: 'Situação', teste: (it) => it.mudancas?.some((m) => m.campo === 'status') },
  valores: { rotulo: 'Vagas e salário', teste: (it) => it.mudancas?.some((m) => /remuneracao|vagas|cadastro_reserva/.test(m.campo)) },
  links: { rotulo: 'Links', teste: (it) => it.mudancas?.some((m) => m.campo.startsWith('links.')) },
  novos: { rotulo: 'Entradas no painel', teste: (it) => it.tipo === 'novo_registro' },
};
const POR_PAGINA = 40;

export async function renderizar(alvo, ctx, rota) {
  alvo.innerHTML = `${cabecalhoPagina({ titulo: 'Alterações registradas', descricao: 'Carregando o histórico…' })}<div class="cartao"><div class="esqueleto" style="height:220px"></div></div>`;
  const dados = await carregarExtra('alteracoes.json');
  const itens = [...(dados.itens || [])].sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const estado = {
    filtro: FILTROS[rota.params.get('tipo')] ? rota.params.get('tipo') : 'todas',
    q: rota.params.get('q') || '',
    limite: POR_PAGINA,
  };

  function nomeBusca(it) {
    const reg = ctx.porId.get(it.id);
    return normalizar([it.id, reg?.orgao, reg?.orgao_sigla, reg?.municipio, ...(reg?.cargos || []).map((c) => c.nome)].filter(Boolean).join(' '));
  }
  const chaves = new Map(itens.map((it) => [it, nomeBusca(it)]));

  alvo.innerHTML = `${cabecalhoPagina({
    titulo: 'Alterações registradas',
    descricao: `O que mudou nos registros conferidos${dados.janela_dias ? ` nos últimos ${dados.janela_dias} dias` : ''}: prazos, vagas, remuneração, situação e links do edital. Cada mudança vem do histórico público do repositório.`,
  })}
    <div class="cartao">
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
        <div class="chips" role="group" aria-label="Tipo de alteração" id="a-tipos"></div>
        <label class="sr" for="a-q">Filtrar por órgão ou cargo</label>
        <input class="entrada" id="a-q" type="search" placeholder="Filtrar por órgão, cidade ou cargo" value="${escapar(estado.q)}" style="flex:1;min-width:200px">
      </div>
    </div>
    <div id="a-lista" class="mt" aria-live="polite"></div>
    <div class="mais-resultados" id="a-mais"></div>
    ${dados.completo === false ? '<p class="discreto mt">O histórico do repositório disponível na geração do site estava incompleto, então mudanças mais antigas podem não aparecer.</p>' : ''}`;

  const lista = alvo.querySelector('#a-lista');
  const mais = alvo.querySelector('#a-mais');

  function desenhar() {
    const termo = normalizar(estado.q);
    alvo.querySelector('#a-tipos').innerHTML = Object.entries(FILTROS).map(([k, f]) => `<button type="button" class="chip" data-tipo="${k}" aria-pressed="${estado.filtro === k}">${escapar(f.rotulo)}</button>`).join('');
    const filtrados = itens
      .filter(FILTROS[estado.filtro].teste)
      .filter((it) => !termo || termo.split(/\s+/).every((t) => chaves.get(it).includes(t)));
    if (!filtrados.length) {
      lista.innerHTML = `<div class="cartao">${vazio({ icone: 'historico', titulo: 'Nenhuma alteração com esses filtros', texto: 'Tente outro tipo de alteração ou limpe o texto.' })}</div>`;
      mais.innerHTML = '';
      return;
    }
    const visiveis = filtrados.slice(0, estado.limite);
    const grupos = new Map();
    visiveis.forEach((it) => {
      if (!grupos.has(it.data)) grupos.set(it.data, []);
      grupos.get(it.data).push(it);
    });
    lista.innerHTML = [...grupos.entries()].map(([data, doDia]) => `<section class="secao" style="margin-bottom:18px">
      <h2 style="font-size:15px;display:flex;gap:8px;align-items:center">${icone('calendario', 'ic--p')}${escapar(dataExtensa(data))} <span class="discreto">${plural(doDia.length, 'mudança', 'mudanças')}</span></h2>
      <ul class="fontes">${doDia.map((it) => itemAlteracao(it, ctx)).join('')}</ul>
    </section>`).join('');
    const resto = filtrados.length - estado.limite;
    mais.innerHTML = resto > 0 ? `<button type="button" class="botao" data-mais>Mostrar mais ${Math.min(POR_PAGINA, resto)} de ${resto} restantes</button>` : '';
  }

  function sincronizarUrl() {
    const q = new URLSearchParams();
    if (estado.filtro !== 'todas') q.set('tipo', estado.filtro);
    if (estado.q) q.set('q', estado.q);
    const s = q.toString();
    history.replaceState(null, '', `#/alteracoes${s ? `?${s}` : ''}`);
  }

  desenhar();
  alvo.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tipo]');
    if (t) { estado.filtro = t.dataset.tipo; estado.limite = POR_PAGINA; desenhar(); sincronizarUrl(); return; }
    if (e.target.closest('[data-mais]')) { estado.limite += POR_PAGINA; desenhar(); }
  });
  alvo.querySelector('#a-q').addEventListener('input', debounce((e) => { estado.q = e.target.value.trim(); estado.limite = POR_PAGINA; desenhar(); sincronizarUrl(); }, 180));

  return { titulo: 'Alterações registradas' };
}
