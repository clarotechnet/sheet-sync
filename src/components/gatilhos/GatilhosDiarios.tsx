import { useMemo, useState } from 'react';
import { Archive, ChevronDown, ImageDown, Loader2, MapPin, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/hooks/use-toast';
import type { GatilhoFaixa, GatilhoRankingItem } from '@/types/gatilhos';
import { montarGatilhosDiarios, quantidadeImagensDiarias, type GrupoDiario, type PeriodoDiario } from '@/utils/gatilhosDiarios';
import { GatilhosDiariosFolha } from './GatilhosDiariosFolha';

interface Props {
  ranking: GatilhoRankingItem[];
  faixas: GatilhoFaixa[];
  periodo?: PeriodoDiario;
}

const contarPngs = (grupos: GrupoDiario[]) =>
  grupos.reduce((total, grupo) => total + quantidadeImagensDiarias(grupo), 0);

export function GatilhosDiarios({ ranking, faixas, periodo }: Props) {
  const [cidade, setCidade] = useState('');
  const [tipo, setTipo] = useState('');
  const [progresso, setProgresso] = useState('');
  const { grupos, pendentes } = useMemo(() => periodo
    ? montarGatilhosDiarios(ranking, faixas, periodo)
    : { grupos: [], pendentes: 0 }, [ranking, faixas, periodo]);
  const cidades = [...new Set(grupos.map((g) => g.cidade))];
  const locais = grupos.filter((g) => g.cidade === (cidades.includes(cidade) ? cidade : cidades[0]));
  const selecionado = locais.find((g) => g.tipo === tipo) || locais[0];

  const baixar = async (relatorios: GrupoDiario[], lote = false) => {
    if (progresso || !relatorios.length) return;
    setProgresso('Gerando...');
    try {
      const { baixarGatilhosDiarios } = await import('./gatilhosDiariosExport');
      await baixarGatilhosDiarios(relatorios, lote, (atual, total) => setProgresso(`Gerando ${atual}/${total}`));
    } catch (erro) {
      toast({ title: 'Falha ao gerar as imagens', variant: 'destructive',
        description: erro instanceof Error ? erro.message : 'Não foi possível gerar o relatório.' });
    } finally {
      setProgresso('');
    }
  };

  if (!selecionado) {
    return <div className="border-y border-slate-200 py-12 text-center text-sm text-slate-600">
      {pendentes ? 'Nenhum ID com cidade e tipo de equipe definidos. Confira os vínculos em IDs e Equipes.'
        : 'Nenhuma pontuação disponível para o período selecionado.'}
    </div>;
  }

  const imagens = quantidadeImagensDiarias(selecionado);
  return (
    <section className="min-w-0 space-y-4" aria-label="Relatórios de gatilhos diários">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid w-full min-w-0 gap-3 sm:grid-cols-2 lg:max-w-[550px] lg:flex-1">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-700" htmlFor="diarios-cidade">Cidade</label>
            <Select value={selecionado.cidade} onValueChange={setCidade} disabled={!!progresso}>
              <SelectTrigger id="diarios-cidade" className="gap-2 bg-white">
                <MapPin className="h-4 w-4 shrink-0 text-slate-500" /><SelectValue />
              </SelectTrigger>
              <SelectContent>{cidades.map((nome) => <SelectItem key={nome} value={nome}>{nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-700" htmlFor="diarios-tipo">Tipo de equipe</label>
            <Select value={selecionado.tipo} onValueChange={setTipo} disabled={!!progresso}>
              <SelectTrigger id="diarios-tipo" className="gap-2 bg-white">
                <UsersRound className="h-4 w-4 shrink-0 text-slate-500" /><SelectValue />
              </SelectTrigger>
              <SelectContent>{locais.map((g) => (
                <SelectItem key={g.tipo} value={g.tipo}>{g.titulo} ({g.linhas.length})</SelectItem>
              ))}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 lg:ml-auto">
          {grupos.length > 1 && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="bg-white" disabled={!!progresso}>
                <Archive /> Baixar em lote <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {cidades.length > 1 && <DropdownMenuItem onSelect={() => void baixar(locais, true)}>
                {selecionado.cidade} ({contarPngs(locais)} PNG) · ZIP
              </DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => void baixar(grupos, true)}>
                Todas as cidades ({contarPngs(grupos)} PNG) · ZIP
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
          <Button className="min-w-[145px] bg-[#e31325] hover:bg-[#c81020]" disabled={!!progresso} onClick={() => void baixar([selecionado])}>
            {progresso ? <Loader2 className="animate-spin" /> : <ImageDown />}
            {progresso || (imagens > 1 ? `Baixar ZIP (${imagens} PNGs)` : 'Baixar PNG')}
          </Button>
        </div>
      </div>
      <div className="min-w-0 overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
        <GatilhosDiariosFolha grupo={selecionado} />
      </div>
      {pendentes > 0 && <p className="text-sm text-amber-800">
        {pendentes === 1 ? '1 ID sem classificação ficou fora das imagens.' : `${pendentes} IDs sem classificação ficaram fora das imagens.`} Confira em IDs e Equipes.
      </p>}
    </section>
  );
}
