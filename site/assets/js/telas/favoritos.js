// Area pessoal: favoritos, anotacoes, buscas salvas, lembretes e
// exportacao/importacao. Tudo no localStorage deste navegador.

import {
  icone, escapar, cartaoOportunidade, linhaData, vazio, toast, baixarArquivo, cabecalhoPagina, aviso, abrirModal,
} from '../ui.js';
import { ordenar } from '../modelo.js';
import { store, armazenamentoDisponivel } from '../sessao.js';
import { verificarLembretes } from '../lembretes.js';
import { plural, dataBR } from '../util.js';

const FILTROS = {
  todos: { rotulo: 'Todos', ok: () => true },
  prioridade: { rotulo: 'Prioridade', ok: (f) => f.prioridade },
  inscrito: { rotulo: 'Inscrito', ok: (f) => f.inscrito },
  acompanhando: { rotulo: 'Acompanhando', ok: (f) => !f.inscrito },
};

export async function renderizar(alvo, ctx, rota) {
  const hoje = ctx.hoje;
  let filtro = FILTROS[rota.params.get('ver')] ? rota.params.get('ver') : 'todos';

  function desenhar() {
    const est = store.estado;
    const ids = Object.keys(est.favoritos);
    const existentes = ids.filter((id) => ctx.porId.has(id));
    const sumidos = ids.filter((id) => !ctx.porId.has(id));
    const regs = existentes.map((id) => ctx.porId.get(id));
    const visiveis = regs.filter((r) => FILTROS[filtro].ok(est.favoritos[r.id]));
    const ordenados = ordenar(visiveis.map((reg) => ({ reg, pontos: 0, cargos: [] })), 'prazo', hoje)
      .sort((a, b) => Number(est.favoritos[b.reg.id].prioridade) - Number(est.favoritos[a.reg.id].prioridade))
      .map((x) => x.reg);
    const prazos = regs.flatMap((r) => (r.eventos || []).filter((e) => e.data >= hoje).map((e) => ({ e, r })))
      .sort((x, y) => x.e.data.localeCompare(y.e.data)).slice(0, 6);
    const notif = est.notificacoes;
    const suporte = 'Notification' in window;
    const permissao = suporte ? Notification.permission : 'indisponivel';

    alvo.innerHTML = `
      ${cabecalhoPagina({
    titulo: 'Favoritos e área pessoal',
    descricao: 'Acompanhe oportunidades, marque inscrições, anote o que precisa fazer e salve buscas. Fica tudo guardado só neste navegador, sem cadastro.',
    acoes: `<button type="button" class="botao botao--p" data-exportar>${icone('baixar', 'ic--p')}Exportar</button>
      <button type="button" class="botao botao--p" data-importar>${icone('enviar', 'ic--p')}Importar</button>`,
  })}
      ${armazenamentoDisponivel ? '' : aviso('atencao', '<p>Este navegador não permite guardar dados (modo privado ou bloqueio). Seus favoritos valem só até fechar a aba. Use “Exportar” para não perder.</p>')}

      ${prazos.length ? `<section class="secao" style="margin-top:8px" aria-labelledby="fav-prazos"><div class="secao__topo"><h2 id="fav-prazos">${icone('relogio')}Próximos prazos</h2><a class="mais" href="#/calendario?vista=lista&so=favoritos">No calendário${icone('direita', 'ic--p')}</a></div>
        <div class="cartao cartao--sem-padding"><div class="linhas">${prazos.map(({ e, r }) => linhaData(r, ctx, e.data, `${e.titulo}${e.confirmada ? '' : ' (não confirmada)'}`, e.tipo === 'inscricao_fim' ? 'alerta' : '')).join('')}</div></div></section>` : ''}

      <section class="secao" aria-labelledby="fav-lista">
        <div class="secao__topo"><h2 id="fav-lista">${icone('estrela')}Oportunidades acompanhadas</h2><p>${plural(existentes.length, 'favorito')}</p></div>
        ${existentes.length ? `<div class="abas" role="tablist" aria-label="Filtrar favoritos">${Object.entries(FILTROS).map(([k, v]) => `<button type="button" class="aba" role="tab" data-ver="${k}" aria-selected="${k === filtro}">${v.rotulo} <small>${regs.filter((r) => v.ok(est.favoritos[r.id])).length}</small></button>`).join('')}</div>` : ''}
        <div class="mt">${ordenados.length
    ? `<div class="grade-cartoes">${ordenados.map((r) => cartaoOportunidade(r, ctx)).join('')}</div>`
    : `<div class="cartao">${vazio({ icone: 'estrela', titulo: existentes.length ? 'Nenhum favorito neste filtro' : 'Você ainda não tem favoritos', texto: existentes.length ? '' : 'Toque na estrela de qualquer oportunidade para acompanhar prazos, marcar a inscrição e anotar o que precisa fazer.', acao: existentes.length ? '' : '<a class="botao botao--primario" href="#/buscar?escopo=abertas">Ver inscrições abertas</a>' })}</div>`}</div>
        ${sumidos.length ? `<div class="mt">${aviso('neutro', `<p>${plural(sumidos.length, 'favorito não está', 'favoritos não estão')} mais no painel (registro removido ou renomeado). <button type="button" class="botao botao--p" data-limpar-sumidos>Remover da lista</button></p>`)}</div>` : ''}
      </section>

      <div class="grade-2">
        <section class="secao" aria-labelledby="fav-buscas">
          <div class="secao__topo"><h2 id="fav-buscas">${icone('marcador')}Buscas salvas</h2></div>
          <div class="cartao ${est.buscas.length ? 'cartao--sem-padding' : ''}">${est.buscas.length
    ? `<div class="linhas">${est.buscas.map((b) => `<div class="linha"><span class="linha__corpo"><a class="linha__titulo" href="${escapar(b.rota)}" style="display:block">${escapar(b.nome)}</a><span class="linha__meta">${b.criada ? `Salva em ${escapar(dataBR(b.criada))}` : ''}</span></span><button type="button" class="botao-icone botao-icone--p" data-remover-busca="${escapar(b.rota)}" aria-label="Remover busca ${escapar(b.nome)}">${icone('lixeira')}</button></div>`).join('')}</div>`
    : vazio({ icone: 'marcador', titulo: 'Nenhuma busca salva', texto: 'Em qualquer lista, use “Salvar esta busca” para voltar aos mesmos filtros com um toque.' })}</div>
        </section>

        <section class="secao" aria-labelledby="fav-lembretes">
          <div class="secao__topo"><h2 id="fav-lembretes">${icone('sino')}Lembretes no navegador</h2></div>
          <div class="cartao">
            ${suporte ? `
              <label class="marcador"><input type="checkbox" data-notificacoes ${notif.ativas && permissao === 'granted' ? 'checked' : ''} ${permissao === 'denied' ? 'disabled' : ''}><span>Avisar sobre prazos dos meus favoritos</span></label>
              <label class="campo mt"><span>Antecedência</span><select class="entrada" data-dias>
                ${[1, 3, 7].map((d) => `<option value="${d}" ${notif.dias === d ? 'selected' : ''}>${plural(d, 'dia')} antes</option>`).join('')}
              </select></label>
              <p class="discreto mt" style="margin-bottom:0">${permissao === 'denied' ? 'As notificações estão bloqueadas para este site nas configurações do navegador.' : 'O aviso aparece quando você abre o site e um favorito tem fim de inscrição ou prova dentro da antecedência escolhida. Sem cadastro e sem servidor.'}</p>`
    : '<p class="discreto" style="margin:0">Este navegador não oferece notificações.</p>'}
            <hr>
            <p class="discreto" style="margin:0">Para lembretes que funcionam com o site fechado, exporte as datas para sua agenda: <a href="#/calendario?vista=lista&so=favoritos">calendário dos favoritos</a>. Os alertas por e-mail continuam sendo enviados pela automação do repositório para quem a configurou.</p>
          </div>
        </section>
      </div>

      <div class="mt-g">${aviso('neutro', `<p>${icone('escudo', 'ic--p')} <strong>Privacidade:</strong> favoritos, notas, perfil e buscas ficam no armazenamento local deste navegador e não são enviados a lugar nenhum. Para levar para outro aparelho, use Exportar e Importar.</p>
        <p><button type="button" class="botao botao--p botao--perigo" data-limpar-tudo>${icone('lixeira', 'ic--p')}Apagar todos os dados pessoais deste navegador</button></p>`, 'info')}</div>`;
  }

  desenhar();
  const cancelar = store.assinar(() => { /* contagens no menu se atualizam no app */ });

  alvo.addEventListener('click', async (e) => {
    const t = e.target;
    const ver = t.closest('[data-ver]');
    if (ver) {
      filtro = ver.dataset.ver;
      history.replaceState(null, '', filtro === 'todos' ? '#/favoritos' : `#/favoritos?ver=${filtro}`);
      desenhar();
      return;
    }
    // Remover dos favoritos nesta tela: redesenha para tirar o cartao.
    if (t.closest('[data-acao="favoritar"]')) { setTimeout(desenhar, 0); return; }
    const remover = t.closest('[data-remover-busca]');
    if (remover) { store.removerBusca(remover.dataset.removerBusca); desenhar(); toast('Busca removida', { icone: 'lixeira' }); return; }
    if (t.closest('[data-limpar-sumidos]')) {
      Object.keys(store.estado.favoritos).filter((id) => !ctx.porId.has(id)).forEach((id) => store.alternarFavorito(id));
      desenhar();
      return;
    }
    if (t.closest('[data-exportar]')) {
      baixarArquivo(`concursos-es-area-pessoal-${hoje}.json`, store.exportar(), 'application/json');
      toast('Arquivo exportado', { icone: 'baixar' });
      return;
    }
    if (t.closest('[data-importar]')) {
      const d = abrirModal({
        titulo: 'Importar área pessoal',
        corpo: `<p>Escolha um arquivo exportado por este site (formato .json).</p>
          <label class="campo"><span>Arquivo</span><input type="file" accept="application/json,.json" class="entrada" data-arquivo></label>
          <fieldset class="campo mt" style="border:0;padding:0;margin-top:14px"><legend>Como importar</legend>
            <label class="marcador"><input type="radio" name="modo" value="mesclar" checked><span>Juntar com o que já está aqui</span></label>
            <label class="marcador"><input type="radio" name="modo" value="substituir"><span>Substituir tudo pelo arquivo</span></label>
          </fieldset>
          <p class="discreto" data-erro style="color:var(--perigo)"></p>`,
        rodape: '<button type="button" class="botao" data-fechar>Cancelar</button><button type="button" class="botao botao--primario" data-confirmar>Importar</button>',
      });
      d.querySelector('[data-confirmar]').addEventListener('click', async () => {
        const arquivo = d.querySelector('[data-arquivo]').files[0];
        const erro = d.querySelector('[data-erro]');
        if (!arquivo) { erro.textContent = 'Escolha um arquivo.'; return; }
        if (arquivo.size > 2_000_000) { erro.textContent = 'Arquivo grande demais para uma exportação deste site.'; return; }
        try {
          const modo = d.querySelector('input[name="modo"]:checked').value;
          const r = store.importar(await arquivo.text(), modo);
          d.close();
          desenhar();
          toast(`Importado: ${plural(r.favoritos, 'favorito')} e ${plural(r.buscas, 'busca')}`, { icone: 'check' });
        } catch (err) {
          erro.textContent = err instanceof SyntaxError ? 'O arquivo não é um JSON válido.' : err.message;
        }
      });
      return;
    }
    if (t.closest('[data-limpar-tudo]')) {
      const d = abrirModal({
        titulo: 'Apagar dados pessoais?',
        corpo: '<p>Favoritos, anotações, buscas salvas, perfil e comparador deste navegador serão apagados. Não dá para desfazer, a menos que você tenha exportado antes.</p>',
        rodape: '<button type="button" class="botao" data-fechar>Cancelar</button><button type="button" class="botao botao--perigo" data-confirmar>Apagar tudo</button>',
      });
      d.querySelector('[data-confirmar]').addEventListener('click', () => { store.limparTudo(); d.close(); desenhar(); toast('Dados pessoais apagados', { icone: 'lixeira' }); });
    }
  });

  alvo.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-notificacoes]')) {
      if (t.checked) {
        let permissao = Notification.permission;
        if (permissao === 'default') permissao = await Notification.requestPermission();
        if (permissao !== 'granted') {
          t.checked = false;
          toast('O navegador não autorizou as notificações.', { icone: 'alerta' });
          desenhar();
          return;
        }
        store.configurarNotificacoes({ ativas: true });
        const n = await verificarLembretes(ctx);
        toast(n ? `Lembretes ativados. ${plural(n, 'aviso enviado', 'avisos enviados')} agora.` : 'Lembretes ativados', { icone: 'sino' });
      } else {
        store.configurarNotificacoes({ ativas: false });
        toast('Lembretes desativados', { icone: 'sino' });
      }
    }
    if (t.matches('[data-dias]')) {
      store.configurarNotificacoes({ dias: Number(t.value) });
      toast('Antecedência atualizada', { icone: 'sino' });
      verificarLembretes(ctx);
    }
  });

  return { titulo: 'Favoritos', limpar: cancelar };
}
