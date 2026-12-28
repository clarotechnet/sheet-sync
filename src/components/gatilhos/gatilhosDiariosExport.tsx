import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import html2canvas from 'html2canvas';
import { zipSync } from 'fflate';
import { nomeImagemDiaria, paginarGrupoDiario, slugDiario, type GrupoDiario } from '@/utils/gatilhosDiarios';
import { GatilhosDiariosFolha } from './GatilhosDiariosFolha';

async function renderizarPng(folha: HTMLElement) {
  await Promise.all(Array.from(folha.querySelectorAll('img'), (img) => img.decode()));
  const { offsetWidth: largura, offsetHeight: altura } = folha;
  // Proteção adicional para linhas com nomes excepcionalmente longos.
  const scale = Math.min(2, 16000 / altura, Math.sqrt(15_000_000 / (largura * altura)));
  const canvas = await html2canvas(folha, {
    scale, backgroundColor: '#ffffff', logging: false,
    windowWidth: 1440, windowHeight: altura, scrollX: 0, scrollY: 0,
  });
  try {
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new Error('Não foi possível converter o relatório em PNG.')), 'image/png'));
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function baixarGatilhosDiarios(grupos: GrupoDiario[], lote: boolean, progresso: (atual: number, total: number) => void) {
  const paginas = grupos.flatMap(paginarGrupoDiario);
  if (!paginas.length) return;
  const compactar = lote || paginas.length > 1;
  // A largura da imagem não depende da tela do celular ou da rolagem da prévia.
  const area = document.createElement('div');
  area.className = 'diario-png';
  area.setAttribute('aria-hidden', 'true');
  area.style.cssText = 'position:fixed;left:-1600px;top:0;width:1200px;pointer-events:none';
  document.body.appendChild(area);
  const root = createRoot(area);
  const arquivos: Record<string, Uint8Array> = {};
  let arquivo: Blob;
  let nome: string;
  try {
    for (const [i, pagina] of paginas.entries()) {
      progresso(i + 1, paginas.length);
      flushSync(() => root.render(<GatilhosDiariosFolha grupo={pagina.grupo} parte={pagina.parte} />));
      const blob = await renderizarPng(area.firstElementChild as HTMLElement);
      if (!compactar) {
        arquivo = blob;
        nome = pagina.nome;
        break;
      }
      arquivos[pagina.nome] = new Uint8Array(await blob.arrayBuffer());
    }
    if (compactar) {
      const escopo = grupos.every((g) => g.cidade === grupos[0].cidade) ? slugDiario(grupos[0].cidade) : 'todas-as-cidades';
      nome = lote ? `gatilhos-${escopo}-${grupos[0].calendario.inicio}.zip` : nomeImagemDiaria(grupos[0]).replace(/\.png$/, '.zip');
      arquivo = new Blob([zipSync(arquivos, { level: 0 })], { type: 'application/zip' });
    }
  } finally {
    root.unmount();
    area.remove();
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(arquivo);
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}
