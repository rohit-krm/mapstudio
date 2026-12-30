import { POLYGON_PALETTE } from './config.js';

const NAME_KEYS = [
  'AC_NAME', 'ac_name', 'TEHSIL', 'tehsil', 'BLOCK', 'block',
  'DIST_NAME', 'district', 'DISTRICT', 'ST_NM', 'stname',
  'NAME_3', 'NAME_2', 'NAME_1', 'name', 'NAME', 'title', 'label'
];

export function extractFeatureName(props, fallbackIdx = 0) {
  if (!props || typeof props !== 'object') return `Region ${fallbackIdx + 1}`;
  for (const k of NAME_KEYS) {
    if (props[k] !== undefined && String(props[k]).trim()) {
      return String(props[k]).trim();
    }
  }
  return `Region ${fallbackIdx + 1}`;
}

export function normalizeGeoJson(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const features = raw.type === 'FeatureCollection'
    ? (raw.features || [])
    : raw.type === 'Feature'
      ? [raw]
      : [];

  return {
    type: 'FeatureCollection',
    features: features.map((f, idx) => {
      const props = { ...(f.properties || {}) };
      const msId = String(idx);
      const msName = extractFeatureName(props, idx);
      const msColor = POLYGON_PALETTE[idx % POLYGON_PALETTE.length];
      return {
        type: 'Feature',
        id: idx,
        geometry: f.geometry,
        properties: { ...props, _msId: msId, _msName: msName, _msColor: msColor }
      };
    })
  };
}

function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findActivePolygonFeature(lng, lat, fc) {
  if (!fc || !Array.isArray(fc.features)) return null;
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === 'Polygon') {
      if (g.coordinates?.[0] && pointInRing(lng, lat, g.coordinates[0])) return f;
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates || []) {
        if (poly?.[0] && pointInRing(lng, lat, poly[0])) return f;
      }
    }
  }
  return null;
}

export function applyGeoLayerToMap(map, slot, fc, { colorMode = 'pastel', opacity = 0.22, activeId = null } = {}) {
  const srcId = `ms-src-${slot.key}`;
  const fillId = `ms-fill-${slot.key}`;
  const lineId = `ms-line-${slot.key}`;

  if (!fc) {
    if (map.getLayer(fillId)) map.removeLayer(fillId);
    if (map.getLayer(lineId)) map.removeLayer(lineId);
    if (map.getSource(srcId)) map.removeSource(srcId);
    return;
  }

  if (!map.getSource(srcId)) {
    map.addSource(srcId, { type: 'geojson', data: fc });
  } else {
    map.getSource(srcId).setData(fc);
  }

  if (slot.kind === 'polygon') {
    const fillOpacityExpr = colorMode === 'active'
      ? ['case', ['==', ['get', '_msId'], activeId ?? '__none__'], Math.min(0.65, opacity + 0.24), 0.03]
      : colorMode === 'bold'
        ? ['case', ['==', ['get', '_msId'], activeId ?? '__none__'], 0.62, Math.max(0.28, opacity + 0.16)]
        : ['case', ['==', ['get', '_msId'], activeId ?? '__none__'], Math.min(0.45, opacity + 0.18), opacity];

    const lineColorExpr = colorMode === 'active'
      ? ['case', ['==', ['get', '_msId'], activeId ?? '__none__'], '#facc15', 'rgba(255,255,255,0.28)']
      : ['case', ['==', ['get', '_msId'], activeId ?? '__none__'], '#fef08a', ['get', '_msColor']];

    const lineWidthExpr = ['case', ['==', ['get', '_msId'], activeId ?? '__none__'], 3.2, 1.4];

    if (!map.getLayer(fillId)) {
      map.addLayer({
        id: fillId,
        type: 'fill',
        source: srcId,
        paint: {
          'fill-color': ['get', '_msColor'],
          'fill-opacity': fillOpacityExpr
        }
      });
    } else {
      map.setPaintProperty(fillId, 'fill-opacity', fillOpacityExpr);
    }

    if (!map.getLayer(lineId)) {
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        paint: {
          'line-color': lineColorExpr,
          'line-width': lineWidthExpr,
          'line-opacity': 0.92
        }
      });
    } else {
      map.setPaintProperty(lineId, 'line-color', lineColorExpr);
      map.setPaintProperty(lineId, 'line-width', lineWidthExpr);
    }
  } else {
    // Line layer (Rivers, Railways, Highways)
    if (!map.getLayer(lineId)) {
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        paint: {
          'line-color': slot.color || '#38bdf8',
          'line-width': slot.key === 'railways' ? 2.2 : slot.key === 'rivers' ? 2.6 : 2.0,
          'line-opacity': 0.85,
          ...(slot.key === 'railways' ? { 'line-dasharray': [2, 1.2] } : {})
        }
      });
    }
  }
}
