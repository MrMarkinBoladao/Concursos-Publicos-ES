// "Meu perfil": interesses da pessoa para destacar oportunidades compativeis.
// Nada aqui afirma elegibilidade; so compara com o que o registro informa.

import {
  icone, escapar, cartaoOportunidade, vazio, toast, cabecalhoPagina, aviso,
} from '../ui.js';
import { ROTULOS_NIVEL, ROTULOS_REGIME, estaAberto, ehEncerrado } from '../modelo.js';
import { compatibilidade, perfilPreenchido, PERFIL_VAZIO } from '../perfil.js';
import { store } from '../sessao.js';
import { debounce, normalizar, plural } from '../util.js';

export async function renderizar(alvo, ctx) {
  const hoje = ctx.hoje;
  const areas = [...new Set(ctx.registros.flatMap((r) => r.area_grupos || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const municipios = [{ slug: 'estadual', nome: 'Aceito lotação em todo o estado' }, ...ctx.municipios];

  const p = { ...PERFIL_VAZIO, ...store.estado.perfil };
  alvo.innerHTML = `
    ${cabecalhoPagina({
    titulo: 'Meu perfil',
    descricao: 'Diga o que procura e o painel destaca as oportunidades compatíveis, explicando o motivo. Fica salvo só neste navegador.',
  })}
    <div class="detalhe-layout" style="margin-top:0">
      <form class="detalhe-corpo" id="perfil" novalidate>
        <fieldset class="cartao" style="margin:0">
          <legend class="sr">Escolaridade</legend>
          <div class="cartao__titulo"><h2>${icone('escolaridade')} Sua escolaridade</h2></div>
          <div class="opcoes">
            <label class="opcao"><input type="radio" name="escolaridade" value="" ${!p.escolaridade ? 'checked' : ''}><span>Prefiro não informar</span></label>
            ${['fundamental', 'medio', 'tecnico', 'superior', 'pos'].map((n) => `<label class="opcao"><input type="radio" name="escolaridade" value="${n}" ${p.escolaridade === n ? 'checked' : ''}><span>${ROTULOS_NIVEL[n]}</span></label>`).join('')}
          </div>
          <p class="discreto mt" style="margin-bottom:0">Quem tem nível superior também pode disputar cargos de nível médio e fundamental. Cargos técnicos exigem curso técnico específico.</p>
        </fieldset>

        <fieldset class="cartao" style="margin:0">
          <legend class="sr">Áreas de interesse</legend>
          <div class="cartao__titulo"><h2>${icone('camadas')} Áreas de interesse</h2></div>
          <div class="opcoes">${areas.map((a) => `<label class="opcao"><input type="checkbox" name="areas" value="${escapar(a)}" ${p.areas.includes(a) ? 'checked' : ''}><span>${escapar(a)}</span></label>`).join('')}</div>
        </fieldset>

        <fieldset class="cartao" style="margin:0">
          <legend class="sr">Municípios</legend>
          <div class="cartao__titulo"><h2>${icone('local')} Onde quer trabalhar</h2><span class="discreto" id="n-mun"></span></div>
          <input type="search" class="entrada filtro__busca" placeholder="Filtrar municípios" id="filtrar-mun" aria-label="Filtrar municípios">
          <div class="filtro__lista" style="max-height:260px">${municipios.map((m) => `<label class="marcador"><input type="checkbox" name="municipios" value="${escapar(m.slug)}" ${p.municipios.includes(m.slug) ? 'checked' : ''}><span>${escapar(m.nome)}</span></label>`).join('')}</div>
        </fieldset>

        <div class="cartao">
          <div class="cartao__titulo"><h2>${icone('salario')} Contratação</h2></div>
          <div class="grade-2">
            <label class="campo"><span>Remuneração mínima desejada (R$)</span><input class="entrada" type="number" inputmode="numeric" min="0" step="100" name="remuneracao_min" value="${p.remuneracao_min ?? ''}" placeholder="Ex.: 3000"></label>
            <fieldset class="campo" style="border:0;padding:0;margin:0"><legend>Tipo de seleção</legend>
              <div class="opcoes">
                <label class="opcao"><input type="checkbox" name="tipos" value="concurso" ${p.tipos.includes('concurso') ? 'checked' : ''}><span>Concurso público</span></label>
                <label class="opcao"><input type="checkbox" name="tipos" value="seletivo" ${p.tipos.includes('seletivo') ? 'checked' : ''}><span>Processo seletivo</span></label>
              </div>
            </fieldset>
          </div>
          <fieldset class="campo mt" style="border:0;padding:0;margin-top:14px"><legend>Regime de contratação</legend>
            <div class="opcoes">${['estatutario', 'clt', 'designacao_temporaria'].map((r) => `<label class="opcao"><input type="checkbox" name="regimes" value="${r}" ${p.regimes.includes(r) ? 'checked' : ''}><span>${ROTULOS_REGIME[r]}</span></label>`).join('')}</div>
          </fieldset>
        </div>
        <div class="alinha"><button type="button" class="botao botao--perigo botao--p" data-limpar-perfil>${icone('lixeira', 'ic--p')}Limpar perfil</button><span class="discreto" aria-live="polite" id="salvo"></span></div>
      </form>

      <aside class="detalhe-lado" aria-label="Resultado">
        <div class="cartao" id="resumo-perfil"></div>
        ${aviso('neutro', '<p><strong>Compatível não é o mesmo que elegível.</strong> A comparação usa só o que o registro informa. Quando o edital não traz escolaridade, área, município ou salário, o painel avisa que não pôde confirmar.</p>', 'info')}
      </aside>
    </div>
    <section class="secao" aria-labelledby="perfil-resultados">
      <div class="secao__topo"><h2 id="perfil-resultados">${icone('checkCirculo')}Oportunidades compatíveis em andamento</h2></div>
      <div id="perfil-lista"></div>
    </section>`;

  const form = alvo.querySelector('#perfil');

  function ler() {
    const d = new FormData(form);
    const v = d.get('remuneracao_min');
    return {
      escolaridade: String(d.get('escolaridade') || ''),
      areas: d.getAll('areas').map(String),
      municipios: d.getAll('municipios').map(String),
      remuneracao_min: v !== null && v !== '' && Number(v) > 0 ? Number(v) : null,
      tipos: d.getAll('tipos').map(String),
      regimes: d.getAll('regimes').map(String),
    };
  }

  function resultados() {
    const perfil = store.estado.perfil;
    alvo.querySelector('#n-mun').textContent = perfil.municipios.length ? plural(perfil.municipios.length, 'selecionado', 'selecionados') : '';
    const resumo = alvo.querySelector('#resumo-perfil');
    const lista = alvo.querySelector('#perfil-lista');
    if (!perfilPreenchido(perfil)) {
      resumo.innerHTML = `<h2>Nenhum interesse informado</h2><p class="discreto" style="margin:6px 0 0">Escolha pelo menos um critério para ver as oportunidades compatíveis.</p>`;
      lista.innerHTML = `<div class="cartao">${vazio({ icone: 'perfil', titulo: 'Preencha seu perfil', texto: 'Os destaques aparecem aqui, nos cartões das listas e na página de cada oportunidade.' })}</div>`;
      return;
    }
    const ativos = ctx.registros.filter((r) => !ehEncerrado(r, hoje));
    const avaliados = ativos.map((r) => ({ r, c: compatibilidade(r, perfil) }));
    const comp = avaliados.filter((x) => x.c.estado === 'compativel');
    const parcial = avaliados.filter((x) => x.c.estado === 'parcial');
    const abertosComp = comp.filter((x) => estaAberto(x.r, hoje));
    resumo.innerHTML = `<div class="etiqueta">Resultado do seu perfil</div>
      <div class="prazo__contagem" style="margin-top:6px"><b>${comp.length}</b><span>${comp.length === 1 ? 'compatível' : 'compatíveis'}</span></div>
      <p class="discreto" style="margin:6px 0 0">${plural(abertosComp.length, 'com inscrição aberta', 'com inscrições abertas')} · ${plural(parcial.length, 'compatível em parte', 'compatíveis em parte')} (falta dado no edital) · entre ${plural(ativos.length, 'oportunidade em andamento', 'oportunidades em andamento')}</p>`;
    const mostrar = [...comp, ...parcial].sort((a, b) => Number(estaAberto(b.r, hoje)) - Number(estaAberto(a.r, hoje)));
    lista.innerHTML = mostrar.length
      ? `<div class="grade-cartoes">${mostrar.slice(0, 24).map((x) => cartaoOportunidade(x.r, ctx)).join('')}</div>`
      : `<div class="cartao">${vazio({ icone: 'busca', titulo: 'Nenhuma oportunidade compatível agora', texto: 'Tente ampliar áreas, municípios ou a faixa salarial. Novas oportunidades entram todos os dias.' })}</div>`;
  }

  const salvar = debounce(() => {
    store.salvarPerfil(ler());
    alvo.querySelector('#salvo').textContent = 'Perfil salvo.';
    resultados();
  }, 250);
  form.addEventListener('change', salvar);
  form.addEventListener('input', (e) => {
    if (e.target.id === 'filtrar-mun') {
      const termo = normalizar(e.target.value);
      form.querySelectorAll('.filtro__lista .marcador').forEach((l) => { l.hidden = termo && !normalizar(l.textContent).includes(termo); });
      return;
    }
    if (e.target.type === 'number') salvar();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  alvo.querySelector('[data-limpar-perfil]').addEventListener('click', () => {
    store.salvarPerfil({ ...PERFIL_VAZIO });
    form.reset();
    form.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = false; });
    form.querySelector('input[name="escolaridade"][value=""]').checked = true;
    form.querySelector('input[name="remuneracao_min"]').value = '';
    resultados();
    toast('Perfil limpo', { icone: 'perfil' });
  });

  resultados();
  return { titulo: 'Meu perfil' };
}
