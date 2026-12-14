// Registros de teste no formato que ferramentas/gerar_site.py entrega ao site.
export const HOJE = '2026-03-10';

export function registro(extra = {}) {
  const base = {
    id: 'pm-teste-2026',
    tipo: 'concurso_publico',
    orgao: 'Prefeitura Municipal de Vila Velha',
    orgao_sigla: 'PMVV',
    esfera: 'municipal',
    municipio: 'Vila Velha',
    municipio_slug: 'vila-velha',
    abrangencia: 'municipal',
    status: 'inscricoes_abertas',
    regime: 'estatutario',
    banca: 'Instituto Exemplo',
    edital_numero: '001/2026',
    publicacao: '2026-03-01',
    validade: '2 anos',
    escolaridade: 'Nível superior',
    niveis: ['superior'],
    areas: ['Educação'],
    area_grupos: ['Educação'],
    vagas_imediatas_total: 10,
    cadastro_reserva: true,
    remuneracao: { minima: 4000, maxima: 6000, descricao: 'R$ 4.000 a R$ 6.000' },
    remuneracao_filtro: { minima: 4000, maxima: 6000 },
    beneficios: [],
    jornada: '25h',
    inscricoes: { inicio: '2026-03-02', fim: '2026-03-20', taxa: 'R$ 90,00' },
    prova: { objetiva: '2026-04-19', outras_etapas: [], observacao: 'não informado' },
    links: {},
    fontes: [{ titulo: 'Edital', url: 'https://exemplo.es.gov.br', tipo: 'oficial', precedencia: 1 }],
    historico_status: [],
    ultima_verificacao: '2026-03-05',
    ultima_atualizacao: '2026-03-05',
    observacoes: 'não informado',
    cargos: [{
      nome: 'Professor de Educação Básica', area: 'Educação', area_grupo: 'Educação', vagas_imediatas: 10,
      cadastro_reserva: true, escolaridade: 'Nível superior em Pedagogia', niveis: ['superior'],
      requisitos: 'Licenciatura', remuneracao: 'R$ 4.000,00', remuneracao_min: 4000, remuneracao_max: 6000, jornada: '25h',
    }],
    eventos: [],
    alertas: [],
    primeiro_registro: '2026-03-01',
  };
  return { ...base, ...extra };
}
