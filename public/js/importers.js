import { BASE_SHAPE_TYPES, newId, PALETTE } from './geometry.js';
import { normalizeColor } from './colors.js';


function parseNumber(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${label}必须是大于 0 的数字`);
  }
  return number;
}


function normalizeShapeType(value) {
  const shape = String(value || '').trim().toLowerCase();
  const aliases = {
    box: 'box',
    cube: 'box',
    cuboid: 'box',
    rectangular: 'box',
    '矩形': 'box',
    '矩形体': 'box',
    cylinder: 'cylinder',
    '圆柱': 'cylinder',
    '圆柱体': 'cylinder',
    sphere: 'sphere',
    ball: 'sphere',
    ellipsoid: 'sphere',
    '球': 'sphere',
    '球体': 'sphere',
    '椭球': 'sphere',
    wirebond: 'wirebond',
    bondwire: 'wirebond',
    'bond-wire': 'wirebond',
    wire: 'wirebond',
    '键合线': 'wirebond',
    '焊线': 'wirebond',
    '引线': 'wirebond',
  };
  return aliases[shape] || (BASE_SHAPE_TYPES.includes(shape) ? shape : 'box');
}


function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else if (character !== '\r') {
      value += character;
    }
  }
  row.push(value);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);

  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((cells) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = (cells[index] || '').trim();
    });
    return record;
  });
}


function pick(record, keys) {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null && record[key] !== '') return record[key];
  }
  return undefined;
}


function numberInRange(value, label, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(`${label}必须在 ${min} 到 ${max} 之间`);
  }
  return number;
}


function parseWirePoint(record, prefix, label) {
  const nested = pick(record, prefix === 'start'
    ? ['wireStart', 'wire_start', 'start', '起点']
    : ['wireEnd', 'wire_end', 'end', '终点']);
  const source = nested && typeof nested === 'object' ? nested : record;
  const flatKeys = prefix === 'start'
    ? {
        x: ['wireStartX', 'wire_start_x', 'startX', '起点X'],
        y: ['wireStartY', 'wire_start_y', 'startY', '起点Y'],
        z: ['wireStartZ', 'wire_start_z', 'startZ', '起点Z'],
      }
    : {
        x: ['wireEndX', 'wire_end_x', 'endX', '终点X'],
        y: ['wireEndY', 'wire_end_y', 'endY', '终点Y'],
        z: ['wireEndZ', 'wire_end_z', 'endZ', '终点Z'],
      };
  const raw = {
    x: pick(source, ['x', 'X', ...flatKeys.x]),
    y: pick(source, ['y', 'Y', ...flatKeys.y]),
    z: pick(source, ['z', 'Z', ...flatKeys.z]),
  };
  const provided = Object.values(raw).filter((value) => value !== undefined).length;
  if (provided === 0) return null;
  if (provided !== 3) throw new Error(`键合线${label}必须同时提供 X / Y / Z`);
  return {
    x: numberInRange(raw.x, `键合线${label} X`, -1000, 1000),
    y: numberInRange(raw.y, `键合线${label} Y`, -1000, 1000),
    z: numberInRange(raw.z, `键合线${label} Z`, 0, 1000),
  };
}


function baseFromRecord(record, index, existingNames) {
  const fallbackName = `导入构件 ${String(index + 1).padStart(2, '0')}`;
  let name = String(pick(record, ['name', '名称', 'Name']) || fallbackName).trim();
  if (!name) name = fallbackName;
  if (existingNames.has(name)) {
    let suffix = 2;
    while (existingNames.has(`${name} ${suffix}`)) suffix += 1;
    name = `${name} ${suffix}`;
  }
  existingNames.add(name);

  const wireStart = parseWirePoint(record, 'start', `“${name}”起点`);
  const wireEnd = parseWirePoint(record, 'end', `“${name}”终点`);
  if ((wireStart === null) !== (wireEnd === null)) {
    throw new Error(`键合线“${name}”的起点和终点必须同时提供`);
  }

  return {
    id: newId('base'),
    name,
    length: parseNumber(pick(record, ['length', '长', '长(X)', 'X']), `构件“${name}”的长度`),
    width: parseNumber(pick(record, ['width', '宽', '宽(Y)', 'Y']), `构件“${name}”的宽度`),
    height: parseNumber(pick(record, ['height', '高', '高(Z)', 'Z']), `构件“${name}”的高度`),
    color: normalizeColor(pick(record, ['color', '颜色', 'Color']), PALETTE[index % PALETTE.length]),
    shapeType: normalizeShapeType(
      pick(record, ['shapeType', 'shape_type', 'shape', 'type', '形状', '类型']),
    ),
    notes: String(pick(record, ['notes', '备注', 'description']) || ''),
    ...(wireStart && wireEnd ? { wireStart, wireEnd } : {}),
    sortOrder: 0,
  };
}


export function parseBaseFile(text, filename, snapshot) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('文件内容为空');
  const existingNames = new Set((snapshot.baseStructures || []).map((item) => item.name));
  let records;

  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const raw = JSON.parse(trimmed);
    records = Array.isArray(raw) ? raw : raw.baseStructures || (raw.name ? [raw] : []);
  } else {
    records = parseCsv(trimmed);
  }

  if (!Array.isArray(records) || !records.length) {
    throw new Error('没有找到可导入的基础结构');
  }
  return records.map((record, index) => baseFromRecord(record, index, existingNames));
}


function resolveBaseId(instance, snapshot) {
  const directId = instance.baseStructureId || instance.baseId;
  if (directId && snapshot.baseStructures.some((base) => base.id === directId)) return directId;
  const directName = instance.baseStructureName || instance.baseName || instance.base;
  if (directName) {
    const found = snapshot.baseStructures.find((base) => base.name === directName);
    if (found) return found.id;
  }
  return null;
}


function compositeFromRecord(record, snapshot, index) {
  const name = String(record.name || `导入组合 ${String(index + 1).padStart(2, '0')}`).trim();
  const rawInstances = record.instances || record.components || [];
  if (!Array.isArray(rawInstances) || !rawInstances.length) {
    throw new Error(`组合“${name}”没有实例`);
  }

  const instances = [];
  for (const [instanceIndex, raw] of rawInstances.entries()) {
    const baseStructureId = resolveBaseId(raw, snapshot);
    if (!baseStructureId) {
      throw new Error(`组合“${name}”中的实例“${raw.name || instanceIndex + 1}”找不到基础结构`);
    }
    instances.push({
      id: newId('inst'),
      name: String(raw.name || `实例 ${instanceIndex + 1}`),
      baseStructureId,
      x: Number(raw.x) || 0,
      y: Number(raw.y) || 0,
      z: Number(raw.z) || 0,
      rotationZ: Number(raw.rotationZ ?? raw.rotation ?? 0) || 0,
      sortOrder: instanceIndex,
    });
  }

  return {
    id: newId('comp'),
    name,
    description: String(record.description || ''),
    instances,
    sortOrder: 0,
  };
}


export function parseCompositeFile(text, snapshot) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('文件内容为空');
  const raw = JSON.parse(trimmed);
  const records = Array.isArray(raw)
    ? raw
    : raw.compositeStructures || (raw.name && (raw.instances || raw.components) ? [raw] : []);
  if (!records.length) throw new Error('没有找到可导入的组合结构');
  return records.map((record, index) => compositeFromRecord(record, snapshot, index));
}


export function parseCompositeBundle(text, snapshot) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('\u6587\u4ef6\u5185\u5bb9\u4e3a\u7a7a');
  const raw = JSON.parse(trimmed);
  const records = Array.isArray(raw)
    ? raw
    : raw.compositeStructures || (raw.name && (raw.instances || raw.components) ? [raw] : []);
  if (!records.length) throw new Error('\u6ca1\u6709\u627e\u5230\u53ef\u5bfc\u5165\u7684\u7ec4\u5408\u7ed3\u6784');

  const existingNames = new Set((snapshot.baseStructures || []).map((item) => item.name));
  const referencedNames = new Set(
    records.flatMap((record) => (record.instances || record.components || []).map(
      (instance) => instance.baseStructureName || instance.baseName || instance.base,
    )).filter(Boolean),
  );
  const rawBases = Array.isArray(raw.baseStructures) ? raw.baseStructures : [];
  const importedBases = rawBases
    .filter((record) => {
      const name = String(record.name || '').trim();
      if (!name || existingNames.has(name)) return false;
      return !referencedNames.size || referencedNames.has(name);
    })
    .map((record, index) => baseFromRecord(record, index, existingNames));
  const baseSnapshot = {
    ...snapshot,
    baseStructures: [...(snapshot.baseStructures || []), ...importedBases],
  };
  return {
    bases: importedBases,
    composites: records.map((record, index) => compositeFromRecord(record, baseSnapshot, index)),
  };
}


export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsText(file, 'utf-8');
  });
}
