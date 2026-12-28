import { formatarMetaDiaria, type GrupoDiario } from '@/utils/gatilhosDiarios';
import './gatilhosDiarios.css';

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const data = (iso: string) => iso.split('-').reverse().join('/');
const estimativa = (value: number | null) => value === null ? '—' : inteiro.format(value);

function NomeEquipe({ linha, mostrarData }: { linha: GrupoDiario['linhas'][number]; mostrarData: boolean }) {
  return <div className="diario-nome">
    <span>{linha.nome}</span>
    <small>ID {linha.id}{mostrarData && ` · até ${data(linha.ate).slice(0, 5)}`}</small>
  </div>;
}

interface Props {
  grupo: GrupoDiario;
  parte?: { numero: number; total: number; equipes: number };
}

// A prévia mostra a lista completa. Cada PNG repete o contexto para leitura independente.
export function GatilhosDiariosFolha({ grupo, parte }: Props) {
  const { linhas, cidade, titulo, tipo, faixas, calendario, datasDiferentes } = grupo;
  const tecnico = tipo === 'DUPLA' ? 'Técnicos da dupla' : 'Técnico';
  const { inicio, ate, fimMes, decorridos, total, restantes } = calendario;
  return (
    <article className="diario-folha" aria-label={`Gatilhos diários de ${cidade} · ${titulo}`}>
      <header className="diario-cabecalho">
        <div>
          <p>TechNet · Gatilhos diários{parte && ` · Parte ${parte.numero} de ${parte.total}`}</p>
          <h2>{cidade} <span>/</span> {titulo}</h2>
        </div>
        <div className="diario-calendario">
          <strong>{datasDiferentes ? 'Última carga' : 'Pontuação'} de {data(inicio)} a {data(ate)}</strong>
          <div>{datasDiferentes ? 'Data de corte por ID' : `${decorridos} de ${total} dias produtivos · ${restantes} ${restantes === 1 ? 'restante' : 'restantes'}`}</div>
        </div>
      </header>

      <div className={linhas.length > 9 ? 'diario-superior diario-extenso' : 'diario-superior'}>
        <div className="diario-rolagem">
          <table aria-label="Pontuação e premiação" className="diario-pontos">
            <colgroup><col /><col /><col /><col /><col /></colgroup>
            <thead><tr><th>{tecnico}</th><th>Pontuação</th><th>Premiação</th><th>Equipe</th><th>Veículo</th></tr></thead>
            <tbody>
              {linhas.map((linha) => (
                <tr key={linha.id}>
                  <td><NomeEquipe linha={linha} mostrarData={datasDiferentes} /></td>
                  <td className="diario-numero">{inteiro.format(linha.pontos)}</td>
                  <td className={linha.premio > 0 ? 'diario-premio' : ''}>{reais.format(linha.premio)}</td>
                  <td>{grupo.equipe}</td><td>{grupo.veiculo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside>
          {faixas.length ? <table aria-label="Faixas de premiação">
            <thead><tr>{faixas.map((f) => <th key={f.nivel}>{f.nivel}º gatilho</th>)}</tr></thead>
            <tbody>
              <tr>{faixas.map((f) => <td key={f.nivel}><strong>{inteiro.format(f.pontos)}</strong><small>pontos</small></td>)}</tr>
              <tr>{faixas.map((f) => <td key={f.nivel} className="diario-valor">{reais.format(f.premio)}</td>)}</tr>
            </tbody>
          </table> : <p>Sem faixas de premiação cadastradas.</p>}
          <div className="diario-marca">
            <img src={import.meta.env.BASE_URL + 'technet-gatilhos.png'} alt="TechNet" />
          </div>
        </aside>
      </div>

      <div className="diario-rolagem">
        <table aria-label="Projeção para gatilhos" className="diario-projecao">
          <colgroup>
            <col /><col /><col />
            {faixas.map((f) => <col key={f.nivel} />)}
          </colgroup>
          <thead>
            <tr>
              <th colSpan={3}>Projeção para gatilhos</th>
              {faixas.length > 0 && <th colSpan={faixas.length}>{restantes || datasDiferentes ? 'Quanto precisa para o...' : 'Pontos que faltaram'}</th>}
            </tr>
            <tr>
              <th>{tecnico}</th><th>Média atual/dia</th><th>Projeção</th>
              {faixas.map((f) => <th key={f.nivel}>{f.nivel}º gatilho</th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map((linha) => (
              <tr key={linha.id}>
                <td><NomeEquipe linha={linha} mostrarData={datasDiferentes} /></td>
                <td>{estimativa(linha.media)}</td>
                <td className="diario-numero">{estimativa(linha.projecao)}</td>
                {linha.metas.map((meta, i) => <td key={faixas[i].nivel}
                  className={meta === 'BATEU' ? 'diario-bateu' : meta === 'PROJETADO' ? 'diario-projetado' : ''}>
                  {formatarMetaDiaria(meta, !restantes && linha.ate === ate)}
                </td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <footer>
        <span>Projeção até {data(fimMes)} · Segunda a sábado</span>
        <span>{linhas.length} {linhas.length === 1 ? 'equipe' : 'equipes'}{parte && ` · ${parte.equipes} no total`}</span>
      </footer>
    </article>
  );
}
