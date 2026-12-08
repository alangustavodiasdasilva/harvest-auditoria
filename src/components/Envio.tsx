import { useId, useState, type DragEvent } from 'react';
import { UploadCloud } from 'lucide-react';

interface Props {
  titulo: string;
  subtitulo: string;
  onArquivo: (f: File) => void;
  carregando?: boolean;
  desabilitado?: boolean;
  compacto?: boolean;
}

const ACEITOS = /\.(xlsx|xls|csv)$/i;

/** Área de envio de planilha: clique ou arraste e solte. */
export function Envio({ titulo, subtitulo, onArquivo, carregando, desabilitado, compacto }: Props) {
  const id = useId();
  const [sobre, setSobre] = useState(false);
  const bloqueado = desabilitado || carregando;

  const soltar = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setSobre(false);
    if (bloqueado) return;
    const f = e.dataTransfer.files?.[0];
    if (f && ACEITOS.test(f.name)) onArquivo(f);
  };

  return (
    <label
      htmlFor={id}
      className={`envio ${compacto ? 'compacto' : 'vidro'} ${sobre ? 'sobre' : ''} ${bloqueado ? 'bloqueado' : ''}`}
      onDragOver={e => { e.preventDefault(); if (!bloqueado) setSobre(true); }}
      onDragLeave={() => setSobre(false)}
      onDrop={soltar}
      aria-busy={carregando}
    >
      <span className={`envio-icone ${carregando ? 'girando' : ''}`}><UploadCloud size={compacto ? 18 : 26} strokeWidth={1.5} /></span>
      <span className="envio-texto">
        <span className="envio-titulo">{carregando ? 'Processando planilha…' : titulo}</span>
        {!compacto && <span className="envio-sub">{subtitulo}</span>}
      </span>
      <input
        id={id}
        type="file"
        accept=".xlsx,.xls,.csv"
        disabled={bloqueado}
        className="so-leitor"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) onArquivo(f);
          e.target.value = '';
        }}
      />
    </label>
  );
}
