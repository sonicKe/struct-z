import assert from 'node:assert/strict';
import test from 'node:test';

import {
  baseToBox,
  buildCompositeInstancesFromStack,
  computeStack,
  createForceField,
  getBoxesBounds,
  getCompositeDesign,
  getStackDisplay,
  getWireBondLayout,
  normalizeForcePoints,
} from '../public/js/geometry.js';


function makeBase(id, length, width, height) {
  return {
    id,
    name: id,
    length,
    width,
    height,
    color: '#E15632',
  };
}


function makeItem(id, sourceId, x, y, stackOrder, options = {}) {
  return {
    id,
    name: id,
    sourceType: 'base',
    sourceId,
    x,
    y,
    z: options.z ?? 0,
    rotationZ: options.rotationZ ?? 0,
    stackOrder,
  };
}


function makeSnapshot(bases, items, scene = {}) {
  return {
    baseStructures: bases,
    compositeStructures: [],
    stackScene: {
      autoStackZ: scene.autoStackZ ?? true,
      baseZ: scene.baseZ ?? 0,
      stackGap: scene.stackGap ?? 0,
      items,
    },
  };
}


test('acceptance: overlapping 1/2/3-high blocks stack at 0, 1.5, 4.0', () => {
  const bases = [
    makeBase('one', 2, 2, 1),
    makeBase('two', 2, 2, 2),
    makeBase('three', 2, 2, 3),
  ];
  const items = [
    makeItem('first', 'one', 0, 0, 0),
    makeItem('second', 'two', 0, 0, 1),
    makeItem('third', 'three', 0, 0, 2),
  ];

  const result = computeStack(makeSnapshot(bases, items, { stackGap: 0.5 }));
  const zById = Object.fromEntries(result.metrics.map((metric) => [metric.item.id, metric.z]));

  assert.deepEqual(zById, { first: 0, second: 1.5, third: 4 });
  assert.equal(result.totalHeight, 7);
  assert.deepEqual(items.map((item) => [item.x, item.y]), [[0, 0], [0, 0], [0, 0]]);
});


test('stacking uses the X/Y footprint and leaves non-overlapping items on base Z', () => {
  const base = makeBase('block', 2, 2, 2);
  const items = [
    makeItem('left', 'block', 0, 0, 0),
    makeItem('right', 'block', 3, 0, 1),
    makeItem('over-left', 'block', 0, 1.5, 2),
    makeItem('x-only', 'block', 0.5, 4, 3),
  ];

  const result = computeStack(makeSnapshot([base], items, { baseZ: 1, stackGap: 0.5 }));
  const byId = Object.fromEntries(result.metrics.map((metric) => [metric.item.id, metric]));

  assert.equal(byId.left.z, 1);
  assert.equal(byId.right.z, 1);
  assert.equal(byId['over-left'].z, 3.5);
  assert.equal(byId['x-only'].z, 1);
  assert.equal(byId['over-left'].overlapCount, 1);
});


test('each item lands on the highest overlapping support', () => {
  const bases = [
    makeBase('tall', 2, 2, 3),
    makeBase('low', 2, 2, 1),
    makeBase('span', 6, 2, 1),
  ];
  const items = [
    makeItem('tall-item', 'tall', 0, 0, 0),
    makeItem('low-item', 'low', 2, 0, 1),
    makeItem('span-item', 'span', 1, 0, 2),
  ];

  const result = computeStack(makeSnapshot(bases, items, { stackGap: 0.5 }));
  const span = result.metrics.find((metric) => metric.item.id === 'span-item');

  assert.equal(span.overlapCount, 2);
  assert.equal(span.z, 3.5);
});


test('rotation contributes its projected X/Y extents', () => {
  const base = makeBase('beam', 4, 2, 1);
  const item = makeItem('rotated', 'beam', 0, 0, 0, { rotationZ: 90 });

  const result = computeStack(makeSnapshot([base], [item]));
  const [metric] = result.metrics;

  assert.ok(Math.abs(metric.width - 2) < 1e-9);
  assert.ok(Math.abs(metric.depth - 4) < 1e-9);
});


test('manual Z mode preserves numeric Z and does not auto-adjust X/Y', () => {
  const base = makeBase('block', 2, 2, 2);
  const items = [makeItem('manual', 'block', 3.25, -1.75, 0, { z: 7.5 })];

  const result = computeStack(makeSnapshot([base], items, { autoStackZ: false }));
  const [metric] = result.metrics;

  assert.equal(metric.z, 7.5);
  assert.equal(metric.item.x, 3.25);
  assert.equal(metric.item.y, -1.75);
});


test('free placement ignores auto Z and does not act as a support surface', () => {
  const bases = [makeBase('block', 2, 2, 1), makeBase('free', 2, 2, 5)];
  const free = makeItem('free-item', 'free', 0, 0, 0, { z: 12 });
  free.freePlacement = true;
  const items = [
    makeItem('base-item', 'block', 0, 0, 0),
    free,
    makeItem('top-item', 'block', 0, 0, 2),
  ];

  const result = computeStack(makeSnapshot(bases, items));
  const byId = Object.fromEntries(result.metrics.map((metric) => [metric.item.id, metric]));

  assert.equal(byId['free-item'].z, 12);
  assert.equal(byId['free-item'].freePlacement, true);
  assert.equal(byId['free-item'].supported, false);
  assert.equal(byId['top-item'].z, 1);
  assert.equal(byId['top-item'].overlapCount, 1);
});


test('stackOrder controls placement regardless of array order', () => {
  const bases = [makeBase('first', 2, 2, 1), makeBase('second', 2, 2, 2)];
  const items = [
    makeItem('second-item', 'second', 0, 0, 1),
    makeItem('first-item', 'first', 0, 0, 0),
  ];

  const result = computeStack(makeSnapshot(bases, items, { stackGap: 0.5 }));
  const byId = Object.fromEntries(result.metrics.map((metric) => [metric.item.id, metric]));

  assert.equal(byId['first-item'].z, 0);
  assert.equal(byId['second-item'].z, 1.5);
});


test('display boxes include the computed Z offset', () => {
  const bases = [makeBase('first', 2, 2, 1), makeBase('second', 1, 1, 1)];
  const items = [
    makeItem('first-item', 'first', 0, 0, 0),
    makeItem('second-item', 'second', 0, 0, 1),
  ];

  const display = getStackDisplay(makeSnapshot(bases, items, { stackGap: 0.25 }));
  const second = display.renderItems.find((entry) => entry.metric.item.id === 'second-item');

  assert.equal(second.metric.z, 1.25);
  assert.equal(second.boxes[0].z, 1.25);
});


test('Z display scale changes geometry and bounds without changing stack metrics', () => {
  const bases = [makeBase('first', 2, 2, 1), makeBase('second', 1, 1, 2)];
  const items = [
    makeItem('first-item', 'first', 0, 0, 0),
    makeItem('second-item', 'second', 0, 0, 1),
  ];
  const snapshot = makeSnapshot(bases, items, { stackGap: 0.25 });

  const real = getStackDisplay(snapshot);
  const scaled = getStackDisplay(snapshot, { zScale: 1.5 });
  const realSecond = real.renderItems.find((entry) => entry.metric.item.id === 'second-item');
  const scaledSecond = scaled.renderItems.find((entry) => entry.metric.item.id === 'second-item');
  const realMetric = real.metrics.find((entry) => entry.item.id === 'second-item');
  const scaledMetric = scaled.metrics.find((entry) => entry.item.id === 'second-item');

  assert.equal(scaled.zScale, 1.5);
  assert.equal(scaledMetric.z, realMetric.z);
  assert.equal(scaledMetric.height, realMetric.height);
  assert.ok(Math.abs(scaledSecond.boxes[0].z - realSecond.boxes[0].z * 1.5) < 1e-9);
  assert.ok(Math.abs(scaledSecond.boxes[0].height - realSecond.boxes[0].height * 1.5) < 1e-9);
  assert.ok(Math.abs(scaled.bounds.height - real.bounds.height * 1.5) < 1e-9);
  assert.equal(scaled.bounds.width, real.bounds.width);
  assert.equal(scaled.bounds.depth, real.bounds.depth);
});


test('mirrorX and mirrorY reflect the composite around its footprint center', () => {
  const base = makeBase('unit', 1, 1, 1);
  const composite = {
    id: 'pair',
    name: 'pair',
    instances: [
      {
        id: 'left',
        name: 'left',
        baseStructureId: 'unit',
        x: -1,
        y: 0,
        z: 0,
        rotationZ: 0,
        sortOrder: 0,
      },
      {
        id: 'right',
        name: 'right',
        baseStructureId: 'unit',
        x: 1,
        y: 0,
        z: 0,
        rotationZ: 0,
        sortOrder: 1,
      },
    ],
  };
  const item = {
    id: 'mirrored',
    name: 'mirrored',
    sourceType: 'composite',
    sourceId: 'pair',
    x: 0,
    y: 0,
    z: 0,
    rotationZ: 90,
    mirrorX: true,
    mirrorY: false,
    visible: true,
    stackOrder: 0,
  };
  const snapshot = {
    baseStructures: [base],
    compositeStructures: [composite],
    stackScene: {
      autoStackZ: true,
      baseZ: 0,
      stackGap: 0,
      items: [item],
    },
  };

  const display = getStackDisplay(snapshot);
  const boxes = Object.fromEntries(display.renderItems[0].boxes.map((box) => [box.name, box]));

  assert.ok(Math.abs(boxes.left.x - 0) < 1e-9);
  assert.ok(Math.abs(boxes.left.y - 1) < 1e-9);
  assert.ok(Math.abs(boxes.right.x - 0) < 1e-9);
  assert.ok(Math.abs(boxes.right.y + 1) < 1e-9);
});


test('wirebond endpoints define a smooth arc and asymmetric local bounds', () => {
  const base = {
    id: 'wire',
    name: 'wire',
    length: 3,
    width: 0.1,
    height: 0.8,
    color: '#D8A23B',
    shapeType: 'wirebond',
    wireStart: { x: -2, y: -1, z: 0.2 },
    wireEnd: { x: 1.5, y: 1.25, z: 2.5 },
  };
  const layout = getWireBondLayout(base);

  assert.deepEqual(layout.rawStart, base.wireStart);
  assert.deepEqual(layout.rawEnd, base.wireEnd);
  assert.ok(Math.abs(layout.localBounds.minX - -2.05) < 1e-9);
  assert.ok(Math.abs(layout.localBounds.maxX - 1.55) < 1e-9);
  assert.ok(Math.abs(layout.localBounds.minY - -1.05) < 1e-9);
  assert.ok(Math.abs(layout.localBounds.maxY - 1.3) < 1e-9);
  assert.equal(layout.localBounds.minZ, 0.2);
  assert.ok(layout.height > 2);

  const box = baseToBox(base, {
    id: 'wire-instance',
    name: 'wire instance',
    x: 0,
    y: 0,
    z: 0,
    rotationZ: 0,
  });
  assert.equal(box.shapeType, 'wirebond');
  assert.equal(box.height, layout.height);
  assert.deepEqual(box.wireStart, base.wireStart);

  const mirrored = getWireBondLayout(base, { mirrorX: true });
  assert.ok(Math.abs(mirrored.points[0].x - 2) < 1e-9);
  assert.ok(Math.abs(mirrored.localBounds.minX - -1.55) < 1e-9);
  assert.ok(Math.abs(mirrored.localBounds.maxX - 2.05) < 1e-9);
});


test('legacy wirebond without endpoints keeps its original Z envelope', () => {
  const base = {
    id: 'legacy-wire',
    name: 'legacy wire',
    length: 3.2,
    width: 0.08,
    height: 0.9,
    color: '#D8A23B',
    shapeType: 'wirebond',
  };
  const layout = getWireBondLayout(base);
  const box = baseToBox(base, {
    id: 'legacy-wire-instance',
    name: 'legacy wire instance',
    x: 0,
    y: 0,
    z: 0,
    rotationZ: 0,
  });
  const bounds = getBoxesBounds([box]);

  assert.ok(Math.abs(layout.rise - 0.82) < 1e-9);
  assert.ok(Math.abs(layout.height - 0.9) < 1e-9);
  assert.ok(Math.abs(bounds.height - 0.9) < 1e-9);
  assert.ok(Math.abs(bounds.minZ - 0) < 1e-9);
  assert.ok(Math.abs(bounds.maxZ - 0.9) < 1e-9);
});


test('wirebond Z bounds include explicit endpoint heights', () => {
  const base = {
    id: 'raised-wire',
    name: 'raised wire',
    length: 3,
    width: 0.1,
    height: 0.8,
    color: '#D8A23B',
    shapeType: 'wirebond',
    wireStart: { x: -1.5, y: 0, z: 0.2 },
    wireEnd: { x: 1.5, y: 0, z: 0.6 },
  };
  const layout = getWireBondLayout(base);
  const box = baseToBox(base, {
    id: 'raised-wire-instance',
    name: 'raised wire instance',
    x: 0,
    y: 0,
    z: 0,
    rotationZ: 0,
  });
  const bounds = getBoxesBounds([box]);

  assert.ok(Math.abs(bounds.minZ - layout.localBounds.minZ) < 1e-9);
  assert.ok(Math.abs(bounds.maxZ - layout.localBounds.maxZ) < 1e-9);
  assert.ok(Math.abs(bounds.height - layout.height) < 1e-9);
});


test('wirebond arches above the higher endpoint when pad heights differ', () => {
  const base = {
    id: 'high-low-wire',
    name: 'high low wire',
    length: 4,
    width: 0.08,
    height: 0.5,
    color: '#D8A23B',
    shapeType: 'wirebond',
    wireStart: { x: 0, y: 2, z: 3 },
    wireEnd: { x: 0, y: -2, z: 0 },
  };
  const layout = getWireBondLayout(base);
  const highestPoint = Math.max(...layout.points.map((point) => point.z));

  assert.ok(Math.abs(layout.points[0].z - (3 + layout.radius)) < 1e-9);
  assert.ok(Math.abs(layout.points.at(-1).z - layout.radius) < 1e-9);
  assert.ok(highestPoint > 3.5, highestPoint);
  assert.ok(layout.localBounds.maxZ > 3.6, layout.localBounds.maxZ);
  assert.ok(layout.height > 3.6, layout.height);
});


test('selected stack items become a normalized composite', () => {
  const base = makeBase('unit', 1, 1, 1);
  const items = [
    makeItem('left', 'unit', -1, 0, 0),
    makeItem('right', 'unit', 1, 0, 1),
  ];
  const built = buildCompositeInstancesFromStack(
    makeSnapshot([base], items, { autoStackZ: false }),
    ['left', 'right'],
  );

  assert.equal(built.itemCount, 2);
  const byX = Object.fromEntries(
    built.instances.map((item) => [item.x, [item.name, item.y, item.z]]),
  );
  assert.deepEqual(byX[-1], ['unit', 0, 0]);
  assert.deepEqual(byX[1], ['unit 2', 0, 0]);
});


test('composite creates from stack preserve rotated and mirrored world geometry', () => {
  const base = makeBase('unit', 1, 1, 1);
  const sourceComposite = {
    id: 'pair',
    name: 'pair',
    instances: [
      {
        id: 'left',
        name: 'left',
        baseStructureId: 'unit',
        x: -1,
        y: 0,
        z: 0,
        rotationZ: 0,
        sortOrder: 0,
      },
      {
        id: 'right',
        name: 'right',
        baseStructureId: 'unit',
        x: 1,
        y: 0,
        z: 0,
        rotationZ: 0,
        sortOrder: 1,
      },
    ],
  };
  const stackItem = {
    id: 'placed',
    name: 'placed',
    sourceType: 'composite',
    sourceId: 'pair',
    x: 10,
    y: 5,
    z: 2,
    rotationZ: 90,
    mirrorX: true,
    mirrorY: false,
    visible: true,
    stackOrder: 0,
  };
  const snapshot = {
    baseStructures: [base],
    compositeStructures: [sourceComposite],
    stackScene: {
      autoStackZ: false,
      baseZ: 0,
      stackGap: 0,
      items: [stackItem],
    },
  };

  const sourceDisplay = getStackDisplay(snapshot);
  const sourceBoxes = sourceDisplay.renderItems[0].boxes;
  const sourceBounds = getBoxesBounds(sourceBoxes);
  const built = buildCompositeInstancesFromStack(snapshot, ['placed']);
  const restored = getCompositeDesign(
    { id: 'restored', name: 'restored', instances: built.instances },
    new Map([[base.id, base]]),
  );

  assert.equal(restored.boxes.length, sourceBoxes.length);
  restored.boxes.forEach((box, index) => {
    const source = sourceBoxes[index];
    assert.ok(Math.abs(box.x - (source.x - sourceBounds.centerX)) < 1e-9);
    assert.ok(Math.abs(box.y - (source.y - sourceBounds.centerY)) < 1e-9);
    assert.ok(Math.abs(box.z - (source.z - sourceBounds.minZ)) < 1e-9);
  });
});


test('force field bends every layer and fades toward the radius', () => {
  const bounds = {
    minX: -2,
    maxX: 2,
    minY: -2,
    maxY: 2,
    minZ: 0,
    maxZ: 4,
    width: 4,
    depth: 4,
    height: 4,
  };
  const field = createForceField([
    {
      id: 'force-1',
      name: '向上力',
      x: 0,
      y: 0,
      direction: 'up',
      strength: 1,
      radius: 2,
    },
  ], bounds);

  const centerTop = field.sample(0, 0, 4);
  const centerBottom = field.sample(0, 0, 0);
  const nearEdge = field.sample(1.8, 0, 4);
  const outside = field.sample(2.1, 0, 4);

  assert.ok(centerTop.displacement > 0);
  assert.ok(Math.abs(centerTop.displacement - centerBottom.displacement) < 1e-9);
  assert.ok(centerTop.displacement > nearEdge.displacement);
  assert.equal(outside.displacement, 0);
  assert.ok(centerTop.intensity > nearEdge.intensity);
});


test('downward force reverses displacement and normalization keeps values safe', () => {
  const field = createForceField([
    {
      id: 'force-1',
      name: '向下力',
      x: 0,
      y: 0,
      direction: 'down',
      strength: 1,
      radius: 3,
    },
  ], {
    minX: -2,
    maxX: 2,
    minY: -2,
    maxY: 2,
    minZ: 0,
    maxZ: 4,
    width: 4,
    depth: 4,
    height: 4,
  });
  assert.ok(field.sample(0, 0, 4).displacement < 0);

  const [point] = normalizeForcePoints([
    {
      id: 'raw',
      name: '  ',
      x: '1.5',
      y: '-2',
      direction: 'sideways',
      strength: 99,
      radius: 0,
      visible: false,
    },
  ]);
  assert.equal(point.name, '力场 01');
  assert.equal(point.x, 1.5);
  assert.equal(point.y, -2);
  assert.equal(point.direction, 'up');
  assert.equal(point.strength, 3);
  assert.equal(point.radius, 0.001);
  assert.equal(point.visible, false);
});
