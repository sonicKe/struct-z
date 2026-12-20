import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, createForceField, getWireBondLayout, snapValue } from './geometry.js';


const ACCENT = 0xe15632;
const AXIS_COLORS = {
  x: 0xcf5b3c,
  y: 0x4f7a61,
  z: 0x536f95,
};
const DIMENSION_COLOR = 0x2b2c26;
const DIMENSION_SELECTED_COLOR = 0xe15632;
const FORCE_UP_COLOR = 0xff4f1f;
const FORCE_DOWN_COLOR = 0x0875e1;
const DRAG_START_DISTANCE = 4;
const SHAPE_TYPES = new Set(['box', 'sphere', 'cylinder', 'wirebond']);
const ORTHOGRAPHIC_VIEWS = new Set(['top', 'bottom', 'front', 'back', 'left', 'right']);
const MERGE_BOX_THRESHOLD = 300;
const MERGED_ANCHOR_EPSILON = 1e-3;
const TEMP_CORNER = new THREE.Vector3();


function makeLabel(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 96, 96);
  context.font = '700 54px Bahnschrift, Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(text, 48, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(0.32);
  sprite.renderOrder = 20;
  return sprite;
}


function normalizedShapeType(value) {
  return SHAPE_TYPES.has(value) ? value : 'box';
}


function createBaseGeometry(box, options = {}) {
  const shapeType = normalizedShapeType(box.shapeType);
  const length = Math.max(0.001, Number(box.length) || 0.001);
  const width = Math.max(0.001, Number(box.width) || 0.001);
  const height = Math.max(0.001, Number(box.height) || 0.001);
  const deform = Boolean(options.deform);

  if (shapeType === 'sphere') {
    const geometry = new THREE.SphereGeometry(1, 48, 32);
    geometry.scale(length / 2, width / 2, height / 2);
    return { geometry, shapeType };
  }

  if (shapeType === 'cylinder') {
    const geometry = new THREE.CylinderGeometry(1, 1, 1, 48, deform ? 16 : 1, false);
    geometry.rotateX(Math.PI / 2);
    geometry.scale(length / 2, width / 2, height);
    return { geometry, shapeType };
  }

  if (shapeType === 'wirebond') {
    const layout = getWireBondLayout(box, {
      diameter: box.wireDiameter,
      rise: box.wireRise,
      mirrorX: box.mirrorX,
      mirrorY: box.mirrorY,
    });
    const curve = new THREE.CatmullRomCurve3(
      layout.points.map((point) => new THREE.Vector3(point.x, point.y, point.z)),
      false,
      'centripetal',
    );
    const geometry = new THREE.TubeGeometry(curve, 96, layout.radius, 14, false);
    return { geometry, shapeType };
  }

  const radius = Math.min(0.045, length * 0.07, width * 0.07, height * 0.08);
  let geometry;
  if (deform) {
    geometry = new THREE.BoxGeometry(length, width, height, 20, 20, 12);
  } else if (radius > 0.006) {
    geometry = new RoundedBoxGeometry(length, width, height, 2, radius);
  } else {
    geometry = new THREE.BoxGeometry(length, width, height);
  }
  return { geometry, shapeType };
}


function createBaseEdgeGeometry(shapeType, geometry, box) {
  if (shapeType === 'sphere' || shapeType === 'wirebond') return null;
  if (shapeType === 'cylinder') return new THREE.EdgesGeometry(geometry, 30);

  const edgeSource = new THREE.BoxGeometry(
    Math.max(0.001, box.length * 1.001),
    Math.max(0.001, box.width * 1.001),
    Math.max(0.001, box.height * 1.001),
  );
  const edgeGeometry = new THREE.EdgesGeometry(edgeSource, 24);
  edgeSource.dispose();
  return edgeGeometry;
}


function finiteKey(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}


function wirePointKey(point) {
  if (!point) return '';
  return `${finiteKey(point.x)},${finiteKey(point.y)},${finiteKey(point.z)}`;
}


function boxLayoutSignature(box) {
  const shapeType = normalizedShapeType(box.shapeType);
  const wireKey = shapeType === 'wirebond'
    ? [
        finiteKey(box.wireDiameter),
        finiteKey(box.wireRise),
        wirePointKey(box.wireStart),
        wirePointKey(box.wireEnd),
      ].join(',')
    : '';
  return [
    box.itemId || box.id || '',
    box.dimensionId || '',
    shapeType,
    finiteKey(box.length),
    finiteKey(box.width),
    finiteKey(box.height),
    box.color || '',
    finiteKey(box.rotationZ),
    box.mirrorX ? 1 : 0,
    box.mirrorY ? 1 : 0,
    wireKey,
  ].join('|');
}


function boxMeshPosition(box, shapeType) {
  const z = Number(box.z) || 0;
  return {
    x: Number(box.x) || 0,
    y: Number(box.y) || 0,
    z: shapeType === 'wirebond' ? z : z + (Number(box.height) || 0) / 2,
  };
}


function expandBoxFromBounds(target, localBox, x, y, z, rotationRadians = 0) {
  if (!localBox) return;
  const cos = Math.cos(rotationRadians);
  const sin = Math.sin(rotationRadians);
  for (let ix = 0; ix < 2; ix += 1) {
    const cx = ix === 0 ? localBox.min.x : localBox.max.x;
    for (let iy = 0; iy < 2; iy += 1) {
      const cy = iy === 0 ? localBox.min.y : localBox.max.y;
      const px = x + cx * cos - cy * sin;
      const py = y + cx * sin + cy * cos;
      TEMP_CORNER.set(px, py, z + localBox.min.z);
      target.expandByPoint(TEMP_CORNER);
      TEMP_CORNER.set(px, py, z + localBox.max.z);
      target.expandByPoint(TEMP_CORNER);
    }
  }
}


function copyAttributeArray(target, targetOffset, attribute, itemSize) {
  const array = attribute.array;
  if (!attribute.isInterleavedBufferAttribute && attribute.itemSize === itemSize) {
    target.set(array, targetOffset);
    return;
  }
  for (let index = 0; index < attribute.count; index += 1) {
    const base = targetOffset + index * itemSize;
    for (let component = 0; component < itemSize; component += 1) {
      target[base + component] = attribute.getComponent(index, component);
    }
  }
}


function mergeGeometryParts(parts) {
  if (!parts.length) return null;
  let vertexCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    const position = part.geometry.getAttribute('position');
    if (!position) continue;
    vertexCount += position.count;
    const index = part.geometry.getIndex();
    indexCount += index ? index.count : position.count;
  }
  if (!vertexCount || !indexCount) return null;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices = vertexCount > 65535
    ? new Uint32Array(indexCount)
    : new Uint16Array(indexCount);
  let vertexOffset = 0;
  let indexOffset = 0;

  for (const part of parts) {
    const geometry = part.geometry;
    const position = geometry.getAttribute('position');
    if (!position) continue;
    let normal = geometry.getAttribute('normal');
    if (!normal) {
      geometry.computeVertexNormals();
      normal = geometry.getAttribute('normal');
    }
    copyAttributeArray(positions, vertexOffset * 3, position, 3);
    if (normal) {
      copyAttributeArray(normals, vertexOffset * 3, normal, 3);
    } else {
      for (let index = 0; index < position.count; index += 1) {
        const offset = (vertexOffset + index) * 3;
        normals[offset + 2] = 1;
      }
    }
    const color = part.color;
    for (let index = 0; index < position.count; index += 1) {
      const offset = (vertexOffset + index) * 3;
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;
    }
    const sourceIndex = geometry.getIndex();
    if (sourceIndex) {
      for (let index = 0; index < sourceIndex.count; index += 1) {
        indices[indexOffset + index] = vertexOffset + sourceIndex.getX(index);
      }
      indexOffset += sourceIndex.count;
    } else {
      for (let index = 0; index < position.count; index += 1) {
        indices[indexOffset + index] = vertexOffset + index;
      }
      indexOffset += position.count;
    }
    vertexOffset += position.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}


function mergeLineGeometries(geometries) {
  if (!geometries.length) return null;
  let vertexCount = 0;
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position');
    if (position) vertexCount += position.count;
  }
  if (!vertexCount) return null;
  const positions = new Float32Array(vertexCount * 3);
  let offset = 0;
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position');
    if (!position) continue;
    copyAttributeArray(positions, offset * 3, position, 3);
    offset += position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}


function createAxes(length = 1.4) {
  const group = new THREE.Group();
  group.name = 'axes';
  const definitions = [
    { key: 'x', direction: new THREE.Vector3(1, 0, 0), color: AXIS_COLORS.x },
    { key: 'y', direction: new THREE.Vector3(0, 1, 0), color: AXIS_COLORS.y },
    { key: 'z', direction: new THREE.Vector3(0, 0, 1), color: AXIS_COLORS.z },
  ];
  for (const definition of definitions) {
    const arrow = new THREE.ArrowHelper(
      definition.direction,
      new THREE.Vector3(0, 0, 0.025),
      length,
      definition.color,
      0.24,
      0.12,
    );
    arrow.line.material.depthTest = false;
    arrow.cone.material.depthTest = false;
    arrow.renderOrder = 12;
    group.add(arrow);
    const label = makeLabel(definition.key.toUpperCase(), `#${definition.color.toString(16)}`);
    label.position.copy(definition.direction).multiplyScalar(length + 0.23);
    group.add(label);
  }
  return group;
}


function normalizeDimensionFontScale(value) {
  const scale = Number(value);
  return Number.isFinite(scale) ? clamp(scale, 0.5, 3) : 1;
}


function makeDimensionLabel(text, color, fontScale = 1) {
  const canvas = document.createElement('canvas');
  const resolutionScale = clamp(normalizeDimensionFontScale(fontScale), 1, 2);
  canvas.width = Math.round(320 * resolutionScale);
  canvas.height = Math.round(104 * resolutionScale);
  const context = canvas.getContext('2d');
  context.scale(resolutionScale, resolutionScale);
  const label = String(text);

  context.clearRect(0, 0, 320, 104);
  context.fillStyle = 'rgba(248, 244, 235, 0.94)';
  context.strokeStyle = color;
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(4, 12, 312, 80, 26);
  context.fill();
  context.stroke();
  context.font = '700 60px Bahnschrift, Microsoft YaHei, Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(label, 160, 53);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 24;
  return sprite;
}


function createDimensionAnnotation({ start, end, label, color, labelOffset = 0, fontScale = 1 }) {
  const group = new THREE.Group();
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  if (length < 0.001) return null;
  direction.normalize();

  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([start, end]),
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      depthWrite: false,
    }),
  );
  line.renderOrder = 23;
  group.add(line);

  const arrowLength = clamp(length * 0.055, 0.12, 0.62);
  const arrowRadius = arrowLength * 0.31;
  const arrowGeometry = new THREE.ConeGeometry(arrowRadius, arrowLength, 10);
  const arrowMaterial = new THREE.MeshBasicMaterial({
    color,
    depthTest: false,
    depthWrite: false,
  });
  const up = new THREE.Vector3(0, 1, 0);
  const arrows = [
    { point: start, outward: direction.clone().negate() },
    { point: end, outward: direction.clone() },
  ];
  for (const arrow of arrows) {
    const cone = new THREE.Mesh(arrowGeometry.clone(), arrowMaterial.clone());
    cone.quaternion.setFromUnitVectors(up, arrow.outward);
    cone.position.copy(arrow.point).addScaledVector(arrow.outward, -arrowLength / 2);
    cone.renderOrder = 23;
    group.add(cone);
  }
  arrowGeometry.dispose();
  arrowMaterial.dispose();

  const midpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const perpendicular = new THREE.Vector3(-direction.y, direction.x, 0).normalize();
  midpoint.addScaledVector(perpendicular, labelOffset);
  const normalizedFontScale = normalizeDimensionFontScale(fontScale);
  const sprite = makeDimensionLabel(
    label,
    `#${color.toString(16).padStart(6, '0')}`,
    normalizedFontScale,
  );
  const labelWidth = clamp(length * 0.42, 1.7, 4.8) * normalizedFontScale;
  sprite.scale.set(labelWidth, labelWidth / 3.08, 1);
  sprite.position.copy(midpoint);
  group.add(sprite);
  return group;
}


function applyForceDeformation(
  geometry,
  position,
  rotationZ,
  forceField,
  baseColor,
  grayscale = false,
) {
  const positions = geometry.getAttribute('position');
  if (!positions) return false;
  const colors = new Float32Array(positions.count * 3);
  const base = new THREE.Color(baseColor || '#B9B3A5');
  if (grayscale) {
    const luminance = clamp(
      base.r * 0.2126 + base.g * 0.7152 + base.b * 0.0722,
      0.16,
      0.82,
    );
    base.setRGB(luminance, luminance, luminance);
  }
  const upColor = new THREE.Color(FORCE_UP_COLOR);
  const downColor = new THREE.Color(FORCE_DOWN_COLOR);
  const mixed = new THREE.Color();
  const angle = Number(rotationZ) || 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let deformed = false;

  for (let index = 0; index < positions.count; index += 1) {
    const localX = positions.getX(index);
    const localY = positions.getY(index);
    const localZ = positions.getZ(index);
    const worldX = position.x + localX * cos - localY * sin;
    const worldY = position.y + localX * sin + localY * cos;
    const worldZ = position.z + localZ;
    const force = forceField.sample(worldX, worldY, worldZ);
    if (Math.abs(force.displacement) > 1e-7) {
      positions.setZ(index, localZ + force.displacement);
      deformed = true;
    }
    const gradient = clamp((force.intensity - 0.1) / 0.9, 0, 1);
    const mix = Math.pow(gradient, 0.62) * 0.98;
    mixed.copy(base).lerp(force.weight < 0 ? downColor : upColor, mix);
    colors[index * 3] = mixed.r;
    colors[index * 3 + 1] = mixed.g;
    colors[index * 3 + 2] = mixed.b;
  }

  positions.needsUpdate = true;
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (deformed) geometry.computeVertexNormals();
  return deformed;
}


function forceColorStyle(color) {
  const value = new THREE.Color(color);
  return {
    fill: `rgba(${Math.round(value.r * 255)}, ${Math.round(value.g * 255)}, ${Math.round(value.b * 255)}, `,
    hex: `#${value.getHexString()}`,
  };
}


function createForceAura(radius, color) {
  const group = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const style = forceColorStyle(color);
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, `${style.fill}0.34)`);
  gradient.addColorStop(0.48, `${style.fill}0.15)`);
  gradient.addColorStop(0.82, `${style.fill}0.045)`);
  gradient.addColorStop(1, `${style.fill}0)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  plane.renderOrder = 7;
  group.add(plane);

  const ringPoints = [];
  for (let index = 0; index <= 96; index += 1) {
    const angle = (index / 96) * Math.PI * 2;
    ringPoints.push(new THREE.Vector3(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      0.002,
    ));
  }
  const ring = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(ringPoints),
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  ring.renderOrder = 8;
  group.add(ring);
  return group;
}


function makeForceLabel(point, direction, color, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const context = canvas.getContext('2d');
  const style = forceColorStyle(color);
  const arrow = direction === 'down' ? '↓' : '↑';
  const text = `${arrow}  ${point.name}`;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(255, 252, 246, 0.92)';
  context.strokeStyle = `${style.fill}0.56)`;
  context.lineWidth = 5;
  context.beginPath();
  context.roundRect(8, 8, 496, 128, 30);
  context.fill();
  context.stroke();
  context.font = '700 48px "Microsoft YaHei", "Segoe UI", Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = style.hex;
  context.fillText(text, 256, 75, 448);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.45 * scale, 0.69 * scale, 1);
  sprite.renderOrder = 32;
  return sprite;
}


function expandBoundsForForce(bounds, forceField) {
  if (!forceField?.active) return bounds;
  const sidePad = clamp(forceField.arrowLength * 0.28, 0.1, 1.2);
  const topPad = forceField.arrowLength * 1.72 + 0.22;
  const minZ = bounds.minZ;
  const maxZ = bounds.maxZ + topPad;
  return {
    ...bounds,
    minX: bounds.minX - sidePad,
    maxX: bounds.maxX + sidePad,
    minY: bounds.minY - sidePad,
    maxY: bounds.maxY + sidePad,
    minZ,
    maxZ,
    width: bounds.width + sidePad * 2,
    depth: bounds.depth + sidePad * 2,
    height: maxZ - minZ,
    centerX: (bounds.minX + bounds.maxX) / 2,
    centerY: (bounds.minY + bounds.maxY) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}


function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((material) => {
        material.map?.dispose();
        material.dispose();
      });
    } else if (child.material) {
      child.material.map?.dispose();
      child.material.dispose();
    }
  });
}


function findOpaqueBounds(context, width, height) {
  const pixels = context.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if (pixels[rowOffset + x * 4 + 3] <= 8) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}


function defaultBounds() {
  return {
    minX: -4,
    maxX: 4,
    minY: -4,
    maxY: 4,
    minZ: 0,
    maxZ: 4,
    width: 8,
    depth: 8,
    height: 4,
    centerX: 0,
    centerY: 0,
    centerZ: 2,
  };
}


export class ThreeStage {
  constructor(container, options = {}) {
    this.container = container;
    this.interactive = options.interactive ?? false;
    this.orbitEnabled = options.orbit ?? true;
    this.showAxes = options.axes ?? true;
    this.snapStep = options.snapStep ?? 0.25;
    this.autoStackZ = true;
    this.zDisplayScale = 1;
    this.showDimensions = Boolean(options.showDimensions);
    this.dimensionFontScale = normalizeDimensionFontScale(options.dimensionFontScale);
    this.dimensionIds = null;
    this.freePlacementIds = new Set();
    this.selectedId = null;
    this.onSelect = options.onSelect || (() => {});
    this.onDrag = options.onDrag || (() => {});
    this.onDragEnd = options.onDragEnd || (() => {});
    this.view = 'perspective';
    this.bounds = defaultBounds();
    this.baseBounds = this.bounds;
    this.forceField = null;
    this.itemAnchors = new Map();
    this.drag = null;
    this.pointerDown = null;
    this.pendingPick = null;
    this.layoutMode = null;
    this.boxRecords = null;
    this.mergedGroups = null;
    this.needsRender = true;
    this.animationFrame = null;
    this.inTick = false;
    this.orbitActive = false;

    this.scene = new THREE.Scene();
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.tabIndex = 0;
    this.container.appendChild(this.canvas);

    this.perspectiveCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 2000);
    this.perspectiveCamera.up.set(0, 0, 1);
    this.perspectiveCamera.position.set(10, -13, 9);

    this.orthoCamera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 2000);
    this.orthoCamera.up.set(0, 0, 1);
    this.activeCamera = this.perspectiveCamera;

    this.controls = new OrbitControls(this.perspectiveCamera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 100;
    this.controls.maxPolarAngle = Math.PI * 0.98;
    this.controls.target.set(0, 0, 1.4);
    this.controls.enabled = this.orbitEnabled;
    this.controls.addEventListener('change', () => this.invalidate());
    this.controls.addEventListener('start', () => {
      this.orbitActive = true;
      this.invalidate();
    });
    this.controls.addEventListener('end', () => {
      this.orbitActive = false;
      this.invalidate();
    });

    this.scene.add(new THREE.HemisphereLight(0xfffcf4, 0x8c877b, 1.75));
    const key = new THREE.DirectionalLight(0xfff8eb, 2.9);
    this.keyLight = key;
    key.position.set(8, -10, 18);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -24;
    key.shadow.camera.right = 24;
    key.shadow.camera.top = 24;
    key.shadow.camera.bottom = -24;
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 70;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xffd9bf, 0.66);
    fill.position.set(-12, 8, 9);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xc5d6ff, 0.5);
    rim.position.set(2, 14, 10);
    this.scene.add(rim);

    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.ShadowMaterial({ color: 0x40382a, opacity: 0.17 }),
    );
    this.shadowPlane.position.z = -0.01;
    this.shadowPlane.receiveShadow = true;
    this.scene.add(this.shadowPlane);

    this.grid = new THREE.GridHelper(40, 40, 0xbfb7a7, 0xd7d1c4);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.z = 0.003;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.56;
    this.scene.add(this.grid);

    if (this.showAxes) {
      this.axes = createAxes(1.15);
      this.scene.add(this.axes);
    }

    this.content = new THREE.Group();
    this.scene.add(this.content);

    this.forceLayer = new THREE.Group();
    this.forceLayer.name = 'force-field-visuals';
    this.forceLayer.renderOrder = 20;
    this.scene.add(this.forceLayer);

    this.dimensionLayer = new THREE.Group();
    this.dimensionLayer.name = 'dimension-annotations';
    this.scene.add(this.dimensionLayer);

    this.selectionBox = new THREE.Box3();
    this.selectionHelper = new THREE.Box3Helper(this.selectionBox, ACCENT);
    this.selectionHelper.material.depthTest = false;
    this.selectionHelper.material.transparent = true;
    this.selectionHelper.material.opacity = 0.92;
    this.selectionHelper.renderOrder = 30;
    this.selectionHelper.visible = false;
    this.scene.add(this.selectionHelper);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.dragPlane = new THREE.Plane();
    this.tempPoint = new THREE.Vector3();

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.invalidate();
  }


  resize() {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.perspectiveCamera.aspect = width / height;
    this.perspectiveCamera.updateProjectionMatrix();
    if (this.view !== 'perspective') {
      this.applyOrthoCamera();
    }
    this.invalidate();
  }


  invalidate() {
    this.needsRender = true;
    if (!this.inTick) this.scheduleRender();
  }


  scheduleRender() {
    if (this.animationFrame !== null) return;
    this.animationFrame = requestAnimationFrame(() => this.tick());
  }


  tick() {
    this.animationFrame = null;
    let changed = false;
    this.inTick = true;
    try {
      if (this.controls.enabled) changed = this.controls.update();
    } finally {
      this.inTick = false;
    }
    if (changed || this.needsRender) {
      this.needsRender = false;
      this.updateGroundVisibility();
      this.renderer.render(this.scene, this.activeCamera);
    }
    if (changed || this.needsRender) this.scheduleRender();
  }


  clearContent() {
    this.clearForceVisuals();
    for (const child of [...this.content.children]) {
      this.content.remove(child);
      disposeObject(child);
    }
    this.clearDimensions();
    this.groups = new Map();
    this.dimensionGroups = new Map();
    this.boxRecords = null;
    this.mergedGroups = null;
    this.layoutMode = null;
    this.selectionHelper.visible = false;
  }


  clearDimensions() {
    for (const child of [...this.dimensionLayer.children]) {
      this.dimensionLayer.remove(child);
      disposeObject(child);
    }
  }


  clearForceVisuals() {
    for (const child of [...this.forceLayer.children]) {
      this.forceLayer.remove(child);
      disposeObject(child);
    }
  }


  buildForceVisuals() {
    this.clearForceVisuals();
    const field = this.forceField;
    if (!field?.active) {
      this.invalidate();
      return;
    }

    for (const point of field.points) {
      if (point.visible === false) continue;
      const direction = point.direction === 'down' ? 'down' : 'up';
      const color = direction === 'down' ? FORCE_DOWN_COLOR : FORCE_UP_COLOR;

      const aura = createForceAura(point.radius, color);
      aura.position.set(point.x, point.y, field.minZ + 0.012);
      aura.userData.forcePointId = point.id;
      this.forceLayer.add(aura);

      const arrowLength = field.arrowLength;
      const arrowBaseZ = field.maxZ + 0.1;
      const originZ = direction === 'up' ? arrowBaseZ : arrowBaseZ + arrowLength;
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, direction === 'down' ? -1 : 1),
        new THREE.Vector3(point.x, point.y, originZ),
        arrowLength,
        color,
        clamp(arrowLength * 0.24, 0.1, 0.52),
        clamp(arrowLength * 0.12, 0.06, 0.28),
      );
      for (const material of [arrow.line?.material, arrow.cone?.material]) {
        if (!material) continue;
        material.depthTest = false;
        material.depthWrite = false;
        material.transparent = true;
        material.opacity = 0.95;
      }
      arrow.line.renderOrder = 29;
      arrow.cone.renderOrder = 30;
      arrow.userData.forcePointId = point.id;
      this.forceLayer.add(arrow);

      const labelScale = clamp(arrowLength * 0.72, 0.52, 1.25);
      const label = makeForceLabel(point, direction, color, labelScale);
      label.position.set(
        point.x,
        point.y,
        arrowBaseZ + arrowLength + 0.24 * labelScale,
      );
      label.userData.forcePointId = point.id;
      this.forceLayer.add(label);
    }
    this.invalidate();
  }


  buildDimensions(dimensionGroups = this.dimensionGroups, selectedId = this.selectedId) {
    this.clearDimensions();
    if (!this.showDimensions || !dimensionGroups?.size) {
      this.invalidate();
      return;
    }

    for (const [itemId, entry] of dimensionGroups) {
      if (this.dimensionIds && !this.dimensionIds.has(itemId)) continue;
      const box = entry.box;
      if (box.isEmpty()) continue;
      const width = box.max.x - box.min.x;
      const depth = box.max.y - box.min.y;
      if (width < 0.02 || depth < 0.02) continue;

      const size = Math.max(width, depth);
      const gap = clamp(size * 0.08, 0.14, 0.8);
      const z = box.max.z + clamp(size * 0.01, 0.025, 0.08);
      const color = itemId === selectedId ? DIMENSION_SELECTED_COLOR : DIMENSION_COLOR;
      const labelOffset = -gap * 0.76;
      const showX = this.view !== 'left' && this.view !== 'right';
      const showY = this.view !== 'front' && this.view !== 'back';

      if (showX) {
        const xDimension = createDimensionAnnotation({
          start: new THREE.Vector3(box.min.x, box.min.y - gap, z),
          end: new THREE.Vector3(box.max.x, box.min.y - gap, z),
          label: `X ${width.toFixed(2)}`,
          color,
          labelOffset,
          fontScale: this.dimensionFontScale,
        });
        if (xDimension) this.dimensionLayer.add(xDimension);
      }

      if (showY) {
        const yDimension = createDimensionAnnotation({
          start: new THREE.Vector3(box.max.x + gap, box.min.y, z),
          end: new THREE.Vector3(box.max.x + gap, box.max.y, z),
          label: `Y ${depth.toFixed(2)}`,
          color,
          labelOffset,
          fontScale: this.dimensionFontScale,
        });
        if (yDimension) this.dimensionLayer.add(yDimension);
      }
    }
    this.invalidate();
  }


  boundsFromBoxes(boxes) {
    if (!boxes.length) return defaultBounds();
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const box of boxes) {
      const localBounds = box.localBounds || {
        minX: -(box.extents?.x || box.length) / 2,
        maxX: (box.extents?.x || box.length) / 2,
        minY: -(box.extents?.y || box.width) / 2,
        maxY: (box.extents?.y || box.width) / 2,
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
        const rotatedX = localX * Math.cos(angle) - localY * Math.sin(angle);
        const rotatedY = localX * Math.sin(angle) + localY * Math.cos(angle);
        minX = Math.min(minX, box.x + rotatedX);
        maxX = Math.max(maxX, box.x + rotatedX);
        minY = Math.min(minY, box.y + rotatedY);
        maxY = Math.max(maxY, box.y + rotatedY);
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
      centerZ: (minZ + maxZ) / 2,
    };
  }


  updateRenderQuality(boxCount) {
    const heavy = boxCount >= MERGE_BOX_THRESHOLD;
    const pixelCap = heavy ? 1.5 : 2;
    const ratio = Math.min(window.devicePixelRatio || 1, pixelCap);
    if (Math.abs(this.renderer.getPixelRatio() - ratio) > 1e-6) {
      this.renderer.setPixelRatio(ratio);
    }
    if (!this.keyLight) return;
    const shadowSize = heavy ? 1024 : 2048;
    if (this.keyLight.shadow.mapSize.x !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }
  }


  canReuseLayout(boxes, mode) {
    if (this.layoutMode !== mode || !this.boxRecords || this.boxRecords.length !== boxes.length) {
      return false;
    }
    for (let index = 0; index < boxes.length; index += 1) {
      if (this.boxRecords[index].signature !== boxLayoutSignature(boxes[index])) return false;
    }
    return true;
  }


  tryReuseLayout(boxes, mode, options) {
    if (mode === 'merged') {
      const anchors = new Map();
      for (const [itemId, info] of this.mergedGroups) {
        const firstIndex = info.boxIndices[0];
        const firstRecord = this.boxRecords[firstIndex];
        const firstPos = boxMeshPosition(boxes[firstIndex], firstRecord.shapeType);
        const anchorX = firstPos.x - firstRecord.relX;
        const anchorY = firstPos.y - firstRecord.relY;
        const anchorZ = firstPos.z - firstRecord.relZ;
        for (const index of info.boxIndices) {
          const record = this.boxRecords[index];
          const pos = boxMeshPosition(boxes[index], record.shapeType);
          if (
            Math.abs(pos.x - record.relX - anchorX) > MERGED_ANCHOR_EPSILON
            || Math.abs(pos.y - record.relY - anchorY) > MERGED_ANCHOR_EPSILON
            || Math.abs(pos.z - record.relZ - anchorZ) > MERGED_ANCHOR_EPSILON
          ) {
            return false;
          }
        }
        anchors.set(itemId, { x: anchorX, y: anchorY, z: anchorZ });
      }

      const dimensionGroups = new Map();
      for (const [itemId, info] of this.mergedGroups) {
        info.group.position.copy(anchors.get(itemId));
      }
      for (let index = 0; index < boxes.length; index += 1) {
        const record = this.boxRecords[index];
        const dimensionId = record.dimensionId || record.itemId;
        let entry = dimensionGroups.get(dimensionId);
        if (!entry) {
          entry = { box: new THREE.Box3(), itemId: dimensionId };
          dimensionGroups.set(dimensionId, entry);
        }
        const anchor = anchors.get(record.itemId);
        expandBoxFromBounds(
          entry.box,
          record.localDimensionBox,
          anchor.x,
          anchor.y,
          anchor.z,
          0,
        );
      }
      this.dimensionGroups = dimensionGroups;
    } else {
      const dimensionGroups = new Map();
      for (let index = 0; index < boxes.length; index += 1) {
        const box = boxes[index];
        const record = this.boxRecords[index];
        const pos = boxMeshPosition(box, record.shapeType);
        const rotationRadians = ((Number(box.rotationZ) || 0) * Math.PI) / 180;
        record.mesh.position.set(pos.x, pos.y, pos.z);
        record.mesh.rotation.z = rotationRadians;
        if (record.edges) {
          record.edges.position.copy(record.mesh.position);
          record.edges.rotation.z = rotationRadians;
        }
        const dimensionId = record.dimensionId || record.itemId;
        let entry = dimensionGroups.get(dimensionId);
        if (!entry) {
          entry = { box: new THREE.Box3(), itemId: dimensionId };
          dimensionGroups.set(dimensionId, entry);
        }
        expandBoxFromBounds(
          entry.box,
          record.localGeometryBox,
          pos.x,
          pos.y,
          pos.z,
          rotationRadians,
        );
      }
      this.dimensionGroups = dimensionGroups;
    }

    this.content.updateMatrixWorld(true);
    this.buildForceVisuals();
    this.setSelection(options.selectedId || null);
    this.buildDimensions(this.dimensionGroups, this.selectedId);
    if (options.fit) this.fit();
    this.invalidate();
    return true;
  }


  buildSingleLayout(boxes, options) {
    const { forceActive, forceOpacity, forceGrayscale, translucent } = options;
    const groups = new Map();
    const dimensionGroups = new Map();
    const records = [];
    for (const box of boxes) {
      const itemId = box.itemId || box.id;
      let group = groups.get(itemId);
      if (!group) {
        group = new THREE.Group();
        group.userData.itemId = itemId;
        groups.set(itemId, group);
        this.content.add(group);
      }

      const shapeType = normalizedShapeType(box.shapeType);
      const { geometry } = createBaseGeometry(box, { deform: forceActive });
      const material = new THREE.MeshStandardMaterial({
        color: forceActive ? 0xffffff : new THREE.Color(box.color || '#B9B3A5'),
        vertexColors: forceActive,
        transparent: translucent,
        opacity: forceOpacity,
        depthWrite: !translucent,
        roughness: shapeType === 'wirebond' ? 0.34 : 0.63,
        metalness: shapeType === 'wirebond' ? 0.42 : 0.015,
      });
      const mesh = new THREE.Mesh(geometry, material);
      const meshPos = boxMeshPosition(box, shapeType);
      const rotationRadians = ((Number(box.rotationZ) || 0) * Math.PI) / 180;
      mesh.position.set(meshPos.x, meshPos.y, meshPos.z);
      mesh.rotation.z = rotationRadians;
      mesh.castShadow = !translucent;
      mesh.receiveShadow = true;
      mesh.userData.itemId = itemId;
      mesh.userData.baseId = box.id;
      mesh.userData.shapeType = shapeType;
      if (forceActive) {
        applyForceDeformation(
          geometry,
          mesh.position,
          mesh.rotation.z,
          this.forceField,
          box.color || '#B9B3A5',
          forceGrayscale,
        );
      }
      group.add(mesh);

      geometry.computeBoundingBox();
      const localGeometryBox = geometry.boundingBox.clone();
      const dimensionId = box.dimensionId || itemId;
      let dimensionEntry = dimensionGroups.get(dimensionId);
      if (!dimensionEntry) {
        dimensionEntry = { box: new THREE.Box3(), itemId: dimensionId };
        dimensionGroups.set(dimensionId, dimensionEntry);
      }
      expandBoxFromBounds(
        dimensionEntry.box,
        localGeometryBox,
        meshPos.x,
        meshPos.y,
        meshPos.z,
        rotationRadians,
      );

      let edges = null;
      if (!forceActive) {
        const edgeGeometry = createBaseEdgeGeometry(shapeType, geometry, box);
        if (edgeGeometry) {
          const edgeMaterial = new THREE.LineBasicMaterial({
            color: 0x2b2c26,
            transparent: true,
            opacity: 0.13,
          });
          edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
          edges.position.copy(mesh.position);
          edges.rotation.copy(mesh.rotation);
          edges.userData.itemId = itemId;
          group.add(edges);
        }
      }

      records.push({
        signature: boxLayoutSignature(box),
        itemId,
        dimensionId,
        shapeType,
        localGeometryBox,
        mesh,
        edges,
      });
    }
    return { groups, dimensionGroups, records };
  }


  buildMergedLayout(boxes) {
    const groups = new Map();
    const dimensionGroups = new Map();
    const mergedGroups = new Map();
    const records = new Array(boxes.length);
    const indicesByItem = new Map();
    boxes.forEach((box, index) => {
      const itemId = box.itemId || box.id;
      let indices = indicesByItem.get(itemId);
      if (!indices) {
        indices = [];
        indicesByItem.set(itemId, indices);
      }
      indices.push(index);
    });

    for (const [itemId, indices] of indicesByItem) {
      const firstBox = boxes[indices[0]];
      const firstShape = normalizedShapeType(firstBox.shapeType);
      const anchorInfo = this.itemAnchors.get(itemId);
      const anchor = anchorInfo
        ? {
            x: Number(anchorInfo.x) || 0,
            y: Number(anchorInfo.y) || 0,
            z: Number(anchorInfo.z) || 0,
          }
        : boxMeshPosition(firstBox, firstShape);

      const group = new THREE.Group();
      group.userData.itemId = itemId;
      group.position.set(anchor.x, anchor.y, anchor.z);
      const normalParts = [];
      const wireParts = [];
      const edgeParts = [];

      for (const index of indices) {
        const box = boxes[index];
        const shapeType = normalizedShapeType(box.shapeType);
        const { geometry } = createBaseGeometry(box, { deform: false });
        const meshPos = boxMeshPosition(box, shapeType);
        const relX = meshPos.x - anchor.x;
        const relY = meshPos.y - anchor.y;
        const relZ = meshPos.z - anchor.z;
        const rotationRadians = ((Number(box.rotationZ) || 0) * Math.PI) / 180;
        const edgeGeometry = createBaseEdgeGeometry(shapeType, geometry, box);

        if (rotationRadians) geometry.rotateZ(rotationRadians);
        geometry.translate(relX, relY, relZ);
        geometry.computeBoundingBox();
        const localDimensionBox = geometry.boundingBox.clone();
        const part = {
          geometry,
          color: new THREE.Color(box.color || '#B9B3A5'),
        };
        if (shapeType === 'wirebond') wireParts.push(part);
        else normalParts.push(part);

        if (edgeGeometry) {
          if (rotationRadians) edgeGeometry.rotateZ(rotationRadians);
          edgeGeometry.translate(relX, relY, relZ);
          edgeParts.push(edgeGeometry);
        }

        const dimensionId = box.dimensionId || itemId;
        let dimensionEntry = dimensionGroups.get(dimensionId);
        if (!dimensionEntry) {
          dimensionEntry = { box: new THREE.Box3(), itemId: dimensionId };
          dimensionGroups.set(dimensionId, dimensionEntry);
        }
        expandBoxFromBounds(
          dimensionEntry.box,
          localDimensionBox,
          anchor.x,
          anchor.y,
          anchor.z,
          0,
        );

        records[index] = {
          signature: boxLayoutSignature(box),
          itemId,
          dimensionId,
          shapeType,
          relX,
          relY,
          relZ,
          localDimensionBox,
        };
      }

      const normalGeometry = mergeGeometryParts(normalParts);
      for (const part of normalParts) part.geometry.dispose();
      if (normalGeometry) {
        const mesh = new THREE.Mesh(
          normalGeometry,
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: true,
            roughness: 0.63,
            metalness: 0.015,
          }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.itemId = itemId;
        mesh.userData.baseId = `merged-${itemId}`;
        mesh.userData.shapeType = 'merged';
        group.add(mesh);
      }

      const wireGeometry = mergeGeometryParts(wireParts);
      for (const part of wireParts) part.geometry.dispose();
      if (wireGeometry) {
        const mesh = new THREE.Mesh(
          wireGeometry,
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: true,
            roughness: 0.34,
            metalness: 0.42,
          }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.itemId = itemId;
        mesh.userData.baseId = `merged-${itemId}`;
        mesh.userData.shapeType = 'wirebond';
        group.add(mesh);
      }

      const mergedEdges = mergeLineGeometries(edgeParts);
      for (const edgeGeometry of edgeParts) edgeGeometry.dispose();
      if (mergedEdges) {
        const edges = new THREE.LineSegments(
          mergedEdges,
          new THREE.LineBasicMaterial({
            color: 0x2b2c26,
            transparent: true,
            opacity: 0.13,
          }),
        );
        edges.userData.itemId = itemId;
        group.add(edges);
      }

      group.updateMatrixWorld(true);
      this.content.add(group);
      groups.set(itemId, group);
      mergedGroups.set(itemId, { group, boxIndices: indices });
    }
    return { groups, dimensionGroups, records, mergedGroups };
  }


  setData(boxes = [], options = {}) {
    const nextItemAnchors = options.itemAnchors || new Map();
    const nextBaseBounds = options.bounds || this.boundsFromBoxes(boxes);
    const nextForceField = createForceField(
      options.forcePoints || [],
      nextBaseBounds,
      { zScale: this.zDisplayScale },
    );
    const nextShowDimensions = options.showDimensions ?? this.showDimensions;
    const nextDimensionFontScale = normalizeDimensionFontScale(
      options.dimensionFontScale ?? this.dimensionFontScale,
    );
    const nextDimensionIds = options.dimensionIds === undefined
      ? null
      : new Set(options.dimensionIds);
    const forceActive = Boolean(nextForceField.active);
    const wasForceActive = Boolean(this.forceField?.active);
    const desiredMode = !forceActive && boxes.length >= MERGE_BOX_THRESHOLD
      ? 'merged'
      : 'single';

    this.itemAnchors = nextItemAnchors;
    this.baseBounds = nextBaseBounds;
    this.forceField = nextForceField;
    this.bounds = expandBoundsForForce(this.baseBounds, this.forceField);
    this.showDimensions = nextShowDimensions;
    this.dimensionFontScale = nextDimensionFontScale;
    this.dimensionIds = nextDimensionIds;

    if (
      !forceActive
      && !wasForceActive
      && this.canReuseLayout(boxes, desiredMode)
      && this.tryReuseLayout(boxes, desiredMode, options)
    ) {
      this.updateRenderQuality(boxes.length);
      return;
    }

    this.clearContent();
    this.layoutMode = desiredMode;
    const forceOpacity = forceActive
      ? clamp(Number(options.forceOpacity ?? 1), 0.1, 1)
      : 1;
    const forceGrayscale = forceActive && Boolean(options.forceGrayscale);
    const translucent = forceActive && forceOpacity < 0.999;
    const layout = desiredMode === 'merged'
      ? this.buildMergedLayout(boxes)
      : this.buildSingleLayout(boxes, {
          forceActive,
          forceOpacity,
          forceGrayscale,
          translucent,
        });
    this.groups = layout.groups;
    this.dimensionGroups = layout.dimensionGroups;
    this.boxRecords = layout.records;
    this.mergedGroups = layout.mergedGroups || null;
    this.content.updateMatrixWorld(true);
    this.buildForceVisuals();
    this.setSelection(options.selectedId || null);
    this.buildDimensions(this.dimensionGroups, this.selectedId);
    if (options.fit) this.fit();
    this.updateRenderQuality(boxes.length);
    this.invalidate();
  }


  setSelection(itemId) {
    this.selectionHelper.visible = false;
    this.selectedId = itemId || null;
    if (!itemId || !this.groups) {
      this.invalidate();
      return;
    }
    const group = this.groups.get(itemId);
    if (!group) {
      this.invalidate();
      return;
    }
    this.selectionBox.setFromObject(group);
    if (this.selectionBox.isEmpty()) {
      this.invalidate();
      return;
    }
    this.selectionBox.expandByScalar(0.018);
    this.selectionHelper.visible = true;
    this.invalidate();
  }


  fitBounds() {
    const bounds = this.bounds || defaultBounds();
    if (!this.hasVisibleDimensions()) return bounds;
    const largest = Math.max(bounds.width, bounds.depth, bounds.height, 2);
    const gap = clamp(largest * 0.08, 0.14, 0.8);
    const labelWidth = clamp(largest * 0.42, 1.7, 4.8) * this.dimensionFontScale;
    const pad = labelWidth / 2 + gap * 0.76 + largest * 0.03;
    return {
      ...bounds,
      minX: bounds.minX - pad,
      maxX: bounds.maxX + pad,
      minY: bounds.minY - pad,
      maxY: bounds.maxY + pad,
      minZ: bounds.minZ - pad,
      maxZ: bounds.maxZ + pad,
      width: bounds.width + pad * 2,
      depth: bounds.depth + pad * 2,
      height: bounds.height + pad * 2,
    };
  }


  hasVisibleDimensions() {
    if (!this.showDimensions || !this.dimensionGroups?.size) return false;
    for (const [itemId, entry] of this.dimensionGroups) {
      if (this.dimensionIds && !this.dimensionIds.has(itemId)) continue;
      if (!entry.box.isEmpty()) return true;
    }
    return false;
  }


  fit() {
    const bounds = this.fitBounds();
    if (this.view === 'perspective') {
      const radius = Math.max(bounds.width, bounds.depth, bounds.height, 2.4) / 2;
      const fov = (this.perspectiveCamera.fov * Math.PI) / 180;
      const distance = (radius / Math.sin(fov / 2)) * 1.13;
      const target = new THREE.Vector3(bounds.centerX, bounds.centerY, bounds.centerZ || 1);
      const direction = new THREE.Vector3(1.08, -1.34, 0.86).normalize();
      this.controls.maxDistance = Math.max(this.controls.maxDistance || 100, distance * 1.3);
      this.perspectiveCamera.position.copy(target).addScaledVector(direction, distance);
      this.controls.target.copy(target);
      this.controls.update();
    } else {
      this.applyOrthoCamera(bounds);
    }
    this.invalidate();
  }


  applyOrthoCamera(bounds = this.bounds || defaultBounds()) {
    const width = Math.max(1, this.width || this.container.clientWidth || 1);
    const height = Math.max(1, this.height || this.container.clientHeight || 1);
    const aspect = width / height;
    const center = new THREE.Vector3(bounds.centerX, bounds.centerY, bounds.centerZ || 0);
    let horizontal;
    let vertical;

    if (this.view === 'top') {
      horizontal = Math.max(bounds.width, 2);
      vertical = Math.max(bounds.depth, 2);
      this.orthoCamera.up.set(0, 1, 0);
      this.orthoCamera.position.set(center.x, center.y, center.z + 40);
    } else if (this.view === 'bottom') {
      horizontal = Math.max(bounds.width, 2);
      vertical = Math.max(bounds.depth, 2);
      this.orthoCamera.up.set(0, -1, 0);
      this.orthoCamera.position.set(center.x, center.y, center.z - 40);
    } else if (this.view === 'front') {
      horizontal = Math.max(bounds.width, 2);
      vertical = Math.max(bounds.height, 2);
      this.orthoCamera.up.set(0, 0, 1);
      this.orthoCamera.position.set(center.x, center.y - 40, center.z);
    } else if (this.view === 'back') {
      horizontal = Math.max(bounds.width, 2);
      vertical = Math.max(bounds.height, 2);
      this.orthoCamera.up.set(0, 0, 1);
      this.orthoCamera.position.set(center.x, center.y + 40, center.z);
    } else if (this.view === 'left') {
      horizontal = Math.max(bounds.depth, 2);
      vertical = Math.max(bounds.height, 2);
      this.orthoCamera.up.set(0, 0, 1);
      this.orthoCamera.position.set(center.x - 40, center.y, center.z);
    } else {
      horizontal = Math.max(bounds.depth, 2);
      vertical = Math.max(bounds.height, 2);
      this.orthoCamera.up.set(0, 0, 1);
      this.orthoCamera.position.set(center.x + 40, center.y, center.z);
    }

    const halfHeight = Math.max((vertical * 0.5) * 1.48, ((horizontal * 0.5) / aspect) * 1.48, 1.35);
    const halfWidth = halfHeight * aspect;
    this.orthoCamera.left = -halfWidth;
    this.orthoCamera.right = halfWidth;
    this.orthoCamera.top = halfHeight;
    this.orthoCamera.bottom = -halfHeight;
    this.orthoCamera.near = 0.1;
    this.orthoCamera.far = 2000;
    this.orthoCamera.zoom = 1;
    this.orthoCamera.lookAt(center);
    this.orthoCamera.updateProjectionMatrix();
  }


  setView(view, options = {}) {
    const next = view === 'perspective' || ORTHOGRAPHIC_VIEWS.has(view) ? view : 'perspective';
    this.view = next;
    if (next === 'perspective') {
      this.activeCamera = this.perspectiveCamera;
      this.controls.enabled = this.orbitEnabled;
    } else {
      this.activeCamera = this.orthoCamera;
      this.controls.enabled = false;
    }
    this.updateGroundVisibility();
    if (options.fit !== false) this.fit();
    this.buildDimensions(this.dimensionGroups, this.selectedId);
    this.invalidate();
  }


  updateGroundVisibility() {
    const visible = this.view === 'perspective'
      ? this.perspectiveCamera.position.z > 0.02
      : this.view !== 'bottom';
    if (this.grid) this.grid.visible = visible;
    if (this.shadowPlane) this.shadowPlane.visible = visible;
  }


  setSnapStep(step) {
    this.snapStep = Number(step) || 0.25;
  }


  setAutoStackZ(enabled) {
    this.autoStackZ = Boolean(enabled);
  }


  setFreePlacementIds(itemIds = []) {
    this.freePlacementIds = new Set(itemIds);
  }


  setZDisplayScale(scale) {
    const value = Number(scale);
    this.zDisplayScale = Number.isFinite(value) && value > 0 ? value : 1;
    this.invalidate();
  }


  setShowDimensions(enabled) {
    this.showDimensions = Boolean(enabled);
    if (this.dimensionGroups) this.buildDimensions(this.dimensionGroups, this.selectedId);
  }


  setDimensionFontScale(scale, options = {}) {
    this.dimensionFontScale = normalizeDimensionFontScale(scale);
    if (this.dimensionGroups) this.buildDimensions(this.dimensionGroups, this.selectedId);
    if (options.fit) this.fit();
    this.invalidate();
  }


  renderFrame() {
    this.inTick = true;
    try {
      if (this.controls.enabled) this.controls.update();
    } finally {
      this.inTick = false;
    }
    this.updateGroundVisibility();
    this.renderer.render(this.scene, this.activeCamera);
    this.needsRender = false;
  }


  setObliqueView(azimuthDegrees = 45, elevationDegrees = 45, options = {}) {
    this.view = 'perspective';
    this.activeCamera = this.perspectiveCamera;
    this.controls.enabled = this.orbitEnabled;
    const bounds = this.fitBounds();
    const radius = Math.max(
      Math.hypot(bounds.width, bounds.depth, bounds.height) / 2,
      1.2,
    );
    const fov = (this.perspectiveCamera.fov * Math.PI) / 180;
    const aspect = Math.max(
      0.1,
      Number(options.aspect) || this.perspectiveCamera.aspect || 1,
    );
    const horizontalFov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
    const limitingFov = Math.min(fov, horizontalFov);
    const paddingScale = Number.isFinite(Number(options.framePadding))
      ? clamp(Number(options.framePadding), 1, 3)
      : 1.12;
    const distance = (radius / Math.max(Math.sin(limitingFov / 2), 0.02)) * paddingScale;
    const azimuth = (azimuthDegrees * Math.PI) / 180;
    const elevation = (elevationDegrees * Math.PI) / 180;
    const direction = new THREE.Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      -Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
    ).normalize();
    const target = new THREE.Vector3(
      bounds.centerX,
      bounds.centerY,
      Number.isFinite(bounds.centerZ) ? bounds.centerZ : 0,
    );
    this.controls.maxDistance = Math.max(this.controls.maxDistance || 100, distance * 1.3);
    this.perspectiveCamera.position.copy(target).addScaledVector(direction, distance);
    this.controls.target.copy(target);
    this.controls.update();
    this.buildDimensions(this.dimensionGroups, this.selectedId);
    this.invalidate();
  }


  capturePose() {
    return {
      view: this.view,
      maxDistance: this.controls.maxDistance,
      perspective: {
        position: this.perspectiveCamera.position.clone(),
        aspect: this.perspectiveCamera.aspect,
      },
      target: this.controls.target.clone(),
      orthographic: {
        position: this.orthoCamera.position.clone(),
        quaternion: this.orthoCamera.quaternion.clone(),
        up: this.orthoCamera.up.clone(),
        left: this.orthoCamera.left,
        right: this.orthoCamera.right,
        top: this.orthoCamera.top,
        bottom: this.orthoCamera.bottom,
        near: this.orthoCamera.near,
        far: this.orthoCamera.far,
        zoom: this.orthoCamera.zoom,
      },
    };
  }


  restorePose(pose) {
    this.setView(pose.view, { fit: false });
    this.perspectiveCamera.position.copy(pose.perspective.position);
    this.perspectiveCamera.aspect = pose.perspective.aspect;
    this.perspectiveCamera.updateProjectionMatrix();
    this.controls.target.copy(pose.target);
    if (Number.isFinite(pose.maxDistance)) {
      this.controls.maxDistance = pose.maxDistance;
    }
    this.controls.update();

    const ortho = pose.orthographic;
    this.orthoCamera.position.copy(ortho.position);
    this.orthoCamera.quaternion.copy(ortho.quaternion);
    this.orthoCamera.up.copy(ortho.up);
    this.orthoCamera.left = ortho.left;
    this.orthoCamera.right = ortho.right;
    this.orthoCamera.top = ortho.top;
    this.orthoCamera.bottom = ortho.bottom;
    this.orthoCamera.near = ortho.near;
    this.orthoCamera.far = ortho.far;
    this.orthoCamera.zoom = ortho.zoom;
    this.orthoCamera.updateProjectionMatrix();
    this.invalidate();
  }


  captureImage({ width = 1600, height = 900, shadows = true } = {}) {
    const targetWidth = Math.max(1, Math.floor(width));
    const targetHeight = Math.max(1, Math.floor(height));
    const rendererSize = new THREE.Vector2();
    this.renderer.getSize(rendererSize);
    const oldPixelRatio = this.renderer.getPixelRatio();
    const oldPerspectiveAspect = this.perspectiveCamera.aspect;
    const oldOrtho = {
      left: this.orthoCamera.left,
      right: this.orthoCamera.right,
      top: this.orthoCamera.top,
      bottom: this.orthoCamera.bottom,
    };
    const selectionVisible = this.selectionHelper.visible;
    const gridVisible = this.grid?.visible;
    const shadowsEnabled = this.renderer.shadowMap.enabled;
    const shadowPlaneVisible = this.shadowPlane?.visible;
    const aspect = targetWidth / targetHeight;

    try {
      this.selectionHelper.visible = false;
      if (this.grid) this.grid.visible = false;
      if (!shadows) {
        this.renderer.shadowMap.enabled = false;
        if (this.shadowPlane) this.shadowPlane.visible = false;
      }
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetWidth, targetHeight, false);
      this.perspectiveCamera.aspect = aspect;
      this.perspectiveCamera.updateProjectionMatrix();
      if (this.activeCamera === this.orthoCamera) {
        const halfHeight = (oldOrtho.top - oldOrtho.bottom) / 2;
        const halfWidth = halfHeight * aspect;
        this.orthoCamera.left = -halfWidth;
        this.orthoCamera.right = halfWidth;
        this.orthoCamera.updateProjectionMatrix();
      }
      this.renderer.render(this.scene, this.activeCamera);

      const source = document.createElement('canvas');
      source.width = targetWidth;
      source.height = targetHeight;
      const sourceContext = source.getContext('2d');
      sourceContext.drawImage(this.canvas, 0, 0, targetWidth, targetHeight);
      const opaqueBounds = findOpaqueBounds(sourceContext, targetWidth, targetHeight);
      const padding = opaqueBounds
        ? Math.max(20, Math.round(Math.max(opaqueBounds.width, opaqueBounds.height) * 0.035))
        : 0;
      const crop = opaqueBounds
        ? {
            x: Math.max(0, opaqueBounds.x - padding),
            y: Math.max(0, opaqueBounds.y - padding),
            width: Math.min(targetWidth, opaqueBounds.x + opaqueBounds.width + padding)
              - Math.max(0, opaqueBounds.x - padding),
            height: Math.min(targetHeight, opaqueBounds.y + opaqueBounds.height + padding)
              - Math.max(0, opaqueBounds.y - padding),
          }
        : { x: 0, y: 0, width: targetWidth, height: targetHeight };
      const clippedEdges = opaqueBounds
        ? {
            left: opaqueBounds.x <= 0,
            right: opaqueBounds.x + opaqueBounds.width >= targetWidth,
            top: opaqueBounds.y <= 0,
            bottom: opaqueBounds.y + opaqueBounds.height >= targetHeight,
          }
        : { left: false, right: false, top: false, bottom: false };

      const output = document.createElement('canvas');
      output.width = crop.width;
      output.height = crop.height;
      const context = output.getContext('2d');
      context.fillStyle = '#EEE9DE';
      context.fillRect(0, 0, output.width, output.height);
      const glow = context.createRadialGradient(
        output.width * 0.52,
        output.height * 0.27,
        0,
        output.width * 0.52,
        output.height * 0.27,
        Math.max(output.width, output.height) * 0.72,
      );
      glow.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
      glow.addColorStop(0.46, 'rgba(246, 241, 231, 0.34)');
      glow.addColorStop(1, 'rgba(232, 225, 211, 0.08)');
      context.fillStyle = glow;
      context.fillRect(0, 0, output.width, output.height);
      context.drawImage(
        source,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        output.width,
        output.height,
      );
      return {
        dataUrl: output.toDataURL('image/jpeg', 0.94),
        width: output.width,
        height: output.height,
        clippedEdges,
      };
    } finally {
      this.selectionHelper.visible = selectionVisible;
      if (this.grid) this.grid.visible = gridVisible;
      this.renderer.shadowMap.enabled = shadowsEnabled;
      if (this.shadowPlane) this.shadowPlane.visible = shadowPlaneVisible;
      this.perspectiveCamera.aspect = oldPerspectiveAspect;
      this.perspectiveCamera.updateProjectionMatrix();
      this.orthoCamera.left = oldOrtho.left;
      this.orthoCamera.right = oldOrtho.right;
      this.orthoCamera.top = oldOrtho.top;
      this.orthoCamera.bottom = oldOrtho.bottom;
      this.orthoCamera.updateProjectionMatrix();
      this.renderer.setPixelRatio(oldPixelRatio);
      this.renderer.setSize(rendererSize.x, rendererSize.y, false);
      this.invalidate();
    }
  }


  captureAnimationFrame({ width = 1200, height = 1200, shadows = true } = {}) {
    const targetWidth = Math.max(1, Math.floor(width));
    const targetHeight = Math.max(1, Math.floor(height));
    const rendererSize = new THREE.Vector2();
    this.renderer.getSize(rendererSize);
    const oldPixelRatio = this.renderer.getPixelRatio();
    const oldPerspectiveAspect = this.perspectiveCamera.aspect;
    const oldOrtho = {
      left: this.orthoCamera.left,
      right: this.orthoCamera.right,
      top: this.orthoCamera.top,
      bottom: this.orthoCamera.bottom,
    };
    const selectionVisible = this.selectionHelper.visible;
    const gridVisible = this.grid?.visible;
    const axesVisible = this.axes?.visible;
    const dimensionsVisible = this.dimensionLayer?.visible;
    const shadowsEnabled = this.renderer.shadowMap.enabled;
    const shadowPlaneVisible = this.shadowPlane?.visible;
    const aspect = targetWidth / targetHeight;

    try {
      this.selectionHelper.visible = false;
      if (this.grid) this.grid.visible = false;
      if (this.axes) this.axes.visible = false;
      if (this.dimensionLayer) this.dimensionLayer.visible = false;
      if (!shadows) {
        this.renderer.shadowMap.enabled = false;
        if (this.shadowPlane) this.shadowPlane.visible = false;
      }
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetWidth, targetHeight, false);
      this.perspectiveCamera.aspect = aspect;
      this.perspectiveCamera.updateProjectionMatrix();
      if (this.activeCamera === this.orthoCamera) {
        const halfHeight = (oldOrtho.top - oldOrtho.bottom) / 2;
        const halfWidth = halfHeight * aspect;
        this.orthoCamera.left = -halfWidth;
        this.orthoCamera.right = halfWidth;
        this.orthoCamera.updateProjectionMatrix();
      }
      this.renderer.render(this.scene, this.activeCamera);

      const output = document.createElement('canvas');
      output.width = targetWidth;
      output.height = targetHeight;
      const context = output.getContext('2d');
      context.fillStyle = '#EEE9DE';
      context.fillRect(0, 0, targetWidth, targetHeight);
      context.drawImage(this.canvas, 0, 0, targetWidth, targetHeight);
      return {
        dataUrl: output.toDataURL('image/png'),
        width: targetWidth,
        height: targetHeight,
      };
    } finally {
      this.selectionHelper.visible = selectionVisible;
      if (this.grid) this.grid.visible = gridVisible;
      if (this.axes) this.axes.visible = axesVisible;
      if (this.dimensionLayer) this.dimensionLayer.visible = dimensionsVisible;
      this.renderer.shadowMap.enabled = shadowsEnabled;
      if (this.shadowPlane) this.shadowPlane.visible = shadowPlaneVisible;
      this.perspectiveCamera.aspect = oldPerspectiveAspect;
      this.perspectiveCamera.updateProjectionMatrix();
      this.orthoCamera.left = oldOrtho.left;
      this.orthoCamera.right = oldOrtho.right;
      this.orthoCamera.top = oldOrtho.top;
      this.orthoCamera.bottom = oldOrtho.bottom;
      this.orthoCamera.updateProjectionMatrix();
      this.renderer.setPixelRatio(oldPixelRatio);
      this.renderer.setSize(rendererSize.x, rendererSize.y, false);
      this.invalidate();
    }
  }


  bindEvents() {
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => {
      if (this.orbitActive) this.invalidate();
      this.onPointerMove(event);
    });
    this.canvas.addEventListener('pointerup', (event) => this.onPointerUp(event));
    this.canvas.addEventListener('pointercancel', (event) => this.onPointerUp(event));
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener('dblclick', () => this.fit());
    this.canvas.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
  }


  setPointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }


  pickItem(event) {
    this.setPointer(event);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
    const hits = this.raycaster.intersectObjects(this.content.children, true);
    for (const hit of hits) {
      if (!hit.object.isMesh) continue;
      let object = hit.object;
      while (object && object !== this.content) {
        if (object.userData?.itemId) return object.userData.itemId;
        object = object.parent;
      }
    }
    return null;
  }


  onPointerDown(event) {
    if (event.button !== 0) return;
    this.pointerDown = { x: event.clientX, y: event.clientY };
    this.pendingPick = null;
    if (!this.interactive) return;

    if (this.view === 'perspective') {
      this.pendingPick = this.pickItem(event);
      return;
    }

    const itemId = this.pickItem(event);
    if (!itemId) {
      this.onSelect(null);
      return;
    }

    const anchor = this.itemAnchors.get(itemId);
    this.onSelect(itemId);
    if (!anchor) return;

    let normal;
    if (this.view === 'top' || this.view === 'bottom') {
      normal = new THREE.Vector3(0, 0, 1);
    } else if (this.view === 'front' || this.view === 'back') {
      normal = new THREE.Vector3(0, 1, 0);
    } else {
      normal = new THREE.Vector3(1, 0, 0);
    }
    const anchorPoint = new THREE.Vector3(
      anchor.x,
      anchor.y,
      anchor.z * this.zDisplayScale,
    );
    this.dragPlane.setFromNormalAndCoplanarPoint(normal, anchorPoint);
    this.setPointer(event);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
    const startPoint = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, startPoint)) return;

    this.drag = {
      itemId,
      pointerId: event.pointerId,
      downX: event.clientX,
      downY: event.clientY,
      anchor: { x: Number(anchor.x) || 0, y: Number(anchor.y) || 0, z: Number(anchor.z) || 0 },
      startPoint,
      view: this.view,
      moved: false,
    };
    this.canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }


  onPointerMove(event) {
    if (!this.drag) return;
    if (!this.drag.moved) {
      const distance = Math.hypot(
        event.clientX - this.drag.downX,
        event.clientY - this.drag.downY,
      );
      if (distance < DRAG_START_DISTANCE) return;
      this.drag.moved = true;
    }
    this.setPointer(event);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
    const point = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, point)) return;

    const dx = point.x - this.drag.startPoint.x;
    const dy = point.y - this.drag.startPoint.y;
    const dz = point.z - this.drag.startPoint.z;
    const snap = !event.shiftKey && this.snapStep > 0;
    const changes = {};
    if (this.drag.view === 'top' || this.drag.view === 'bottom') {
      changes.x = snapValue(this.drag.anchor.x + dx, this.snapStep, snap);
      changes.y = snapValue(this.drag.anchor.y + dy, this.snapStep, snap);
    } else if (this.drag.view === 'front' || this.drag.view === 'back') {
      changes.x = snapValue(this.drag.anchor.x + dx, this.snapStep, snap);
      if (!this.autoStackZ || this.freePlacementIds.has(this.drag.itemId)) {
        changes.z = snapValue(
          this.drag.anchor.z + dz / this.zDisplayScale,
          this.snapStep,
          snap,
        );
      }
    } else if (this.drag.view === 'left' || this.drag.view === 'right') {
      changes.y = snapValue(this.drag.anchor.y + dy, this.snapStep, snap);
      if (!this.autoStackZ || this.freePlacementIds.has(this.drag.itemId)) {
        changes.z = snapValue(
          this.drag.anchor.z + dz / this.zDisplayScale,
          this.snapStep,
          snap,
        );
      }
    }

    this.onDrag(this.drag.itemId, changes, {
      view: this.drag.view,
      shiftKey: event.shiftKey,
      event,
    });
    event.preventDefault();
  }


  onPointerUp(event) {
    const drag = this.drag;
    if (drag) {
      this.drag = null;
      this.canvas.releasePointerCapture?.(drag.pointerId);
      if (drag.moved) this.onDragEnd(drag.itemId, { moved: true });
    } else if (this.interactive && this.view === 'perspective' && this.pointerDown) {
      const distance = Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y);
      if (distance < 5) this.onSelect(this.pendingPick || null);
    }
    this.pointerDown = null;
    this.pendingPick = null;
  }


  onWheel(event) {
    if (this.view === 'perspective') return;
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0014);
    this.orthoCamera.zoom = clamp(this.orthoCamera.zoom * factor, 0.2, 8);
    this.orthoCamera.updateProjectionMatrix();
    this.invalidate();
  }


  worldToClient(x, y, z) {
    const point = new THREE.Vector3(x, y, z).project(this.activeCamera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + ((point.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - point.y) / 2) * rect.height,
    };
  }
}
