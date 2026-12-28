import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Link2, Loader2, LockKeyhole, RefreshCw, TriangleAlert, Upload } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { TabNavigation } from '@/components/dashboard/TabNavigation';
import { LoadingSpinner } from '@/components/dashboard/LoadingSpinner';
import { GatilhosImportDialog } from '@/components/gatilhos/GatilhosImportDialog';
import { GatilhosRanking } from '@/components/gatilhos/GatilhosRanking';
import { GatilhosVinculos } from '@/components/gatilhos/GatilhosVinculos';
import { GatilhosFaixas } from '@/components/gatilhos/GatilhosFaixas';
import { GatilhosDiarios } from '@/components/gatilhos/GatilhosDiarios';
import { GatilhoVinculoDialog } from '@/components/gatilhos/GatilhoVinculoDialog';
import { GatilhoPontuacaoDialog } from '@/components/gatilhos/GatilhoPontuacaoDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useGatilhos } from '@/hooks/useGatilhos';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import type { GatilhoRankingItem } from '@/types/gatilhos';

const TABS = [
  { id: 'ranking', label: 'Ranking' },
  { id: 'vinculos', label: 'IDs e Equipes' },
  { id: 'faixas', label: 'Faixas de Premiação' },
  { id: 'diarios', label: 'Gatilhos diários' },
];

const formatDate = (value: string) => {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
};

export default function Gatilhos() {
  const hook = useGatilhos();
  const { isAdmin } = useAuth();
  const { fetchData } = hook;
  const [activeTab, setActiveTab] = useState('ranking');
  const [importOpen, setImportOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<GatilhoRankingItem | null>(null);
  const [scoreItem, setScoreItem] = useState<GatilhoRankingItem | null>(null);
  const [closeTarget, setCloseTarget] = useState<{ inicio: string; acknowledged: boolean } | null>(null);
  const [pendingOnly, setPendingOnly] = useState(false);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const period = useMemo(
    () => hook.periods.find((item) => item.inicio === hook.activePeriod),
    [hook.activePeriod, hook.periods],
  );
  const busy = hook.isLoading || hook.isHistoryLoading || hook.isImporting || hook.isClosing;
  const readOnly = !isAdmin || Boolean(hook.fechamento) || busy || Boolean(hook.error);
  // O fechamento abrange o período inteiro, mesmo com busca ou filtros no ranking.
  const pending = useMemo(() => hook.ranking.filter((item) => !item.vinculado), [hook.ranking]);
  const canClose = !readOnly && hook.closureAvailable === true && Boolean(period);
  const canConfirm = canClose && closeTarget?.inicio === period?.inicio
    && (!pending.length || closeTarget?.acknowledged);

  useEffect(() => {
    setSelectedItem(null);
    setScoreItem(null);
    setCloseTarget(null);
    setPendingOnly(false);
  }, [hook.activePeriod, hook.fechamento, hook.error, hook.closureAvailable]);

  const reviewClosing = () => {
    if (!period || !canClose) return;
    setCloseTarget({ inicio: period.inicio, acknowledged: false });
    // Outro administrador pode ter alterado vínculos desde que a tela foi aberta.
    void fetchData();
  };

  const confirmClose = async () => {
    if (!closeTarget || !canConfirm) return;
    try {
      await hook.closePeriod(closeTarget.inicio);
      setCloseTarget(null);
      toast({ title: 'Período fechado', description: 'Os dados e as equipes desse período foram preservados.' });
    } catch (caught) {
      toast({ title: 'Falha ao fechar período', description: typeof caught === 'object' && caught && 'message' in caught ? String(caught.message) : 'Não foi possível concluir o fechamento.', variant: 'destructive' });
    }
  };

  return (
    <AppShell>
      <main className="min-h-screen px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-[1700px] space-y-6">
          <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-950 sm:text-3xl">Gatilhos</h1>
              <p className="mt-1 text-sm font-medium text-slate-500">Ranking operacional e premiação por produção</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={hook.activePeriod || undefined} onValueChange={hook.setSelectedPeriod} disabled={busy || hook.periods.length === 0}>
                <SelectTrigger className="w-full min-w-0 bg-white sm:w-auto" aria-label="Período dos gatilhos">
                  <CalendarDays className="h-4 w-4" />
                  <SelectValue placeholder="Sem período" />
                </SelectTrigger>
                <SelectContent>
                  {hook.periods.map((item) => (
                    <SelectItem key={item.inicio} value={item.inicio}>
                      {formatDate(item.inicio)} até {formatDate(item.fim)} ({item.total} IDs) · {item.fechado ? 'Fechado' : 'Aberto'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" onClick={fetchData} disabled={busy}>
                <RefreshCw className={hook.isLoading ? 'animate-spin' : ''} />
                Atualizar
              </Button>
              {isAdmin && !hook.fechamento && <Button type="button" variant="outline" disabled={!canClose} onClick={reviewClosing}>
                <LockKeyhole /> Fechar período
              </Button>}
              {isAdmin && <Button type="button" disabled={busy || Boolean(hook.error)} onClick={() => setImportOpen(true)} className="bg-[#e31325] hover:bg-[#c81020]">
                <Upload />
                Importar Excel
              </Button>}
            </div>
          </header>

          <div className="max-sm:[&_.tabs]:grid max-sm:[&_.tabs]:grid-cols-2 max-sm:[&_.tab-button]:whitespace-normal max-sm:[&_.tab-button]:px-1 max-sm:[&_.tab-button]:py-2 max-sm:[&_.tab-button]:text-xs">
            <TabNavigation tabs={TABS} activeTab={activeTab} onTabChange={(tab) => { setPendingOnly(false); setActiveTab(tab); }} />
          </div>

          {period && <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
            <span>Período selecionado: {formatDate(period.inicio)} até {formatDate(period.fim)}</span>
            <Badge variant="outline" className={hook.fechamento ? 'gap-1 border-emerald-200 bg-emerald-50 text-emerald-800' : ''}>
              {hook.fechamento && <LockKeyhole className="h-3 w-3" />}{hook.fechamento ? 'Fechado' : 'Aberto'}
            </Badge>
            {hook.fechamento && <span>Fechado em {new Date(hook.fechamento.fechado_em).toLocaleString('pt-BR')} · Somente leitura</span>}
          </div>}

          {hook.closureAvailable === false && <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Fechamento indisponível: a atualização do banco ainda não foi aplicada. Os períodos continuam abertos, sem proteção de fechamento.
          </div>}

          {hook.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              {hook.error}
            </div>
          )}

          {hook.isLoading || hook.isHistoryLoading ? (
            <LoadingSpinner message={hook.fechamento ? 'Carregando período fechado...' : 'Carregando gatilhos...'} />
          ) : !hook.error && (
            <div>
              {activeTab === 'ranking' && <GatilhosRanking ranking={hook.ranking} vinculos={hook.viewVinculos} periodo={period || null}
                readOnly={readOnly} disabled={busy} onEditVinculo={(item) => !readOnly && setSelectedItem(item)} onEditPontuacao={(item) => !readOnly && setScoreItem(item)} />}
              {activeTab === 'vinculos' && <GatilhosVinculos ranking={hook.ranking} readOnly={readOnly} pendingOnly={pendingOnly}
                onPendingOnlyChange={setPendingOnly} onEdit={(item) => !readOnly && setSelectedItem(item)} />}
              {activeTab === 'faixas' && <GatilhosFaixas faixas={hook.viewFaixas} readOnly={readOnly} onSave={hook.saveFaixas} />}
              {activeTab === 'diarios' && <GatilhosDiarios ranking={hook.ranking} faixas={hook.viewFaixas} periodo={period} />}
            </div>
          )}
        </div>
      </main>

      <AlertDialog open={Boolean(closeTarget && closeTarget.inicio === period?.inicio && (canClose || hook.isClosing))}
        onOpenChange={(open) => !hook.isClosing && !open && setCloseTarget(null)}>
        <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-lg p-4 sm:p-6">
          <AlertDialogHeader>
            <AlertDialogTitle>Fechar período de gatilhos?</AlertDialogTitle>
            <AlertDialogDescription>
              {period && <>De {formatDate(period.inicio)} até {formatDate(period.fim)}: {period.total} {period.total === 1 ? 'ID' : 'IDs'}, incluindo os que estão fora dos filtros. </>}
              O fechamento preserva as equipes, os cadastros, a pontuação e a premiação atuais. Não será possível editar, reimportar ou reabrir o período.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pending.length > 0 && (
            <div className="min-w-0 space-y-3">
              <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                <p className="flex items-center gap-2 font-bold">
                  <TriangleAlert className="h-4 w-4 shrink-0" />
                  {pending.length === 1 ? '1 ID sem vínculo completo' : `${pending.length} IDs sem vínculo completo`}
                </p>
                <p className="mt-1">Quem estiver sem vínculo pode ficar fora da premiação. Vínculos feitos depois não corrigem este período.</p>
              </div>
              <ul aria-label="IDs com vínculo pendente" className="max-h-[28dvh] divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200 text-sm">
                {pending.map((item) => (
                  <li key={item.id_externo} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <strong className="break-all font-mono">ID {item.id_externo}</strong>
                      <p className="text-xs text-slate-600">{!item.nomes.length ? 'Sem colaborador' : item.tipo === 'DUPLA' && item.nomes.length < 2 ? 'Dupla incompleta' : 'Cadastro incompleto'}</p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">{item.pontuacao.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} pts</span>
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <Checkbox className="mt-0.5" checked={Boolean(closeTarget?.acknowledged)} disabled={busy}
                  onCheckedChange={(value) => setCloseTarget(target => target && { ...target, acknowledged: value === true })} />
                Quero fechar o período mesmo com essas pendências.
              </label>
            </div>
          )}
          <AlertDialogFooter className="gap-2 sm:space-x-0">
            <AlertDialogCancel className="mt-0" disabled={hook.isClosing}>Cancelar</AlertDialogCancel>
            {pending.length > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => {
              setCloseTarget(null);
              setActiveTab('vinculos');
              setPendingOnly(true);
            }}><Link2 /> Revisar vínculos</Button>}
            <AlertDialogAction disabled={!canConfirm} onClick={(event) => { event.preventDefault(); void confirmClose(); }}>
              {hook.isClosing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LockKeyhole className="mr-2 h-4 w-4" />}Confirmar fechamento
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <GatilhosImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        importing={hook.isImporting}
        onPrepare={hook.prepareImport}
        onImport={hook.importBatch}
      />

      <GatilhoVinculoDialog
        open={Boolean(selectedItem) && !readOnly}
        onOpenChange={(open) => !open && setSelectedItem(null)}
        item={selectedItem}
        vinculos={hook.vinculos}
        colaboradores={hook.colaboradores}
        tecnicosFrente={hook.tecnicosFrente}
        onSave={hook.saveVinculo}
        onDelete={hook.deleteVinculo}
      />
      <GatilhoPontuacaoDialog
        open={Boolean(scoreItem) && !readOnly}
        onOpenChange={(open) => !open && setScoreItem(null)}
        item={scoreItem}
        onSave={hook.savePontuacao}
      />
    </AppShell>
  );
}

