import { normalizePersonName } from './normalizeName.ts';
import type { ColaboradorCadastrado, TecnicoFrente } from '../types/comissionamento.ts';
import type { GatilhoRankingItem, GatilhoTipo, GatilhoVinculo } from '../types/gatilhos.ts';

export interface ComissionamentoPremiacao {
  nome: string;
  valores: number | null;
  data_exec: string | null;
  contrato: string | null;
  proposta: string | null;
  status: string | null;
}

export interface PremiacaoLinha {
  key: string;
  nome: string;
  cpf: string;
  setor: string;
  cidades: string[];
  tipos: GatilhoTipo[];
  papeis: string[];
  idsGatilho: string[];
  valorInstalador: number;
  valorAuxiliar: number;
  valorDeslocamento: number;
  premioGatilho: number;
  comissionamento: number;
  qtdComissionamento: number;
  nomesComissionamento: string[];
  total: number;
}

const unique = <T,>(values: T[]) => Array.from(new Set(values));

export function buildPremiacaoLinhas({ comissionamento, colaboradores, tecnicosFrente, ranking, vinculos, fechado }: {
  comissionamento: ComissionamentoPremiacao[];
  colaboradores: ColaboradorCadastrado[];
  tecnicosFrente: TecnicoFrente[];
  ranking: GatilhoRankingItem[];
  vinculos: GatilhoVinculo[];
  fechado: boolean;
}): PremiacaoLinha[] {
  const colaboradoresByName = new Map(
    colaboradores.map((colaborador) => [normalizePersonName(colaborador.nome), colaborador]),
  );
  const tecnicosByName = new Map(
    tecnicosFrente.map((tecnico) => [normalizePersonName(tecnico.nome), tecnico]),
  );
  const comissaoByName = new Map<string, { nome: string; valor: number; quantidade: number }>();

  comissionamento.forEach((row) => {
    const key = normalizePersonName(row.nome);
    if (!key) return;
    const current = comissaoByName.get(key) || { nome: row.nome, valor: 0, quantidade: 0 };
    current.valor += Number(row.valores) || 0;
    current.quantidade += 1;
    comissaoByName.set(key, current);
  });

  const rankingIds = new Set(ranking.map((item) => item.id_externo));
  const historicos = fechado ? vinculos.filter((item) => rankingIds.has(item.id_externo)).map((item) => item.colaborador) : [];
  const historicosById = new Map(historicos.map((item) => [item.id, item]));
  const historicosByName = new Map(historicos.map((item) => [normalizePersonName(item.nome), item]));
  const vinculosPorId = new Map<string, GatilhoVinculo[]>();
  vinculos.forEach((vinculo) => {
    const current = vinculosPorId.get(vinculo.id_externo) || [];
    current.push(vinculo);
    vinculosPorId.set(vinculo.id_externo, current);
  });

  const result = new Map<string, PremiacaoLinha>();

  const ensure = (nome: string, colaboradorId?: string) => {
    const normalizedName = normalizePersonName(nome);
    const historico = (colaboradorId ? historicosById.get(colaboradorId) : undefined) || historicosByName.get(normalizedName);
    const cadastro = historico || colaboradores.find((item) => item.id === colaboradorId)
      || colaboradoresByName.get(normalizedName);
    const tecnico = historico ? undefined : tecnicosByName.get(normalizePersonName(cadastro?.nome || nome));
    const key = cadastro?.id || `nome:${normalizedName}`;
    if (!result.has(key)) {
      result.set(key, {
        key,
        nome: cadastro?.nome || nome,
        cpf: cadastro?.cpf || '',
        setor: cadastro?.setor || '',
        cidades: tecnico?.cidade ? [tecnico.cidade] : [],
        tipos: [],
        papeis: [],
        idsGatilho: [],
        valorInstalador: 0,
        valorAuxiliar: 0,
        valorDeslocamento: 0,
        premioGatilho: 0,
        comissionamento: 0,
        qtdComissionamento: 0,
        nomesComissionamento: [],
        total: 0,
      });
    }
    return result.get(key)!;
  };

  ranking.forEach((item) => {
    const membros = (vinculosPorId.get(item.id_externo) || [])
      .sort((a, b) => (a.papel === 'INSTALADOR' ? 0 : 1) - (b.papel === 'INSTALADOR' ? 0 : 1));

    membros.forEach((vinculo) => {
      const linha = ensure(vinculo.colaborador.nome, vinculo.colaborador_id);
      const dupla = item.tipo === 'DUPLA';
      if (dupla) {
        if (vinculo.papel === 'INSTALADOR') {
          linha.valorInstalador += item.valor_instalador;
          linha.valorDeslocamento += item.valor_deslocamento;
        } else {
          linha.valorAuxiliar += item.valor_auxiliar;
        }
      } else {
        linha.valorInstalador += item.valor_instalador;
        linha.valorAuxiliar += item.valor_auxiliar;
        linha.valorDeslocamento += item.valor_deslocamento;
      }

      // O prêmio da faixa é pessoal para cada membro vinculado à equipe.
      linha.premioGatilho += item.premio;
      linha.cidades = unique([...linha.cidades, item.cidade || vinculo.cidade || '-']);
      linha.tipos = unique([...linha.tipos, ...(item.tipo ? [item.tipo] : [])]);
      linha.papeis = unique([...linha.papeis, vinculo.papel]);
      linha.idsGatilho = unique([...linha.idsGatilho, item.id_externo]);
    });
  });

  comissaoByName.forEach((comissao, normalizedName) => {
    const cadastro = historicosByName.get(normalizedName) || colaboradoresByName.get(normalizedName);
    const linha = ensure(cadastro?.nome || comissao.nome, cadastro?.id);
    linha.comissionamento += comissao.valor;
    linha.qtdComissionamento += comissao.quantidade;
    linha.nomesComissionamento.push(normalizedName);
  });

  return Array.from(result.values())
    .map((linha) => ({
      ...linha,
      total: linha.valorInstalador
        + linha.valorAuxiliar
        + linha.valorDeslocamento
        + linha.premioGatilho
        + linha.comissionamento,
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}
