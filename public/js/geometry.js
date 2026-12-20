export const PALETTE = [
  '#E15632',
  '#D8A23B',
  '#2E5B4C',
  '#5F7392',
  '#B88B7A',
  '#24271F',
  '#D8CBB4',
  '#7B9272',
];

export const EPSILON = 1e-6;
export const BASE_SHAPE_TYPES = ['box', 'sphere', 'cylinder', 'wirebond'];
export const FORCE_DIRECTIONS = ['up', 'down'];


export function newId(prefix = 'obj') {
  const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}


export function round(value, precision = 4) {
  const factor = 10 ** precision;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}


export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}


export function snapValue(value, step, enabled = true) {
  if (!enabled) return round(value, 4);
  const size = Number(step) || 0.25;
  return round(Math.round(value / size) * size, 4);
}


export function formatNumber(value, digits = 2) {
  if (!Number.isFinite(Number(value))) return '0.00';
  return Number(value).toFixed(digits);
}


function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}


export function normalizeForcePoint(point = {}, index = 0) {
  return {
    id: String(point.id || `force-${index + 1}`),
    name: String(point.name || '').trim() || `力场 ${String(index + 1).padStart(2, '0')}`,
    x: finiteNumber(point.x),
    y: finiteNumber(point.y),
    direction: point.direction === 'down' ? 'down' : 'up',
    strength: clamp(finiteNumber(point.strength, 1), 0, 3),
    radius: clamp(finiteNumber(point.radius, 3), 0.001, 10000),
    visible: point.visible !== false,
  };
}


export function normalizeForcePoints(points = []) {
  return (Array.isArray(points) ? points : []).map((point, index) => (
    normalizeForcePoint(point, index)
  ));
}


export function createForceField(points = [], bounds = null, options = {}) {
  const zScaleValue = Number(options.zScale);
  const zScale = Number.isFinite(zScaleValue) && zScaleValue > 0 ? zScaleValue : 1;
  const normalized = normalizeForcePoints(points).filter((point) => point.visible !== false);
  const source = bounds && Number.isFinite(Number(bounds.width))
    ? bounds
    : {
        minX: -4,
        maxX: 4,
        minY: -4,
        maxY: 4,
        minZ: 0,
        maxZ: 4,
        width: 8,
        depth: 8,
        height: 4,
      };
  const horizontal = Math.max(Number(source.width) || 0, Number(source.depth) || 0);
  const vertical = Math.max(Number(source.height) || 0, 0);
  const amplitude = zScale * clamp(
    Math.max(horizontal * 0.065, vertical * 0.07),
    0.05,
    3.5,
  );
  const totalStrength = Math.max(
    1,
    normalized.reduce((sum, point) => sum + point.strength, 0),
  );
  const minZ = Number(source.minZ) || 0;
  const maxZ = Number(source.maxZ) || minZ;
  const height = Math.max(maxZ - minZ, EPSILON);
  const arrowLength = clamp(
    Math.max(vertical * 0.15, horizontal * 0.12, 0.38),
    0.38,
    2.4,
  );

  return {
    active: normalized.length > 0,
    points: normalized,
    amplitude,
    totalStrength,
    minZ,
    maxZ,
    arrowLength,
    sample(x, y, z) {
      let weight = 0;
      let nearestDistance = Infinity;
      for (const point of normalized) {
        const dx = Number(x) - point.x;
        const dy = Number(y) - point.y;
        const distance = Math.hypot(dx, dy);
        nearestDistance = Math.min(nearestDistance, distance);
        if (point.radius <= 0 || distance >= point.radius || point.strength <= 0) continue;
        const radial = 1 - (distance * distance) / (point.radius * point.radius);
        const falloff = radial * radial;
        weight += (point.direction === 'down' ? -1 : 1) * point.strength * falloff;
      }
      const heightRatio = clamp(((Number(z) || 0) - minZ) / height, 0, 1);
      const displacement = weight * amplitude;
      const intensity = clamp(Math.abs(weight) / totalStrength, 0, 1)
        * (0.45 + heightRatio * 0.55);
      return {
        weight,
        displacement,
        intensity,
        nearestDistance,
      };
    },
  };
}


export function rotatedExtents(length, width, rotationZ) {
  const angle = ((Number(rotationZ) || 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return {
    x: cos * length + sin * width,
    y: sin * length + cos * width,
  };
}


function wireNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}


function rotatedBoundsExtents(localBounds, rotationZ) {
  const angle = ((Number(rotationZ) || 0) * Math.PI) / 180;
  const corners = [
    [localBounds.minX, localBounds.minY],
    [localBounds.maxX, localBounds.minY],
    [localBounds.maxX, localBounds.maxY],
    [localBounds.minX, localBounds.maxY],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    const point = rotatePoint(x, y, angle);
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return { width: maxX - minX, depth: maxY - minY };
}


export function getWireBondLayout(base, options = {}) {
  const length = Math.max(0.001, wireNumber(base?.length, 3.2));
  const diameter = Math.max(
    0.001,
    wireNumber(options.diameter ?? base?.wireDiameter ?? base?.width, 0.08),
  );
  const radius = diameter / 2;
  const hasStart = base?.wireStart && Number.isFinite(Number(base.wireStart.x));
  const hasEnd = base?.wireEnd && Number.isFinite(Number(base.wireEnd.x));
  const rawRise = wireNumber(options.rise ?? base?.wireRise ?? base?.height, 0.9);
  // Legacy wires had no endpoint fields and used height as the complete Z envelope.
  const rise = Math.max(0, hasStart && hasEnd ? rawRise : rawRise - diameter);
  const defaultStart = {
    x: -Math.max(0, length / 2 - radius),
    y: 0,
    z: 0,
  };
  const defaultEnd = {
    x: Math.max(0, length / 2 - radius),
    y: 0,
    z: 0,
  };
  const start = hasStart
    ? {
        x: wireNumber(base.wireStart.x),
        y: wireNumber(base.wireStart.y),
        z: Math.max(0, wireNumber(base.wireStart.z)),
      }
    : defaultStart;
  const end = hasEnd
    ? {
        x: wireNumber(base.wireEnd.x),
        y: wireNumber(base.wireEnd.y),
        z: Math.max(0, wireNumber(base.wireEnd.z)),
      }
    : defaultEnd;
  const mirrorX = options.mirrorX ? -1 : 1;
  const mirrorY = options.mirrorY ? -1 : 1;
  const reflect = (point) => ({
    x: point.x * mirrorX,
    y: point.y * mirrorY,
    z: point.z,
  });
  const lerp = (a, b, t) => a + (b - a) * t;
  const apexBaseZ = Math.max(start.z, end.z) + rise;
  // Keep the midpoint of the cubic at the requested loop height. This makes
  // asymmetric bonds arch above the higher pad instead of sagging along the
  // straight line between two very different heights.
  const controlBaseZ = rise > 1e-6
    ? (apexBaseZ - 0.125 * (start.z + end.z)) / 0.75
    : 0;
  const wireCurvePoint = (t) => {
    const x = lerp(start.x, end.x, t) * mirrorX;
    const y = lerp(start.y, end.y, t) * mirrorY;
    if (rise <= 1e-6) {
      return { x, y, z: lerp(start.z, end.z, t) + radius };
    }
    const inverse = 1 - t;
    return {
      x,
      y,
      z: (
        inverse ** 3 * start.z
        + 3 * inverse ** 2 * t * controlBaseZ
        + 3 * inverse * t ** 2 * controlBaseZ
        + t ** 3 * end.z
        + radius
      ),
    };
  };
  const points = Array.from({ length: 17 }, (_, index) => wireCurvePoint(index / 16));
  const controlXs = points.map((point) => point.x);
  const controlYs = points.map((point) => point.y);
  const controlZs = points.map((point) => point.z);
  const localBounds = {
    minX: Math.min(...controlXs) - radius,
    maxX: Math.max(...controlXs) + radius,
    minY: Math.min(...controlYs) - radius,
    maxY: Math.max(...controlYs) + radius,
    minZ: Math.min(start.z, end.z),
    maxZ: Math.max(...controlZs) + radius,
  };
  return {
    start: reflect(start),
    end: reflect(end),
    rawStart: start,
    rawEnd: end,
    diameter,
    radius,
    rise,
    points,
    localBounds,
    width: localBounds.maxX - localBounds.minX,
    depth: localBounds.maxY - localBounds.minY,
    height: localBounds.maxZ - localBounds.minZ,
  };
}


export function baseToBox(base, instance) {
  const shapeType = BASE_SHAPE_TYPES.includes(base.shapeType) ? base.shapeType : 'box';
  const defaultLocalBounds = {
    minX: -base.length / 2,
    maxX: base.length / 2,
    minY: -base.width / 2,
    maxY: base.width / 2,
    minZ: 0,
    maxZ: base.height,
  };
  const wireLayout = shapeType === 'wirebond' ? getWireBondLayout(base) : null;
  const localBounds = wireLayout?.localBounds || defaultLocalBounds;
  const displayLength = wireLayout ? wireLayout.width : base.length;
  const displayWidth = wireLayout ? wireLayout.depth : base.width;
  const displayHeight = wireLayout ? wireLayout.height : base.height;
  const extents = rotatedBoundsExtents(localBounds, instance.rotationZ);
  return {
    id: instance.id,
    name: instance.name,
    baseStructureId: base.id,
    baseName: base.name,
    length: displayLength,
    width: displayWidth,
    height: displayHeight,
    shapeType,
    localBounds,
    wireStart: wireLayout?.rawStart || null,
    wireEnd: wireLayout?.rawEnd || null,
    wireDiameter: wireLayout?.diameter || null,
    wireRise: wireLayout?.rise || null,
    x: Number(instance.x) || 0,
    y: Number(instance.y) || 0,
    z: Number(instance.z) || 0,
    rotationZ: Number(instance.rotationZ) || 0,
    color: base.color,
    extents,
  };
}


export function getBaseMaps(snapshot) {
  return {
    bases: new Map((snapshot.baseStructures || []).map((base) => [base.id, base])),
    composites: new Map((snapshot.compositeStructures || []).map((composite) => [composite.id, composite])),
  };
}


export function getCompositeDesign(composite, bases) {
  const boxes = [];
  for (const instance of composite?.instances || []) {
    const base = bases.get(instance.baseStructureId);
    if (base) boxes.push(baseToBox(base, instance));
  }
  return { boxes, bounds: getBoxesBounds(boxes) };
}


export function getBaseDesign(base) {
  const box = baseToBox(base, { id: base.id, name: base.name, x: 0, y: 0, z: 0, rotationZ: 0 });
  return { boxes: [box], bounds: getBoxesBounds([box]) };
}


export function getBoxesBounds(boxes) {
  if (!boxes.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const box of boxes) {
    const localBounds = box.localBounds || {
      minX: -box.length / 2,
      maxX: box.length / 2,
      minY: -box.width / 2,
      maxY: box.width / 2,
      minZ: 0,
      maxZ: box.height,
    };
    const mirrorX = box.mirrorX ? -1 : 1;
    const mirrorY = box.mirrorY ? -1 : 1;
    const angle = ((Number(box.rotationZ) || 0) * Math.PI) / 180;
    const corners = [
      [localBounds.minX * mirrorX, localBounds.minY * mirrorY],
      [localBounds.maxX * mirrorX, localBounds.minY * mirrorY],
      [localBounds.maxX * mirrorX, localBounds.maxY * mirrorY],
      [localBounds.minX * mirrorX, localBounds.maxY * mirrorY],
    ];
    for (const [localX, localY] of corners) {
      const point = rotatePoint(localX, localY, angle);
      minX = Math.min(minX, box.x + point.x);
      maxX = Math.max(maxX, box.x + point.x);
      minY = Math.min(minY, box.y + point.y);
      maxY = Math.max(maxY, box.y + point.y);
    }
    const localMinZ = Number.isFinite(localBounds.minZ) ? localBounds.minZ : 0;
    const localMaxZ = Number.isFinite(localBounds.maxZ) ? localBounds.maxZ : box.height;
    minZ = Math.min(minZ, box.z + localMinZ);
    maxZ = Math.max(maxZ, box.z + localMaxZ);
  }

  return {
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    width: maxX - minX,
    depth: maxY - minY,
    height: maxZ - minZ,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}


export function getStackSource(item, bases, composites) {
  if (item.sourceType === 'base') {
    const base = bases.get(item.sourceId);
    return base ? { design: getBaseDesign(base), source: base } : null;
  }
  const composite = composites.get(item.sourceId);
  return composite ? { design: getCompositeDesign(composite, bases), source: composite } : null;
}


function rotatePoint(x, y, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}


function rotatedFootprint(bounds, rotationZ) {
  const angle = ((Number(rotationZ) || 0) * Math.PI) / 180;
  if (Math.abs(angle) < EPSILON) {
    return { width: bounds.width, depth: bounds.depth };
  }
  const corners = [
    [bounds.minX, bounds.minY],
    [bounds.maxX, bounds.minY],
    [bounds.maxX, bounds.maxY],
    [bounds.minX, bounds.maxY],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    const point = rotatePoint(x, y, angle);
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return { width: maxX - minX, depth: maxY - minY };
}


export function computeStack(snapshot) {
  const { bases, composites } = getBaseMaps(snapshot);
  const scene = snapshot.stackScene;
  const items = [...(scene.items || [])].sort(
    (a, b) => (Number(a.stackOrder) || 0) - (Number(b.stackOrder) || 0),
  );
  const placed = [];
  const metrics = [];

  for (const item of items) {
    const resolved = getStackSource(item, bases, composites);
    if (!resolved?.design.bounds) {
      metrics.push({
        item,
        valid: false,
        height: 0,
        width: 0,
        depth: 0,
        topZ: Number(item.z) || 0,
        boxes: [],
      });
      continue;
    }

    const { design, source } = resolved;
    const bounds = design.bounds;
    const footprint = rotatedFootprint(bounds, item.rotationZ);
    const height = bounds.height;
    const freePlacement = item.freePlacement === true;
    const overlapping = freePlacement ? [] : placed.filter((entry) => {
      const dx = Math.abs(entry.x - Number(item.x || 0));
      const dy = Math.abs(entry.y - Number(item.y || 0));
      return dx < (entry.width + footprint.width) / 2 - EPSILON && dy < (entry.depth + footprint.depth) / 2 - EPSILON;
    });

    let z;
    if (scene.autoStackZ && !freePlacement) {
      const overlappingTop = overlapping.length
        ? Math.max(...overlapping.map((entry) => entry.topZ))
        : Number(scene.baseZ) || 0;
      z = overlapping.length ? overlappingTop + (Number(scene.stackGap) || 0) : Number(scene.baseZ) || 0;
      item.z = round(z, 4);
    } else {
      z = Number(item.z) || 0;
    }

    const metric = {
      item,
      source,
      design,
      valid: true,
      height,
      width: footprint.width,
      depth: footprint.depth,
      x: Number(item.x) || 0,
      y: Number(item.y) || 0,
      z,
      topZ: z + height,
      freePlacement,
      supported: overlapping.length > 0,
      overlapCount: overlapping.length,
      overlapTop: overlapping.length ? Math.max(...overlapping.map((entry) => entry.topZ)) : Number(scene.baseZ) || 0,
    };
    if (!freePlacement) placed.push(metric);
    metrics.push(metric);
  }

  const valid = metrics.filter((metric) => metric.valid);
  const bounds = valid.length
    ? {
        minX: Math.min(...valid.map((metric) => metric.x - metric.width / 2)),
        maxX: Math.max(...valid.map((metric) => metric.x + metric.width / 2)),
        minY: Math.min(...valid.map((metric) => metric.y - metric.depth / 2)),
        maxY: Math.max(...valid.map((metric) => metric.y + metric.depth / 2)),
        minZ: Math.min(...valid.map((metric) => metric.z)),
        maxZ: Math.max(...valid.map((metric) => metric.topZ)),
      }
    : null;

  if (bounds) {
    bounds.width = bounds.maxX - bounds.minX;
    bounds.depth = bounds.maxY - bounds.minY;
    bounds.height = bounds.maxZ - bounds.minZ;
    bounds.centerX = (bounds.minX + bounds.maxX) / 2;
    bounds.centerY = (bounds.minY + bounds.maxY) / 2;
    bounds.centerZ = (bounds.minZ + bounds.maxZ) / 2;
  }

  return {
    items,
    metrics,
    bounds,
    totalHeight: bounds ? bounds.height : 0,
  };
}


export function stackItemBoxes(metric) {
  if (!metric.valid) return [];
  const { design, item } = metric;
  const bounds = design.bounds;
  const angle = ((Number(item.rotationZ) || 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return design.boxes.map((box) => {
    const mirrorX = item.mirrorX ? -1 : 1;
    const mirrorY = item.mirrorY ? -1 : 1;
    const relX = (box.x - bounds.centerX) * mirrorX;
    const relY = (box.y - bounds.centerY) * mirrorY;
    const relZ = box.z - bounds.minZ;
    const rx = relX * cos - relY * sin;
    const ry = relX * sin + relY * cos;
    const mirroredRotation = mirrorX === mirrorY ? 1 : -1;
    return {
      ...box,
      x: metric.x + rx,
      y: metric.y + ry,
      z: metric.z + relZ,
      rotationZ: box.rotationZ * mirroredRotation + (Number(item.rotationZ) || 0),
      mirrorX: item.mirrorX ? !box.mirrorX : Boolean(box.mirrorX),
      mirrorY: item.mirrorY ? !box.mirrorY : Boolean(box.mirrorY),
    };
  });
}


function scaleStackBoundsZ(bounds, zScale) {
  if (!bounds) return null;
  return {
    ...bounds,
    minZ: bounds.minZ * zScale,
    maxZ: bounds.maxZ * zScale,
    height: bounds.height * zScale,
    centerZ: bounds.centerZ * zScale,
  };
}


export function getStackDisplay(snapshot, options = {}) {
  const requestedScale = Number(options.zScale);
  const zScale = Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 1;
  const stack = options.stack || computeStack(snapshot);
  const renderItems = stack.metrics.map((metric) => {
    if (!metric.valid) return { metric, boxes: [], bounds: null };
    const boxes = stackItemBoxes(metric).map((box) => (
      zScale === 1
        ? box
        : { ...box, z: box.z * zScale, height: box.height * zScale }
    ));
    return {
      metric,
      boxes,
      bounds: getBoxesBounds(boxes),
    };
  });
  return {
    ...stack,
    bounds: scaleStackBoundsZ(stack.bounds, zScale),
    renderItems,
    zScale,
  };
}


export function buildCompositeInstancesFromStack(snapshot, selectedIds) {
  const selected = new Set(selectedIds);
  const display = getStackDisplay(snapshot);
  const renderItems = display.renderItems.filter(
    (entry) => selected.has(entry.metric.item.id) && entry.metric.valid,
  );
  const boxes = renderItems.flatMap((entry) => entry.boxes);
  if (!boxes.length) return null;

  const bounds = getBoxesBounds(boxes);
  const usedNames = new Map();
  const instances = boxes.map((box, index) => {
    const sourceName = box.name || box.baseName || `实例 ${index + 1}`;
    const nameCount = (usedNames.get(sourceName) || 0) + 1;
    usedNames.set(sourceName, nameCount);
    const rotationZ = ((Number(box.rotationZ) || 0) % 360 + 360) % 360;
    return {
      id: newId('inst'),
      name: nameCount === 1 ? sourceName : `${sourceName} ${nameCount}`,
      baseStructureId: box.baseStructureId,
      x: round(box.x - bounds.centerX, 4),
      y: round(box.y - bounds.centerY, 4),
      z: round(box.z - bounds.minZ, 4),
      rotationZ: round(rotationZ, 4),
      sortOrder: index,
    };
  });

  return { instances, bounds, itemCount: renderItems.length };
}


export function getItemColor(metric) {
  const first = metric.design?.boxes?.[0];
  return first?.color || '#8C8C82';
}


export function normalizeSortOrders(list, key = 'sortOrder') {
  list.forEach((item, index) => {
    item[key] = index;
  });
}
