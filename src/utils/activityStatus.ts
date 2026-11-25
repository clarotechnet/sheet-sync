import type { ActivityData, ActivityStatus } from '@/types/activity';

const normalizeStatus = (value: string | undefined) => (value || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export const getActivityStatus = (item: ActivityData): ActivityStatus => {
  const status = normalizeStatus(item['Status da Atividade']);
  if (status === 'cancelado' || status === 'cancelada') return 'Cancelado';

  const codeValue = ['Cód de Baixa 1', 'CÃ³d de Baixa 1', 'Cod de Baixa 1']
    .map((key) => item[key]?.trim()).find(Boolean) || '';
  const code = codeValue.match(/^(\d+)/);
  const statusOS = normalizeStatus(item['Status da O.S 1']);
  const reason = normalizeStatus(item['Motivo de Fechamento Externo']);

  // A non-completed activity can have an unproductive closure code; it is not
  // necessarily a cancellation. Use the same outcome in the table and filters.
  if (code) {
    if (Number(code[1]) >= 409 || statusOS === 'executada' || reason === 'executado no sistema netsms') {
      return 'Produtiva';
    }
    if (reason === 'cancelado no sistema netsms' || reason === 'liberado no sistema netsms') return 'Cancelado';
    return 'Improdutiva';
  }

  if (statusOS === 'executada' || status === 'produtiva') return 'Produtiva';
  if (status === 'improdutiva') return 'Improdutiva';
  if (status === 'nao concluido' || status === 'nao concluida') return 'Cancelado';
  return 'Pendente';
};
