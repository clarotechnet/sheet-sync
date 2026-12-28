import { GATILHO_TIPOS } from '../types/gatilhos.ts';
import type { GatilhoFaixa, GatilhoRankingItem, GatilhoTipo } from '../types/gatilhos.ts';

export interface PeriodoDiario {
  inicio: string;
  fim: string;
  fechado?: boolean;
}

export interface CalendarioDiario {
  inicio: string;
  ate: string;
  fimMes: string;
  decorridos: number;
  restantes: number;
  total: number;
}

export type MetaDiaria = 'BATEU' | 'PROJETADO' | number;

export interface GrupoDiario {
  cidade: string;
  tipo: GatilhoTipo;
  titulo: string;
  equipe: string;
  veiculo: string;
  faixas: GatilhoFaixa[];
  calendario: CalendarioDiario;
  datasDiferentes: boolean;
  linhas: Array<{
    id: string;
    nome: string;
    pontos: number;
    premio: number;
    ate: string;
    media: number | null;
    projecao: number | null;
    metas: MetaDiaria[];
  }>;
}

const EQUIPES: Record<GatilhoTipo, [string, string]> = {
  DUPLA: ['Dupla', 'Carro'],
  INDIVIDUAL_CARRO: ['Individual', 'Carro'],
  MOTO: ['Serviços', 'Moto'],
  DESCONEXAO: ['Desconexão', 'Moto'],
};

const dateUTC = (date: string) => new Date(date + 'T00:00:00Z');
const iso = (date: Date) => date.toISOString().slice(0, 10);

// A carga inclui o dia final. Na planilha, HOJE() representa o dia seguinte à produção.
export function calendarioDiario(inicio: string, fim: string): CalendarioDiario {
  // No primeiro dia, ontem ainda pertence ao mês anterior e não conta como produção.
  const ate = fim < inicio ? inicio : fim;
  const ultimo = dateUTC(ate);
  ultimo.setUTCMonth(ultimo.getUTCMonth() + 1, 0);
  let decorridos = 0, total = 0;
  for (const dia = dateUTC(inicio); dia <= ultimo; dia.setUTCDate(dia.getUTCDate() + 1)) {
    if (dia.getUTCDay() === 0) continue;
    total++;
    if (iso(dia) <= fim) decorridos++;
  }
  return { inicio, ate, fimMes: iso(ultimo), decorridos, restantes: total - decorridos, total };
}

export function projetarGatilhos(pontos: number, calendario: CalendarioDiario, faixas: GatilhoFaixa[]) {
  const { decorridos, restantes, total } = calendario;
  const saldo = Math.round(pontos * 100);
  const media = decorridos ? saldo / (100 * decorridos) : null;
  const projecao = !restantes ? pontos : media === null ? null : media * total;
  const metas = faixas.map((faixa): MetaDiaria => {
    // Compare os centésimos antes da divisão: um empate exato não é uma meta perdida.
    const falta = Math.round(faixa.pontos * 100) - saldo;
    if (falta <= 0) return 'BATEU';
    if (!restantes) return falta / 100;
    if (decorridos && falta * decorridos <= saldo * restantes) return 'PROJETADO';
    return falta / (100 * restantes);
  });
  return { media, projecao, metas };
}

export const formatarMetaDiaria = (meta: MetaDiaria, encerrado: boolean) => {
  if (typeof meta === 'string') return meta;
  if (encerrado) return `FALTAM ${meta.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`;
  // Como EXT.TEXTO na planilha: só a exibição do ritmo é truncada.
  return `${meta < 1 ? '<1' : Math.trunc(meta)}/DIA`;
};

const ontemBrasil = () => {
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const data = dateUTC(hoje);
  data.setUTCDate(data.getUTCDate() - 1);
  return iso(data);
};

export function montarGatilhosDiarios(
  ranking: GatilhoRankingItem[], faixas: GatilhoFaixa[], periodo: PeriodoDiario, ontem = ontemBrasil(),
) {
  const agrupados = new Map<string, GrupoDiario>();
  const calendarios = new Map<string, CalendarioDiario>();
  const vistos = new Set<string>();
  let pendentes = 0;
  for (const item of ranking) {
    if (item.periodo_inicio !== periodo.inicio || vistos.has(item.id_externo)) continue;
    vistos.add(item.id_externo);
    const cidade = item.cidade?.trim().toLocaleUpperCase('pt-BR');
    const tipo = item.tipo;
    if (!item.vinculado || !cidade || !tipo || !EQUIPES[tipo]) {
      pendentes++;
      continue;
    }

    // O sistema preserva os IDs das outras cargas do mês. Cada um mantém o próprio corte.
    const fim = item.periodo_fim || periodo.fim;
    const corte = !periodo.fechado && fim > ontem ? ontem : fim;
    if (!calendarios.has(corte)) calendarios.set(corte, calendarioDiario(periodo.inicio, corte));
    const calendario = calendarios.get(corte)!;
    const { ate } = calendario;
    const key = `${cidade}|${tipo}`;
    if (!agrupados.has(key)) {
      const [equipe, veiculo] = EQUIPES[tipo];
      agrupados.set(key, {
        cidade, tipo, equipe, veiculo,
        titulo: GATILHO_TIPOS.find((option) => option.value === tipo)!.shortLabel,
        faixas: faixas.filter((f) => f.tipo === tipo).sort((a, b) => a.nivel - b.nivel),
        calendario, datasDiferentes: false, linhas: [],
      });
    }
    const grupo = agrupados.get(key)!;
    if (grupo.calendario.ate !== ate) {
      grupo.datasDiferentes = true;
      if (ate > grupo.calendario.ate) grupo.calendario = calendario;
    }
    grupo.linhas.push({
      id: item.id_externo, nome: item.nomes.join(' / ') || item.nome_exibicao,
      pontos: item.pontuacao, premio: item.premio, ate,
      ...projetarGatilhos(item.pontuacao, calendario, grupo.faixas),
    });
  }

  const ordem = (tipo: GatilhoTipo) => GATILHO_TIPOS.findIndex((t) => t.value === tipo);
  const grupos = [...agrupados.values()].sort((a, b) =>
    a.cidade.localeCompare(b.cidade, 'pt-BR') || ordem(a.tipo) - ordem(b.tipo));
  grupos.forEach((grupo) => grupo.linhas.sort((a, b) =>
    b.pontos - a.pontos || a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id)));
  return { grupos, pendentes };
}

export const slugDiario = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const nomeImagemDiaria = (grupo: GrupoDiario) =>
  `gatilhos-${slugDiario(grupo.cidade)}-${slugDiario(grupo.tipo)}-${grupo.calendario.inicio}-a-${grupo.calendario.ate}.png`;

// As duplas ocupam mais linhas nas duas tabelas porque exibem os dois nomes.
export const quantidadeImagensDiarias = (grupo: GrupoDiario) =>
  Math.ceil(grupo.linhas.length / (grupo.tipo === 'DUPLA' ? 10 : 15));

export function paginarGrupoDiario(grupo: GrupoDiario) {
  const equipes = grupo.linhas.length;
  const total = quantidadeImagensDiarias(grupo);
  const nome = nomeImagemDiaria(grupo);
  const digitos = Math.max(2, String(total).length);
  return Array.from({ length: total }, (_, i) => {
    // Distribui a sobra entre as partes e usa o mesmo recorte para pontos e projeção.
    const inicio = Math.ceil(i * equipes / total);
    const fim = Math.ceil((i + 1) * equipes / total);
    const numero = i + 1;
    const sufixo = `-parte-${String(numero).padStart(digitos, '0')}-de-${String(total).padStart(digitos, '0')}.png`;
    return {
      grupo: { ...grupo, linhas: grupo.linhas.slice(inicio, fim) },
      parte: total > 1 ? { numero, total, equipes } : undefined,
      nome: total > 1 ? nome.replace(/\.png$/, sufixo) : nome,
    };
  });
}
