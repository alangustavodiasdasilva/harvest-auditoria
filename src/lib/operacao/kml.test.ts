import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { centroideAnel, lerArquivoMapa, lerBytesMapa, lerKml } from './kml';

const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Mapa de teste</name>
    <!-- comentário <Placemark> que deve ser ignorado -->
    <Folder>
      <name>Nova Prata</name>
      <Placemark>
        <name>Alfa Coop 89-53</name>
        <description><![CDATA[Filial <b>Alfa</b><br>CNPJ 12.345.678/0089-53]]></description>
        <Point><coordinates>-51.6,-28.78,0</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Beta &amp; Filhos</name>
        <Point>
          <coordinates>
            -51.5,-28.7
          </coordinates>
        </Point>
      </Placemark>
      <Folder>
        <name>Subárea</name>
        <Placemark><name><![CDATA[Gama <Sul>]]></name><Point><coordinates>-51.0,-28.0</coordinates></Point></Placemark>
      </Folder>
      <Placemark>
        <name>Depois da subpasta</name>
        <Point><coordinates>-51.1,-28.1</coordinates></Point>
      </Placemark>
    </Folder>
    <Folder>
      <name>Erechim</name>
      <Placemark>
        <name>Área Delta</name>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>
          -52,-27 -51,-27 -51,-26 -52,-26 -52,-27
        </coordinates></LinearRing></outerBoundaryIs>
        <innerBoundaryIs><LinearRing><coordinates>-51.9,-26.9 -51.8,-26.9 -51.8,-26.8 -51.9,-26.9</coordinates></LinearRing></innerBoundaryIs>
        </Polygon>
      </Placemark>
      <Placemark>
        <name>Estrada</name>
        <LineString><coordinates>-52,-27 -51,-26</coordinates></LineString>
      </Placemark>
    </Folder>
  </Document>
  <Document>
    <Placemark><name>Solto &#233; &#x41;</name><Point><coordinates>-50,-29</coordinates></Point></Placemark>
  </Document>
</kml>`;

describe('lerKml', () => {
  const pts = lerKml(KML);

  it('lê marcadores com pasta (distrito), CDATA e entidades', () => {
    expect(pts.map((p) => [p.nome, p.pasta])).toEqual([
      ['Alfa Coop 89-53', 'Nova Prata'],
      ['Beta & Filhos', 'Nova Prata'],
      ['Gama <Sul>', 'Subárea'],
      ['Depois da subpasta', 'Nova Prata'],
      ['Área Delta', 'Erechim'],
      ['Solto é A', undefined],
    ]);
    expect(pts[0].local).toEqual({ lat: -28.78, lng: -51.6 });
    expect(pts[0].descricao).toBe('Filial Alfa\nCNPJ 12.345.678/0089-53');
    expect(pts[1].local).toEqual({ lat: -28.7, lng: -51.5 });
  });

  it('usa o centroide do anel externo do polígono e ignora linhas', () => {
    const d = pts.find((p) => p.nome === 'Área Delta');
    expect(d?.local.lat).toBeCloseTo(-26.5);
    expect(d?.local.lng).toBeCloseTo(-51.5);
    expect(pts.some((p) => p.nome === 'Estrada')).toBe(false);
  });

  it('aceita prefixo de namespace e tags sem fechamento correto', () => {
    const x = '<kml:kml><kml:Folder><kml:name>D1</kml:name><kml:Placemark><kml:name>P</kml:name><kml:Point><kml:coordinates>1,2</kml:coordinates></kml:Point></kml:Placemark></kml:Folder>';
    expect(lerKml(x)).toEqual([{ nome: 'P', pasta: 'D1', local: { lat: 2, lng: 1 } }]);
  });

  it('centroide de anel degenerado usa a média', () => {
    expect(centroideAnel([{ lat: 0, lng: 0 }, { lat: 2, lng: 2 }])).toEqual({ lat: 1, lng: 1 });
    expect(centroideAnel([])).toBeNull();
  });
});

describe('KMZ', () => {
  it('lê doc.kml de dentro do zip (ida e volta)', async () => {
    const zip = zipSync({ 'doc.kml': strToU8(KML), 'files/icone.png': new Uint8Array([1, 2, 3]) });
    expect(lerBytesMapa(zip)).toHaveLength(6);
    const arq = new File([zip], 'mapa.kmz');
    const pts = await lerArquivoMapa(arq);
    expect(pts[0].nome).toBe('Alfa Coop 89-53');
  });

  it('aceita outro .kml qualquer no zip e .kml puro', async () => {
    const zip = zipSync({ 'pasta/outro.kml': strToU8(KML) });
    expect(lerBytesMapa(zip)).toHaveLength(6);
    const arq = new File([KML], 'mapa.kml');
    expect(await lerArquivoMapa(arq)).toHaveLength(6);
  });

  it('erro quando o KMZ não tem .kml', () => {
    expect(() => lerBytesMapa(zipSync({ 'a.txt': strToU8('oi') }))).toThrow(/\.kml/);
  });
});

describe('KML exportado com link de rede', () => {
  it('explica que é preciso exportar de novo sem o link de rede', async () => {
    const { lerBytesMapa, ERRO_LINK_DE_REDE } = await import('./kml');
    const xml = '<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Distrito</name><NetworkLink><name>Distrito</name><Link><href><![CDATA[https://www.google.com/maps/d/u/0/kml?forcekml=1&mid=X]]></href></Link></NetworkLink></Document></kml>';
    expect(() => lerBytesMapa(new TextEncoder().encode(xml))).toThrow(ERRO_LINK_DE_REDE);
  });
});

describe('link do mapa completo', () => {
  it('extrai e normaliza o link do NetworkLink, e leva no erro', async () => {
    const { linkDoMapaCompleto, lerBytesMapa, ErroLinkDeRede } = await import('./kml');
    const xml = '<kml><Document><NetworkLink><Link><href><![CDATA[https://www.google.com/maps/d/u/0/kml?forcekml=1&mid=1u6Y-zfg_As6]]></href></Link></NetworkLink></Document></kml>';
    expect(linkDoMapaCompleto(xml)).toBe('https://www.google.com/maps/d/kml?forcekml=1&mid=1u6Y-zfg_As6');
    try { lerBytesMapa(new TextEncoder().encode(xml)); expect.unreachable(); } catch (e) {
      expect(e).toBeInstanceOf(ErroLinkDeRede);
      expect((e as InstanceType<typeof ErroLinkDeRede>).link).toContain('mid=1u6Y-zfg_As6');
    }
  });
  it('só aceita links https do Google My Maps', async () => {
    const { linkDoMapaCompleto } = await import('./kml');
    const com = (h: string) => `<kml><NetworkLink><Link><href>${h}</href></Link></NetworkLink></kml>`;
    expect(linkDoMapaCompleto(com('https://exemplo.com/maps/d/kml?mid=abc'))).toBeNull();
    expect(linkDoMapaCompleto(com('http://www.google.com/maps/d/kml?mid=abc'))).toBeNull();
    expect(linkDoMapaCompleto(com('https://www.google.com/maps/d/kml?mid=a%22b'))).toBeNull();
    expect(linkDoMapaCompleto(com('https://www.google.com/maps/d/kml?forcekml=1&amp;mid=abc'))).toBe('https://www.google.com/maps/d/kml?forcekml=1&mid=abc');
    expect(linkDoMapaCompleto('<kml></kml>')).toBeNull();
  });
});
