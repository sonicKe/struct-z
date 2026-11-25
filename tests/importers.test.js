import assert from 'node:assert/strict';
import test from 'node:test';

import { parseBaseFile, parseCompositeBundle, parseCompositeFile } from '../public/js/importers.js';


test('base CSV import handles BOM, Chinese headers, quoted commas and 3-digit colors', () => {
  const csv = '\uFEFF名称,长,宽,高,颜色,备注,形状\r\n"导入,柱",1.2,0.8,2.4,#abc,主柱,圆柱体\r\n';
  const [base] = parseBaseFile(csv, 'bases.csv', { baseStructures: [] });

  assert.equal(base.name, '导入,柱');
  assert.equal(base.length, 1.2);
  assert.equal(base.width, 0.8);
  assert.equal(base.height, 2.4);
  assert.equal(base.color, '#AABBCC');
  assert.equal(base.notes, '主柱');
  assert.equal(base.shapeType, 'cylinder');
});


test('base JSON import supports a project snapshot and de-duplicates names', () => {
  const payload = JSON.stringify({
    baseStructures: [
      { name: '立柱', length: 1, width: 1, height: 3, color: '#E15632', shapeType: 'sphere' },
      { name: '立柱', length: 2, width: 1, height: 3, color: '#2E5B4C' },
    ],
  });
  const bases = parseBaseFile(payload, 'bases.json', {
    baseStructures: [{ name: '立柱' }],
  });

  assert.deepEqual(bases.map((item) => item.name), ['立柱 2', '立柱 3']);
  assert.ok(bases.every((item) => item.id.startsWith('base-')));
  assert.deepEqual(bases.map((item) => item.shapeType), ['sphere', 'box']);
});


test('base CSV import accepts HTML color names', () => {
  const csv = 'name,length,width,height,color\nOrangeBox,1,1,2,orange\nBlueBox,1,1,2,lightblue\n';
  const bases = parseBaseFile(csv, 'named-colors.csv', { baseStructures: [] });

  assert.deepEqual(bases.map((base) => base.color), ['#FFA500', '#ADD8E6']);
});


test('base import maps wirebond aliases to the wirebond shape', () => {
  const csv = 'name,length,width,height,color,shapeType\nBond A,3.2,0.08,0.9,orange,键合线\nBond B,2.4,0.05,0.7,#D8A23B,bondwire\n';
  const bases = parseBaseFile(csv, 'wirebonds.csv', { baseStructures: [] });

  assert.deepEqual(bases.map((base) => base.shapeType), ['wirebond', 'wirebond']);
});


test('base import reads flat and nested wirebond endpoints', () => {
  const csv = 'name,length,width,height,color,shapeType,wireStartX,wireStartY,wireStartZ,wireEndX,wireEndY,wireEndZ\nBond A,3.2,0.08,0.9,orange,wirebond,-1.2,-0.4,0.1,1.4,0.6,0.25\n';
  const [base] = parseBaseFile(csv, 'wirebonds.csv', { baseStructures: [] });
  assert.deepEqual(base.wireStart, { x: -1.2, y: -0.4, z: 0.1 });
  assert.deepEqual(base.wireEnd, { x: 1.4, y: 0.6, z: 0.25 });

  const json = JSON.stringify({
    baseStructures: [{
      name: 'Bond JSON',
      length: 2,
      width: 0.06,
      height: 0.5,
      color: '#D8A23B',
      shapeType: 'wirebond',
      wireStart: { x: -0.7, y: -0.2, z: 0 },
      wireEnd: { x: 0.8, y: 0.3, z: 0.4 },
    }],
  });
  const [fromJson] = parseBaseFile(json, 'wirebonds.json', { baseStructures: [] });
  assert.deepEqual(fromJson.wireStart, { x: -0.7, y: -0.2, z: 0 });
  assert.deepEqual(fromJson.wireEnd, { x: 0.8, y: 0.3, z: 0.4 });
});


test('composite JSON resolves base names and numeric instance coordinates', () => {
  const snapshot = {
    baseStructures: [
      { id: 'base-column', name: '立柱' },
      { id: 'base-beam', name: '横梁' },
    ],
  };
  const payload = JSON.stringify([
    {
      name: '门架导入',
      description: '测试',
      instances: [
        { name: '左柱', baseStructureName: '立柱', x: '-1.5', y: '0', z: '0', rotation: '90' },
        { name: '横梁', baseStructureId: 'base-beam', x: 0, y: 0, z: 3 },
      ],
    },
  ]);
  const [composite] = parseCompositeFile(payload, snapshot);

  assert.equal(composite.name, '门架导入');
  assert.equal(composite.instances[0].baseStructureId, 'base-column');
  assert.equal(composite.instances[0].x, -1.5);
  assert.equal(composite.instances[0].rotationZ, 90);
  assert.equal(composite.instances[1].baseStructureId, 'base-beam');
  assert.equal(new Set(composite.instances.map((item) => item.id)).size, 2);
});


test('composite JSON rejects unknown base references', () => {
  const payload = JSON.stringify([
    { name: '坏组合', instances: [{ name: '缺失构件', baseStructureName: '不存在' }] },
  ]);

  assert.throws(
    () => parseCompositeFile(payload, { baseStructures: [] }),
    /找不到基础结构/,
  );
});


test('composite bundle imports dependency bases and resolves instances by name', () => {
  const payload = JSON.stringify({
    format: 'structz-composite-bundle',
    version: 1,
    baseStructures: [
      { name: 'Bundle beam', length: 3, width: 1, height: 1, color: 'orange', shapeType: 'box' },
    ],
    compositeStructures: [
      {
        name: 'Bundle portal',
        instances: [
          { name: 'Beam A', baseStructureName: 'Bundle beam', x: 0, y: 0, z: 0, rotationZ: 90 },
        ],
      },
    ],
  });

  const bundle = parseCompositeBundle(payload, { baseStructures: [] });

  assert.equal(bundle.bases.length, 1);
  assert.equal(bundle.composites.length, 1);
  assert.equal(bundle.composites[0].instances[0].baseStructureId, bundle.bases[0].id);
  assert.equal(bundle.composites[0].instances[0].rotationZ, 90);
});
