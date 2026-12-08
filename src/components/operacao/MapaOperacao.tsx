import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Auditor, Itinerario, Periodo, Ponto, Unidade } from '../../lib/operacao/tipos';
import { hhmm } from '../../lib/operacao/config';
import { CORES_ROTA } from '../../lib/operacao/cores';

import type { IndicadorUnidade } from '../../lib/operacao/cores';

interface Props {
  unidades: Unidade[];
  auditores?: Auditor[];
  itinerarios?: Itinerario[];
  periodo?: Periodo | 'todos';
  indicadores?: Record<string, IndicadorUnidade>;
  /** Quando definido, o clique no mapa devolve a posição (para marcar unidade/cidade). */
  aoClicar?: (p: Ponto) => void;
  /** Id da unidade ou do auditor em destaque (centraliza). */
  foco?: string;
  altura?: number | string;
}


const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function corUnidade(ind?: IndicadorUnidade) {
  if (!ind || ind.cargas === 0) return '#7a857e';
  if (ind.pctNegativa >= 20) return '#c9362f';
  if (ind.pctNegativa > 0) return '#a86a0c';
  return '#1d7a4b';
}

/** Mapa interativo (OpenStreetMap) com unidades, casas da equipe e rotas do dia. */
export function MapaOperacao({ unidades, auditores = [], itinerarios = [], periodo = 'todos', indicadores = {}, aoClicar, foco, altura = 520 }: Props) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const clique = useRef(aoClicar);
  const enquadrado = useRef('');

  useEffect(() => { clique.current = aoClicar; }, [aoClicar]);

  // cria o mapa uma vez
  useEffect(() => {
    if (!div.current || mapa.current) return;
    const m = L.map(div.current, { zoomControl: true, attributionControl: true }).setView([-28.7, -51.6], 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '&copy; colaboradores do OpenStreetMap',
    }).addTo(m);
    camada.current = L.layerGroup().addTo(m);
    m.on('click', e => clique.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    mapa.current = m;
    const obs = new ResizeObserver(() => { if (mapa.current) m.invalidateSize({ animate: false }); });
    obs.observe(div.current);
    return () => { obs.disconnect(); m.stop(); m.off(); m.remove(); mapa.current = null; camada.current = null; };
  }, []);

  useEffect(() => {
    const m = mapa.current, g = camada.current;
    if (!m || !g) return;
    m.getContainer().style.cursor = aoClicar ? 'crosshair' : '';
  }, [aoClicar]);

  // redesenha marcadores e rotas
  useEffect(() => {
    const m = mapa.current, g = camada.current;
    if (!m || !g) return;
    g.clearLayers();
    const limites: L.LatLngExpression[] = [];
    const nomeAud = new Map(auditores.map(a => [a.id, a.nome]));

    // rotas primeiro (ficam por baixo dos marcadores)
    itinerarios.forEach((it, i) => {
      const cor = CORES_ROTA[i % CORES_ROTA.length];
      for (const t of it.trechos) {
        if (periodo !== 'todos' && t.periodo !== periodo) continue;
        const pts = t.paradas.map(p => [p.local.lat, p.local.lng] as L.LatLngTuple);
        if (pts.length < 2) continue;
        L.polyline(pts, { color: cor, weight: 4, opacity: .85, dashArray: t.periodo === 'almoco' ? '6 6' : undefined })
          .bindTooltip(`${esc(nomeAud.get(it.motoristaId) ?? 'Motorista')} · ${t.periodo === 'manha' ? 'manhã' : t.periodo === 'almoco' ? 'almoço' : 'noite'} · ${t.km} km`, { sticky: true })
          .addTo(g);
        t.paradas.forEach((p, k) => {
          if (p.tipo !== 'embarque' && p.tipo !== 'desembarque') return;
          const quem = p.pessoas.map(id => nomeAud.get(id) ?? id).join(', ');
          L.circleMarker([p.local.lat, p.local.lng], { radius: 5, color: '#fff', weight: 2, fillColor: cor, fillOpacity: 1 })
            .bindTooltip(`${hhmm(p.hora)} · ${p.tipo === 'embarque' ? 'embarca' : 'desembarca'}: ${esc(quem)} — ${esc(p.lugar)}`)
            .addTo(g);
          limites.push(pts[k]);
        });
        limites.push(...pts);
      }
    });

    for (const a of auditores) {
      if (!a.casa) continue;
      const motorista = a.papel === 'motorista';
      L.marker([a.casa.lat, a.casa.lng], {
        icon: L.divIcon({ className: '', html: `<span class="pino-casa ${motorista ? 'motorista' : ''}" title="${esc(a.nome)}">${motorista ? '🚗' : '🙋'}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
      }).bindPopup(`<strong>${esc(a.nome)}</strong><br>${motorista ? 'Motorista' : 'Carona'}${a.cidade ? ` · ${esc(a.cidade)}` : ''}`).addTo(g);
      limites.push([a.casa.lat, a.casa.lng]);
    }

    for (const u of unidades) {
      if (!u.local) continue;
      const ind = indicadores[u.id];
      const cor = corUnidade(ind);
      const html = `<strong>${esc(u.nome)}</strong><br><span class="pop-sub">${esc(u.distrito)}${u.cidade ? ` · ${esc(u.cidade)}` : ''}</span>` +
        (ind && ind.cargas ? `<div class="pop-grade"><span>Cargas</span><b>${ind.cargas}</b><span>Volume</span><b>${ind.volumeT.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t</b><span>Negativas</span><b style="color:${cor}">${ind.pctNegativa}%</b><span>Produtores em alerta</span><b>${ind.alertas}</b></div>` : '<div class="pop-sub">Sem cargas na planilha importada</div>');
      L.marker([u.local.lat, u.local.lng], {
        icon: L.divIcon({ className: '', html: `<span class="pino-unidade" style="--cor:${cor}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] }),
        zIndexOffset: 500,
      }).bindPopup(html).bindTooltip(esc(u.nome), { direction: 'top', offset: [0, -10] }).addTo(g);
      limites.push([u.local.lat, u.local.lng]);
    }

    // enquadra quando o conjunto muda (não a cada re-render)
    const assinatura = `${unidades.map(u => u.id).join()}|${auditores.length}|${itinerarios.length}|${periodo}`;
    if (limites.length && assinatura !== enquadrado.current) {
      enquadrado.current = assinatura;
      m.fitBounds(L.latLngBounds(limites), { padding: [40, 40], maxZoom: 12, animate: false });
    }
  }, [unidades, auditores, itinerarios, periodo, indicadores]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !foco) return;
    const u = unidades.find(x => x.id === foco)?.local ?? auditores.find(x => x.id === foco)?.casa;
    if (u) m.setView([u.lat, u.lng], Math.max(m.getZoom(), 11), { animate: false });
  }, [foco, unidades, auditores]);

  return <div ref={div} className="mapa-op" style={{ height: altura }} role="application" aria-label="Mapa da operação" />;
}
