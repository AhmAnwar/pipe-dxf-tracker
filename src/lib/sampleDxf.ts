/**
 * Generates a realistic multi-layer DXF file representing a municipal water/sewage
 * pipe network with LINE, LWPOLYLINE, POLYLINE (with VERTEX/SEQEND), ARC, CIRCLE (manholes),
 * and TEXT annotations across pipe, road, and building layers.
 */
export function generateSamplePipeNetworkDxf(): string {
  const lines: string[] = [];

  const push = (code: number, value: string | number) => {
    lines.push(String(code), String(value));
  };

  // HEADER
  push(0, 'SECTION');
  push(2, 'HEADER');
  push(9, '$INSUNITS');
  push(70, 6); // Meters
  push(0, 'ENDSEC');

  // TABLES -> LAYERS
  push(0, 'SECTION');
  push(2, 'TABLES');
  push(0, 'TABLE');
  push(2, 'LAYER');

  const layerDefs = [
    { name: 'PIPE-MAIN', color: 5 },
    { name: 'PIPE-BRANCH', color: 4 },
    { name: 'ROADS', color: 8 },
    { name: 'BUILDINGS', color: 30 },
    { name: 'MANHOLES', color: 3 },
    { name: 'TEXT-LABELS', color: 7 },
  ];

  for (const l of layerDefs) {
    push(0, 'LAYER');
    push(2, l.name);
    push(70, 0);
    push(62, l.color);
  }

  push(0, 'ENDTAB');
  push(0, 'ENDSEC');

  // ENTITIES
  push(0, 'SECTION');
  push(2, 'ENTITIES');

  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    push(0, 'LINE');
    push(8, layer);
    push(10, x1);
    push(20, y1);
    push(11, x2);
    push(21, y2);
  };

  const addLwPolyline = (
    layer: string,
    pts: Array<[number, number, number?]>,
    closed = false
  ) => {
    push(0, 'LWPOLYLINE');
    push(8, layer);
    push(90, pts.length);
    push(70, closed ? 1 : 0);
    for (const [x, y, bulge = 0] of pts) {
      push(10, x);
      push(20, y);
      if (bulge !== 0) push(42, bulge);
    }
  };

  const addPolyline = (layer: string, pts: Array<[number, number]>, closed = false) => {
    push(0, 'POLYLINE');
    push(8, layer);
    push(66, 1);
    push(70, closed ? 1 : 0);
    for (const [x, y] of pts) {
      push(0, 'VERTEX');
      push(8, layer);
      push(10, x);
      push(20, y);
    }
    push(0, 'SEQEND');
    push(8, layer);
  };

  const addArc = (
    layer: string,
    cx: number,
    cy: number,
    r: number,
    startDeg: number,
    endDeg: number
  ) => {
    push(0, 'ARC');
    push(8, layer);
    push(10, cx);
    push(20, cy);
    push(40, r);
    push(50, startDeg);
    push(51, endDeg);
  };

  const addCircle = (layer: string, cx: number, cy: number, r: number) => {
    push(0, 'CIRCLE');
    push(8, layer);
    push(10, cx);
    push(20, cy);
    push(40, r);
  };

  const addText = (layer: string, x: number, y: number, height: number, text: string) => {
    push(0, 'TEXT');
    push(8, layer);
    push(10, x);
    push(20, y);
    push(40, height);
    push(1, text);
  };

  // --- ROADS (corridor lines) ---
  addLine('ROADS', 0, 62, 240, 62);
  addLine('ROADS', 0, 78, 240, 78);
  addLine('ROADS', 72, 0, 72, 160);
  addLine('ROADS', 88, 0, 88, 160);
  addLine('ROADS', 162, 0, 162, 160);
  addLine('ROADS', 178, 0, 178, 160);

  // --- BUILDINGS (closed footprints) ---
  addLwPolyline('BUILDINGS', [[18, 92], [58, 92], [58, 136], [18, 136]], true);
  addLwPolyline('BUILDINGS', [[102, 92], [148, 92], [148, 138], [102, 138]], true);
  addLwPolyline('BUILDINGS', [[192, 90], [228, 90], [228, 142], [192, 142]], true);
  addLwPolyline('BUILDINGS', [[16, 16], [56, 16], [56, 48], [16, 48]], true);
  addLwPolyline('BUILDINGS', [[102, 16], [146, 16], [146, 48], [102, 48]], true);

  // --- PIPE-MAIN (Trunk network: LINE, LWPOLYLINE, ARC) ---
  addLine('PIPE-MAIN', 10, 70, 80, 70);
  addLine('PIPE-MAIN', 80, 70, 170, 70);
  addLine('PIPE-MAIN', 170, 70, 225, 70);
  // Curved bypass arc at eastern junction
  addArc('PIPE-MAIN', 225, 85, 15, 270, 90);
  // Trunk northern connector (LWPOLYLINE with gentle bend)
  addLwPolyline('PIPE-MAIN', [
    [225, 100],
    [225, 148, 0.25],
    [170, 148],
  ]);

  // --- PIPE-BRANCH (Distribution segments: LINE & POLYLINE) ---
  addLine('PIPE-BRANCH', 80, 70, 80, 148);
  addLine('PIPE-BRANCH', 80, 70, 80, 10);
  addLine('PIPE-BRANCH', 170, 70, 170, 148);
  addLine('PIPE-BRANCH', 170, 70, 170, 12);
  addPolyline('PIPE-BRANCH', [
    [80, 115],
    [125, 115],
    [125, 145],
  ]);
  addPolyline('PIPE-BRANCH', [
    [80, 32],
    [125, 32],
    [125, 10],
  ]);
  addLine('PIPE-BRANCH', 80, 148, 170, 148);
  addLine('PIPE-BRANCH', 20, 70, 20, 145);
  addLine('PIPE-BRANCH', 170, 34, 225, 34);

  // --- MANHOLES (CIRCLES) ---
  const manholes: Array<[number, number, string]> = [
    [10, 70, 'MH-01'],
    [80, 70, 'MH-02'],
    [170, 70, 'MH-03'],
    [225, 70, 'MH-04'],
    [80, 148, 'MH-05'],
    [170, 148, 'MH-06'],
    [80, 10, 'MH-07'],
    [170, 12, 'MH-08'],
  ];
  for (const [mx, my, label] of manholes) {
    addCircle('MANHOLES', mx, my, 2.2);
    addText('TEXT-LABELS', mx + 3, my + 2.5, 3.2, label);
  }

  addText('TEXT-LABELS', 95, 81, 3.8, 'MAIN TRUNK DN300');
  addText('TEXT-LABELS', 25, 112, 3.5, 'BLOCK A');
  addText('TEXT-LABELS', 110, 112, 3.5, 'BLOCK B');
  addText('TEXT-LABELS', 198, 112, 3.5, 'BLOCK C');

  push(0, 'ENDSEC');
  push(0, 'EOF');

  return lines.join('\n');
}
