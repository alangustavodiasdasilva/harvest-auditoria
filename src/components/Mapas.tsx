import { useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { gravarMapas, lerMapas, linkAbrir, linkIncorporavel, type MapaSalvo } from '../lib/mapas';

/** Mapas do Google My Maps salvos pelo usuário, exibidos dentro do sistema. */
export function Mapas() {
  const [mapas, setMapas] = useState<MapaSalvo[]>(lerMapas);
  const [ativo, setAtivo] = useState<string>(() => lerMapas()[0]?.id ?? '');
  const [editando, setEditando] = useState<MapaSalvo | null>(null);
  const [form, setForm] = useState({ nome: '', url: '' });
  const [erro, setErro] = useState('');
  const [tela, setTela] = useState(false);

  const salvar = (lista: MapaSalvo[]) => { setMapas(lista); gravarMapas(lista); };
  const atual = mapas.find(m => m.id === ativo) ?? mapas[0];
  const embed = atual ? linkIncorporavel(atual.url) : null;

  const abrirForm = (m?: MapaSalvo) => {
    setEditando(m ?? { id: '', nome: '', url: '' });
    setForm({ nome: m?.nome ?? '', url: m?.url ?? '' });
    setErro('');
  };

  const enviar = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form.nome.trim()) return setErro('Dê um nome ao mapa.');
    if (!linkIncorporavel(form.url)) return setErro('Cole um link do Google My Maps (google.com/maps/d/…) ou o link “Incorporar” do Google Maps.');
    if (editando?.id) {
      salvar(mapas.map(m => (m.id === editando.id ? { ...m, nome: form.nome.trim(), url: form.url.trim() } : m)));
    } else {
      const novo = { id: `m${Date.now()}`, nome: form.nome.trim(), url: form.url.trim() };
      salvar([...mapas, novo]);
      setAtivo(novo.id);
    }
    setEditando(null);
  };

  const remover = (m: MapaSalvo) => {
    if (!confirm(`Remover o mapa “${m.nome}”?`)) return;
    const lista = mapas.filter(x => x.id !== m.id);
    salvar(lista);
    if (ativo === m.id) setAtivo(lista[0]?.id ?? '');
  };

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Mapas</h1>
          <p>Mapas do Google My Maps salvos para consulta. Ficam guardados neste navegador.</p>
        </div>
        <button className="botao primario" onClick={() => abrirForm()}><Plus size={16} /> Adicionar mapa</button>
      </header>

      {editando && (
        <form className="cartao form-mapa" onSubmit={enviar}>
          <div className="cartao-cab">
            <h2>{editando.id ? 'Editar mapa' : 'Novo mapa'}</h2>
            <button type="button" className="botao-icone" onClick={() => setEditando(null)} aria-label="Cancelar"><X size={16} /></button>
          </div>
          <div className="form-linha">
            <label className="form-campo">
              <span>Nome</span>
              <input autoFocus value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Unidades RS" />
            </label>
            <label className="form-campo largo">
              <span>Link do mapa</span>
              <input value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="https://www.google.com/maps/d/…" />
            </label>
            <button className="botao primario" type="submit">Salvar</button>
          </div>
          <p className="ajuda">No Google My Maps, use <b>Compartilhar</b> e deixe o mapa visível para quem tiver o link; depois copie o endereço da barra do navegador.</p>
          {erro && <p className="aviso-erro" role="alert">{erro}</p>}
        </form>
      )}

      {mapas.length === 0 ? (
        <section className="cartao estado-vazio">
          <h2>Nenhum mapa salvo</h2>
          <p className="fraco">Adicione um link do Google My Maps para consultar as unidades no mapa.</p>
        </section>
      ) : (
        <div className="mapas-layout">
          <ul className="mapas-lista cartao" aria-label="Mapas salvos">
            {mapas.map(m => (
              <li key={m.id} className={m.id === atual?.id ? 'ativo' : ''}>
                <button className="mapa-sel" onClick={() => setAtivo(m.id)}>{m.nome}</button>
                <span className="mapa-acoes">
                  <button className="botao-icone" onClick={() => abrirForm(m)} aria-label={`Editar ${m.nome}`}><Pencil size={14} /></button>
                  <button className="botao-icone" onClick={() => remover(m)} aria-label={`Remover ${m.nome}`}><Trash2 size={14} /></button>
                </span>
              </li>
            ))}
          </ul>

          {atual && (
            <section className={`cartao mapa-quadro ${tela ? 'tela-cheia' : ''}`}>
              <div className="cartao-cab">
                <h2>{atual.nome}</h2>
                <div className="acoes">
                  <a className="botao fantasma" href={linkAbrir(atual.url)} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir no Google</a>
                  <button className="botao fantasma" onClick={() => setTela(!tela)}>
                    {tela ? <><Minimize2 size={14} /> Sair da tela cheia</> : <><Maximize2 size={14} /> Tela cheia</>}
                  </button>
                </div>
              </div>
              {embed ? (
                <iframe key={embed} src={embed} title={atual.nome} className="mapa-iframe" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
              ) : <p className="aviso-erro">Este link não pode ser exibido aqui. Edite o mapa e cole um link do Google My Maps.</p>}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
