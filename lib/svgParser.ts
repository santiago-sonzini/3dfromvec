export interface SVGRegion {
  id: string;
  pathData: string;
  fillColor: string;
  brightness: number;
  extrudeDepth: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const shorthand = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  hex = hex.replace(shorthand, (_, r, g, b) => r + r + g + g + b + b);
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  } : null;
}

function parseCssColor(color: string): { r: number; g: number; b: number } | null {
  if (!color || color === 'none' || color === 'transparent') return null;
  if (color.startsWith('#')) return hexToRgb(color);
  const rgb = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (rgb) return { r: +rgb[1], g: +rgb[2], b: +rgb[3] };
  const named: Record<string, string> = {
    black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000',
    blue: '#0000ff', gray: '#808080', grey: '#808080', yellow: '#ffff00',
    orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', brown: '#a52a2a',
  };
  if (named[color.toLowerCase()]) return hexToRgb(named[color.toLowerCase()]);
  return null;
}

function getBrightness(color: string): number {
  const rgb = parseCssColor(color);
  if (!rgb) return 0;
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

function getEffectiveFill(el: Element): string {
  const fill = el.getAttribute('fill') || el.getAttribute('style')?.match(/fill:\s*([^;]+)/)?.[1]?.trim() || '';
  if (fill && fill !== 'none') return fill;
  let parent = el.parentElement;
  while (parent) {
    const pFill = parent.getAttribute('fill') || parent.getAttribute('style')?.match(/fill:\s*([^;]+)/)?.[1]?.trim() || '';
    if (pFill && pFill !== 'none') return pFill;
    parent = parent.parentElement;
  }
  return '#000000';
}

function getPathData(el: Element, tagName: string): string {
  if (tagName === 'path') return el.getAttribute('d') || '';
  if (tagName === 'rect') {
    const x = parseFloat(el.getAttribute('x') || '0');
    const y = parseFloat(el.getAttribute('y') || '0');
    const w = parseFloat(el.getAttribute('width') || '0');
    const h = parseFloat(el.getAttribute('height') || '0');
    return `M${x},${y} H${x+w} V${y+h} H${x} Z`;
  }
  if (tagName === 'circle') {
    const cx = parseFloat(el.getAttribute('cx') || '0');
    const cy = parseFloat(el.getAttribute('cy') || '0');
    const r = parseFloat(el.getAttribute('r') || '0');
    return `M${cx-r},${cy} A${r},${r} 0 1,0 ${cx+r},${cy} A${r},${r} 0 1,0 ${cx-r},${cy} Z`;
  }
  if (tagName === 'ellipse') {
    const cx = parseFloat(el.getAttribute('cx') || '0');
    const cy = parseFloat(el.getAttribute('cy') || '0');
    const rx = parseFloat(el.getAttribute('rx') || '0');
    const ry = parseFloat(el.getAttribute('ry') || '0');
    return `M${cx-rx},${cy} A${rx},${ry} 0 1,0 ${cx+rx},${cy} A${rx},${ry} 0 1,0 ${cx-rx},${cy} Z`;
  }
  if (tagName === 'polygon' || tagName === 'polyline') {
    const points = el.getAttribute('points') || '';
    const pts = points.trim().split(/[\s,]+/);
    let d = '';
    for (let i = 0; i < pts.length - 1; i += 2) {
      d += (i === 0 ? 'M' : 'L') + pts[i] + ',' + pts[i+1];
    }
    return d + (tagName === 'polygon' ? ' Z' : '');
  }
  return '';
}

export function parseSVG(svgString: string, maxDepth: number): SVGRegion[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) return [];

  const regions: SVGRegion[] = [];
  const shapes = svgEl.querySelectorAll('path, rect, circle, ellipse, polygon, polyline');

  shapes.forEach((el, i) => {
    const tagName = el.tagName.toLowerCase();
    const pathData = getPathData(el, tagName);
    if (!pathData) return;

    const fill = getEffectiveFill(el);
    const brightness = getBrightness(fill);
    const extrudeDepth = brightness * maxDepth;

    regions.push({
      id: el.getAttribute('id') || `region-${i}`,
      pathData,
      fillColor: fill,
      brightness,
      extrudeDepth,
    });
  });

  return regions.sort((a, b) => a.brightness - b.brightness);
}

export function getSVGViewBox(svgString: string): { x: number; y: number; w: number; h: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) return { x: 0, y: 0, w: 100, h: 100 };
  const vb = svgEl.getAttribute('viewBox');
  if (vb) {
    const parts = vb.split(/[\s,]+/).map(parseFloat);
    return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
  }
  const w = parseFloat(svgEl.getAttribute('width') || '100');
  const h = parseFloat(svgEl.getAttribute('height') || '100');
  return { x: 0, y: 0, w, h };
}
