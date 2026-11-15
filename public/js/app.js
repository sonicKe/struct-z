import {
  activateProject,
  createProject,
  deleteSharedComponent,
  downloadDatabase,
  downloadProjectExport,
  downloadStackViewsPptx,
  duplicateProject,
  fetchProject,
  fetchProjects,
  fetchSharedComponents,
  flushSave,
  getSharedIdentity,
  importProject,
  loadSampleProject,
  queueSave,
  resetProject,
  saveSharedComponent,
  setSharedOwnerName,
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
  newId,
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
  stackStats: $('stack-stats'),
  stackStage: $('stack-stage'),
  dragHint: $('drag-hint'),
  autoStackToggle: $('auto-stack-toggle'),
  stackDimensionsToggle: $('stack-dimensions-toggle'),
  dimensionFontScaleSelect: $('dimension-font-select'),
  stackZScale: $('stack-z-scale'),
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
};

const app = {
  snapshot: null,
  projects: [],
  sharedComponents: [],
  ui: {
    baseId: null,
    compositeId: null,
    instanceId: null,
    stackId: null,
    stackSelection: new Set(),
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
};


function normalizedBaseShape(base) {
  return BASE_SHAPE_TYPES.includes(base?.shapeType) ? base.shapeType : 'box';
}


function baseShapeLabel(base) {
  return BASE_SHAPE_LABELS[normalizedBaseShape(base)] || BASE_SHAPE_LABELS.box;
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


function queueSnapshotSave() {
  if (!app.snapshot) return;
  computeStack(app.snapshot);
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


function selectedStackItems() {
  if (!app.snapshot) return [];
  const selected = app.ui.stackSelection;
  return [...app.snapshot.stackScene.items]
    .filter((item) => selected.has(item.id))
    .sort((a, b) => (Number(a.stackOrder) || 0) - (Number(b.stackOrder) || 0));
}


function stackCoordModeLabel() {
  return app.ui.coordOrigin === 'zero' ? '投影左下角 0 点' : '结构中心点';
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
  snapshot.project = snapshot.project || { id: 'main', name: '未命名结构研究' };

  for (const item of snapshot.stackScene.items) {
    if (item.visible === undefined) item.visible = true;
    if (item.mirrorX === undefined) item.mirrorX = false;
    if (item.mirrorY === undefined) item.mirrorY = false;
    if (item.rotationZ === undefined) item.rotationZ = 0;
    if (item.showDimensions === undefined) item.showDimensions = true;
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
  ensureSelections();
  computeStack(app.snapshot);
  renderAll();
  if (save) queueSnapshotSave();
}


function renderAll() {
  ensureSelections();
  syncDimensionToggles();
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


function sharedComponentMarkup() {
  if (!app.sharedComponents.length) {
    return '<div class="shared-empty">共享库还是空的。先选中一个构件，再点击下方“上传当前构件”。</div>';
  }
  return app.sharedComponents
    .map((component) => {
      const owner = component.ownerName || '匿名用户';
      const ownerLabel = component.editable ? '我的' : owner;
      return `
        <div class="shared-item ${component.editable ? 'is-owned' : ''}">
          <span class="object-swatch" style="--swatch:${escapeHtml(component.color)}"></span>
          <span class="shared-item-copy">
            <strong>${escapeHtml(component.name)} <em class="shared-owner-tag">${escapeHtml(ownerLabel)}</em></strong>
            <span>${escapeHtml(BASE_SHAPE_LABELS[component.shapeType] || BASE_SHAPE_LABELS.box)} · ${formatNumber(component.length)} × ${formatNumber(component.width)} × ${formatNumber(component.height)}</span>
          </span>
          <span class="shared-item-actions">
            <button class="btn btn-soft" type="button" data-add-shared="${escapeHtml(component.id)}">加入项目</button>
            <button class="row-action" type="button" data-download-shared="${escapeHtml(component.id)}" title="下载为 JSON" aria-label="下载为 JSON">↓</button>
            ${component.editable ? `<button class="row-action is-danger" type="button" data-delete-shared="${escapeHtml(component.id)}" title="从共享库删除" aria-label="从共享库删除">×</button>` : ''}
          </span>
        </div>
      `;
    })
    .join('');
}


function renderSharedLibraryModal() {
  const root = $('modal-root');
  const base = selectedBase();
  const identity = getSharedIdentity();
  root.innerHTML = `
    <div class="modal-backdrop" role="presentation">
      <div class="modal-card shared-modal" role="dialog" aria-modal="true" aria-labelledby="shared-modal-title">
        <div class="modal-kicker">SHARED COMPONENTS</div>
        <h3 id="shared-modal-title">公共共享库</h3>
        <p>共享库写入服务器公共数据库：所有用户都可以加入项目或下载，只有上传者可以更新和删除。</p>
        <div class="shared-identity">
          <label class="field">
            <span>我的上传署名</span>
            <input class="input" data-shared-owner-name value="${escapeHtml(identity.name)}" maxlength="80" />
          </label>
          <small>署名用于展示；修改权限绑定当前浏览器身份。</small>
        </div>
        <div class="shared-list" id="shared-list">${sharedComponentMarkup()}</div>
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-shared-close>关闭</button>
          <button class="btn btn-primary" type="button" data-shared-save ${base ? '' : 'disabled'}>上传当前构件</button>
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
  root.querySelector('[data-shared-owner-name]').addEventListener('change', (event) => {
    const identity = setSharedOwnerName(event.target.value);
    event.target.value = identity.name;
    toast('共享署名已更新为“' + identity.name + '”', 'success');
  });
  root.querySelectorAll('[data-add-shared]').forEach((button) => {
    button.addEventListener('click', () => {
      const component = app.sharedComponents.find((item) => item.id === button.dataset.addShared);
      if (!component) return;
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
      };
      app.snapshot.baseStructures.push(created);
      app.ui.baseId = created.id;
      renderAll();
      queueSnapshotSave();
      close();
      toast('已从共享库加入“' + created.name + '”', 'success');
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
  root.querySelector('[data-shared-save]').addEventListener('click', async (event) => {
    const current = selectedBase();
    if (!current) return;
    event.currentTarget.disabled = true;
    try {
      await saveSharedComponent({
        name: current.name,
        length: current.length,
        width: current.width,
        height: current.height,
        color: current.color,
        shapeType: normalizedBaseShape(current),
        notes: current.notes || '',
      });
      await refreshSharedComponents();
      renderSharedLibraryModal();
      toast('“' + current.name + '”已上传到共享库', 'success');
    } catch (error) {
      event.currentTarget.disabled = false;
      toast('上传共享库失败：' + error.message, 'error', 5000);
    }
  });
}


async function openSharedLibrary() {
  try {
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
              <li>选择矩形体、圆柱体或球体，输入长宽高与颜色。</li>
              <li>“等比缩放”会同时改变三个实际尺寸，并同步到所有引用它的组合与堆叠。</li>
              <li>CSV / JSON 可导入，也可导出并下载模板。</li>
              <li>共享库支持上传、下载、加入项目；只有上传者可修改。</li>
            </ul>
          </section>
          <section class="help-section">
            <h4>02 · 组合结构</h4>
            <ul>
              <li>把基础构件加为实例，输入实例名和 X / Y / Z 坐标。</li>
              <li>实例支持 90° 旋转，也可以在预览中直接拖动。</li>
              <li>导出 JSON 会包含依赖的基础构件，方便在其他项目导入。</li>
              <li>在堆叠场勾选多个实例，可反向保存为新的组合结构。</li>
            </ul>
          </section>
          <section class="help-section">
            <h4>03 · 堆叠场</h4>
            <ul>
              <li>Z 自动堆叠会按 X / Y 投影找到支撑面。</li>
              <li>使用上方视图切换：俯视移动 X / Y，前后左右视图还可移动 Z。</li>
              <li>拖动时按 Shift 可临时关闭吸附。</li>
              <li>Z 比例只改变显示高度，不改变真实坐标。</li>
              <li>XY 尺寸可按实例分别开关，字号可调。</li>
            </ul>
          </section>
          <section class="help-section">
            <h4>04 · 项目与导出</h4>
            <ul>
              <li>顶部可切换、新建、另存项目，并导入 / 导出项目 JSON。</li>
              <li>“视图 PPTX”导出俯、前、左、两个 45° 斜视和当前视图。</li>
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
          <span>${baseShapeLabel(base)} · ${formatNumber(base.length)} × ${formatNumber(base.width)} × ${formatNumber(base.height)}</span>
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
  const xLabel = shapeType === 'box' ? '长 X' : '直径 X';
  const yLabel = shapeType === 'box' ? '宽 Y' : '直径 Y';
  const zLabel = shapeType === 'sphere' ? '直径 Z' : '高 Z';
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
          </select>
        </label>
      </div>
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
  dom.baseDims.textContent = `${formatNumber(base.length)} × ${formatNumber(base.width)} × ${formatNumber(base.height)}`;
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
  dom.baseDims.textContent = `${formatNumber(base.length)} × ${formatNumber(base.width)} × ${formatNumber(base.height)}`;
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
    ? bases.map((base) => `<option value="${escapeHtml(base.id)}">${escapeHtml(base.name)} · ${formatNumber(base.length)}×${formatNumber(base.width)}×${formatNumber(base.height)}</option>`).join('')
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
          <span class="z-badge ${app.snapshot.stackScene.autoStackZ ? 'is-auto' : ''}" data-stack-z="${escapeHtml(item.id)}">Z ${formatNumber(metric?.z ?? item.z)}</span>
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
  const hint = !metric?.valid
    ? '来源结构已缺失'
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
      <label class="coord-field"><span>Z</span><input type="number" step="${app.ui.snap}" data-stack-field="z" value="${formatNumber(metric?.z ?? item.z, 3)}" ${scene.autoStackZ ? 'disabled title="自动 Z 已开启"' : ''} /></label>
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
      <label class="stack-check"><input type="checkbox" data-stack-field="mirrorX" ${item.mirrorX ? 'checked' : ''} />镜像 X</label>
      <label class="stack-check"><input type="checkbox" data-stack-field="mirrorY" ${item.mirrorY ? 'checked' : ''} />镜像 Y</label>
    </div>
    <div class="detail-hint">${escapeHtml(hint)}${item.visible === false ? ' · 当前隐藏，仍参与自动 Z' : ''}${metric?.valid && !metric.supported && scene.autoStackZ ? ' · <strong>无重叠支撑</strong>' : ''}</div>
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


function renderStackStage(fit = false) {
  const display = getStackDisplay(app.snapshot, { zScale: app.ui.stackZScale });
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
  app.stages.stack.setSnapStep(app.ui.snap);
  const dimensionIds = app.snapshot.stackScene.items
    .filter((item) => item.showDimensions !== false)
    .map((item) => item.id);
  app.stages.stack.setData(boxes, {
    fit,
    selectedId: app.ui.stackId,
    itemAnchors: anchors,
    bounds: display.bounds,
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
  dom.stackStats.innerHTML = `
    <span><b>${app.snapshot.stackScene.items.length}</b> 结构</span>
    <span><b>${formatNumber(display.totalHeight)}</b> 总高</span>
    <span class="auto-status ${auto ? '' : 'is-off'}"><i></i>${auto ? '自动 Z' : '手动 Z'}</span>
  `;
}


function updateDragHint() {
  const view = app.ui.view;
  const auto = app.snapshot.stackScene.autoStackZ;
  let text = '切换正交视角后拖动结构';
  if (view === 'top') text = '俯视拖动 X / Y · Z 自动重算';
  if (view === 'bottom') text = '仰视拖动 X / Y · Z 自动重算';
  if (view === 'front') text = auto ? '前视拖动 X · Z 自动锁定' : '前视拖动 X / Z';
  if (view === 'back') text = auto ? '后视拖动 X · Z 自动锁定' : '后视拖动 X / Z';
  if (view === 'left') text = auto ? '左视拖动 Y · Z 自动锁定' : '左视拖动 Y / Z';
  if (view === 'right') text = auto ? '右视拖动 Y · Z 自动锁定' : '右视拖动 Y / Z';
  dom.dragHint.textContent = text;
  dom.dragHint.classList.toggle('is-active', view !== 'perspective');
  dom.dragHint.classList.toggle('is-hidden', !app.snapshot.stackScene.items.length);
}


function refreshStackTexts() {
  const display = getStackDisplay(app.snapshot);
  updateStackStats(display);
  const metrics = new Map(display.metrics.map((metric) => [metric.item.id, metric]));
  for (const item of app.snapshot.stackScene.items) {
    const metric = metrics.get(item.id);
    const row = dom.stackList.querySelector(`[data-stack-id="${CSS.escape(item.id)}"]`);
    if (!row) continue;
    const pos = row.querySelector('.js-stack-pos');
    if (pos) pos.textContent = `${item.visible === false ? '已隐藏 · ' : ''}X ${formatNumber(displayStackCoord(item, metric, 'x'))} · Y ${formatNumber(displayStackCoord(item, metric, 'y'))}`;
    const badge = row.querySelector('[data-stack-z]');
    if (badge) badge.textContent = `Z ${formatNumber(metric?.z ?? item.z)}`;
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
  if (Number.isFinite(changes.z) && !app.snapshot.stackScene.autoStackZ) item.z = changes.z;
  computeStack(app.snapshot);
  renderStackStage(false);
  refreshStackTexts();
  queueSnapshotSave();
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
      : { length: 2.4, width: 1.8, height: 1 };
  const base = {
    id: newId('base'),
    name: `${BASE_SHAPE_LABELS[shapeType]} ${String(sameShapeCount + 1).padStart(2, '0')}`,
    ...dimensions,
    color: PALETTE[app.snapshot.baseStructures.length % PALETTE.length],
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
    stackOrder: app.snapshot.stackScene.items.length,
  };
  app.snapshot.stackScene.items.push(item);
  app.ui.stackId = item.id;
  computeStack(app.snapshot);
  renderStackList();
  renderStackDetail();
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
    if (field === 'z' && app.snapshot.stackScene.autoStackZ) return;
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
  return {
    name: base.name,
    length: base.length,
    width: base.width,
    height: base.height,
    color: base.color,
    shapeType: normalizedBaseShape(base),
    notes: base.notes || '',
  };
}


function basesToCsv(bases) {
  const headers = ['name', 'length', 'width', 'height', 'color', 'shapeType', 'notes'];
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
  const payload = {
    format: 'structz-base',
    version: 1,
    baseStructures: [baseRecordForExport(component)],
  };
  downloadTextFile(
    'struct-z-shared-' + safeFilePart(component.name) + '.json',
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


function normalizeCapture(capture) {
  if (typeof capture === 'string' && capture.startsWith('data:image/')) {
    return { dataUrl: capture };
  }
  if (capture && typeof capture.dataUrl === 'string') return capture;
  throw new Error('视图截图数据无效，请刷新页面后重试');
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
        stage.setObliqueView(definition.azimuth, 45);
        stage.renderFrame();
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
  dom.sharedLibraryBtn.addEventListener('click', openSharedLibrary);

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
  applyUIFontScale(
    localStorage.getItem('structz-ui-font-scale') ?? DEFAULT_UI_FONT_SCALE,
  );
  setupStages();
  setupSplitters();
  setupSaveStatus();
  bindEvents();
  exposeDebugApi();

  try {
    const [projectsPayload, sharedPayload, snapshot] = await Promise.all([
      fetchProjects(),
      fetchSharedComponents(),
      fetchProject(),
    ]);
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
