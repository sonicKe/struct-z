import {
  activateProject,
  createProject,
  deleteSharedComponent,
  downloadDatabase,
  downloadProjectExport,
  downloadRotationGif,
  downloadStackViewsPptx,
  duplicateProject,
  fetchAuthStatus,
  fetchProject,
  fetchProjects,
  fetchSharedComponents,
  flushSave,
  importProject,
  loadSampleProject,
  queueSave,
  resetProject,
  saveSharedComponent,
  setSaveStatusHandler,
} from './api.js';
import {
  BASE_SHAPE_TYPES,
  PALETTE,
  baseToBox,
  buildCompositeInstancesFromStack,
  clamp,
  computeStack,
  formatNumber,
  getBaseMaps,
  getCompositeDesign,
  getItemColor,
  getStackDisplay,
  getWireBondLayout,
  newId,
  normalizeForcePoints,
  normalizeSortOrders,
} from './geometry.js';
import {
  COLOR_NAME_OPTIONS,
  COMMON_COLORS,
  colorLabel,
  normalizeColor,
} from './colors.js';
import { parseBaseFile, parseCompositeBundle, readFileAsText } from './importers.js';
import { ThreeStage } from './three-stage.js';


const $ = (id) => document.getElementById(id);

const dom = {
  workspace: $('workspace'),
  projectSelect: $('project-select'),
  projectName: $('project-name'),
  newProjectBtn: $('new-project-btn'),
  saveAsProjectBtn: $('save-as-project-btn'),
  saveState: $('save-state'),
  statusMessage: $('status-message'),
  baseCount: $('base-count'),
  baseList: $('base-list'),
  baseInspector: $('base-inspector'),
  baseDims: $('base-dims'),
  baseDimensionsToggle: $('base-dimensions-toggle'),
  baseStage: $('base-stage'),
  baseSelect: $('base-select'),
  compositeSwitcher: $('composite-switcher'),
  compositeNameInput: $('composite-name-input'),
  compositeSummary: $('composite-summary'),
  compositeStage: $('composite-stage'),
  compositeBadge: $('composite-badge'),
  compositeDimensionsToggle: $('composite-dimensions-toggle'),
  instanceCount: $('instance-count'),
  instanceList: $('instance-list'),
  stackCount: $('stack-count'),
  stackSourceSelect: $('stack-source-select'),
  stackList: $('stack-list'),
  stackDetail: $('stack-detail'),
  forcePointCount: $('force-point-count'),
  forcePointList: $('force-point-list'),
  forcePointDetail: $('force-point-detail'),
  addForcePointBtn: $('add-force-point-btn'),
  stackStats: $('stack-stats'),
  stackStage: $('stack-stage'),
  stackStageWrap: $('stack-stage-wrap'),
  stackRowResizer: $('stack-row-resizer'),
  dragHint: $('drag-hint'),
  autoStackToggle: $('auto-stack-toggle'),
  stackDimensionsToggle: $('stack-dimensions-toggle'),
  dimensionFontScaleSelect: $('dimension-font-select'),
  stackZScale: $('stack-z-scale'),
  rotationGifSpeed: $('rotation-gif-speed'),
  uiFontScaleSelect: $('ui-font-scale-select'),
  stackGap: $('stack-gap'),
  stackBaseZ: $('stack-base-z'),
  snapSelect: $('snap-select'),
  coordOriginSelect: $('coord-origin-select'),
  selectAllStackBtn: $('select-all-stack-btn'),
  stackSelectionCount: $('stack-selection-count'),
  makeCompositeBtn: $('make-composite-btn'),
  viewTabs: $('view-tabs'),
  projectFileInput: $('project-file-input'),
  baseFileInput: $('base-file-input'),
  compositeFileInput: $('composite-file-input'),
  addInstanceBtn: $('add-instance-btn'),
  duplicateBaseBtn: $('duplicate-base-btn'),
  newBaseShape: $('new-base-shape'),
  sharedLibraryBtn: $('shared-library-btn'),
  sharedCompositeBtn: $('shared-composite-btn'),
  baseSharedBtn: $('base-shared-btn'),
  stackSharedBtn: $('stack-shared-btn'),
  sharedLibraryCount: $('shared-library-count'),
  sharedBaseCount: $('shared-base-count'),
  sharedCompositeCount: $('shared-composite-count'),
  sharedStackCount: $('shared-stack-count'),
};

const app = {
  snapshot: null,
  user: null,
  projects: [],
  sharedComponents: [],
  sharedLibraryFilter: 'all',
  sharedLibraryIntent: 'all',
  sharedStackName: null,
  ui: {
    baseId: null,
    compositeId: null,
    instanceId: null,
    stackId: null,
    stackSelection: new Set(),
    forcePointId: null,
    view: 'perspective',
    snap: 0.25,
    coordOrigin: 'center',
    showDimensions: false,
    dimensionFontScale: 1,
    uiFontScale: 1.25,
    stackZScale: 1,
  },
  stages: {},
  empty: {},
  lastSaveError: '',
};


const BASE_SHAPE_LABELS = {
  box: '矩形体',
  cylinder: '圆柱体',
  sphere: '球体',
  wirebond: '键合线',
};


function normalizedBaseShape(base) {
  return BASE_SHAPE_TYPES.includes(base?.shapeType) ? base.shapeType : 'box';
}


function baseShapeLabel(base) {
  return BASE_SHAPE_LABELS[normalizedBaseShape(base)] || BASE_SHAPE_LABELS.box;
}


function baseDisplayDimensions(base) {
  if (normalizedBaseShape(base) !== 'wirebond') {
    return { length: base.length, width: base.width, height: base.height };
  }
  const layout = getWireBondLayout(base);
  return { length: layout.width, width: layout.depth, height: layout.height };
}


function baseDimensionText(base) {
  const dimensions = baseDisplayDimensions(base);
  return `${formatNumber(dimensions.length)} × ${formatNumber(dimensions.width)} × ${formatNumber(dimensions.height)}`;
}


function wirePointText(point) {
  return `(${formatNumber(point.x)}, ${formatNumber(point.y)}, ${formatNumber(point.z)})`;
}


function baseDetailText(base) {
  if (normalizedBaseShape(base) === 'wirebond') {
    const layout = getWireBondLayout(base);
    return `键合线 · ${wirePointText(layout.rawStart)} → ${wirePointText(layout.rawEnd)} · 线径 ${formatNumber(layout.diameter)}`;
  }
  return `${baseShapeLabel(base)} · ${baseDimensionText(base)}`;
}


function wireEndpointRow(prefix, label, point) {
  return `
    <div class="wire-endpoint-row">
      <span class="wire-endpoint-label">${label}</span>
      <label class="coord-field"><span>X</span><input type="number" step="0.1" data-wire-point="${prefix}" data-wire-axis="x" value="${formatNumber(point.x, 3)}" /></label>
      <label class="coord-field"><span>Y</span><input type="number" step="0.1" data-wire-point="${prefix}" data-wire-axis="y" value="${formatNumber(point.y, 3)}" /></label>
      <label class="coord-field"><span>Z</span><input type="number" min="0" step="0.1" data-wire-point="${prefix}" data-wire-axis="z" value="${formatNumber(point.z, 3)}" /></label>
    </div>
  `;
}


function wireEndpointFields(layout) {
  return `
    <div class="wire-endpoint-panel">
      <div class="wire-endpoint-head">
        <strong>两端坐标</strong>
        <span>X / Y 相对构件中心，Z 从底面起算</span>
      </div>
      ${wireEndpointRow('start', '起点', layout.rawStart)}
      ${wireEndpointRow('end', '终点', layout.rawEnd)}
      <p class="color-hint">弧线从起点向上拱起并落向终点；弧高以较高一端为基准额外向上抬升。</p>
    </div>
  `;
}


function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}


function setStatus(message) {
  dom.statusMessage.textContent = message;
}


function toast(message, type = '', duration = 2600) {
  const stack = $('toast-stack');
  const item = document.createElement('div');
  item.className = `toast ${type ? `is-${type}` : ''}`;
  item.textContent = message;
  stack.appendChild(item);
  window.setTimeout(() => {
    item.style.opacity = '0';
    item.style.transform = 'translateY(4px)';
    window.setTimeout(() => item.remove(), 220);
  }, duration);
}


function confirmDialog({ title, message, confirmLabel = '确认', danger = false }) {
  return new Promise((resolve) => {
    const root = $('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop" role="presentation">
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div class="modal-kicker">STRUCT.Z / CONFIRM</div>
          <h3 id="modal-title">${escapeHtml(title)}</h3>
          <p>${escapeHtml(message)}</p>
          <div class="modal-actions">
            <button class="btn btn-soft" type="button" data-modal="cancel">取消</button>
            <button class="btn ${danger ? 'btn-accent' : 'btn-primary'}" type="button" data-modal="ok">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>
      </div>
    `;
    const close = (value) => {
      root.innerHTML = '';
      resolve(value);
    };
    root.querySelector('[data-modal="cancel"]').addEventListener('click', () => close(false));
    root.querySelector('[data-modal="ok"]').addEventListener('click', () => close(true));
    root.querySelector('.modal-backdrop').addEventListener('click', (event) => {
      if (event.target.classList.contains('modal-backdrop')) close(false);
    });
    root.querySelector('[data-modal="ok"]').focus();
  });
}


function showLoading() {
  const screen = document.createElement('div');
  screen.className = 'loading-screen';
  screen.innerHTML = `
    <div class="loading-mark">
      <div class="loading-cubes"><i></i><i></i><i></i></div>
      <span>LOADING / STRUCT.Z</span>
    </div>
  `;
  document.body.appendChild(screen);
  return screen;
}


function createStageEmpty(container, title, text) {
  const empty = document.createElement('div');
  empty.className = 'stage-empty';
  empty.innerHTML = `<div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></div>`;
  container.appendChild(empty);
  return empty;
}


function setEmpty(empty, visible) {
  if (empty) empty.style.display = visible ? 'grid' : 'none';
}


function setupStages() {
  app.stages.base = new ThreeStage(dom.baseStage, {
    orbit: true,
    axes: true,
    interactive: false,
  });
  app.stages.composite = new ThreeStage(dom.compositeStage, {
    orbit: true,
    axes: true,
    interactive: true,
    onSelect: (instanceId) => {
      if (!instanceId) return;
      app.ui.instanceId = instanceId;
      renderCompositeInstances();
      renderCompositePreview();
    },
  });
  app.stages.stack = new ThreeStage(dom.stackStage, {
    orbit: true,
    axes: true,
    interactive: true,
    onSelect: (itemId) => {
      app.ui.stackId = itemId;
      renderStackList();
      renderStackDetail();
      renderStackStage(false);
    },
    onDrag: handleStackDrag,
    onDragEnd: () => {
      queueSnapshotSave();
      setStatus('堆叠位置已更新，Z 已重新计算');
    },
  });

  app.empty.base = createStageEmpty(dom.baseStage, '等待一个构件', '输入长、宽、高后，这里会立即生成矩形结构。');
  app.empty.composite = createStageEmpty(dom.compositeStage, '组合从这里开始', '先创建组合，再把基础构件作为实例加入。');
  app.empty.stack = createStageEmpty(dom.stackStage, '堆叠场为空', '加入组合结构后，X/Y 决定落点，Z 自动计算。');
}


function setupSaveStatus() {
  setSaveStatusHandler((status, detail) => {
    if (status === 'saving') {
      dom.saveState.className = 'save-state is-saving';
      dom.saveState.innerHTML = '<i></i><span>保存中</span>';
      return;
    }
    if (status === 'error') {
      dom.saveState.className = 'save-state is-error';
      dom.saveState.innerHTML = '<i></i><span>保存失败</span>';
      dom.saveState.title = detail || '保存失败';
      if (detail && detail !== app.lastSaveError) {
        app.lastSaveError = detail;
        toast(`保存失败：${detail}`, 'error', 4200);
      }
      return;
    }
    app.lastSaveError = '';
    dom.saveState.className = 'save-state is-saved';
    dom.saveState.innerHTML = '<i></i><span>已保存</span>';
    if (detail && app.snapshot) app.snapshot.project.updatedAt = detail;
  });
}


function queueSnapshotSave({ recompute = true } = {}) {
  if (!app.snapshot) return;
  if (recompute) computeStack(app.snapshot);
  queueSave(app.snapshot);
}


function syncDimensionToggles() {
  for (const toggle of [
    dom.baseDimensionsToggle,
    dom.compositeDimensionsToggle,
    dom.stackDimensionsToggle,
  ]) {
    if (toggle) toggle.checked = Boolean(app.ui.showDimensions);
  }
}


const DIMENSION_FONT_SCALES = [0.75, 1, 1.25, 1.5, 2];
const UI_FONT_SCALES = [1, 1.15, 1.25, 1.4, 1.55, 1.7];
const DEFAULT_UI_FONT_SCALE = 1.25;
const STACK_Z_SCALE_MIN = 0.05;
const STACK_Z_SCALE_MAX = 10;


function normalizeStackZScale(value) {
  const scale = Number(value);
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return clamp(scale, STACK_Z_SCALE_MIN, STACK_Z_SCALE_MAX);
}


function syncStackZScaleControl() {
  if (!dom.stackZScale) return;
  dom.stackZScale.value = String(Math.round(app.ui.stackZScale * 100));
}


function setStackZScale(value, { fit = false } = {}) {
  const next = normalizeStackZScale(value);
  const changed = Math.abs(next - app.ui.stackZScale) > 1e-9;
  app.ui.stackZScale = next;
  localStorage.setItem('structz-stack-z-scale', String(next));
  syncStackZScaleControl();
  if (changed) renderStackStage(fit);
}


function normalizeDimensionFontScale(value) {
  const scale = Number(value);
  return DIMENSION_FONT_SCALES.includes(scale) ? scale : 1;
}


function syncDimensionFontScaleControl() {
  if (dom.dimensionFontScaleSelect) {
    dom.dimensionFontScaleSelect.value = String(app.ui.dimensionFontScale);
  }
}


function setDimensionFontScale(value) {
  app.ui.dimensionFontScale = normalizeDimensionFontScale(value);
  localStorage.setItem('structz-dimension-font-scale', String(app.ui.dimensionFontScale));
  syncDimensionFontScaleControl();
  renderBasePreview(true);
  renderCompositePreview(true);
  renderStackStage(true);
  setStatus(`XY 尺寸标注字号已设为 ${Math.round(app.ui.dimensionFontScale * 100)}%`);
}


function setDimensionsVisible(visible) {
  app.ui.showDimensions = Boolean(visible);
  localStorage.setItem('structz-dimensions', app.ui.showDimensions ? '1' : '0');
  syncDimensionToggles();
  renderBasePreview(true);
  renderCompositePreview(true);
  renderStackStage(true);
  setStatus(app.ui.showDimensions ? '已显示启用实例的 XY 尺寸标注' : '已全局隐藏 XY 尺寸标注');
}


function bindDimensionControls() {
  for (const toggle of [
    dom.baseDimensionsToggle,
    dom.compositeDimensionsToggle,
    dom.stackDimensionsToggle,
  ]) {
    toggle?.addEventListener('change', () => setDimensionsVisible(toggle.checked));
  }
  dom.dimensionFontScaleSelect?.addEventListener('change', () => {
    setDimensionFontScale(dom.dimensionFontScaleSelect.value);
  });
}


function normalizeUIFontScale(value) {
  const scale = Number(value);
  return UI_FONT_SCALES.includes(scale) ? scale : DEFAULT_UI_FONT_SCALE;
}


function syncUIFontScaleControl() {
  if (dom.uiFontScaleSelect) {
    dom.uiFontScaleSelect.value = String(app.ui.uiFontScale);
  }
}


function applyUIFontScale(value, { persist = false, announce = false } = {}) {
  app.ui.uiFontScale = normalizeUIFontScale(value);
  document.documentElement.style.setProperty('--ui-font-scale', String(app.ui.uiFontScale));
  if (persist) {
    localStorage.setItem('structz-ui-font-scale', String(app.ui.uiFontScale));
  }
  syncUIFontScaleControl();
  window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  if (announce) {
    setStatus(`界面字号已设为 ${Math.round(app.ui.uiFontScale * 100)}%`);
  }
}


function bindUIFontControls() {
  dom.uiFontScaleSelect?.addEventListener('change', () => {
    applyUIFontScale(dom.uiFontScaleSelect.value, { persist: true, announce: true });
  });
}


function setupSplitters() {
  const splitters = [...document.querySelectorAll('[data-splitter]')];
  const savedLeft = Number(localStorage.getItem('structz-left')) || 334;
  const savedMid = Number(localStorage.getItem('structz-mid')) || 430;
  document.documentElement.style.setProperty('--col-left', `${savedLeft}px`);
  document.documentElement.style.setProperty('--col-mid', `${savedMid}px`);

  for (const splitter of splitters) {
    splitter.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      splitter.setPointerCapture(event.pointerId);
      splitter.classList.add('is-dragging');
      const index = Number(splitter.dataset.splitter);
      const startX = event.clientX;
      const startLeft = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--col-left'));
      const startMid = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--col-mid'));

      const move = (moveEvent) => {
        const delta = moveEvent.clientX - startX;
        if (index === 0) {
          const next = clamp(startLeft + delta, 270, 460);
          document.documentElement.style.setProperty('--col-left', `${next}px`);
          localStorage.setItem('structz-left', String(Math.round(next)));
        } else {
          const next = clamp(startMid + delta, 350, 620);
          document.documentElement.style.setProperty('--col-mid', `${next}px`);
          localStorage.setItem('structz-mid', String(Math.round(next)));
        }
      };
      const up = () => {
        splitter.classList.remove('is-dragging');
        splitter.removeEventListener('pointermove', move);
        splitter.removeEventListener('pointerup', up);
        splitter.removeEventListener('pointercancel', up);
      };
      splitter.addEventListener('pointermove', move);
      splitter.addEventListener('pointerup', up);
      splitter.addEventListener('pointercancel', up);
    });
  }
}


function setupStackRowResizer() {
  const resizer = dom.stackRowResizer;
  const stageWrap = dom.stackStageWrap;
  if (!resizer || !stageWrap) return;
  const body = resizer.parentElement;
  const inspector = resizer.nextElementSibling;
  if (!body || !inspector) return;
  const storageKey = 'structz-stack-stage-height';
  let frame = 0;

  const limits = () => {
    const reserved = [...body.children]
      .filter((child) => child !== stageWrap && child !== resizer && child !== inspector)
      .reduce((total, child) => total + child.getBoundingClientRect().height, 0);
    const available = Math.max(300, body.clientHeight - reserved - resizer.offsetHeight);
    const minimum = Math.max(150, Math.min(240, available * 0.25));
    return { minimum, maximum: Math.max(minimum + 80, available - 170) };
  };

  const applyHeight = (height) => {
    const { minimum, maximum } = limits();
    const next = Math.round(clamp(height, minimum, maximum));
    body.style.setProperty('--stack-stage-height', `${next}px`);
    window.requestAnimationFrame(() => app.stages.stack?.resize());
    return next;
  };

  const saved = Number(localStorage.getItem(storageKey));
  if (Number.isFinite(saved) && saved > 0) {
    window.requestAnimationFrame(() => applyHeight(saved));
  }

  resizer.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    resizer.setPointerCapture(event.pointerId);
    resizer.classList.add('is-dragging');
    const startY = event.clientY;
    const startHeight = stageWrap.getBoundingClientRect().height;
    const move = (moveEvent) => {
      const next = applyHeight(startHeight + moveEvent.clientY - startY);
      localStorage.setItem(storageKey, String(next));
    };
    const up = () => {
      resizer.classList.remove('is-dragging');
      resizer.removeEventListener('pointermove', move);
      resizer.removeEventListener('pointerup', up);
      resizer.removeEventListener('pointercancel', up);
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up);
    resizer.addEventListener('pointercancel', up);
  });

  window.addEventListener('resize', () => {
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      const current = stageWrap.getBoundingClientRect().height;
      const next = applyHeight(current);
      localStorage.setItem(storageKey, String(next));
    });
  });
}


function selectedBase() {
  return app.snapshot?.baseStructures.find((base) => base.id === app.ui.baseId) || null;
}


function selectedComposite() {
  return app.snapshot?.compositeStructures.find((item) => item.id === app.ui.compositeId) || null;
}


function selectedInstance() {
  return selectedComposite()?.instances.find((item) => item.id === app.ui.instanceId) || null;
}


function selectedStackItem() {
  return app.snapshot?.stackScene.items.find((item) => item.id === app.ui.stackId) || null;
}


function selectedForcePoint() {
  return app.snapshot?.stackScene.forcePoints.find(
    (point) => point.id === app.ui.forcePointId,
  ) || null;
}


function selectedStackItems() {
  if (!app.snapshot) return [];
  const selected = app.ui.stackSelection;
  return [...app.snapshot.stackScene.items]
    .filter((item) => selected.has(item.id))
    .sort((a, b) => (Number(a.stackOrder) || 0) - (Number(b.stackOrder) || 0));
}


function stackItemContainsWirebond(item) {
  if (!item || !app.snapshot) return false;
  const { bases, composites } = getBaseMaps(app.snapshot);
  if (item.sourceType === 'base') {
    return normalizedBaseShape(bases.get(item.sourceId)) === 'wirebond';
  }
  const composite = composites.get(item.sourceId);
  return Boolean(composite?.instances.some(
    (instance) => normalizedBaseShape(bases.get(instance.baseStructureId)) === 'wirebond',
  ));
}


function stackCoordModeLabel() {
  return app.ui.coordOrigin === 'zero' ? '投影左下角 0 点' : '结构中心点';
}


function displayForceCoord(point, axis) {
  const value = Number(point?.[axis]) || 0;
  const bounds = getStackDisplay(app.snapshot).bounds;
  if (app.ui.coordOrigin !== 'zero' || !bounds) return value;
  return value - (axis === 'x' ? bounds.minX : bounds.minY);
}


function storedForceCoord(axis, displayedValue) {
  const value = Number(displayedValue) || 0;
  const bounds = getStackDisplay(app.snapshot).bounds;
  if (app.ui.coordOrigin !== 'zero' || !bounds) return value;
  return value + (axis === 'x' ? bounds.minX : bounds.minY);
}


function displayStackCoord(item, metric, axis) {
  const value = Number(item[axis]) || 0;
  if (app.ui.coordOrigin !== 'zero' || !metric?.valid) return value;
  return value - (axis === 'x' ? metric.width : metric.depth) / 2;
}


function storedStackCoord(metric, axis, displayedValue) {
  if (app.ui.coordOrigin !== 'zero' || !metric?.valid) return displayedValue;
  return displayedValue + (axis === 'x' ? metric.width : metric.depth) / 2;
}


function ensureSelections() {
  const { snapshot, ui } = app;
  if (!snapshot) return;
  if (!snapshot.baseStructures.some((item) => item.id === ui.baseId)) {
    ui.baseId = snapshot.baseStructures[0]?.id || null;
  }
  if (!snapshot.compositeStructures.some((item) => item.id === ui.compositeId)) {
    ui.compositeId = snapshot.compositeStructures[0]?.id || null;
  }
  const composite = selectedComposite();
  if (!composite?.instances.some((item) => item.id === ui.instanceId)) {
    ui.instanceId = composite?.instances[0]?.id || null;
  }
  if (!snapshot.stackScene.items.some((item) => item.id === ui.stackId)) {
    ui.stackId = snapshot.stackScene.items[0]?.id || null;
  }
  if (!snapshot.stackScene.forcePoints.some((point) => point.id === ui.forcePointId)) {
    ui.forcePointId = snapshot.stackScene.forcePoints[0]?.id || null;
  }
  const stackIds = new Set(snapshot.stackScene.items.map((item) => item.id));
  for (const id of [...ui.stackSelection]) {
    if (!stackIds.has(id)) ui.stackSelection.delete(id);
  }
}


function hydrate(snapshot, { save = true } = {}) {
  snapshot.baseStructures = snapshot.baseStructures || [];
  snapshot.compositeStructures = snapshot.compositeStructures || [];
  snapshot.stackScene = snapshot.stackScene || {
    id: 'main-scene',
    name: '主堆叠场',
    autoStackZ: true,
    baseZ: 0,
    stackGap: 0,
    items: [],
  };
  snapshot.stackScene.items = snapshot.stackScene.items || [];
  snapshot.stackScene.forcePoints = normalizeForcePoints(snapshot.stackScene.forcePoints || []);
  snapshot.stackScene.forceGrayscale = Boolean(snapshot.stackScene.forceGrayscale);
  snapshot.stackScene.forceOpacity = clamp(
    Number(snapshot.stackScene.forceOpacity) || 1,
    0.1,
    1,
  );
  snapshot.project = snapshot.project || { id: 'main', name: '未命名结构研究' };

  for (const item of snapshot.stackScene.items) {
    if (item.visible === undefined) item.visible = true;
    if (item.mirrorX === undefined) item.mirrorX = false;
    if (item.mirrorY === undefined) item.mirrorY = false;
    if (item.rotationZ === undefined) item.rotationZ = 0;
    if (item.showDimensions === undefined) item.showDimensions = true;
    if (item.freePlacement === undefined) item.freePlacement = false;
  }

  for (const base of snapshot.baseStructures) {
    base.shapeType = normalizedBaseShape(base);
  }

  normalizeSortOrders(snapshot.baseStructures);
  normalizeSortOrders(snapshot.compositeStructures);
  for (const composite of snapshot.compositeStructures) {
    composite.instances = composite.instances || [];
    normalizeSortOrders(composite.instances);
  }
  normalizeSortOrders(snapshot.stackScene.items, 'stackOrder');
  app.snapshot = snapshot;
  app.sharedStackName = null;
  ensureSelections();
  computeStack(app.snapshot);
  renderAll();
  if (save) queueSnapshotSave();
}


function renderAll() {
  ensureSelections();
  syncDimensionToggles();
  syncSharedLibraryBadges();
  renderProjectChrome();
  renderBaseList();
  renderBaseForm();
  renderBasePreview(true);
  renderCompositeSwitcher();
  renderBaseSelector();
  renderCompositeInstances();
  renderCompositePreview(true);
  renderStackControls();
  renderStackSourceSelect();
  renderForcePoints();
  renderStackList();
  renderStackDetail();
  renderStackStage(true);
}


function renderProjectChrome() {
  dom.projectName.value = app.snapshot.project.name;
  dom.baseCount.textContent = String(app.snapshot.baseStructures.length);
  dom.instanceCount.textContent = String(selectedComposite()?.instances.length || 0);
  dom.stackCount.textContent = String(app.snapshot.stackScene.items.length);
  renderProjectSelector();
}


function renderProjectSelector() {
  const activeId = app.snapshot?.project?.id;
  const projects = [...app.projects];
  if (activeId && !projects.some((project) => project.id === activeId)) {
    projects.unshift({ id: activeId, name: app.snapshot.project.name });
  }
  dom.projectSelect.innerHTML = projects
    .map((project) => `
      <option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>
    `)
    .join('');
  if (activeId) dom.projectSelect.value = activeId;
}


async function refreshProjects() {
  const payload = await fetchProjects();
  app.projects = payload.projects || [];
  renderProjectSelector();
}


async function refreshSharedComponents() {
  const payload = await fetchSharedComponents();
  app.sharedComponents = payload.components || [];
  syncSharedLibraryBadges();
}


function syncSharedLibraryBadges() {
  const components = app.sharedComponents || [];
  const baseCount = components.filter((component) => component.kind === 'base').length;
  const compositeCount = components.filter((component) => component.kind === 'composite').length;
  const stackCount = components.filter((component) => component.kind === 'stack').length;
  if (dom.sharedLibraryCount) dom.sharedLibraryCount.textContent = String(components.length);
  if (dom.sharedBaseCount) dom.sharedBaseCount.textContent = String(baseCount);
  if (dom.sharedCompositeCount) dom.sharedCompositeCount.textContent = String(compositeCount);
  if (dom.sharedStackCount) dom.sharedStackCount.textContent = String(stackCount);
  if (dom.sharedLibraryBtn) {
    dom.sharedLibraryBtn.title = `浏览公共共享库：${baseCount} 个基础构件，${compositeCount} 个组合结构，${stackCount} 个堆叠`;
  }
}


function nextUniqueName(name, existingNames) {
  if (!existingNames.has(name)) return name;
  let suffix = 2;
  while (existingNames.has(`${name} ${suffix}`)) suffix += 1;
  return `${name} ${suffix}`;
}


function nextProjectName(prefix) {
  const names = new Set(app.projects.map((project) => project.name));
  let index = app.projects.length + 1;
  let name = `${prefix} ${String(index).padStart(2, '0')}`;
  while (names.has(name)) {
    index += 1;
    name = `${prefix} ${String(index).padStart(2, '0')}`;
  }
  return name;
}


async function switchProject(projectId) {
  if (!projectId || projectId === app.snapshot.project.id) return;
  dom.projectSelect.disabled = true;
  try {
    await flushSave();
    const snapshot = await activateProject(projectId);
    await refreshProjects();
    hydrate(snapshot, { save: false });
    toast(`已打开“${snapshot.project.name}”`, 'success');
  } catch (error) {
    renderProjectSelector();
    toast(`项目切换失败：${error.message}`, 'error', 5000);
  } finally {
    dom.projectSelect.disabled = false;
  }
}


async function createNewProject() {
  dom.newProjectBtn.disabled = true;
  try {
    await flushSave();
    const snapshot = await createProject(nextProjectName('新项目'));
    await refreshProjects();
    hydrate(snapshot, { save: false });
    toast('已创建空白项目，可直接修改项目名称', 'success', 3600);
  } catch (error) {
    toast(`新建项目失败：${error.message}`, 'error', 5000);
  } finally {
    dom.newProjectBtn.disabled = false;
  }
}


async function saveProjectCopy() {
  dom.saveAsProjectBtn.disabled = true;
  try {
    await flushSave();
    const snapshot = await duplicateProject(nextProjectName(`${app.snapshot.project.name} 副本`));
    await refreshProjects();
    hydrate(snapshot, { save: false });
    toast(`已另存为“${snapshot.project.name}”`, 'success', 3600);
  } catch (error) {
    toast(`另存项目失败：${error.message}`, 'error', 5000);
  } finally {
    dom.saveAsProjectBtn.disabled = false;
  }
}


function sharedComponentMarkup(filter = app.sharedLibraryFilter) {
  const components = app.sharedComponents.filter((component) => (
    filter === 'all'
      ? true
      : component.kind === filter
  ));
  if (!components.length) {
    const emptyText = filter === 'base'
      ? '共享库中还没有基础构件。可在上方“存入共享库”区域上传当前构件。'
      : filter === 'composite'
        ? '共享库中还没有组合结构。可在上方“存入共享库”区域上传当前组合。'
        : filter === 'stack'
          ? '共享库中还没有堆叠。可在上方“存入共享库”区域上传当前堆叠场。'
          : '共享库还是空的。可上传基础构件、组合结构或完整堆叠场。';
    return `<div class="shared-empty">${emptyText}</div>`;
  }
  return components
    .map((component) => {
      const isComposite = component.kind === 'composite';
      const isStack = component.kind === 'stack';
      const owner = component.ownerName || '未知账号';
      const ownerLabel = component.editable ? `${owner} · 我的` : owner;
      const instanceCount = component.compositeStructure?.instances?.length || 0;
      const dependencyCount = component.baseStructures?.length || 0;
      const kindLabel = isStack ? '堆叠' : isComposite ? '组合结构' : '基础构件';
      const tagClass = isStack ? 'is-stack' : isComposite ? 'is-composite' : '';
      const addLabel = isStack
        ? '加入当前堆叠'
        : isComposite
          ? '加入项目（含依赖）'
          : '加入当前项目';
      let detail;
      if (isStack) {
        detail = `堆叠 · ${component.stackScene?.items?.length || 0} 个实例 · ${component.compositeStructures?.length || 0} 个组合 · ${dependencyCount} 个依赖 · ${formatNumber(component.length)} × ${formatNumber(component.width)} × ${formatNumber(component.height)}`;
      } else if (isComposite) {
        detail = `组合 · ${instanceCount} 个实例 · ${dependencyCount} 个依赖 · ${formatNumber(component.length)} × ${formatNumber(component.width)} × ${formatNumber(component.height)}`;
      } else {
        detail = `${escapeHtml(BASE_SHAPE_LABELS[component.shapeType] || BASE_SHAPE_LABELS.box)} · ${formatNumber(component.length)} × ${formatNumber(component.width)} × ${formatNumber(component.height)}`;
      }
      return `
        <div class="shared-item ${component.editable ? 'is-owned' : ''}" data-shared-kind="${component.kind}">
          <span class="object-swatch" style="--swatch:${escapeHtml(component.color)}"></span>
          <span class="shared-item-copy">
            <strong>${escapeHtml(component.name)} <em class="shared-kind-tag ${tagClass}">${kindLabel}</em> <em class="shared-owner-tag">${escapeHtml(ownerLabel)}</em></strong>
            <span>${detail}</span>
          </span>
          <span class="shared-item-actions">
            <button class="btn btn-shared-add" type="button" data-add-shared="${escapeHtml(component.id)}">${addLabel}</button>
            <button class="shared-item-action" type="button" data-download-shared="${escapeHtml(component.id)}" title="下载为 JSON 文件">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v9m0 0 3-3m-3 3-3-3M4 15.5h12"/></svg>
              下载
            </button>
            ${component.editable ? `<button class="shared-item-action is-danger" type="button" data-delete-shared="${escapeHtml(component.id)}" title="从共享库删除">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 3.5h4M6 6l.7 10h6.6L14 6"/></svg>
              删除
            </button>` : ''}
          </span>
        </div>
      `;
    })
    .join('');
}


function sharedNameState(name, kind) {
  const lookup = String(name || '').trim().toLocaleLowerCase();
  if (!lookup) return { match: null, existing: false, conflict: false };
  const match = app.sharedComponents.find(
    (component) => String(component.name || '').trim().toLocaleLowerCase() === lookup,
  ) || null;
  if (!match) return { match: null, existing: false, conflict: false };
  const sameKind = match.kind === kind;
  return {
    match,
    existing: Boolean(match.editable && sameKind),
    conflict: !match.editable || !sameKind,
  };
}


function defaultSharedStackName() {
  const projectName = String(app.snapshot?.project?.name || '未命名项目').trim();
  return `${projectName} · 堆叠`.slice(0, 120);
}


function sharedPayloadBase(base) {
  return {
    id: base.id,
    name: base.name,
    length: Number(base.length),
    width: Number(base.width),
    height: Number(base.height),
    color: base.color,
    shapeType: normalizedBaseShape(base),
    notes: base.notes || '',
    sortOrder: Number(base.sortOrder) || 0,
    ...(base.wireStart && base.wireEnd
      ? {
          wireStart: { ...base.wireStart },
          wireEnd: { ...base.wireEnd },
        }
      : {}),
  };
}


function sharedCompositePayload(composite) {
  const instances = composite?.instances || [];
  if (!instances.length) throw new Error('当前组合结构没有实例');
  const baseById = new Map(app.snapshot.baseStructures.map((base) => [base.id, base]));
  const dependencyIds = [...new Set(instances.map((instance) => instance.baseStructureId))];
  const baseStructures = dependencyIds.map((id) => {
    const base = baseById.get(id);
    if (!base) throw new Error('组合结构引用了不存在的基础构件');
    return sharedPayloadBase(base);
  });
  return {
    kind: 'composite',
    name: composite.name,
    notes: composite.description || '',
    baseStructures,
    compositeStructure: {
      id: composite.id,
      name: composite.name,
      description: composite.description || '',
      instances: instances.map((instance, index) => ({
        id: instance.id,
        name: instance.name,
        baseStructureId: instance.baseStructureId,
        x: Number(instance.x) || 0,
        y: Number(instance.y) || 0,
        z: Number(instance.z) || 0,
        rotationZ: Number(instance.rotationZ) || 0,
        sortOrder: index,
      })),
      sortOrder: 0,
    },
  };
}


function sharedStackPayload(name) {
  const scene = app.snapshot?.stackScene;
  if (!scene?.items?.length) throw new Error('当前堆叠场为空');
  const baseById = new Map(app.snapshot.baseStructures.map((base) => [base.id, base]));
  const compositeById = new Map(
    app.snapshot.compositeStructures.map((composite) => [composite.id, composite]),
  );
  const baseIds = new Set();
  const compositeIds = new Set();

  for (const item of scene.items) {
    if (item.sourceType === 'base') {
      if (!baseById.has(item.sourceId)) {
        throw new Error(`堆叠项“${item.name}”引用了不存在的基础构件`);
      }
      baseIds.add(item.sourceId);
      continue;
    }
    const composite = compositeById.get(item.sourceId);
    if (!composite) {
      throw new Error(`堆叠项“${item.name}”引用了不存在的组合结构`);
    }
    compositeIds.add(composite.id);
    for (const instance of composite.instances) {
      if (!baseById.has(instance.baseStructureId)) {
        throw new Error(`组合“${composite.name}”缺少依赖基础构件`);
      }
      baseIds.add(instance.baseStructureId);
    }
  }

  return {
    kind: 'stack',
    name,
    notes: `包含 ${scene.items.length} 个堆叠实例`,
    baseStructures: app.snapshot.baseStructures
      .filter((base) => baseIds.has(base.id))
      .map(sharedPayloadBase),
    compositeStructures: app.snapshot.compositeStructures
      .filter((composite) => compositeIds.has(composite.id))
      .map((composite, compositeIndex) => ({
        id: composite.id,
        name: composite.name,
        description: composite.description || '',
        sortOrder: compositeIndex,
        instances: composite.instances.map((instance, index) => ({
          id: instance.id,
          name: instance.name,
          baseStructureId: instance.baseStructureId,
          x: Number(instance.x) || 0,
          y: Number(instance.y) || 0,
          z: Number(instance.z) || 0,
          rotationZ: Number(instance.rotationZ) || 0,
          sortOrder: index,
        })),
      })),
    stackScene: {
      id: scene.id,
      name: scene.name || '主堆叠场',
      autoStackZ: scene.autoStackZ !== false,
      baseZ: Number(scene.baseZ) || 0,
      stackGap: Number(scene.stackGap) || 0,
      items: scene.items.map((item, index) => ({
        id: item.id,
        name: item.name,
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        x: Number(item.x) || 0,
        y: Number(item.y) || 0,
        z: Number(item.z) || 0,
        rotationZ: Number(item.rotationZ) || 0,
        mirrorX: Boolean(item.mirrorX),
        mirrorY: Boolean(item.mirrorY),
        visible: item.visible !== false,
        showDimensions: item.showDimensions !== false,
        stackOrder: index,
      })),
    },
  };
}


function sameWirePoint(target, source) {
  const targetHasPoint = target && Number.isFinite(Number(target.x));
  const sourceHasPoint = source && Number.isFinite(Number(source.x));
  if (targetHasPoint !== sourceHasPoint) return false;
  if (!targetHasPoint) return true;
  return ['x', 'y', 'z'].every(
    (axis) => Math.abs(Number(target[axis]) - Number(source[axis])) < 1e-6,
  );
}


function sameSharedBase(target, source) {
  return target.name === source.name
    && Math.abs(Number(target.length) - Number(source.length)) < 1e-6
    && Math.abs(Number(target.width) - Number(source.width)) < 1e-6
    && Math.abs(Number(target.height) - Number(source.height)) < 1e-6
    && String(target.color || '').toUpperCase() === String(source.color || '').toUpperCase()
    && normalizedBaseShape(target) === normalizedBaseShape(source)
    && sameWirePoint(target.wireStart, source.wireStart)
    && sameWirePoint(target.wireEnd, source.wireEnd);
}


function materializeSharedBases(sourceBases) {
  const existingBaseNames = new Set(app.snapshot.baseStructures.map((base) => base.name));
  const baseIdMap = new Map();
  const addedBases = [];

  for (const sourceBase of sourceBases || []) {
    let target = [...app.snapshot.baseStructures, ...addedBases].find(
      (candidate) => sameSharedBase(candidate, sourceBase),
    ) || null;
    if (!target) {
      const name = nextUniqueName(sourceBase.name, existingBaseNames);
      existingBaseNames.add(name);
      target = {
        id: newId('base'),
        name,
        length: Number(sourceBase.length),
        width: Number(sourceBase.width),
        height: Number(sourceBase.height),
        color: sourceBase.color,
        shapeType: normalizedBaseShape(sourceBase),
        notes: sourceBase.notes || '',
        sortOrder: app.snapshot.baseStructures.length + addedBases.length,
        ...(sourceBase.wireStart && sourceBase.wireEnd
          ? {
              wireStart: { ...sourceBase.wireStart },
              wireEnd: { ...sourceBase.wireEnd },
            }
          : {}),
      };
      addedBases.push(target);
    }
    baseIdMap.set(sourceBase.id, target.id);
  }
  return { baseIdMap, addedBases };
}


function sameSharedCompositeDesign(target, source, baseIdMap) {
  if (target.name !== source.name || target.instances.length !== source.instances.length) {
    return false;
  }
  const targetInstances = [...target.instances].sort(
    (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0),
  );
  const sourceInstances = [...source.instances].sort(
    (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0),
  );
  return sourceInstances.every((instance, index) => {
    const targetInstance = targetInstances[index];
    const mappedBaseId = baseIdMap.get(instance.baseStructureId);
    return Boolean(mappedBaseId)
      && targetInstance.name === instance.name
      && targetInstance.baseStructureId === mappedBaseId
      && Math.abs(Number(targetInstance.x) - Number(instance.x)) < 1e-6
      && Math.abs(Number(targetInstance.y) - Number(instance.y)) < 1e-6
      && Math.abs(Number(targetInstance.z) - Number(instance.z)) < 1e-6
      && Math.abs(Number(targetInstance.rotationZ) - Number(instance.rotationZ)) < 1e-6;
  });
}


function materializeSharedCompositeSet(sourceComposites, baseIdMap, { reuseExisting = true } = {}) {
  const compositeIdMap = new Map();
  const addedComposites = [];
  const existingNames = new Set(
    app.snapshot.compositeStructures.map((composite) => composite.name),
  );

  for (const source of sourceComposites || []) {
    let target = null;
    if (reuseExisting) {
      target = [...app.snapshot.compositeStructures, ...addedComposites].find(
        (candidate) => sameSharedCompositeDesign(candidate, source, baseIdMap),
      ) || null;
    }
    if (!target) {
      const instances = source.instances.map((instance, index) => {
        const mappedBaseId = baseIdMap.get(instance.baseStructureId);
        if (!mappedBaseId) throw new Error('共享组合缺少依赖基础构件');
        return {
          id: newId('inst'),
          name: instance.name,
          baseStructureId: mappedBaseId,
          x: Number(instance.x) || 0,
          y: Number(instance.y) || 0,
          z: Number(instance.z) || 0,
          rotationZ: Number(instance.rotationZ) || 0,
          sortOrder: index,
        };
      });
      const name = nextUniqueName(source.name, existingNames);
      existingNames.add(name);
      target = {
        id: newId('composite'),
        name,
        description: source.description || '',
        instances,
        sortOrder: app.snapshot.compositeStructures.length + addedComposites.length,
      };
      addedComposites.push(target);
    }
    compositeIdMap.set(source.id, target.id);
  }
  return { compositeIdMap, composites: addedComposites };
}


function materializeSharedComposite(component) {
  const payload = component.compositeStructure;
  if (!payload?.instances?.length) throw new Error('共享组合没有可用实例');
  const { baseIdMap, addedBases } = materializeSharedBases(component.baseStructures || []);
  const { composites } = materializeSharedCompositeSet([payload], baseIdMap, {
    reuseExisting: false,
  });
  const composite = composites[0];
  if (!composite) throw new Error('共享组合没有可用实例');

  app.snapshot.baseStructures.push(...addedBases);
  app.snapshot.compositeStructures.push(composite);
  app.ui.compositeId = composite.id;
  app.ui.instanceId = null;
  renderAll();
  queueSnapshotSave();
  return { composite, addedBases };
}


function materializeSharedStack(component) {
  const scene = component.stackScene;
  if (!scene?.items?.length) throw new Error('共享堆叠没有可用实例');
  const { baseIdMap, addedBases } = materializeSharedBases(component.baseStructures || []);
  const { compositeIdMap, composites } = materializeSharedCompositeSet(
    component.compositeStructures || [],
    baseIdMap,
    { reuseExisting: true },
  );
  const existingNames = new Set(app.snapshot.stackScene.items.map((item) => item.name));
  const startOrder = app.snapshot.stackScene.items.reduce(
    (maximum, item) => Math.max(maximum, Number(item.stackOrder) || 0),
    -1,
  ) + 1;
  const items = scene.items.map((source, index) => {
    const mappedSourceId = source.sourceType === 'base'
      ? baseIdMap.get(source.sourceId)
      : compositeIdMap.get(source.sourceId);
    if (!mappedSourceId) throw new Error('共享堆叠缺少依赖结构');
    const name = nextUniqueName(source.name, existingNames);
    existingNames.add(name);
    return {
      id: newId('stack'),
      name,
      sourceType: source.sourceType,
      sourceId: mappedSourceId,
      x: Number(source.x) || 0,
      y: Number(source.y) || 0,
      z: Number(source.z) || 0,
      rotationZ: Number(source.rotationZ) || 0,
      mirrorX: Boolean(source.mirrorX),
      mirrorY: Boolean(source.mirrorY),
      visible: source.visible !== false,
      showDimensions: source.showDimensions !== false,
      stackOrder: startOrder + index,
    };
  });
  const existingForceNames = new Set(
    app.snapshot.stackScene.forcePoints.map((point) => point.name),
  );
  const forcePoints = normalizeForcePoints(scene.forcePoints || []).map((source) => {
    const name = nextUniqueName(source.name, existingForceNames);
    existingForceNames.add(name);
    return {
      ...source,
      id: newId('force'),
      name,
    };
  });

  app.snapshot.baseStructures.push(...addedBases);
  app.snapshot.compositeStructures.push(...composites);
  app.snapshot.stackScene.items.push(...items);
  app.snapshot.stackScene.forcePoints.push(...forcePoints);
  computeStack(app.snapshot);
  app.ui.stackId = items[0]?.id || app.ui.stackId;
  app.ui.forcePointId = forcePoints[0]?.id || app.ui.forcePointId;
  app.ui.stackSelection.clear();
  renderAll();
  queueSnapshotSave();
  return { items, forcePoints, addedBases, addedComposites: composites };
}


function sharedKindText(kind) {
  if (kind === 'stack') return '堆叠';
  if (kind === 'composite') return '组合结构';
  return '基础构件';
}


function renderSharedLibraryModal() {
  const root = $('modal-root');
  const base = selectedBase();
  const composite = selectedComposite();
  const scene = app.snapshot?.stackScene;
  const hasComposite = Boolean(composite?.instances?.length);
  const hasStack = Boolean(scene?.items?.length);
  const accountName = app.user?.username || '未获取到登录账号';
  const baseCount = app.sharedComponents.filter((component) => component.kind === 'base').length;
  const compositeCount = app.sharedComponents.filter((component) => component.kind === 'composite').length;
  const stackCount = app.sharedComponents.filter((component) => component.kind === 'stack').length;
  const activeFilter = ['all', 'base', 'composite', 'stack'].includes(app.sharedLibraryFilter)
    ? app.sharedLibraryFilter
    : 'all';
  const intent = ['upload', 'use'].includes(app.sharedLibraryIntent)
    ? app.sharedLibraryIntent
    : 'all';
  const focusedKind = intent !== 'all' && activeFilter !== 'all' ? activeFilter : '';
  const baseState = sharedNameState(base?.name, 'base');
  const compositeState = sharedNameState(composite?.name, 'composite');
  const stackUploadName = app.sharedStackName === null
    ? defaultSharedStackName()
    : app.sharedStackName;
  const stackState = sharedNameState(stackUploadName, 'stack');
  const compositeDependencyCount = new Set(
    (composite?.instances || []).map((instance) => instance.baseStructureId),
  ).size;
  const stackCompositeCount = new Set(
    (scene?.items || [])
      .filter((item) => item.sourceType === 'composite')
      .map((item) => item.sourceId),
  ).size;
  const stackDependencyCount = new Set([
    ...(scene?.items || [])
      .filter((item) => item.sourceType === 'base')
      .map((item) => item.sourceId),
    ...(scene?.items || []).flatMap((item) => {
      if (item.sourceType !== 'composite') return [];
      const source = app.snapshot.compositeStructures.find((entry) => entry.id === item.sourceId);
      return (source?.instances || []).map((instance) => instance.baseStructureId);
    }),
  ]).size;
  const baseUploadLabel = !base
    ? '请先选择基础构件'
    : baseState.conflict
      ? '名称冲突'
      : baseState.existing
        ? '更新共享条目'
        : '存入共享库';
  const compositeUploadLabel = !hasComposite
    ? '请先选择非空组合'
    : compositeState.conflict
      ? '名称冲突'
      : compositeState.existing
        ? '更新共享条目'
        : '连同依赖存入';
  const stackUploadLabel = !hasStack
    ? '请先加入堆叠'
    : !stackUploadName.trim()
      ? '请填写共享名称'
      : stackState.conflict
        ? '名称冲突'
        : stackState.existing
          ? '更新共享条目'
          : '上传整个堆叠';
  const stackNameStatus = !stackUploadName.trim()
    ? '请填写共享名称。'
    : stackState.conflict
      ? `“${stackUploadName.trim()}”与 ${stackState.match?.ownerName || '其他账号'} 的${sharedKindText(stackState.match?.kind)}同名，请更换名称。`
      : stackState.existing
        ? '该名称已是你的共享堆叠，上传将更新原条目。'
        : '默认取当前项目名，可修改；依赖构件和组合会一起保存。';
  const intentLabel = activeFilter === 'all' ? '共享条目' : `共享${sharedKindText(activeFilter)}`;
  const intentText = intent === 'upload'
    ? `上传当前${activeFilter === 'all' ? '对象' : sharedKindText(activeFilter)}到公共共享库`
    : `从公共共享库取用${intentLabel}`;

  syncSharedLibraryBadges();
  root.innerHTML = `
    <div class="modal-backdrop" role="presentation">
      <div class="modal-card shared-modal" role="dialog" aria-modal="true" aria-labelledby="shared-modal-title">
        <div class="shared-dialog-head">
          <div>
            <div class="modal-kicker">SHARED LIBRARY / 共享库</div>
            <h3 id="shared-modal-title">公共共享库</h3>
            <p class="shared-intro">上传基础构件、组合结构或完整堆叠场，也可以直接取用到当前项目。所有登录账号都可浏览。</p>
          </div>
          <div class="shared-account-chip" data-shared-account>
            <span>当前登录账号</span>
            <strong>${escapeHtml(accountName)}</strong>
          </div>
        </div>

        ${intent !== 'all' ? `<div class="shared-intent-banner is-${intent}" data-shared-intent>
          <span class="shared-intent-mark">${intent === 'upload' ? '上传' : '取用'}</span>
          <strong>${escapeHtml(intentText)}</strong>
        </div>` : ''}

        <section class="shared-step shared-upload-step">
          <div class="shared-step-heading">
            <span class="shared-step-number">1</span>
            <span class="shared-step-copy">
              <strong>存入共享库</strong>
              <small>上传当前选中的对象；同名且属于你的条目会直接更新。</small>
            </span>
          </div>

          <div class="shared-upload-grid">
            <article class="shared-upload-card ${base ? '' : 'is-empty'} ${focusedKind === 'base' ? 'is-focused' : ''}" data-shared-upload-kind="base">
              <div class="shared-upload-main">
                <span class="object-swatch" style="--swatch:${escapeHtml(base?.color || '#c9c2b3')}"></span>
                <span class="shared-upload-copy">
                  <span class="shared-upload-kind">基础构件</span>
                  <strong>${base ? escapeHtml(base.name) : '当前未选择'}</strong>
                  <small>${base ? `${escapeHtml(BASE_SHAPE_LABELS[normalizedBaseShape(base)] || BASE_SHAPE_LABELS.box)} · ${formatNumber(base.length)} × ${formatNumber(base.width)} × ${formatNumber(base.height)}` : '先在左侧“构件库”中选择一个基础构件'}</small>
                </span>
              </div>
              <button class="btn btn-shared-upload" type="button" data-shared-save-base ${base && !baseState.conflict ? '' : 'disabled'}>${baseUploadLabel}</button>
              ${baseState.conflict ? `<small class="shared-upload-warning">“${escapeHtml(base?.name || '')}”与 ${escapeHtml(baseState.match?.ownerName || '其他账号')} 的${sharedKindText(baseState.match?.kind)}同名，请先修改当前对象名称。</small>` : `<small class="shared-upload-note">${base ? (baseState.existing ? '该名称已是你的共享条目，上传将更新原条目。' : '上传后其他账号可直接加入自己的项目。') : '选择基础构件后即可存入共享库。'}</small>`}
            </article>

            <article class="shared-upload-card ${hasComposite ? '' : 'is-empty'} ${focusedKind === 'composite' ? 'is-focused' : ''}" data-shared-upload-kind="composite">
              <div class="shared-upload-main">
                <span class="object-swatch" style="--swatch:#7f91aa"></span>
                <span class="shared-upload-copy">
                  <span class="shared-upload-kind">组合结构</span>
                  <strong>${hasComposite ? escapeHtml(composite.name) : '当前未选择'}</strong>
                  <small>${hasComposite ? `${composite.instances.length} 个实例 · ${compositeDependencyCount} 个依赖构件` : '先在中栏选择一个至少包含 1 个实例的组合'}</small>
                </span>
              </div>
              <button class="btn btn-shared-upload" type="button" data-shared-save-composite ${hasComposite && !compositeState.conflict ? '' : 'disabled'}>${compositeUploadLabel}</button>
              ${compositeState.conflict ? `<small class="shared-upload-warning">“${escapeHtml(composite?.name || '')}”与 ${escapeHtml(compositeState.match?.ownerName || '其他账号')} 的${sharedKindText(compositeState.match?.kind)}同名，请先修改当前组合名称。</small>` : `<small class="shared-upload-note">${hasComposite ? (compositeState.existing ? '该名称已是你的共享组合，上传将更新原条目。' : '依赖的基础构件会随组合一起保存。') : '选择非空组合后即可连同依赖存入。'}</small>`}
            </article>

            <article class="shared-upload-card ${hasStack ? '' : 'is-empty'} ${focusedKind === 'stack' ? 'is-focused' : ''}" data-shared-upload-kind="stack">
              <div class="shared-upload-main">
                <span class="object-swatch" style="--swatch:#6f7f91"></span>
                <span class="shared-upload-copy">
                  <span class="shared-upload-kind">堆叠场</span>
                  <strong>${hasStack ? `${scene.items.length} 个堆叠实例` : '当前堆叠场为空'}</strong>
                  <small>${hasStack ? `${stackCompositeCount} 个组合 · ${stackDependencyCount} 个依赖构件` : '先在右侧堆叠场加入至少一个结构'}</small>
                </span>
              </div>
              <button class="btn btn-shared-upload" type="button" data-shared-save-stack ${hasStack && stackUploadName.trim() && !stackState.conflict ? '' : 'disabled'}>${stackUploadLabel}</button>
              <label class="shared-upload-name">
                <span>共享名称</span>
                <input class="input" type="text" maxlength="120" value="${escapeHtml(stackUploadName)}" data-shared-stack-name aria-label="共享堆叠名称" />
              </label>
              <small class="shared-upload-name-status ${stackState.conflict ? 'shared-upload-warning' : 'shared-upload-note'}" data-shared-stack-name-status>${stackNameStatus}</small>
            </article>
          </div>
        </section>

        <section class="shared-step">
          <div class="shared-step-heading">
            <span class="shared-step-number">2</span>
            <span class="shared-step-copy">
              <strong>从共享库取用</strong>
              <small>“加入”会复制一份；共享堆叠会追加到当前堆叠场，不会覆盖已有内容。</small>
            </span>
            <span class="shared-stats">
              <span><b>${baseCount}</b> 构件</span>
              <span><b>${compositeCount}</b> 组件</span>
              <span><b>${stackCount}</b> 堆叠</span>
            </span>
          </div>
          <div class="shared-filter-bar" role="tablist" aria-label="共享库类型">
            <button class="shared-filter-tab ${activeFilter === 'all' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${activeFilter === 'all'}" data-shared-filter="all">全部 <span>${baseCount + compositeCount + stackCount}</span></button>
            <button class="shared-filter-tab ${activeFilter === 'base' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${activeFilter === 'base'}" data-shared-filter="base">基础构件 <span>${baseCount}</span></button>
            <button class="shared-filter-tab ${activeFilter === 'composite' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${activeFilter === 'composite'}" data-shared-filter="composite">组合结构 <span>${compositeCount}</span></button>
            <button class="shared-filter-tab ${activeFilter === 'stack' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${activeFilter === 'stack'}" data-shared-filter="stack">堆叠 <span>${stackCount}</span></button>
          </div>
          <div class="shared-list" id="shared-list">${sharedComponentMarkup(activeFilter)}</div>
        </section>

        <div class="shared-modal-footer">
          <span>只有上传账号可以更新或删除自己的共享条目。</span>
          <button class="btn btn-ghost" type="button" data-shared-close>关闭</button>
        </div>
      </div>
    </div>
  `;

  const close = () => {
    root.innerHTML = '';
  };
  root.querySelector('[data-shared-close]').addEventListener('click', close);
  root.querySelector('.modal-backdrop').addEventListener('click', (event) => {
    if (event.target.classList.contains('modal-backdrop')) close();
  });
  root.querySelectorAll('[data-shared-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      app.sharedLibraryFilter = button.dataset.sharedFilter;
      renderSharedLibraryModal();
    });
  });
  root.querySelectorAll('[data-add-shared]').forEach((button) => {
    button.addEventListener('click', () => {
      const component = app.sharedComponents.find((item) => item.id === button.dataset.addShared);
      if (!component) return;
      if (component.kind === 'stack') {
        try {
          const { items, addedBases, addedComposites } = materializeSharedStack(component);
          close();
          toast(
            `已追加共享堆叠“${component.name}”：${items.length} 个实例`
              + (addedBases.length ? `，新增 ${addedBases.length} 个依赖构件` : '')
              + (addedComposites.length ? `、${addedComposites.length} 个组合` : ''),
            'success',
            6000,
          );
        } catch (error) {
          toast('加入共享堆叠失败：' + error.message, 'error', 5000);
        }
        return;
      }
      if (component.kind === 'composite') {
        try {
          const { composite: addedComposite, addedBases } = materializeSharedComposite(component);
          close();
          toast(
            '已从共享库加入组合“' + addedComposite.name + '”'
              + (addedBases.length ? '及 ' + addedBases.length + ' 个依赖构件' : ''),
            'success',
            5000,
          );
        } catch (error) {
          toast('加入共享组合失败：' + error.message, 'error', 5000);
        }
        return;
      }
      try {
        const names = new Set(app.snapshot.baseStructures.map((item) => item.name));
        const created = {
          id: newId('base'),
          name: nextUniqueName(component.name, names),
          length: component.length,
          width: component.width,
          height: component.height,
          color: component.color,
          shapeType: component.shapeType,
          notes: component.notes || '',
          sortOrder: app.snapshot.baseStructures.length,
          ...(component.wireStart && component.wireEnd
            ? {
                wireStart: { ...component.wireStart },
                wireEnd: { ...component.wireEnd },
              }
            : {}),
        };
        app.snapshot.baseStructures.push(created);
        app.ui.baseId = created.id;
        renderAll();
        queueSnapshotSave();
        close();
        toast('已从共享库加入“' + created.name + '”', 'success');
      } catch (error) {
        toast('加入共享构件失败：' + error.message, 'error', 5000);
      }
    });
  });
  root.querySelectorAll('[data-download-shared]').forEach((button) => {
    button.addEventListener('click', () => {
      const component = app.sharedComponents.find((item) => item.id === button.dataset.downloadShared);
      if (!component) return;
      exportSharedComponentFile(component);
      toast('已下载“' + component.name + '”的 JSON', 'success');
    });
  });
  root.querySelectorAll('[data-delete-shared]').forEach((button) => {
    button.addEventListener('click', async () => {
      const component = app.sharedComponents.find((item) => item.id === button.dataset.deleteShared);
      if (!component) return;
      if (!window.confirm('确定从共享库删除“' + component.name + '”？')) return;
      button.disabled = true;
      try {
        await deleteSharedComponent(component.id);
        await refreshSharedComponents();
        renderSharedLibraryModal();
        toast('已从共享库删除“' + component.name + '”', 'success');
      } catch (error) {
        button.disabled = false;
        toast('删除失败：' + error.message, 'error', 5000);
      }
    });
  });
  root.querySelector('[data-shared-save-base]').addEventListener('click', async (event) => {
    const current = selectedBase();
    if (!current) return;
    const state = sharedNameState(current.name, 'base');
    if (state.conflict) return;
    event.currentTarget.disabled = true;
    try {
      await saveSharedComponent({
        kind: 'base',
        name: current.name,
        length: current.length,
        width: current.width,
        height: current.height,
        color: current.color,
        shapeType: normalizedBaseShape(current),
        notes: current.notes || '',
        ...(current.wireStart && current.wireEnd
          ? {
              wireStart: { ...current.wireStart },
              wireEnd: { ...current.wireEnd },
            }
          : {}),
      });
      await refreshSharedComponents();
      renderSharedLibraryModal();
      toast(
        '基础构件“' + current.name + '”已' + (state.existing ? '更新到' : '存入') + '共享库',
        'success',
      );
    } catch (error) {
      event.currentTarget.disabled = false;
      toast('上传共享库失败：' + error.message, 'error', 5000);
    }
  });
  root.querySelector('[data-shared-save-composite]').addEventListener('click', async (event) => {
    const current = selectedComposite();
    if (!current) return;
    const state = sharedNameState(current.name, 'composite');
    if (state.conflict) return;
    event.currentTarget.disabled = true;
    try {
      await saveSharedComponent(sharedCompositePayload(current));
      await refreshSharedComponents();
      renderSharedLibraryModal();
      toast(
        '组合结构“' + current.name + '”已'
          + (state.existing ? '更新，依赖构件同步更新' : '连同依赖构件存入共享库'),
        'success',
        5000,
      );
    } catch (error) {
      event.currentTarget.disabled = false;
      toast('上传共享组合失败：' + error.message, 'error', 5000);
    }
  });

  const stackNameInput = root.querySelector('[data-shared-stack-name]');
  const stackSaveButton = root.querySelector('[data-shared-save-stack]');
  const stackNameStatusNode = root.querySelector('[data-shared-stack-name-status]');
  const syncStackUploadState = () => {
    const name = stackNameInput.value;
    app.sharedStackName = name;
    const state = sharedNameState(name, 'stack');
    const trimmed = name.trim();
    stackSaveButton.disabled = !hasStack || !trimmed || state.conflict;
    stackSaveButton.textContent = !hasStack
      ? '请先加入堆叠'
      : !trimmed
        ? '请填写共享名称'
        : state.conflict
          ? '名称冲突'
          : state.existing
            ? '更新共享条目'
            : '上传整个堆叠';
    stackNameStatusNode.className = 'shared-upload-name-status '
      + (state.conflict ? 'shared-upload-warning' : 'shared-upload-note');
    stackNameStatusNode.textContent = !trimmed
      ? '请填写共享名称。'
      : state.conflict
        ? `“${trimmed}”与 ${state.match?.ownerName || '其他账号'} 的${sharedKindText(state.match?.kind)}同名，请更换名称。`
        : state.existing
          ? '该名称已是你的共享堆叠，上传将更新原条目。'
          : '默认取当前项目名，可修改；依赖构件和组合会一起保存。';
  };
  stackNameInput.addEventListener('input', syncStackUploadState);
  stackSaveButton.addEventListener('click', async (event) => {
    const name = stackNameInput.value.trim();
    if (!hasStack || !name) return;
    const state = sharedNameState(name, 'stack');
    if (state.conflict) return;
    event.currentTarget.disabled = true;
    try {
      await saveSharedComponent(sharedStackPayload(name));
      app.sharedStackName = name;
      await refreshSharedComponents();
      renderSharedLibraryModal();
      toast(
        `堆叠“${name}”已${state.existing ? '更新，依赖结构同步更新' : '连同依赖结构与组合存入共享库'}`,
        'success',
        5000,
      );
    } catch (error) {
      event.currentTarget.disabled = false;
      toast('上传共享堆叠失败：' + error.message, 'error', 5000);
    }
  });

  if (intent !== 'all') {
    window.requestAnimationFrame(() => {
      const target = intent === 'upload'
        ? root.querySelector(`[data-shared-upload-kind="${activeFilter}"]`)
        : root.querySelector('#shared-list');
      target?.scrollIntoView({ block: 'nearest' });
    });
  }
}


function openSharedAreaActions(kind) {
  if (!['base', 'composite', 'stack'].includes(kind)) return;
  const root = $('modal-root');
  const base = selectedBase();
  const composite = selectedComposite();
  const scene = app.snapshot?.stackScene;
  const counts = {
    base: app.sharedComponents.filter((component) => component.kind === 'base').length,
    composite: app.sharedComponents.filter((component) => component.kind === 'composite').length,
    stack: app.sharedComponents.filter((component) => component.kind === 'stack').length,
  };
  const config = {
    base: {
      title: '基础构件',
      uploadTitle: '上传当前构件',
      uploadHint: base ? `把“${base.name}”存入公共共享库` : '请先在左侧选择一个基础构件',
      useTitle: '使用共享构件',
      useHint: `浏览共享库中的 ${counts.base} 个基础构件`,
      currentTitle: base?.name || '当前未选择基础构件',
      currentHint: base
        ? `${BASE_SHAPE_LABELS[normalizedBaseShape(base)] || BASE_SHAPE_LABELS.box} · ${formatNumber(base.length)} × ${formatNumber(base.width)} × ${formatNumber(base.height)}`
        : '上传前需要先在左侧构件库中选中一个构件',
      canUpload: Boolean(base),
      color: base?.color || '#c9c2b3',
    },
    composite: {
      title: '组合结构',
      uploadTitle: '上传当前组合',
      uploadHint: composite ? `把“${composite.name}”及依赖构件存入公共共享库` : '请先在中栏选择一个组合结构',
      useTitle: '使用共享组件',
      useHint: `浏览共享库中的 ${counts.composite} 个组合结构`,
      currentTitle: composite?.name || '当前未选择组合结构',
      currentHint: composite
        ? `${composite.instances.length} 个实例 · 依赖构件会随组件一起保存`
        : '上传前需要先选择一个至少包含 1 个实例的组合',
      canUpload: Boolean(composite?.instances?.length),
      color: '#7f91aa',
    },
    stack: {
      title: '堆叠场',
      uploadTitle: '上传当前堆叠',
      uploadHint: scene?.items?.length
        ? `把当前 ${scene.items.length} 个堆叠实例及依赖结构存入公共共享库`
        : '请先在堆叠场加入至少一个结构',
      useTitle: '使用共享堆叠',
      useHint: `浏览共享库中的 ${counts.stack} 个堆叠，并追加到当前堆叠场`,
      currentTitle: scene?.items?.length ? `${scene.items.length} 个堆叠实例` : '当前堆叠场为空',
      currentHint: scene?.items?.length
        ? '使用共享堆叠时采用追加方式，不会覆盖现有堆叠'
        : '上传前需要先建立堆叠内容',
      canUpload: Boolean(scene?.items?.length),
      color: '#6f7f91',
    },
  }[kind];

  root.innerHTML = `
    <div class="modal-backdrop" role="presentation">
      <div class="modal-card shared-action-modal" role="dialog" aria-modal="true" aria-labelledby="shared-action-title">
        <div class="modal-kicker">SHARED LIBRARY / ${escapeHtml(config.title)}</div>
        <h3 id="shared-action-title">共享${escapeHtml(config.title)}</h3>
        <p class="shared-action-intro">请选择这次要执行的操作。上传和使用都会打开公共共享库。</p>
        <div class="shared-action-object">
          <span class="object-swatch" style="--swatch:${escapeHtml(config.color)}"></span>
          <span>
            <strong>${escapeHtml(config.currentTitle)}</strong>
            <small>${escapeHtml(config.currentHint)}</small>
          </span>
        </div>
        <div class="shared-action-options">
          <button class="shared-action-option" type="button" data-shared-choice="upload" ${config.canUpload ? '' : 'disabled'}>
            <span class="shared-action-icon is-upload" aria-hidden="true">↑</span>
            <span class="shared-action-copy">
              <strong>${escapeHtml(config.uploadTitle)}</strong>
              <small>${escapeHtml(config.uploadHint)}</small>
            </span>
            <span class="shared-action-arrow" aria-hidden="true">→</span>
          </button>
          <button class="shared-action-option" type="button" data-shared-choice="use">
            <span class="shared-action-icon is-use" aria-hidden="true">↓</span>
            <span class="shared-action-copy">
              <strong>${escapeHtml(config.useTitle)}</strong>
              <small>${escapeHtml(config.useHint)}</small>
            </span>
            <span class="shared-action-arrow" aria-hidden="true">→</span>
          </button>
        </div>
        <div class="shared-action-footer">
          <span>共享库内容对全部登录账号可见，只有上传者可以更新或删除。</span>
          <button class="btn btn-ghost" type="button" data-shared-action-close>取消</button>
        </div>
      </div>
    </div>
  `;

  const close = () => {
    root.innerHTML = '';
  };
  root.querySelector('[data-shared-action-close]').addEventListener('click', close);
  root.querySelector('.modal-backdrop').addEventListener('click', (event) => {
    if (event.target.classList.contains('modal-backdrop')) close();
  });
  root.querySelectorAll('[data-shared-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const intent = button.dataset.sharedChoice;
      close();
      openSharedLibrary(kind, { intent });
    });
  });
}


async function openSharedLibrary(filter = 'all', { intent = 'all' } = {}) {
  try {
    app.sharedLibraryFilter = ['all', 'base', 'composite', 'stack'].includes(filter)
      ? filter
      : 'all';
    app.sharedLibraryIntent = ['upload', 'use'].includes(intent) ? intent : 'all';
    await refreshSharedComponents();
    renderSharedLibraryModal();
  } catch (error) {
    toast(`共享库读取失败：${error.message}`, 'error', 5000);
  }
}


function openHelpPage() {
  const root = $('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" role="presentation">
      <div class="modal-card help-modal" role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
        <div class="modal-kicker">HELP / QUICK START</div>
        <h3 id="help-modal-title">STRUCT.Z 使用帮助</h3>
        <p>按照“基础构件 → 组合结构 → 堆叠场”的顺序工作。所有修改都会自动保存到当前项目。</p>
        <div class="help-grid">
          <section class="help-section">
            <h4>01 · 基础构件</h4>
            <ul>
              <li>选择矩形体、圆柱体、球体或键合线，输入尺寸与颜色。</li>
              <li>键合线可直接输入起点和终点坐标，再设置线径与弧高；X / Y 相对构件中心，Z 从底面起算，弧高从较高一端向上计算。</li>
              <li>“等比缩放”会同时改变尺寸与键合线两端坐标，并同步到所有引用它的组合与堆叠。</li>
              <li>CSV / JSON 可导入，也可导出并下载模板。</li>
              <li>点击本区醒目的“共享”按钮，可选择上传当前构件或使用共享构件；只有上传者可修改。</li>
            </ul>
          </section>
          <section class="help-section">
            <h4>02 · 组合结构</h4>
            <ul>
              <li>把基础构件加为实例，输入实例名和 X / Y / Z 坐标。</li>
              <li>实例支持 90° 旋转，也可以在预览中直接拖动。</li>
              <li>导出 JSON 会包含依赖的基础构件，方便在其他项目导入。</li>
              <li>中栏“共享组合结构”入口可选择上传当前组合，或使用共享组件；组合依赖会一起保存。</li>
              <li>在堆叠场勾选多个实例，可反向保存为新的组合结构。</li>
            </ul>
          </section>
          <section class="help-section">
            <h4>03 · 堆叠场</h4>
            <ul>
              <li>Z 自动堆叠会按 X / Y 投影找到支撑面。</li>
              <li>使用上方视图切换：俯视移动 X / Y，前后左右视图还可移动 Z；八个方向支持拖动。</li>
              <li>透视视图可继续向下旋转到结构底部观察；相机低于 Z=0 时，地面网格和阴影平面会自动隐藏，不再遮挡仰视。</li>
              <li>三维视图与下方列表之间的分隔条可上下拖动，自由调整视图高度。</li>
              <li>含键合线的实例可在详情中开启“自由摆放”：不参与自动 Z、不支撑其它结构，允许重叠，并可拖动或输入 X / Y / Z。</li>
              <li>拖动时按 Shift 可临时关闭吸附。</li>
              <li>Z 比例只改变显示高度，不改变真实坐标。</li>
              <li>XY 尺寸可按实例分别开关，字号可调。</li>
              <li>“添加力场点”会在当前 X / Y 位置加入一个可编辑力场；可选择向上或向下、调整强度与作用半径。受力结构会细分并真正弯成弧面，橙色表示向上、蓝色表示向下，渐变越明显表示受力越强。</li>
              <li>力场详情可勾选“灰度显示”移除结构原色，并用“不透明度”滑块在 10%–100% 之间调整结构透明度。这些样式只影响三维显示，不改变真实坐标或自动 Z。</li>
              <li>“共享堆叠”可保存整个场景及依赖结构；使用共享堆叠时会追加到当前场景。</li>
            </ul>
          </section>
          <section class="help-section">
            <h4>04 · 项目与导出</h4>
            <ul>
              <li>顶部可切换、新建、另存项目，并导入 / 导出项目 JSON。</li>
              <li>“视图 PPTX”导出俯、前、左、两个 45° 斜视和当前视图。</li>
              <li>“旋转 GIF”导出 1200 × 1200 的 360° 高清晰旋转动画；按钮左侧可选 0.25×–2× 十档播放速率，慢速档会自动增加帧数，保持约 16.7 fps 的流畅播放。</li>
              <li>数据库按钮下载 SQLite 备份；项目 JSON 是最轻量的交换格式。</li>
            </ul>
          </section>
        </div>
        <div class="help-shortcut">
          <b>快捷操作</b>
          <span>双击 3D 视图适配视图</span>
          <span>滚轮缩放</span>
          <span>在组合中按 R 旋转实例</span>
        </div>
        <div class="modal-actions">
          <button class="btn btn-primary" type="button" data-help-close>开始使用</button>
        </div>
      </div>
    </div>
  `;
  const close = () => {
    root.innerHTML = '';
  };
  root.querySelector('[data-help-close]').addEventListener('click', close);
  root.querySelector('.modal-backdrop').addEventListener('click', (event) => {
    if (event.target.classList.contains('modal-backdrop')) close();
  });
}


function renderBaseList() {
  const bases = app.snapshot.baseStructures;
  if (!bases.length) {
    dom.baseList.innerHTML = `
      <div class="empty-card">
        <div><strong>还没有基础构件</strong><span>在右上角选择形状后点击 + 创建。</span></div>
      </div>
    `;
    return;
  }
  dom.baseList.innerHTML = bases
    .map((base) => `
      <div class="object-card ${base.id === app.ui.baseId ? 'is-active' : ''}" data-base-id="${escapeHtml(base.id)}" role="button" tabindex="0">
        <span class="object-swatch" style="--swatch:${escapeHtml(base.color)}"></span>
        <span class="object-copy">
          <strong>${escapeHtml(base.name)}</strong>
          <span>${escapeHtml(baseDetailText(base))}</span>
        </span>
        <button class="mini-icon-btn" type="button" data-delete-base="${escapeHtml(base.id)}" title="删除构件">×</button>
      </div>
    `)
    .join('');
}


function renderBaseForm() {
  const base = selectedBase();
  if (!base) {
    dom.baseInspector.innerHTML = `
      <div class="empty-card"><div><strong>选择或新建构件</strong><span>尺寸与颜色会实时同步到 3D 预览。</span></div></div>
    `;
    return;
  }
  const shapeType = normalizedBaseShape(base);
  const isWire = shapeType === 'wirebond';
  const wireLayout = isWire ? getWireBondLayout(base) : null;
  const xLabel = shapeType === 'box' ? '长 X' : '直径 X';
  const yLabel = shapeType === 'box' ? '宽 Y' : '直径 Y';
  const zLabel = shapeType === 'sphere' ? '直径 Z' : '高 Z';
  const dimensionFields = isWire
    ? `
      <div class="form-row" style="margin-top:8px">
        <label class="field">
          <span>线径</span>
          <input class="input mono" data-base-field="width" type="number" min="0.01" step="0.01" value="${base.width}" />
        </label>
        <label class="field">
          <span>弧高</span>
          <input class="input mono" data-base-field="height" type="number" min="0.01" step="0.1" value="${base.height}" />
        </label>
      </div>
      ${wireEndpointFields(wireLayout)}
    `
    : `
      <div class="form-row three" style="margin-top:8px">
        <label class="field">
          <span>${xLabel}</span>
          <input class="input mono" data-base-field="length" type="number" min="0.01" step="0.1" value="${base.length}" />
        </label>
        <label class="field">
          <span>${yLabel}</span>
          <input class="input mono" data-base-field="width" type="number" min="0.01" step="0.1" value="${base.width}" />
        </label>
        <label class="field">
          <span>${zLabel}</span>
          <input class="input mono" data-base-field="height" type="number" min="0.01" step="0.1" value="${base.height}" />
        </label>
      </div>
    `;
  dom.baseInspector.innerHTML = `
    <div class="form-card">
      <div class="form-row">
        <label class="field">
          <span>名称</span>
          <input class="input" data-base-field="name" value="${escapeHtml(base.name)}" maxlength="120" />
        </label>
        <label class="field">
          <span>颜色</span>
          <div class="color-input-wrap">
            <input type="color" data-base-color-picker value="${escapeHtml(base.color)}" aria-label="选择颜色" />
            <input class="hex-input" data-base-field="color" value="${escapeHtml(base.color)}" maxlength="24" list="base-color-name-options" placeholder="orange / #FFA500" aria-label="HTML 颜色名或十六进制值" />
          </div>
        </label>
      </div>
      <div class="form-row" style="margin-top:8px">
        <label class="field">
          <span>基础形状</span>
          <select class="select" data-base-field="shapeType">
            <option value="box" ${shapeType === 'box' ? 'selected' : ''}>矩形体</option>
            <option value="cylinder" ${shapeType === 'cylinder' ? 'selected' : ''}>圆柱体</option>
            <option value="sphere" ${shapeType === 'sphere' ? 'selected' : ''}>球体</option>
            <option value="wirebond" ${shapeType === 'wirebond' ? 'selected' : ''}>键合线</option>
          </select>
        </label>
      </div>
      ${dimensionFields}
      <div class="form-row" style="margin-top:8px">
        <label class="field">
          <span>\u7b49\u6bd4\u7f29\u653e</span>
          <div class="scale-control">
            <input class="input mono" data-base-scale type="number" min="1" max="1000" step="5" value="100" aria-label="\u7b49\u6bd4\u7f29\u653e\u767e\u5206\u6bd4" />
            <span class="scale-unit">%</span>
            <button class="btn btn-soft" type="button" data-apply-base-scale>\u5e94\u7528\u5c3a\u5bf8</button>
          </div>
        </label>
      </div>
      <div class="color-row">
        <div class="swatches">
          ${COMMON_COLORS.map((color) => `<button class="swatch ${color === normalizeColor(base.color) ? 'is-active' : ''}" style="--swatch:${color}" type="button" data-base-color="${color}" title="${escapeHtml(colorLabel(color))}"></button>`).join('')}
        </div>
      </div>
      <datalist id="base-color-name-options">
        ${COLOR_NAME_OPTIONS.map((name) => `<option value="${name}"></option>`).join('')}
      </datalist>
      <p class="color-hint">可输入 HTML 颜色名（如 orange、lightblue）或 #FFA500</p>
    </div>
  `;
  dom.baseDims.textContent = `${isWire ? '包络 ' : ''}${baseDimensionText(base)}`;
}


function renderBasePreview(fit = false) {
  const base = selectedBase();
  if (!base) {
    app.stages.base.setData([], {
      fit,
      showDimensions: app.ui.showDimensions,
      dimensionFontScale: app.ui.dimensionFontScale,
    });
    setEmpty(app.empty.base, true);
    dom.baseDims.textContent = '—';
    return;
  }
  setEmpty(app.empty.base, false);
  const box = baseToBox(base, {
    id: base.id,
    name: base.name,
    x: 0,
    y: 0,
    z: 0,
    rotationZ: 0,
  });
  box.itemId = base.id;
  app.stages.base.setData([box], {
    fit,
    selectedId: null,
    showDimensions: app.ui.showDimensions,
    dimensionFontScale: app.ui.dimensionFontScale,
  });
  dom.baseDims.textContent = `${normalizedBaseShape(base) === 'wirebond' ? '包络 ' : ''}${baseDimensionText(base)}`;
}


function renderCompositeSwitcher() {
  const composites = app.snapshot.compositeStructures;
  if (!composites.length) {
    dom.compositeSwitcher.innerHTML = '<span class="toolbar-meta">还没有组合结构</span>';
    return;
  }
  dom.compositeSwitcher.innerHTML = composites
    .map((composite) => `
      <button class="switch-chip ${composite.id === app.ui.compositeId ? 'is-active' : ''}" type="button" data-composite-id="${escapeHtml(composite.id)}">
        ${escapeHtml(composite.name)}
        <span class="chip-count">${composite.instances.length}</span>
      </button>
    `)
    .join('');
}


function renderBaseSelector() {
  const bases = app.snapshot.baseStructures;
  dom.baseSelect.innerHTML = bases.length
    ? bases.map((base) => `<option value="${escapeHtml(base.id)}">${escapeHtml(base.name)} · ${escapeHtml(baseDetailText(base))}</option>`).join('')
    : '<option value="">没有可用的基础构件</option>';
  dom.addInstanceBtn.disabled = !bases.length || !selectedComposite();
}


function renderCompositeInstances() {
  const composite = selectedComposite();
  if (document.activeElement !== dom.compositeNameInput) {
    dom.compositeNameInput.value = composite?.name || '';
  }
  dom.compositeNameInput.disabled = !composite;
  dom.instanceCount.textContent = String(composite?.instances.length || 0);
  const bases = getBaseMaps(app.snapshot).bases;

  if (!composite) {
    dom.instanceList.innerHTML = `
      <div class="empty-card"><div><strong>选择一个组合结构</strong><span>或点击右上角 + 创建新的组合。</span></div></div>
    `;
    dom.compositeSummary.textContent = '—';
    return;
  }

  const design = getCompositeDesign(composite, bases);
  dom.compositeSummary.textContent = design.bounds
    ? `${design.boxes.length} 实例 · ${formatNumber(design.bounds.width)}×${formatNumber(design.bounds.depth)}×${formatNumber(design.bounds.height)}`
    : '空组合';
  dom.compositeBadge.textContent = `${composite.name} / ${design.boxes.length} 实例`;

  if (!composite.instances.length) {
    dom.instanceList.innerHTML = `
      <div class="empty-card"><div><strong>空组合</strong><span>从上方选择基础构件，加入第一个实例。</span></div></div>
    `;
    return;
  }

  dom.instanceList.innerHTML = composite.instances
    .map((instance) => {
      const base = bases.get(instance.baseStructureId);
      if (!base) return '';
      return `
        <div class="instance-card ${instance.id === app.ui.instanceId ? 'is-selected' : ''}" data-instance-id="${escapeHtml(instance.id)}">
          <div class="instance-head">
            <span class="instance-swatch" style="--swatch:${escapeHtml(base.color)}"></span>
            <input class="instance-name" data-instance-field="name" value="${escapeHtml(instance.name)}" maxlength="120" aria-label="实例名称" />
            <span class="instance-base">${escapeHtml(base.name)}</span>
            <button class="instance-remove" type="button" data-delete-instance="${escapeHtml(instance.id)}" title="移除实例">×</button>
          </div>
          <div class="instance-fields">
            <label class="coord-field"><span>X</span><input type="number" step="0.1" data-instance-field="x" value="${instance.x}" /></label>
            <label class="coord-field"><span>Y</span><input type="number" step="0.1" data-instance-field="y" value="${instance.y}" /></label>
            <label class="coord-field"><span>Z</span><input type="number" step="0.1" data-instance-field="z" value="${instance.z}" /></label>
            <label class="coord-field"><span>R</span><input type="number" step="90" data-instance-field="rotationZ" value="${instance.rotationZ}" title="绕 Z 轴旋转角度" /></label>
          </div>
        </div>
      `;
    })
    .join('');
}


function renderCompositePreview(fit = false) {
  const composite = selectedComposite();
  const bases = getBaseMaps(app.snapshot).bases;
  if (!composite) {
    app.stages.composite.setData([], {
      fit,
      showDimensions: app.ui.showDimensions,
      dimensionFontScale: app.ui.dimensionFontScale,
    });
    setEmpty(app.empty.composite, true);
    dom.compositeBadge.textContent = '组合预览';
    dom.compositeSummary.textContent = '—';
    return;
  }
  const design = getCompositeDesign(composite, bases);
  if (!design.boxes.length) {
    app.stages.composite.setData([], {
      fit,
      showDimensions: app.ui.showDimensions,
      dimensionFontScale: app.ui.dimensionFontScale,
    });
    setEmpty(app.empty.composite, true);
    return;
  }
  setEmpty(app.empty.composite, false);
  const boxes = design.boxes.map((box) => ({
    ...box,
    itemId: box.id,
    dimensionId: composite.id,
  }));
  app.stages.composite.setData(boxes, {
    fit,
    selectedId: app.ui.instanceId,
    bounds: design.bounds,
    showDimensions: app.ui.showDimensions,
    dimensionFontScale: app.ui.dimensionFontScale,
  });
}


function renderStackControls() {
  const scene = app.snapshot.stackScene;
  dom.autoStackToggle.checked = Boolean(scene.autoStackZ);
  dom.stackGap.value = String(scene.stackGap ?? 0);
  dom.stackBaseZ.value = String(scene.baseZ ?? 0);
  dom.snapSelect.value = String(app.ui.snap);
  dom.coordOriginSelect.value = app.ui.coordOrigin;
  syncStackZScaleControl();
  syncDimensionFontScaleControl();
  [...dom.viewTabs.querySelectorAll('.view-tab')].forEach((button) => {
    button.classList.toggle('is-active', button.dataset.view === app.ui.view);
  });
}


function renderStackSelectionUi() {
  const total = app.snapshot?.stackScene.items.length || 0;
  const selected = selectedStackItems();
  const allSelected = total > 0 && selected.length === total;
  dom.stackSelectionCount.textContent = `已选 ${selected.length}`;
  dom.makeCompositeBtn.disabled = selected.length < 2;
  dom.makeCompositeBtn.title = selected.length < 2
    ? '勾选至少两个堆叠实例后保存为组合结构'
    : `将选中的 ${selected.length} 个堆叠实例保存为组合结构`;
  dom.selectAllStackBtn.disabled = total === 0;
  dom.selectAllStackBtn.textContent = allSelected ? '取消全选' : '全选';
}


function renderStackSourceSelect() {
  const composites = app.snapshot.compositeStructures;
  const previous = dom.stackSourceSelect.value;
  dom.stackSourceSelect.innerHTML = composites.length
    ? composites.map((composite) => `<option value="${escapeHtml(composite.id)}">${escapeHtml(composite.name)}</option>`).join('')
    : '<option value="">没有可加入的组合结构</option>';
  if (composites.some((composite) => composite.id === previous)) {
    dom.stackSourceSelect.value = previous;
  } else if (composites.some((composite) => composite.id === app.ui.compositeId)) {
    dom.stackSourceSelect.value = app.ui.compositeId;
  }
}


function renderForcePoints() {
  const points = app.snapshot.stackScene.forcePoints || [];
  ensureSelections();
  dom.forcePointCount.textContent = String(points.length);
  dom.addForcePointBtn.disabled = app.snapshot.stackScene.items.length === 0;
  dom.addForcePointBtn.title = app.snapshot.stackScene.items.length
    ? '在当前堆叠场的中心 X / Y 位置添加一个力场点'
    : '请先向堆叠场加入结构';

  if (!points.length) {
    dom.forcePointList.innerHTML = `
      <div class="force-empty">尚未添加力场点。添加后可在 X / Y 落点施加向上或向下的微弯曲力场。</div>
    `;
    dom.forcePointDetail.innerHTML = '';
    return;
  }

  dom.forcePointList.innerHTML = points.map((point) => {
    const direction = point.direction === 'down' ? 'down' : 'up';
    const selected = point.id === app.ui.forcePointId;
    return `
      <button class="force-point-row ${selected ? 'is-selected' : ''} ${point.visible === false ? 'is-hidden' : ''}" type="button" data-select-force="${escapeHtml(point.id)}" aria-pressed="${selected}">
        <span class="force-vector is-${direction}">${direction === 'down' ? '↓' : '↑'}</span>
        <span class="force-point-copy">
          <strong>${escapeHtml(point.name)}</strong>
          <small class="js-force-pos">X ${formatNumber(displayForceCoord(point, 'x'))} · Y ${formatNumber(displayForceCoord(point, 'y'))}</small>
        </span>
        <span class="js-force-strength force-point-strength">${Math.round(point.strength * 100)}%</span>
      </button>
    `;
  }).join('');
  renderForcePointDetail();
}


function renderForcePointDetail() {
  const point = selectedForcePoint();
  if (!point) {
    dom.forcePointDetail.innerHTML = '';
    return;
  }
  const scene = app.snapshot.stackScene;
  const direction = point.direction === 'down' ? 'down' : 'up';
  const originLabel = app.ui.coordOrigin === 'zero' ? '投影左下角 0 点' : '结构中心点';
  const opacityPercent = Math.round(clamp(Number(scene.forceOpacity) || 1, 0.1, 1) * 100);
  dom.forcePointDetail.innerHTML = `
    <div class="force-detail-head">
      <span>力场详情</span>
      <span>${direction === 'down' ? '向下' : '向上'} · ${originLabel}</span>
    </div>
    <label class="force-detail-name">
      <span>名称</span>
      <input type="text" maxlength="120" data-force-field="name" value="${escapeHtml(point.name)}" />
    </label>
    <div class="force-detail-fields">
      <label class="coord-field"><span>X</span><input type="number" step="${app.ui.snap}" data-force-field="x" value="${formatNumber(displayForceCoord(point, 'x'), 3)}" /></label>
      <label class="coord-field"><span>Y</span><input type="number" step="${app.ui.snap}" data-force-field="y" value="${formatNumber(displayForceCoord(point, 'y'), 3)}" /></label>
      <label class="coord-field" title="相对默认力场强度的百分比"><span>强度%</span><input type="number" min="0" max="300" step="5" data-force-field="strength" value="${Math.round(point.strength * 100)}" /></label>
      <label class="coord-field" title="力场以该 X / Y 点为圆心，向外平滑衰减"><span>半径</span><input type="number" min="0.01" step="0.1" data-force-field="radius" value="${formatNumber(point.radius, 3)}" /></label>
    </div>
    <div class="force-detail-options">
      <button class="force-direction-btn ${direction === 'up' ? 'is-active' : ''}" type="button" data-force-direction="up" aria-pressed="${direction === 'up'}">↑ 向上</button>
      <button class="force-direction-btn ${direction === 'down' ? 'is-active' : ''}" type="button" data-force-direction="down" aria-pressed="${direction === 'down'}">↓ 向下</button>
      <label class="stack-check"><input type="checkbox" data-force-field="visible" ${point.visible !== false ? 'checked' : ''} />显示</label>
      <button class="btn btn-ghost force-delete-btn" type="button" data-delete-force="${escapeHtml(point.id)}">删除</button>
    </div>
    <div class="force-style-options">
      <label class="stack-check" title="移除结构原色，改用灰度底材显示力场渐变"><input type="checkbox" data-force-style="grayscale" ${scene.forceGrayscale ? 'checked' : ''} />灰度显示</label>
      <label class="force-opacity-control" title="力场显示时结构的不透明度">
        <span>不透明度</span>
        <input type="range" min="10" max="100" step="5" data-force-style="opacity" value="${opacityPercent}" />
        <b class="js-force-opacity">${opacityPercent}%</b>
      </label>
    </div>
    <div class="detail-hint">力场只影响三维显示：整体轻微弯曲，蓝色表示向下、橙色表示向上；不改变真实坐标或自动 Z。</div>
  `;
}


function refreshForcePointTexts() {
  const points = app.snapshot.stackScene.forcePoints || [];
  for (const point of points) {
    const row = dom.forcePointList.querySelector(
      `[data-select-force="${CSS.escape(point.id)}"]`,
    );
    if (!row) continue;
    const position = row.querySelector('.js-force-pos');
    if (position) {
      position.textContent = `X ${formatNumber(displayForceCoord(point, 'x'))} · Y ${formatNumber(displayForceCoord(point, 'y'))}`;
    }
    const strength = row.querySelector('.js-force-strength');
    if (strength) strength.textContent = `${Math.round(point.strength * 100)}%`;
  }
}


function addForcePoint() {
  const display = getStackDisplay(app.snapshot);
  if (!display.bounds || !app.snapshot.stackScene.items.length) {
    toast('请先向堆叠场加入结构', 'error');
    return;
  }
  const usedNames = new Set(app.snapshot.stackScene.forcePoints.map((point) => point.name));
  let nameIndex = 1;
  let name = `力场 ${String(nameIndex).padStart(2, '0')}`;
  while (usedNames.has(name)) {
    nameIndex += 1;
    name = `力场 ${String(nameIndex).padStart(2, '0')}`;
  }
  const point = {
    id: newId('force'),
    name,
    x: display.bounds.centerX,
    y: display.bounds.centerY,
    direction: 'up',
    strength: 1,
    radius: clamp(Math.max(display.bounds.width, display.bounds.depth) * 0.38, 0.25, 10000),
    visible: true,
  };
  app.snapshot.stackScene.forcePoints.push(point);
  app.ui.forcePointId = point.id;
  renderForcePoints();
  renderStackStage(true);
  queueSnapshotSave();
  setStatus(`已在 X ${formatNumber(displayForceCoord(point, 'x'))} / Y ${formatNumber(displayForceCoord(point, 'y'))} 添加“${point.name}”`);
}


function deleteForcePoint(pointId) {
  const point = app.snapshot.stackScene.forcePoints.find((entry) => entry.id === pointId);
  if (!point) return;
  app.snapshot.stackScene.forcePoints = app.snapshot.stackScene.forcePoints.filter(
    (entry) => entry.id !== pointId,
  );
  app.ui.forcePointId = app.snapshot.stackScene.forcePoints[0]?.id || null;
  renderForcePoints();
  renderStackStage(false);
  queueSnapshotSave();
  setStatus(`已删除“${point.name}”`);
}


function setForcePointDirection(pointId, direction) {
  const point = app.snapshot.stackScene.forcePoints.find((entry) => entry.id === pointId);
  if (!point) return;
  point.direction = direction === 'down' ? 'down' : 'up';
  renderForcePoints();
  renderStackStage(false);
  queueSnapshotSave();
  setStatus(`“${point.name}”已设为${point.direction === 'down' ? '向下' : '向上'}力`);
}


function renderStackList() {
  const display = getStackDisplay(app.snapshot);
  dom.stackCount.textContent = String(app.snapshot.stackScene.items.length);
  renderStackSelectionUi();
  if (!app.snapshot.stackScene.items.length) {
    dom.stackList.innerHTML = `
      <div class="empty-card"><div><strong>还没有堆叠项</strong><span>从下方选择组合结构并加入堆叠场。</span></div></div>
    `;
    return;
  }

  const byId = new Map(display.metrics.map((metric) => [metric.item.id, metric]));
  const ordered = [...app.snapshot.stackScene.items].sort(
    (a, b) => (Number(a.stackOrder) || 0) - (Number(b.stackOrder) || 0),
  );
  dom.stackList.innerHTML = ordered
    .map((item, index) => {
      const metric = byId.get(item.id);
      const color = metric?.valid ? getItemColor(metric) : '#9b968a';
      const hidden = item.visible === false;
      const dimensionsEnabled = item.showDimensions !== false;
      const multiSelected = app.ui.stackSelection.has(item.id);
      return `
        <div class="stack-row ${item.id === app.ui.stackId ? 'is-selected' : ''} ${multiSelected ? 'is-multi-selected' : ''} ${hidden ? 'is-hidden' : ''}" data-stack-id="${escapeHtml(item.id)}" role="button" tabindex="0">
          <label class="stack-multi-select" title="选择此实例">
            <input type="checkbox" data-select-stack="${escapeHtml(item.id)}" ${multiSelected ? 'checked' : ''} aria-label="选择 ${escapeHtml(item.name)}" />
            <span class="stack-order">${String(index + 1).padStart(2, '0')}</span>
          </label>
          <span class="stack-swatch" style="--swatch:${escapeHtml(color)}"></span>
          <span class="stack-row-copy">
            <strong>${escapeHtml(item.name)}</strong>
            <span class="js-stack-pos">${hidden ? '已隐藏 · ' : ''}X ${formatNumber(displayStackCoord(item, metric, 'x'))} · Y ${formatNumber(displayStackCoord(item, metric, 'y'))}</span>
          </span>
          <span class="z-badge ${app.snapshot.stackScene.autoStackZ ? 'is-auto' : ''} ${item.freePlacement ? 'is-free' : ''}" data-stack-z="${escapeHtml(item.id)}">${item.freePlacement ? '自由 · ' : ''}Z ${formatNumber(metric?.z ?? item.z)}</span>
          <span class="stack-row-actions">
            <button class="row-action" type="button" data-toggle-visible="${escapeHtml(item.id)}" title="${hidden ? '显示实例' : '隐藏实例'}" aria-label="${hidden ? '显示实例' : '隐藏实例'}">${hidden ? '◌' : '◉'}</button>
            <button class="row-action is-dimension ${dimensionsEnabled ? 'is-active' : ''}" type="button" data-toggle-dimensions="${escapeHtml(item.id)}" title="${dimensionsEnabled ? '关闭此实例的 XY 尺寸标注' : '显示此实例的 XY 尺寸标注'}" aria-label="${dimensionsEnabled ? '关闭此实例的 XY 尺寸标注' : '显示此实例的 XY 尺寸标注'}" aria-pressed="${dimensionsEnabled}">XY</button>
            <button class="row-action" type="button" data-move-stack="${escapeHtml(item.id)}" data-direction="-1" title="上移">↑</button>
            <button class="row-action" type="button" data-move-stack="${escapeHtml(item.id)}" data-direction="1" title="下移">↓</button>
            <button class="row-action is-danger" type="button" data-delete-stack="${escapeHtml(item.id)}" title="移除">×</button>
          </span>
        </div>
      `;
    })
    .join('');
}


function renderStackDetail() {
  const item = selectedStackItem();
  if (!item) {
    dom.stackDetail.innerHTML = `
      <div class="empty-card" style="min-height:58px"><div><strong>未选择堆叠项</strong><span>点击三维结构或列表项查看坐标。</span></div></div>
    `;
    return;
  }
  const display = getStackDisplay(app.snapshot);
  const metric = display.metrics.find((entry) => entry.item.id === item.id);
  const scene = app.snapshot.stackScene;
  const source = app.snapshot.compositeStructures.find((composite) => composite.id === item.sourceId)
    || app.snapshot.baseStructures.find((base) => base.id === item.sourceId);
  const rotationZ = Number(item.rotationZ) || 0;
  const canFreePlace = stackItemContainsWirebond(item);
  const zLocked = scene.autoStackZ && !item.freePlacement;
  const hint = !metric?.valid
    ? '来源结构已缺失'
    : item.freePlacement
      ? '自由摆放：X / Y / Z 均可拖动或输入，并允许与其它结构重叠'
      : scene.autoStackZ
        ? metric.overlapCount
          ? `自动 Z：落于 ${metric.overlapCount} 个重叠结构的最高顶面`
          : '自动 Z：当前落在基准面'
        : 'Z 手动模式：可在前 / 后 / 左 / 右视中拖动 Z';

  dom.stackDetail.innerHTML = `
    <div class="stack-detail-head">
      <span class="stack-detail-title"><i class="axis-z" style="width:9px;height:2px;border-radius:2px;display:inline-block"></i><span>实例详情</span></span>
      <span class="stack-detail-meta">${escapeHtml(source?.name || '来源缺失')} · 高 ${formatNumber(metric?.height || 0)}</span>
    </div>
    <label class="stack-detail-name">
      <span>实例名</span>
      <input type="text" maxlength="120" data-stack-field="name" value="${escapeHtml(item.name)}" />
    </label>
    <div class="stack-detail-fields">
      <label class="coord-field" title="X 按${escapeHtml(stackCoordModeLabel())}输入"><span>X</span><input type="number" step="${app.ui.snap}" data-stack-field="x" value="${formatNumber(displayStackCoord(item, metric, 'x'), 3)}" /></label>
      <label class="coord-field" title="Y 按${escapeHtml(stackCoordModeLabel())}输入"><span>Y</span><input type="number" step="${app.ui.snap}" data-stack-field="y" value="${formatNumber(displayStackCoord(item, metric, 'y'), 3)}" /></label>
      <label class="coord-field"><span>Z</span><input type="number" step="${app.ui.snap}" data-stack-field="z" value="${formatNumber(metric?.z ?? item.z, 3)}" ${zLocked ? 'disabled title="自动 Z 已开启"' : ''} /></label>
    </div>
    <div class="stack-transform-row">
      <label class="stack-rotation-field">
        <span>旋转</span>
        <select data-stack-field="rotationZ" aria-label="实例旋转角度">
          ${[0, 90, 180, 270].map((angle) => `<option value="${angle}" ${rotationZ === angle ? 'selected' : ''}>${angle}°</option>`).join('')}
        </select>
      </label>
      <label class="stack-check"><input type="checkbox" data-stack-field="visible" ${item.visible !== false ? 'checked' : ''} />显示</label>
      <label class="stack-check ${item.showDimensions !== false ? 'is-active' : ''}" title="仅控制此实例；仍受顶部 XY 尺寸总开关约束"><input type="checkbox" data-stack-field="showDimensions" ${item.showDimensions !== false ? 'checked' : ''} />XY</label>
      ${canFreePlace ? `<label class="stack-check is-free ${item.freePlacement ? 'is-active' : ''}" title="开启后忽略自动 Z，不支撑其它结构，并允许与其它结构重叠"><input type="checkbox" data-stack-field="freePlacement" ${item.freePlacement ? 'checked' : ''} />自由摆放</label>` : ''}
      <label class="stack-check"><input type="checkbox" data-stack-field="mirrorX" ${item.mirrorX ? 'checked' : ''} />镜像 X</label>
      <label class="stack-check"><input type="checkbox" data-stack-field="mirrorY" ${item.mirrorY ? 'checked' : ''} />镜像 Y</label>
    </div>
    <div class="detail-hint">${escapeHtml(hint)}${item.visible === false ? (item.freePlacement ? ' · 当前隐藏' : ' · 当前隐藏，仍参与自动 Z') : ''}${metric?.valid && !metric.supported && scene.autoStackZ && !item.freePlacement ? ' · <strong>无重叠支撑</strong>' : ''}</div>
  `;
}


function setStackItemDimensions(item, enabled) {
  const visible = Boolean(enabled);
  item.showDimensions = visible;
  if (visible && !app.ui.showDimensions) {
    app.ui.showDimensions = true;
    localStorage.setItem('structz-dimensions', '1');
    syncDimensionToggles();
    renderBasePreview(true);
    renderCompositePreview(true);
  }
  renderStackList();
  renderStackDetail();
  renderStackStage(true);
  queueSnapshotSave();
  setStatus(visible ? `已显示“${item.name}”的 XY 尺寸` : `已隐藏“${item.name}”的 XY 尺寸`);
}


function renderStackStage(fit = false, options = {}) {
  const display = options.display
    || getStackDisplay(app.snapshot, { zScale: app.ui.stackZScale });
  const boxes = [];
  const anchors = new Map();
  for (const renderItem of display.renderItems) {
    if (!renderItem.metric.valid || renderItem.metric.item.visible === false) continue;
    anchors.set(renderItem.metric.item.id, {
      x: renderItem.metric.x,
      y: renderItem.metric.y,
      z: renderItem.metric.z,
    });
    for (const box of renderItem.boxes) {
      boxes.push({ ...box, itemId: renderItem.metric.item.id });
    }
  }

  if (app.stages.stack.view !== app.ui.view) {
    app.stages.stack.setView(app.ui.view, { fit: false });
  }
  app.stages.stack.setZDisplayScale(app.ui.stackZScale);
  app.stages.stack.setAutoStackZ(app.snapshot.stackScene.autoStackZ);
  app.stages.stack.setFreePlacementIds(
    app.snapshot.stackScene.items.filter((item) => item.freePlacement).map((item) => item.id),
  );
  app.stages.stack.setSnapStep(app.ui.snap);
  const dimensionIds = app.snapshot.stackScene.items
    .filter((item) => item.showDimensions !== false)
    .map((item) => item.id);
  app.stages.stack.setData(boxes, {
    fit,
    selectedId: app.ui.stackId,
    itemAnchors: anchors,
    bounds: display.bounds,
    forcePoints: app.snapshot.stackScene.forcePoints,
    forceGrayscale: app.snapshot.stackScene.forceGrayscale,
    forceOpacity: app.snapshot.stackScene.forceOpacity,
    showDimensions: app.ui.showDimensions,
    dimensionFontScale: app.ui.dimensionFontScale,
    dimensionIds,
  });
  setEmpty(app.empty.stack, !boxes.length);
  updateStackStats(display);
  updateDragHint();
}


function updateStackStats(display) {
  const auto = app.snapshot.stackScene.autoStackZ;
  const forceCount = app.snapshot.stackScene.forcePoints.length;
  dom.stackStats.innerHTML = `
    <span><b>${app.snapshot.stackScene.items.length}</b> 结构</span>
    ${forceCount ? `<span><b>${forceCount}</b> 力场</span>` : ''}
    <span><b>${formatNumber(display.totalHeight)}</b> 总高</span>
    <span class="auto-status ${auto ? '' : 'is-off'}"><i></i>${auto ? '自动 Z' : '手动 Z'}</span>
  `;
}


function updateDragHint() {
  const view = app.ui.view;
  const auto = app.snapshot.stackScene.autoStackZ;
  const free = selectedStackItem()?.freePlacement === true;
  const freeZ = !auto || free;
  let text = '切换正交视角后拖动结构';
  if (view === 'top') text = '俯视拖动 X / Y · Z 自动重算';
  if (view === 'bottom') text = '仰视拖动 X / Y · Z 自动重算';
  if (view === 'front') text = freeZ ? '前视拖动 X / Z' : '前视拖动 X · Z 自动锁定';
  if (view === 'back') text = freeZ ? '后视拖动 X / Z' : '后视拖动 X · Z 自动锁定';
  if (view === 'left') text = freeZ ? '左视拖动 Y / Z' : '左视拖动 Y · Z 自动锁定';
  if (view === 'right') text = freeZ ? '右视拖动 Y / Z' : '右视拖动 Y · Z 自动锁定';
  dom.dragHint.textContent = text;
  dom.dragHint.classList.toggle('is-active', view !== 'perspective');
  dom.dragHint.classList.toggle('is-hidden', !app.snapshot.stackScene.items.length);
}


function refreshStackTexts(display = getStackDisplay(app.snapshot)) {
  updateStackStats(display);
  const metrics = new Map(display.metrics.map((metric) => [metric.item.id, metric]));
  for (const item of app.snapshot.stackScene.items) {
    const metric = metrics.get(item.id);
    const row = dom.stackList.querySelector(`[data-stack-id="${CSS.escape(item.id)}"]`);
    if (!row) continue;
    const pos = row.querySelector('.js-stack-pos');
    if (pos) pos.textContent = `${item.visible === false ? '已隐藏 · ' : ''}X ${formatNumber(displayStackCoord(item, metric, 'x'))} · Y ${formatNumber(displayStackCoord(item, metric, 'y'))}`;
    const badge = row.querySelector('[data-stack-z]');
    if (badge) badge.textContent = `${item.freePlacement ? '自由 · ' : ''}Z ${formatNumber(metric?.z ?? item.z)}`;
  }
  const item = selectedStackItem();
  if (item) {
    const metric = metrics.get(item.id);
    const x = dom.stackDetail.querySelector('[data-stack-field="x"]');
    const y = dom.stackDetail.querySelector('[data-stack-field="y"]');
    const z = dom.stackDetail.querySelector('[data-stack-field="z"]');
    if (x && document.activeElement !== x) x.value = formatNumber(displayStackCoord(item, metric, 'x'), 3);
    if (y && document.activeElement !== y) y.value = formatNumber(displayStackCoord(item, metric, 'y'), 3);
    if (z && document.activeElement !== z) z.value = formatNumber(metric?.z ?? item.z, 3);
  }
  updateDragHint();
}


function handleStackDrag(itemId, changes) {
  const item = app.snapshot.stackScene.items.find((entry) => entry.id === itemId);
  if (!item) return;
  if (Number.isFinite(changes.x)) item.x = changes.x;
  if (Number.isFinite(changes.y)) item.y = changes.y;
  if (Number.isFinite(changes.z) && (!app.snapshot.stackScene.autoStackZ || item.freePlacement)) {
    item.z = changes.z;
  }
  const stack = computeStack(app.snapshot);
  const display = getStackDisplay(app.snapshot, {
    zScale: app.ui.stackZScale,
    stack,
  });
  renderStackStage(false, { display });
  refreshStackTexts(display);
  queueSnapshotSave({ recompute: false });
}


function refreshAfterBaseChange() {
  computeStack(app.snapshot);
  renderBaseList();
  renderBasePreview(false);
  renderBaseSelector();
  renderCompositeInstances();
  renderCompositePreview(false);
  renderStackList();
  renderStackDetail();
  renderStackStage(false);
  queueSnapshotSave();
}


function refreshAfterCompositeChange({ fit = false } = {}) {
  computeStack(app.snapshot);
  renderCompositeSwitcher();
  renderCompositePreview(fit);
  renderStackList();
  renderStackDetail();
  renderStackStage(false);
  queueSnapshotSave();
}


function addBase(shapeType = normalizedBaseShape({ shapeType: dom.newBaseShape?.value })) {
  const sameShapeCount = app.snapshot.baseStructures.filter(
    (item) => normalizedBaseShape(item) === shapeType,
  ).length;
  const dimensions = shapeType === 'sphere'
    ? { length: 1.8, width: 1.8, height: 1.8 }
    : shapeType === 'cylinder'
      ? { length: 1.8, width: 1.8, height: 2.4 }
      : shapeType === 'wirebond'
        ? { length: 3.2, width: 0.08, height: 0.9 }
        : { length: 2.4, width: 1.8, height: 1 };
  const wireFields = shapeType === 'wirebond'
    ? (() => {
        const layout = getWireBondLayout({ ...dimensions, shapeType });
        return {
          wireStart: { ...layout.rawStart },
          wireEnd: { ...layout.rawEnd },
        };
      })()
    : {};
  const base = {
    id: newId('base'),
    name: `${BASE_SHAPE_LABELS[shapeType]} ${String(sameShapeCount + 1).padStart(2, '0')}`,
    ...dimensions,
    ...wireFields,
    color: shapeType === 'wirebond'
      ? '#D8A23B'
      : PALETTE[app.snapshot.baseStructures.length % PALETTE.length],
    shapeType,
    notes: '',
    sortOrder: app.snapshot.baseStructures.length,
  };
  app.snapshot.baseStructures.push(base);
  app.ui.baseId = base.id;
  renderAll();
  queueSnapshotSave();
  setStatus(`已创建${baseShapeLabel(base)}“${base.name}”`);
}


function duplicateSelectedBase() {
  const base = selectedBase();
  if (!base) return;
  const copy = {
    ...base,
    id: newId('base'),
    name: `${base.name} 副本`,
    sortOrder: app.snapshot.baseStructures.length,
  };
  app.snapshot.baseStructures.push(copy);
  app.ui.baseId = copy.id;
  renderAll();
  queueSnapshotSave();
  toast(`已复制“${base.name}”`, 'success');
}


async function deleteBase(baseId) {
  const base = app.snapshot.baseStructures.find((item) => item.id === baseId);
  if (!base) return;
  const compositeRefs = app.snapshot.compositeStructures.filter((composite) =>
    composite.instances.some((instance) => instance.baseStructureId === baseId),
  );
  const stackRefs = app.snapshot.stackScene.items.filter(
    (item) => item.sourceType === 'base' && item.sourceId === baseId,
  );
  if (compositeRefs.length || stackRefs.length) {
    toast(`“${base.name}”仍被 ${compositeRefs.length} 个组合、${stackRefs.length} 个堆叠项引用`, 'error', 4000);
    return;
  }
  const confirmed = await confirmDialog({
    title: '删除基础构件？',
    message: `“${base.name}”将从构件库中移除，此操作会同步保存到数据库。`,
    confirmLabel: '删除',
    danger: true,
  });
  if (!confirmed) return;
  app.snapshot.baseStructures = app.snapshot.baseStructures.filter((item) => item.id !== baseId);
  normalizeSortOrders(app.snapshot.baseStructures);
  app.ui.baseId = app.snapshot.baseStructures[0]?.id || null;
  renderAll();
  queueSnapshotSave();
  toast('构件已删除');
}


function setBaseColor(base, color, { syncText = true } = {}) {
  const normalized = normalizeColor(color);
  if (!normalized) return false;
  base.color = normalized;
  for (const input of dom.baseInspector.querySelectorAll('[data-base-field="color"], [data-base-color-picker]')) {
    if (syncText || input.matches('[data-base-color-picker]')) input.value = normalized;
  }
  for (const swatch of dom.baseInspector.querySelectorAll('[data-base-color]')) {
    swatch.classList.toggle('is-active', swatch.dataset.baseColor === normalized);
  }
  refreshAfterBaseChange();
  return true;
}


function applyBaseScale() {
  const base = selectedBase();
  const input = dom.baseInspector.querySelector('[data-base-scale]');
  if (!base || !input) return;
  const percent = Number(input.value);
  if (!Number.isFinite(percent) || percent < 1 || percent > 1000) {
    toast('\u8bf7\u8f93\u5165 1-1000 \u4e4b\u95f4\u7684\u7f29\u653e\u767e\u5206\u6bd4', 'error');
    input.classList.add('is-invalid');
    return;
  }
  input.classList.remove('is-invalid');
  const factor = percent / 100;
  const next = {
    length: Math.round(base.length * factor * 10000) / 10000,
    width: Math.round(base.width * factor * 10000) / 10000,
    height: Math.round(base.height * factor * 10000) / 10000,
  };
  if (Object.values(next).some((value) => value <= 0 || value > 1000)) {
    toast('\u7f29\u653e\u540e\u7684\u5c3a\u5bf8\u8d85\u51fa 0-1000 \u8303\u56f4\uff0c\u8bf7\u8c03\u6574\u6bd4\u4f8b', 'error', 4200);
    return;
  }
  const before = `${formatNumber(base.length)} \u00d7 ${formatNumber(base.width)} \u00d7 ${formatNumber(base.height)}`;
  if (base.wireStart && base.wireEnd) {
    const scaledPoints = [base.wireStart, base.wireEnd].map((point) => ({
      x: Math.round(point.x * factor * 10000) / 10000,
      y: Math.round(point.y * factor * 10000) / 10000,
      z: Math.round(point.z * factor * 10000) / 10000,
    }));
    if (scaledPoints.some((point) => Math.abs(point.x) > 1000 || Math.abs(point.y) > 1000 || point.z > 1000)) {
      toast('\u7f29\u653e\u540e\u7684\u7aef\u70b9\u5750\u6807\u8d85\u51fa 1000 \u8303\u56f4\uff0c\u8bf7\u8c03\u6574\u6bd4\u4f8b', 'error', 4200);
      return;
    }
    [base.wireStart, base.wireEnd] = scaledPoints;
  }
  Object.assign(base, next);
  refreshAfterBaseChange();
  renderBaseForm();
  setStatus(`\u201c${base.name}\u201d\u5df2\u6309 ${percent}% \u7b49\u6bd4\u8c03\u6574\uff1a${before} \u2192 ${formatNumber(base.length)} \u00d7 ${formatNumber(base.width)} \u00d7 ${formatNumber(base.height)}`);
}


function bindBaseEvents() {
  $('add-base-btn').addEventListener('click', () => addBase());
  dom.duplicateBaseBtn.addEventListener('click', duplicateSelectedBase);

  dom.baseList.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-delete-base]');
    if (remove) {
      event.stopPropagation();
      deleteBase(remove.dataset.deleteBase);
      return;
    }
    const card = event.target.closest('[data-base-id]');
    if (!card) return;
    app.ui.baseId = card.dataset.baseId;
    renderAll();
  });

  dom.baseList.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('[data-base-id]');
    if (!card) return;
    event.preventDefault();
    app.ui.baseId = card.dataset.baseId;
    renderAll();
  });

  dom.baseInspector.addEventListener('input', (event) => {
    const base = selectedBase();
    if (!base) return;
    const wirePointKey = event.target.dataset.wirePoint;
    if (wirePointKey) {
      const axis = event.target.dataset.wireAxis;
      const value = Number(event.target.value);
      const valid = Number.isFinite(value)
        && Math.abs(value) <= 1000
        && (axis !== 'z' || value >= 0);
      event.target.classList.toggle('is-invalid', !valid);
      if (!valid) return;
      if (!base.wireStart || !base.wireEnd) {
        const layout = getWireBondLayout(base);
        base.wireStart = { ...layout.rawStart };
        base.wireEnd = { ...layout.rawEnd };
      }
      const target = wirePointKey === 'start' ? base.wireStart : base.wireEnd;
      target[axis] = value;
      refreshAfterBaseChange();
      return;
    }
    const field = event.target.dataset.baseField;
    if (!field) return;

    if (field === 'name') {
      if (event.target.value.trim()) {
        base.name = event.target.value;
        refreshAfterBaseChange();
      } else {
        event.target.classList.add('is-invalid');
      }
      return;
    }

    if (field === 'color') {
      const normalized = normalizeColor(event.target.value);
      event.target.classList.toggle('is-invalid', !normalized);
      if (normalized) setBaseColor(base, normalized, { syncText: false });
      return;
    }

    if (field === 'shapeType') {
      base.shapeType = normalizedBaseShape({ shapeType: event.target.value });
      renderBaseForm();
      refreshAfterBaseChange();
      return;
    }

    const value = Number(event.target.value);
    if (Number.isFinite(value) && value > 0) {
      event.target.classList.remove('is-invalid');
      base[field] = value;
      refreshAfterBaseChange();
    } else {
      event.target.classList.add('is-invalid');
    }
  });

  dom.baseInspector.addEventListener('change', (event) => {
    const base = selectedBase();
    if (!base) return;
    if (event.target.matches('[data-base-color-picker]')) {
      setBaseColor(base, event.target.value);
      return;
    }
    if (event.target.matches('[data-base-field="color"]')) {
      if (!setBaseColor(base, event.target.value)) {
        event.target.value = base.color;
        event.target.classList.remove('is-invalid');
      }
    }
  });

  dom.baseInspector.addEventListener('focusout', (event) => {
    const base = selectedBase();
    if (!base) return;
    const wirePointKey = event.target.dataset.wirePoint;
    if (wirePointKey) {
      const axis = event.target.dataset.wireAxis;
      const value = Number(event.target.value);
      const valid = Number.isFinite(value)
        && Math.abs(value) <= 1000
        && (axis !== 'z' || value >= 0);
      if (!valid) {
        const layout = getWireBondLayout(base);
        const point = wirePointKey === 'start' ? layout.rawStart : layout.rawEnd;
        event.target.value = formatNumber(point[axis], 3);
        event.target.classList.remove('is-invalid');
      }
      return;
    }
    const field = event.target.dataset.baseField;
    if (!field) return;
    if (field === 'name' && !event.target.value.trim()) {
      event.target.value = base.name;
      event.target.classList.remove('is-invalid');
    }
    if (field === 'color') {
      const normalized = normalizeColor(event.target.value);
      if (normalized) {
        setBaseColor(base, normalized);
      } else {
        event.target.value = base.color;
        event.target.classList.remove('is-invalid');
      }
    }
    if (['length', 'width', 'height'].includes(field) && !(Number(event.target.value) > 0)) {
      event.target.value = base[field];
      event.target.classList.remove('is-invalid');
    }
  });

  dom.baseInspector.addEventListener('click', (event) => {
    if (event.target.closest('[data-apply-base-scale]')) {
      applyBaseScale();
      return;
    }
    const swatch = event.target.closest('[data-base-color]');
    if (!swatch) return;
    const base = selectedBase();
    if (base) setBaseColor(base, swatch.dataset.baseColor);
  });

  dom.baseInspector.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !event.target.matches('[data-base-scale]')) return;
    event.preventDefault();
    applyBaseScale();
  });
}


function addComposite() {
  const index = app.snapshot.compositeStructures.length + 1;
  const composite = {
    id: newId('comp'),
    name: `组合 ${String(index).padStart(2, '0')}`,
    description: '',
    instances: [],
    sortOrder: app.snapshot.compositeStructures.length,
  };
  app.snapshot.compositeStructures.push(composite);
  app.ui.compositeId = composite.id;
  app.ui.instanceId = null;
  renderAll();
  queueSnapshotSave();
  setStatus(`已创建“${composite.name}”`);
}


async function deleteComposite(compositeId) {
  const composite = app.snapshot.compositeStructures.find((item) => item.id === compositeId);
  if (!composite) return;
  const refs = app.snapshot.stackScene.items.filter(
    (item) => item.sourceType === 'composite' && item.sourceId === compositeId,
  );
  if (refs.length) {
    toast(`“${composite.name}”仍被 ${refs.length} 个堆叠项引用，请先移除相关堆叠项`, 'error', 4000);
    return;
  }
  const confirmed = await confirmDialog({
    title: '删除组合结构？',
    message: `“${composite.name}”及其 ${composite.instances.length} 个实例将被移除。`,
    confirmLabel: '删除',
    danger: true,
  });
  if (!confirmed) return;
  app.snapshot.compositeStructures = app.snapshot.compositeStructures.filter((item) => item.id !== compositeId);
  normalizeSortOrders(app.snapshot.compositeStructures);
  app.ui.compositeId = app.snapshot.compositeStructures[0]?.id || null;
  app.ui.instanceId = null;
  renderAll();
  queueSnapshotSave();
  toast('组合结构已删除');
}


function addInstance() {
  const composite = selectedComposite();
  const baseId = dom.baseSelect.value;
  const base = app.snapshot.baseStructures.find((item) => item.id === baseId);
  if (!composite || !base) return;
  const bases = getBaseMaps(app.snapshot).bases;
  const design = getCompositeDesign(composite, bases);
  const x = design.bounds ? design.bounds.maxX + base.length / 2 + 0.45 : 0;
  const sameBaseCount = composite.instances.filter((instance) => instance.baseStructureId === base.id).length + 1;
  const instance = {
    id: newId('inst'),
    name: `${base.name} ${sameBaseCount}`,
    baseStructureId: base.id,
    x: Number(formatNumber(x, 3)),
    y: 0,
    z: 0,
    rotationZ: 0,
    sortOrder: composite.instances.length,
  };
  composite.instances.push(instance);
  app.ui.instanceId = instance.id;
  refreshAfterCompositeChange({ fit: true });
  renderCompositeInstances();
  queueSnapshotSave();
  setStatus(`已将“${base.name}”加入“${composite.name}”`);
}


function deleteInstance(instanceId) {
  const composite = selectedComposite();
  if (!composite) return;
  composite.instances = composite.instances.filter((item) => item.id !== instanceId);
  normalizeSortOrders(composite.instances);
  app.ui.instanceId = composite.instances[0]?.id || null;
  refreshAfterCompositeChange();
  renderCompositeInstances();
}


function bindCompositeEvents() {
  $('add-composite-btn').addEventListener('click', addComposite);
  $('delete-composite-btn').addEventListener('click', () => {
    if (app.ui.compositeId) deleteComposite(app.ui.compositeId);
  });
  $('add-instance-btn').addEventListener('click', addInstance);

  dom.compositeNameInput.addEventListener('input', () => {
    const composite = selectedComposite();
    if (!composite) return;
    const name = dom.compositeNameInput.value.trim();
    if (!name) {
      dom.compositeNameInput.classList.add('is-invalid');
      return;
    }
    dom.compositeNameInput.classList.remove('is-invalid');
    if (composite.name === name) return;
    composite.name = name;
    renderCompositeSwitcher();
    dom.compositeBadge.textContent = `${composite.name} / ${composite.instances.length} 实例`;
    renderStackSourceSelect();
    renderStackList();
    renderStackDetail();
    queueSnapshotSave();
  });

  dom.compositeNameInput.addEventListener('focusout', () => {
    const composite = selectedComposite();
    if (!composite) return;
    if (!dom.compositeNameInput.value.trim()) {
      dom.compositeNameInput.value = composite.name;
      dom.compositeNameInput.classList.remove('is-invalid');
    }
  });

  dom.compositeSwitcher.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-composite-id]');
    if (!chip) return;
    app.ui.compositeId = chip.dataset.compositeId;
    app.ui.instanceId = null;
    renderAll();
  });

  dom.instanceList.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-delete-instance]');
    if (remove) {
      event.stopPropagation();
      deleteInstance(remove.dataset.deleteInstance);
      return;
    }
    const card = event.target.closest('[data-instance-id]');
    if (!card) return;
    if (event.target.matches('input, button')) return;
    app.ui.instanceId = card.dataset.instanceId;
    renderCompositeInstances();
    renderCompositePreview();
  });

  dom.instanceList.addEventListener('input', (event) => {
    const card = event.target.closest('[data-instance-id]');
    const field = event.target.dataset.instanceField;
    if (!card || !field) return;
    const composite = selectedComposite();
    const instance = composite?.instances.find((item) => item.id === card.dataset.instanceId);
    if (!instance) return;

    if (field === 'name') {
      if (event.target.value.trim()) {
        instance.name = event.target.value;
        event.target.classList.remove('is-invalid');
        queueSnapshotSave();
      } else {
        event.target.classList.add('is-invalid');
      }
      return;
    }

    const value = Number(event.target.value);
    if (Number.isFinite(value)) {
      instance[field] = value;
      event.target.classList.remove('is-invalid');
      computeStack(app.snapshot);
      renderCompositePreview(false);
      renderStackList();
      renderStackDetail();
      renderStackStage(false);
      queueSnapshotSave();
    } else {
      event.target.classList.add('is-invalid');
    }
  });

  dom.instanceList.addEventListener('focusout', (event) => {
    const field = event.target.dataset.instanceField;
    if (!field) return;
    const card = event.target.closest('[data-instance-id]');
    const instance = selectedComposite()?.instances.find((item) => item.id === card?.dataset.instanceId);
    if (!instance) return;
    if (field === 'name' && !event.target.value.trim()) {
      event.target.value = instance.name;
      event.target.classList.remove('is-invalid');
    }
    const numericFields = ['x', 'y', 'z', 'rotationZ'];
    if (numericFields.includes(field) && !Number.isFinite(Number(event.target.value))) {
      event.target.value = instance[field];
      event.target.classList.remove('is-invalid');
    }
  });
}


function addStackItem() {
  const sourceId = dom.stackSourceSelect.value;
  const composite = app.snapshot.compositeStructures.find((item) => item.id === sourceId);
  if (!composite) return;
  const usedNames = new Set(app.snapshot.stackScene.items.map((item) => item.name));
  let nameIndex = 0;
  while (usedNames.has(`${composite.name} ${nameIndex}`)) nameIndex += 1;
  const design = getCompositeDesign(composite, getBaseMaps(app.snapshot).bases);
  const zeroPointX = design.bounds ? design.bounds.width / 2 : 0;
  const zeroPointY = design.bounds ? design.bounds.depth / 2 : 0;
  const item = {
    id: newId('stack'),
    name: `${composite.name} ${nameIndex}`,
    sourceType: 'composite',
    sourceId,
    x: app.ui.coordOrigin === 'zero' ? zeroPointX : 0,
    y: app.ui.coordOrigin === 'zero' ? zeroPointY : 0,
    z: 0,
    rotationZ: 0,
    mirrorX: false,
    mirrorY: false,
    visible: true,
    showDimensions: true,
    freePlacement: false,
    stackOrder: app.snapshot.stackScene.items.length,
  };
  app.snapshot.stackScene.items.push(item);
  app.ui.stackId = item.id;
  computeStack(app.snapshot);
  renderStackList();
  renderStackDetail();
  renderForcePoints();
  renderStackStage(true);
  queueSnapshotSave();
  setStatus(`已加入“${item.name}”，Z 按 X/Y 投影自动计算`);
}


function deleteStackItem(itemId) {
  app.snapshot.stackScene.items = app.snapshot.stackScene.items.filter((item) => item.id !== itemId);
  app.ui.stackSelection.delete(itemId);
  normalizeSortOrders(app.snapshot.stackScene.items, 'stackOrder');
  app.ui.stackId = app.snapshot.stackScene.items[0]?.id || null;
  computeStack(app.snapshot);
  renderStackList();
  renderStackDetail();
  renderForcePoints();
  renderStackStage(false);
  queueSnapshotSave();
}


function saveSelectionAsComposite() {
  const selected = selectedStackItems();
  if (selected.length < 2) {
    toast('请至少勾选两个堆叠实例', 'error');
    return;
  }

  const built = buildCompositeInstancesFromStack(
    app.snapshot,
    selected.map((item) => item.id),
  );
  if (!built) {
    toast('所选实例没有可转换的几何结构', 'error');
    return;
  }

  const { instances } = built;

  const existingNames = new Set(app.snapshot.compositeStructures.map((item) => item.name));
  let nameIndex = 1;
  let compositeName = `堆叠组合 ${String(nameIndex).padStart(2, '0')}`;
  while (existingNames.has(compositeName)) {
    nameIndex += 1;
    compositeName = `堆叠组合 ${String(nameIndex).padStart(2, '0')}`;
  }

  const composite = {
    id: newId('comp'),
    name: compositeName,
    description: `由堆叠场 ${selected.length} 个实例合并`,
    instances,
    sortOrder: app.snapshot.compositeStructures.length,
  };
  app.snapshot.compositeStructures.push(composite);
  app.ui.compositeId = composite.id;
  app.ui.instanceId = instances[0]?.id || null;
  app.ui.stackSelection.clear();
  renderAll();
  queueSnapshotSave();
  toast(`已保存为“${compositeName}”，可直接重命名`, 'success', 4000);
  setStatus(`已将 ${selected.length} 个堆叠实例保存为组合结构`);
  window.requestAnimationFrame(() => {
    dom.compositeNameInput.focus();
    dom.compositeNameInput.select();
  });
}


function moveStackItem(itemId, direction) {
  const ordered = [...app.snapshot.stackScene.items].sort(
    (a, b) => (Number(a.stackOrder) || 0) - (Number(b.stackOrder) || 0),
  );
  const index = ordered.findIndex((item) => item.id === itemId);
  if (index < 0) return;
  const target = clamp(index + direction, 0, ordered.length - 1);
  if (target === index) return;
  const [item] = ordered.splice(index, 1);
  ordered.splice(target, 0, item);
  ordered.forEach((entry, entryIndex) => {
    entry.stackOrder = entryIndex;
  });
  app.snapshot.stackScene.items = ordered;
  computeStack(app.snapshot);
  renderStackList();
  renderStackDetail();
  renderStackStage(false);
  queueSnapshotSave();
}


function bindStackEvents() {
  $('add-stack-item-btn').addEventListener('click', addStackItem);
  $('fit-view-btn').addEventListener('click', () => app.stages.stack.fit());
  dom.makeCompositeBtn.addEventListener('click', saveSelectionAsComposite);

  dom.selectAllStackBtn.addEventListener('click', () => {
    const items = app.snapshot.stackScene.items;
    const allSelected = items.length > 0 && items.every((item) => app.ui.stackSelection.has(item.id));
    app.ui.stackSelection.clear();
    if (!allSelected) {
      for (const item of items) app.ui.stackSelection.add(item.id);
      app.ui.stackId = items[0]?.id || app.ui.stackId;
    }
    renderStackList();
    renderStackDetail();
    renderStackStage(false);
  });

  dom.viewTabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    if (!button) return;
    app.ui.view = button.dataset.view;
    renderStackControls();
    renderStackStage(true);
  });

  dom.autoStackToggle.addEventListener('change', () => {
    app.snapshot.stackScene.autoStackZ = dom.autoStackToggle.checked;
    if (app.snapshot.stackScene.autoStackZ) computeStack(app.snapshot);
    renderStackControls();
    renderStackList();
    renderStackDetail();
    renderStackStage(false);
    queueSnapshotSave();
    setStatus(app.snapshot.stackScene.autoStackZ ? 'Z 自动堆叠已开启' : 'Z 已切换为手动模式');
  });

  dom.stackGap.addEventListener('input', () => {
    const value = Number(dom.stackGap.value);
    if (!Number.isFinite(value) || value < 0) return;
    app.snapshot.stackScene.stackGap = value;
    computeStack(app.snapshot);
    renderStackList();
    renderStackDetail();
    renderStackStage(false);
    queueSnapshotSave();
  });

  dom.stackBaseZ.addEventListener('input', () => {
    const value = Number(dom.stackBaseZ.value);
    if (!Number.isFinite(value)) return;
    app.snapshot.stackScene.baseZ = value;
    computeStack(app.snapshot);
    renderStackList();
    renderStackDetail();
    renderStackStage(false);
    queueSnapshotSave();
  });

  dom.snapSelect.addEventListener('change', () => {
    app.ui.snap = Number(dom.snapSelect.value) || 0.25;
    app.stages.stack.setSnapStep(app.ui.snap);
    localStorage.setItem('structz-snap', String(app.ui.snap));
    renderStackDetail();
  });

  dom.coordOriginSelect.addEventListener('change', () => {
    app.ui.coordOrigin = dom.coordOriginSelect.value === 'zero' ? 'zero' : 'center';
    localStorage.setItem('structz-coord-origin', app.ui.coordOrigin);
    renderStackList();
    renderStackDetail();
    renderForcePoints();
    setStatus(`坐标基准已切换为${stackCoordModeLabel()}`);
  });

  dom.stackZScale.addEventListener('input', () => {
    const percent = Number(dom.stackZScale.value);
    if (!Number.isFinite(percent) || percent < 5 || percent > 400) return;
    setStackZScale(percent / 100);
  });

  dom.stackZScale.addEventListener('change', () => {
    const raw = Number(dom.stackZScale.value);
    const percent = Number.isFinite(raw) && raw > 0
      ? Math.round(clamp(raw, STACK_Z_SCALE_MIN * 100, STACK_Z_SCALE_MAX * 100))
      : Math.round(app.ui.stackZScale * 100);
    dom.stackZScale.value = String(percent);
    setStackZScale(percent / 100);
    app.stages.stack.fit();
    setStatus(`Z \u8f74\u663e\u793a\u6bd4\u4f8b\u5df2\u8c03\u6574\u4e3a ${percent}%\uff0c\u771f\u5b9e\u5750\u6807\u4e0d\u53d8`);
  });

  dom.stackList.addEventListener('click', (event) => {
    const selector = event.target.closest('[data-select-stack]');
    if (selector) {
      event.stopPropagation();
      const itemId = selector.dataset.selectStack;
      if (selector.checked) {
        app.ui.stackSelection.add(itemId);
        app.ui.stackId = itemId;
      } else {
        app.ui.stackSelection.delete(itemId);
        if (app.ui.stackId === itemId) {
          app.ui.stackId = selectedStackItems()[0]?.id || itemId;
        }
      }
      renderStackList();
      renderStackDetail();
      renderStackStage(false);
      return;
    }
    const visibility = event.target.closest('[data-toggle-visible]');
    if (visibility) {
      event.stopPropagation();
      const item = app.snapshot.stackScene.items.find((entry) => entry.id === visibility.dataset.toggleVisible);
      if (!item) return;
      item.visible = item.visible === false;
      renderStackList();
      renderStackDetail();
      renderStackStage(false);
      queueSnapshotSave();
      setStatus(item.visible ? `已显示“${item.name}”` : `已隐藏“${item.name}”，仍参与自动 Z`);
      return;
    }
    const dimensions = event.target.closest('[data-toggle-dimensions]');
    if (dimensions) {
      event.stopPropagation();
      const item = app.snapshot.stackScene.items.find(
        (entry) => entry.id === dimensions.dataset.toggleDimensions,
      );
      if (!item) return;
      setStackItemDimensions(item, item.showDimensions === false);
      return;
    }
    const move = event.target.closest('[data-move-stack]');
    if (move) {
      event.stopPropagation();
      moveStackItem(move.dataset.moveStack, Number(move.dataset.direction));
      return;
    }
    const remove = event.target.closest('[data-delete-stack]');
    if (remove) {
      event.stopPropagation();
      deleteStackItem(remove.dataset.deleteStack);
      return;
    }
    const row = event.target.closest('[data-stack-id]');
    if (!row) return;
    app.ui.stackId = row.dataset.stackId;
    renderStackList();
    renderStackDetail();
    renderStackStage(false);
  });

  dom.stackDetail.addEventListener('input', (event) => {
    const field = event.target.dataset.stackField;
    if (!field) return;
    const item = selectedStackItem();
    if (!item) return;

    if (field === 'name') {
      const name = event.target.value.trim();
      if (!name) {
        event.target.classList.add('is-invalid');
        return;
      }
      event.target.classList.remove('is-invalid');
      item.name = name;
      renderStackList();
      queueSnapshotSave();
      return;
    }

    if (field === 'showDimensions') {
      setStackItemDimensions(item, event.target.checked);
      return;
    }

    if (field === 'freePlacement') {
      const currentDisplay = getStackDisplay(app.snapshot);
      const currentMetric = currentDisplay.metrics.find((entry) => entry.item.id === item.id);
      item.freePlacement = event.target.checked;
      if (item.freePlacement) item.z = Number(currentMetric?.z ?? item.z) || 0;
      computeStack(app.snapshot);
      renderStackList();
      renderStackDetail();
      renderStackStage(false);
      queueSnapshotSave();
      setStatus(item.freePlacement ? `“${item.name}”已切换为自由摆放` : `“${item.name}”已恢复自动 Z`);
      return;
    }

    if (field === 'visible' || field === 'mirrorX' || field === 'mirrorY') {
      item[field] = event.target.checked;
      if (field !== 'visible') computeStack(app.snapshot);
      renderStackList();
      renderStackStage(false);
      queueSnapshotSave();
      return;
    }

    if (field === 'rotationZ') {
      const rotationZ = Number(event.target.value);
      if (![0, 90, 180, 270].includes(rotationZ)) {
        event.target.classList.add('is-invalid');
        return;
      }
      event.target.classList.remove('is-invalid');
      item.rotationZ = rotationZ;
      computeStack(app.snapshot);
      renderStackList();
      renderStackStage(false);
      queueSnapshotSave();
      return;
    }

    const value = Number(event.target.value);
    if (!Number.isFinite(value)) {
      event.target.classList.add('is-invalid');
      return;
    }
    event.target.classList.remove('is-invalid');
    if (field === 'z' && app.snapshot.stackScene.autoStackZ && !item.freePlacement) return;
    const display = getStackDisplay(app.snapshot);
    const metric = display.metrics.find((entry) => entry.item.id === item.id);
    item[field] = field === 'x' || field === 'y'
      ? storedStackCoord(metric, field, value)
      : value;
    computeStack(app.snapshot);
    renderStackStage(false);
    refreshStackTexts();
    queueSnapshotSave();
  });

  dom.stackDetail.addEventListener('focusout', (event) => {
    const field = event.target.dataset.stackField;
    if (!field) return;
    const item = selectedStackItem();
    if (!item) return;
    if (field === 'name' && !event.target.value.trim()) {
      event.target.value = item.name;
      event.target.classList.remove('is-invalid');
    }
    if (['x', 'y', 'z'].includes(field) && !Number.isFinite(Number(event.target.value))) {
      event.target.value = formatNumber(item[field], 3);
      event.target.classList.remove('is-invalid');
    }
  });
}


function bindForcePointEvents() {
  dom.addForcePointBtn.addEventListener('click', addForcePoint);

  dom.forcePointList.addEventListener('click', (event) => {
    const select = event.target.closest('[data-select-force]');
    if (!select) return;
    app.ui.forcePointId = select.dataset.selectForce;
    renderForcePoints();
  });

  dom.forcePointDetail.addEventListener('click', (event) => {
    const direction = event.target.closest('[data-force-direction]');
    if (direction) {
      const point = selectedForcePoint();
      if (point) setForcePointDirection(point.id, direction.dataset.forceDirection);
      return;
    }
    const remove = event.target.closest('[data-delete-force]');
    if (remove) deleteForcePoint(remove.dataset.deleteForce);
  });

  dom.forcePointDetail.addEventListener('input', (event) => {
    const styleField = event.target.dataset.forceStyle;
    if (styleField) {
      const scene = app.snapshot.stackScene;
      if (styleField === 'grayscale') {
        scene.forceGrayscale = event.target.checked;
      } else if (styleField === 'opacity') {
        const percent = Number(event.target.value);
        if (!Number.isFinite(percent)) return;
        scene.forceOpacity = clamp(percent / 100, 0.1, 1);
        const label = event.target.closest('.force-opacity-control')?.querySelector('.js-force-opacity');
        if (label) label.textContent = `${Math.round(scene.forceOpacity * 100)}%`;
      }
      renderStackStage(false);
      queueSnapshotSave();
      return;
    }

    const field = event.target.dataset.forceField;
    if (!field) return;
    const point = selectedForcePoint();
    if (!point) return;

    if (field === 'name') {
      const name = event.target.value.trim();
      if (!name) {
        event.target.classList.add('is-invalid');
        return;
      }
      event.target.classList.remove('is-invalid');
      point.name = name;
      refreshForcePointTexts();
      queueSnapshotSave();
      return;
    }

    if (field === 'visible') {
      point.visible = event.target.checked;
      renderForcePoints();
      renderStackStage(false);
      queueSnapshotSave();
      setStatus(point.visible ? `已显示“${point.name}”力场` : `已隐藏“${point.name}”力场`);
      return;
    }

    const value = Number(event.target.value);
    if (!Number.isFinite(value)) {
      event.target.classList.add('is-invalid');
      return;
    }
    event.target.classList.remove('is-invalid');
    if (field === 'x' || field === 'y') {
      point[field] = storedForceCoord(field, value);
    } else if (field === 'strength') {
      point.strength = clamp(value / 100, 0, 3);
    } else if (field === 'radius') {
      point.radius = clamp(value, 0.001, 10000);
    }
    refreshForcePointTexts();
    renderStackStage(false);
    queueSnapshotSave();
  });

  dom.forcePointDetail.addEventListener('focusout', (event) => {
    const field = event.target.dataset.forceField;
    if (!field) return;
    const point = selectedForcePoint();
    if (!point) return;
    if (field === 'name') {
      if (!event.target.value.trim()) {
        event.target.value = point.name;
        event.target.classList.remove('is-invalid');
      }
      renderStackStage(false);
      return;
    }
    if (field === 'x' || field === 'y') {
      if (!Number.isFinite(Number(event.target.value))) {
        event.target.value = formatNumber(displayForceCoord(point, field), 3);
        event.target.classList.remove('is-invalid');
      }
    }
  });
}


function safeFilePart(value) {
  return String(value || 'struct-z')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 80) || 'struct-z';
}


function downloadTextFile(filename, content, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}


function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}


function baseRecordForExport(base) {
  const isWire = normalizedBaseShape(base) === 'wirebond';
  const layout = isWire ? getWireBondLayout(base) : null;
  return {
    name: base.name,
    length: base.length,
    width: base.width,
    height: base.height,
    color: base.color,
    shapeType: normalizedBaseShape(base),
    wireStartX: layout ? layout.rawStart.x : '',
    wireStartY: layout ? layout.rawStart.y : '',
    wireStartZ: layout ? layout.rawStart.z : '',
    wireEndX: layout ? layout.rawEnd.x : '',
    wireEndY: layout ? layout.rawEnd.y : '',
    wireEndZ: layout ? layout.rawEnd.z : '',
    notes: base.notes || '',
  };
}


function basesToCsv(bases) {
  const headers = [
    'name',
    'length',
    'width',
    'height',
    'color',
    'shapeType',
    'wireStartX',
    'wireStartY',
    'wireStartZ',
    'wireEndX',
    'wireEndY',
    'wireEndZ',
    'notes',
  ];
  const rows = bases.map((base) => {
    const record = baseRecordForExport(base);
    return headers.map((key) => csvCell(record[key])).join(',');
  });
  return '\ufeff' + headers.join(',') + '\n' + rows.join('\n') + '\n';
}


function exportBaseComponentsFile() {
  const bases = app.snapshot?.baseStructures || [];
  if (!bases.length) {
    toast('\u6ca1\u6709\u53ef\u5bfc\u51fa\u7684\u57fa\u7840\u6784\u4ef6', 'error');
    return;
  }
  const filename = 'struct-z-bases-' + safeFilePart(app.snapshot.project.name) + '.csv';
  downloadTextFile(filename, basesToCsv(bases), 'text/csv;charset=utf-8');
  setStatus('\u5df2\u5bfc\u51fa ' + bases.length + ' \u4e2a\u57fa\u7840\u6784\u4ef6');
}


function downloadBaseTemplate() {
  const template = [
    {
      name: '\u793a\u4f8b\u65b9\u5757',
      length: 2.4,
      width: 1.8,
      height: 1,
      color: '#E15632',
      shapeType: 'box',
      notes: '\u53ef\u5220\u9664\u793a\u4f8b\u884c',
    },
    {
      name: '\u793a\u4f8b\u5706\u67f1',
      length: 1.8,
      width: 1.8,
      height: 2.4,
      color: 'lightblue',
      shapeType: 'cylinder',
      notes: '\u652f\u6301 HTML \u989c\u8272\u540d',
    },
    {
      name: '\u793a\u4f8b\u952e\u5408\u7ebf',
      length: 3.2,
      width: 0.08,
      height: 0.9,
      color: '#D8A23B',
      shapeType: 'wirebond',
      wireStart: { x: -1.56, y: 0, z: 0 },
      wireEnd: { x: 1.56, y: 0, z: 0 },
      notes: '\u4e24\u7aef\u5750\u6807 / \u7ebf\u5f84 / \u5f27\u9ad8',
    },
  ];
  downloadTextFile('struct-z-base-template.csv', basesToCsv(template), 'text/csv;charset=utf-8');
  setStatus('\u57fa\u7840\u6784\u4ef6 CSV \u6a21\u677f\u5df2\u4e0b\u8f7d');
}


function compositeBundleForExport(composite) {
  const baseById = new Map(app.snapshot.baseStructures.map((base) => [base.id, base]));
  const dependencyIds = new Set(
    composite.instances.map((instance) => instance.baseStructureId).filter(Boolean),
  );
  const bases = [...dependencyIds]
    .map((id) => baseById.get(id))
    .filter(Boolean)
    .map(baseRecordForExport);
  return {
    format: 'structz-composite-bundle',
    version: 1,
    baseStructures: bases,
    compositeStructures: [
      {
        name: composite.name,
        description: composite.description || '',
        instances: composite.instances.map((instance) => {
          const source = baseById.get(instance.baseStructureId);
          return {
            name: instance.name,
            baseStructureId: instance.baseStructureId,
            baseStructureName: source?.name || '',
            x: instance.x,
            y: instance.y,
            z: instance.z,
            rotationZ: instance.rotationZ,
          };
        }),
      },
    ],
  };
}


function exportSelectedCompositeFile() {
  const composite = selectedComposite();
  if (!composite) {
    toast('\u8bf7\u5148\u9009\u62e9\u4e00\u4e2a\u7ec4\u5408\u7ed3\u6784', 'error');
    return;
  }
  const filename = 'struct-z-composite-' + safeFilePart(composite.name) + '.json';
  downloadTextFile(
    filename,
    JSON.stringify(compositeBundleForExport(composite), null, 2),
    'application/json;charset=utf-8',
  );
  setStatus('\u5df2\u5bfc\u51fa\u7ec4\u5408\u201c' + composite.name + '\u201d\u53ca\u4f9d\u8d56\u7684\u57fa\u7840\u6784\u4ef6');
}


function downloadCompositeTemplate() {
  const template = {
    format: 'structz-composite-bundle',
    version: 1,
    baseStructures: [
      {
        name: '\u6a21\u677f\u65b9\u5757',
        length: 2,
        width: 1,
        height: 1,
        color: 'orange',
        shapeType: 'box',
        notes: '',
      },
    ],
    compositeStructures: [
      {
        name: '\u6a21\u677f\u7ec4\u5408',
        description: '\u4e24\u4e2a\u6a21\u677f\u65b9\u5757\u5e76\u6392',
        instances: [
          {
            name: '\u65b9\u5757 A',
            baseStructureName: '\u6a21\u677f\u65b9\u5757',
            x: -0.6,
            y: 0,
            z: 0,
            rotationZ: 0,
          },
          {
            name: '\u65b9\u5757 B',
            baseStructureName: '\u6a21\u677f\u65b9\u5757',
            x: 0.6,
            y: 0,
            z: 0,
            rotationZ: 90,
          },
        ],
      },
    ],
  };
  downloadTextFile(
    'struct-z-composite-template.json',
    JSON.stringify(template, null, 2),
    'application/json;charset=utf-8',
  );
  setStatus('\u7ec4\u5408\u7ed3\u6784 JSON \u6a21\u677f\u5df2\u4e0b\u8f7d');
}


function exportSharedComponentFile(component) {
  const isComposite = component.kind === 'composite';
  const isStack = component.kind === 'stack';
  let payload;
  if (isStack) {
    if (!component.stackScene?.items?.length) {
      toast('共享堆叠数据不完整，无法下载', 'error');
      return;
    }
    payload = {
      format: 'structz-stack-bundle',
      version: 1,
      name: component.name,
      baseStructures: component.baseStructures || [],
      compositeStructures: component.compositeStructures || [],
      stackScene: component.stackScene,
    };
  } else if (isComposite) {
    const bases = component.baseStructures || [];
    const baseById = new Map(bases.map((base) => [base.id, base]));
    const composite = component.compositeStructure;
    if (!composite) {
      toast('共享组合数据不完整，无法下载', 'error');
      return;
    }
    payload = {
      format: 'structz-composite-bundle',
      version: 1,
      baseStructures: bases.map(baseRecordForExport),
      compositeStructures: [
        {
          name: component.name,
          description: composite.description || component.notes || '',
          instances: composite.instances.map((instance) => ({
            name: instance.name,
            baseStructureId: instance.baseStructureId,
            baseStructureName: baseById.get(instance.baseStructureId)?.name || '',
            x: instance.x,
            y: instance.y,
            z: instance.z,
            rotationZ: instance.rotationZ,
          })),
        },
      ],
    };
  } else {
    payload = {
      format: 'structz-base',
      version: 1,
      baseStructures: [baseRecordForExport(component)],
    };
  }
  downloadTextFile(
    'struct-z-shared-'
      + (isStack ? 'stack-' : isComposite ? 'composite-' : 'base-')
      + safeFilePart(component.name)
      + '.json',
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
}


async function handleProjectFile(file) {
  if (!file) return;
  try {
    const text = await readFileAsText(file);
    const payload = JSON.parse(text);
    const saved = await importProject(payload);
    await refreshProjects();
    hydrate(saved, { save: false });
    toast('项目已导入并写入数据库', 'success');
    setStatus(`已导入项目：${file.name}`);
  } catch (error) {
    toast(`项目导入失败：${error.message}`, 'error', 5000);
  }
}


async function handleBaseFile(file) {
  if (!file) return;
  try {
    const text = await readFileAsText(file);
    const bases = parseBaseFile(text, file.name, app.snapshot);
    const start = app.snapshot.baseStructures.length;
    bases.forEach((base, index) => {
      base.sortOrder = start + index;
    });
    app.snapshot.baseStructures.push(...bases);
    app.ui.baseId = bases[0]?.id || app.ui.baseId;
    renderAll();
    queueSnapshotSave();
    toast(`已导入 ${bases.length} 个基础构件`, 'success');
  } catch (error) {
    toast(`构件导入失败：${error.message}`, 'error', 5000);
  }
}


async function handleCompositeFile(file) {
  if (!file) return;
  try {
    const text = await readFileAsText(file);
    const bundle = parseCompositeBundle(text, app.snapshot);
    const baseStart = app.snapshot.baseStructures.length;
    bundle.bases.forEach((base, index) => {
      base.sortOrder = baseStart + index;
    });
    app.snapshot.baseStructures.push(...bundle.bases);
    const composites = bundle.composites;
    const start = app.snapshot.compositeStructures.length;
    composites.forEach((composite, index) => {
      composite.sortOrder = start + index;
    });
    app.snapshot.compositeStructures.push(...composites);
    app.ui.compositeId = composites[0]?.id || app.ui.compositeId;
    app.ui.instanceId = null;
    renderAll();
    queueSnapshotSave();
    toast(
      `已导入 ${composites.length} 个组合结构`
        + (bundle.bases.length ? `和 ${bundle.bases.length} 个依赖基础构件` : ''),
      'success',
    );
  } catch (error) {
    toast(`组合导入失败：${error.message}`, 'error', 5000);
  }
}


async function loadSample() {
  if (app.snapshot.baseStructures.length || app.snapshot.compositeStructures.length || app.snapshot.stackScene.items.length) {
    const confirmed = await confirmDialog({
      title: '载入示例并替换当前数据？',
      message: '当前项目的构件、组合与堆叠场将被示例数据替换。建议先导出 JSON 备份。',
      confirmLabel: '载入示例',
      danger: true,
    });
    if (!confirmed) return;
  }
  try {
    const saved = await loadSampleProject();
    await refreshProjects();
    hydrate(saved, { save: false });
    toast('示例项目已载入', 'success');
  } catch (error) {
    toast(`示例载入失败：${error.message}`, 'error', 5000);
  }
}


async function resetAll() {
  const confirmed = await confirmDialog({
    title: '清空当前项目？',
    message: '所有基础构件、组合结构和堆叠数据都会被删除。该操作无法撤销，建议先导出 JSON。',
    confirmLabel: '清空项目',
    danger: true,
  });
  if (!confirmed) return;
  try {
    const saved = await resetProject();
    await refreshProjects();
    hydrate(saved, { save: false });
    toast('项目已清空');
  } catch (error) {
    toast(`清空失败：${error.message}`, 'error', 5000);
  }
}


const STACK_VIEW_EXPORTS = [
  {
    key: 'top',
    title: '俯视',
    caption: 'X / Y 投影布局',
    view: 'top',
  },
  {
    key: 'front',
    title: '前视',
    caption: 'X / Z 结构关系',
    view: 'front',
  },
  {
    key: 'left',
    title: '左视',
    caption: 'Y / Z 结构关系',
    view: 'left',
  },
  {
    key: 'oblique-right',
    title: '斜上 45° · 右前',
    caption: '右前上方斜视',
    azimuth: 45,
  },
  {
    key: 'oblique-left',
    title: '斜上 45° · 左前',
    caption: '左前上方斜视',
    azimuth: -45,
  },
];

const VIEW_CAPTURE_WIDTH = 1600;
const VIEW_CAPTURE_HEIGHT = 900;
const VIEW_CAPTURE_ASPECT = VIEW_CAPTURE_WIDTH / VIEW_CAPTURE_HEIGHT;


function normalizeCapture(capture) {
  if (typeof capture === 'string' && capture.startsWith('data:image/')) {
    return { dataUrl: capture };
  }
  if (capture && typeof capture.dataUrl === 'string') return capture;
  throw new Error('视图截图数据无效，请刷新页面后重试');
}


function captureIsClipped(capture) {
  const edges = capture?.clippedEdges;
  return Boolean(edges && (edges.left || edges.right || edges.top || edges.bottom));
}


function captureObliqueView(stage, azimuth) {
  let capture = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const framePadding = 1.12 + attempt * 0.18;
    stage.perspectiveCamera.aspect = VIEW_CAPTURE_ASPECT;
    stage.perspectiveCamera.updateProjectionMatrix();
    stage.setObliqueView(azimuth, 45, {
      aspect: VIEW_CAPTURE_ASPECT,
      framePadding,
    });
    stage.renderFrame();
    capture = normalizeCapture(stage.captureImage({
      width: VIEW_CAPTURE_WIDTH,
      height: VIEW_CAPTURE_HEIGHT,
      shadows: true,
    }));
    if (!captureIsClipped(capture)) break;
  }
  return capture;
}


function captureStackViewImages(onProgress = () => {}) {
  const stage = app.stages.stack;
  const pose = stage.capturePose();
  const images = [];
  try {
    stage.renderFrame();
    const currentCapture = normalizeCapture(
      stage.captureImage({ shadows: stage.view !== 'top' }),
    );
    const total = STACK_VIEW_EXPORTS.length + 1;
    let completed = 0;

    for (const definition of STACK_VIEW_EXPORTS) {
      if (definition.azimuth !== undefined) {
        const capture = captureObliqueView(stage, definition.azimuth);
        images.push({
          key: definition.key,
          title: definition.title,
          caption: definition.caption,
          dataUrl: capture.dataUrl,
          width: capture.width,
          height: capture.height,
        });
        completed += 1;
        onProgress(completed, total, definition.title);
        continue;
      } else {
        stage.setView(definition.view, { fit: true });
      }
      const capture = normalizeCapture(
        stage.captureImage({ shadows: definition.key !== 'top' }),
      );
      images.push({
        key: definition.key,
        title: definition.title,
        caption: definition.caption,
        dataUrl: capture.dataUrl,
        width: capture.width,
        height: capture.height,
      });
      completed += 1;
      onProgress(completed, total, definition.title);
    }

    images.push({
      key: 'current',
      title: '当前视图',
      caption: '导出时的工作视角',
      dataUrl: currentCapture.dataUrl,
      width: currentCapture.width,
      height: currentCapture.height,
    });
    onProgress(total, total, '当前视图');
  } finally {
    stage.restorePose(pose);
    stage.renderFrame();
  }
  return images;
}


async function exportStackViewsPptx(button) {
  if (!app.snapshot.stackScene.items.length) {
    toast('堆叠场为空，请先加入组合结构', 'error', 3600);
    return;
  }
  const label = button.textContent;
  button.disabled = true;
  try {
    await flushSave();
    button.textContent = '抓取视角 0/6…';
    const images = captureStackViewImages((completed, total) => {
      button.textContent = `抓取视角 ${completed}/${total}…`;
    });
    button.textContent = '生成 PPTX…';
    await downloadStackViewsPptx({
      projectName: app.snapshot.project.name,
      exportedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      images,
    });
    toast('六视角 PPTX 已导出', 'success');
    setStatus('已导出俯视、前视、左视、两个 45° 斜视和当前视图');
  } catch (error) {
    toast(`视图 PPTX 导出失败：${error.message}`, 'error', 6000);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}


const ROTATION_GIF_SIZE = 1200;
const ROTATION_GIF_FRAME_DELAY_MS = 60;
const ROTATION_GIF_ELEVATION = 35;
const ROTATION_GIF_DEFAULT_SPEED = 1;
const ROTATION_GIF_SPEED_PROFILES = [
  { value: 0.25, label: '0.25\u00d7', frameCount: 216 },
  { value: 0.33, label: '0.33\u00d7', frameCount: 162 },
  { value: 0.4, label: '0.4\u00d7', frameCount: 135 },
  { value: 0.5, label: '0.5\u00d7', frameCount: 108 },
  { value: 0.6, label: '0.6\u00d7', frameCount: 90 },
  { value: 0.75, label: '0.75\u00d7', frameCount: 72 },
  { value: 1, label: '1\u00d7', frameCount: 54 },
  { value: 1.25, label: '1.25\u00d7', frameCount: 43 },
  { value: 1.5, label: '1.5\u00d7', frameCount: 36 },
  { value: 2, label: '2\u00d7', frameCount: 27 },
];
const ROTATION_GIF_SPEED_BY_VALUE = new Map(
  ROTATION_GIF_SPEED_PROFILES.map((profile) => [profile.value, profile]),
);
const LEGACY_GIF_DELAY_TO_SPEED = new Map([
  [120, 0.5],
  [80, 0.75],
  [60, 1],
  [40, 1.5],
  [30, 2],
]);


function normalizeRotationGifSpeed(value) {
  const speed = Number(value);
  if (ROTATION_GIF_SPEED_BY_VALUE.has(speed)) return speed;
  if (LEGACY_GIF_DELAY_TO_SPEED.has(speed)) return LEGACY_GIF_DELAY_TO_SPEED.get(speed);
  return ROTATION_GIF_DEFAULT_SPEED;
}


function selectedRotationGifProfile() {
  const speed = normalizeRotationGifSpeed(dom.rotationGifSpeed?.value);
  return ROTATION_GIF_SPEED_BY_VALUE.get(speed)
    ?? ROTATION_GIF_SPEED_BY_VALUE.get(ROTATION_GIF_DEFAULT_SPEED);
}


function rotationGifDurationLabel(frameCount) {
  const seconds = (frameCount * ROTATION_GIF_FRAME_DELAY_MS) / 1000;
  return `${Number(seconds.toFixed(2))} 秒`;
}


async function exportStackRotationGif(button) {
  if (!app.snapshot.stackScene.items.length) {
    toast('堆叠场为空，请先加入组合结构', 'error', 3600);
    return;
  }
  const label = button.textContent;
  const stage = app.stages.stack;
  const pose = stage.capturePose();
  const speedProfile = selectedRotationGifProfile();
  const frameCount = speedProfile.frameCount;
  button.disabled = true;
  try {
    await flushSave();
    const frames = [];
    for (let index = 0; index < frameCount; index += 1) {
      const azimuth = (index * 360) / frameCount;
      stage.setObliqueView(azimuth, ROTATION_GIF_ELEVATION, {
        aspect: 1,
        framePadding: 1.18,
      });
      stage.renderFrame();
      const capture = normalizeCapture(stage.captureAnimationFrame({
        width: ROTATION_GIF_SIZE,
        height: ROTATION_GIF_SIZE,
        shadows: true,
      }));
      frames.push(capture.dataUrl);
      button.textContent = `渲染旋转 ${index + 1}/${frameCount}…`;
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    }
    stage.restorePose(pose);
    stage.renderFrame();
    button.textContent = '编码高清晰 GIF…';
    await downloadRotationGif({
      projectName: app.snapshot.project.name,
      exportedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      frameDelayMs: ROTATION_GIF_FRAME_DELAY_MS,
      frames,
    });
    toast('高清晰旋转 GIF 已导出', 'success');
    setStatus(
      `已导出 ${ROTATION_GIF_SIZE} × ${ROTATION_GIF_SIZE}、${frameCount} 帧旋转 GIF，`
      + `${ROTATION_GIF_FRAME_DELAY_MS} ms/帧（${speedProfile.label}，约 ${rotationGifDurationLabel(frameCount)}）`,
    );
  } catch (error) {
    toast(`旋转 GIF 导出失败：${error.message}`, 'error', 6000);
  } finally {
    stage.restorePose(pose);
    stage.renderFrame();
    button.disabled = false;
    button.textContent = label;
  }
}


function bindHeaderEvents() {
  dom.projectName.addEventListener('input', () => {
    const value = dom.projectName.value;
    if (value.trim()) {
      app.snapshot.project.name = value;
      const project = app.projects.find((item) => item.id === app.snapshot.project.id);
      if (project) project.name = value;
      renderProjectSelector();
      queueSnapshotSave();
    }
  });
  dom.projectName.addEventListener('blur', () => {
    if (!dom.projectName.value.trim()) {
      dom.projectName.value = app.snapshot.project.name || '未命名结构研究';
      app.snapshot.project.name = dom.projectName.value;
      const project = app.projects.find((item) => item.id === app.snapshot.project.id);
      if (project) project.name = dom.projectName.value;
      renderProjectSelector();
      queueSnapshotSave();
    }
  });

  dom.projectSelect.addEventListener('change', () => {
    switchProject(dom.projectSelect.value);
  });
  dom.newProjectBtn.addEventListener('click', createNewProject);
  dom.saveAsProjectBtn.addEventListener('click', saveProjectCopy);
  dom.sharedLibraryBtn.addEventListener('click', () => openSharedLibrary('all'));
  dom.baseSharedBtn.addEventListener('click', () => openSharedAreaActions('base'));
  dom.sharedCompositeBtn.addEventListener('click', () => openSharedAreaActions('composite'));
  dom.stackSharedBtn.addEventListener('click', () => openSharedAreaActions('stack'));

  $('sample-btn').addEventListener('click', loadSample);
  $('reset-btn').addEventListener('click', resetAll);
  $('help-btn').addEventListener('click', openHelpPage);
  $('stack-help-tips').querySelector('[data-open-help]').addEventListener('click', openHelpPage);
  $('import-project-btn').addEventListener('click', () => dom.projectFileInput.click());
  $('import-base-btn').addEventListener('click', () => dom.baseFileInput.click());
  $('import-composite-btn').addEventListener('click', () => dom.compositeFileInput.click());
  $('export-base-btn').addEventListener('click', exportBaseComponentsFile);
  $('base-template-btn').addEventListener('click', downloadBaseTemplate);
  $('export-composite-btn').addEventListener('click', exportSelectedCompositeFile);
  $('composite-template-btn').addEventListener('click', downloadCompositeTemplate);
  $('export-btn').addEventListener('click', async () => {
    await flushSave();
    downloadProjectExport();
    toast('项目 JSON 已导出', 'success');
  });
  $('views-pptx-btn').addEventListener('click', (event) => {
    exportStackViewsPptx(event.currentTarget);
  });
  $('rotation-gif-btn').addEventListener('click', (event) => {
    exportStackRotationGif(event.currentTarget);
  });
  dom.rotationGifSpeed?.addEventListener('change', (event) => {
    const speed = normalizeRotationGifSpeed(event.target.value);
    event.target.value = String(speed);
    localStorage.setItem('structz-gif-speed', String(speed));
  });
  $('db-btn').addEventListener('click', () => {
    downloadDatabase();
    toast('SQLite 备份已开始下载');
  });

  dom.projectFileInput.addEventListener('change', async () => {
    await handleProjectFile(dom.projectFileInput.files[0]);
    dom.projectFileInput.value = '';
  });
  dom.baseFileInput.addEventListener('change', async () => {
    await handleBaseFile(dom.baseFileInput.files[0]);
    dom.baseFileInput.value = '';
  });
  dom.compositeFileInput.addEventListener('change', async () => {
    await handleCompositeFile(dom.compositeFileInput.files[0]);
    dom.compositeFileInput.value = '';
  });
}


function bindKeyboard() {
  window.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target.matches('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key.toLowerCase() === 'r') {
      const instance = selectedInstance();
      if (!instance) return;
      event.preventDefault();
      instance.rotationZ = ((Number(instance.rotationZ) || 0) + 90) % 360;
      refreshAfterCompositeChange();
      renderCompositeInstances();
      setStatus(`“${instance.name}”已旋转 90°`);
    }
  });
}


function bindEvents() {
  bindBaseEvents();
  bindCompositeEvents();
  bindStackEvents();
  bindForcePointEvents();
  bindDimensionControls();
  bindUIFontControls();
  bindHeaderEvents();
  bindKeyboard();
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
}


function exposeDebugApi() {
  if (!new URLSearchParams(window.location.search).has('debug')) return;
  window.__STRUCTZ__ = {
    app,
    computeStack,
    getStackDisplay,
    stages: app.stages,
  };
}


async function init() {
  const loading = showLoading();
  const savedSnap = Number(localStorage.getItem('structz-snap'));
  if (Number.isFinite(savedSnap) && savedSnap > 0) app.ui.snap = savedSnap;
  app.ui.stackZScale = normalizeStackZScale(localStorage.getItem('structz-stack-z-scale'));
  const savedOrigin = localStorage.getItem('structz-coord-origin');
  if (savedOrigin === 'zero' || savedOrigin === 'center') app.ui.coordOrigin = savedOrigin;
  app.ui.showDimensions = localStorage.getItem('structz-dimensions') === '1';
  app.ui.dimensionFontScale = normalizeDimensionFontScale(
    localStorage.getItem('structz-dimension-font-scale') ?? 1,
  );
  if (dom.rotationGifSpeed) {
    const savedSpeed = localStorage.getItem('structz-gif-speed');
    const legacyDelay = localStorage.getItem('structz-gif-frame-delay');
    const speed = normalizeRotationGifSpeed(savedSpeed ?? legacyDelay);
    dom.rotationGifSpeed.value = String(speed);
    if (!savedSpeed && legacyDelay) {
      localStorage.setItem('structz-gif-speed', String(speed));
      localStorage.removeItem('structz-gif-frame-delay');
    }
  }
  applyUIFontScale(
    localStorage.getItem('structz-ui-font-scale') ?? DEFAULT_UI_FONT_SCALE,
  );
  setupStages();
  setupSplitters();
  setupStackRowResizer();
  setupSaveStatus();
  bindEvents();
  exposeDebugApi();

  try {
    const [projectsPayload, sharedPayload, authPayload, snapshot] = await Promise.all([
      fetchProjects(),
      fetchSharedComponents(),
      fetchAuthStatus(),
      fetchProject(),
    ]);
    app.user = authPayload.user;
    app.projects = projectsPayload.projects || [];
    app.sharedComponents = sharedPayload.components || [];
    hydrate(snapshot, { save: false });
    loading.classList.add('is-hidden');
    window.setTimeout(() => loading.remove(), 420);
  } catch (error) {
    loading.querySelector('.loading-mark span').textContent = 'LOAD FAILED';
    toast(`无法连接本地数据库：${error.message}`, 'error', 8000);
    window.setTimeout(() => {
      loading.classList.add('is-hidden');
      window.setTimeout(() => loading.remove(), 420);
    }, 1600);
  }
}


init();
