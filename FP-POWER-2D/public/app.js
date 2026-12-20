const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const PALETTE = ["#2563EB", "#7C3AED", "#0D9488", "#F97316", "#DC2626", "#0284C7", "#16A34A", "#DB2777"];
const COLOR_FAMILIES = [
  { key: "blue", label: "蓝色", shades: ["#EFF6FF", "#DBEAFE", "#93C5FD", "#60A5FA", "#2563EB", "#1D4ED8", "#1E3A8A"] },
  { key: "teal", label: "青色", shades: ["#F0FDFA", "#CCFBF1", "#5EEAD4", "#2DD4BF", "#0D9488", "#0F766E", "#134E4A"] },
  { key: "green", label: "绿色", shades: ["#F0FDF4", "#DCFCE7", "#86EFAC", "#4ADE80", "#16A34A", "#15803D", "#14532D"] },
  { key: "yellow", label: "黄色", shades: ["#FEFCE8", "#FEF9C3", "#FDE047", "#FACC15", "#EAB308", "#A16207", "#713F12"] },
  { key: "orange", label: "橙色", shades: ["#FFF7ED", "#FFEDD5", "#FDBA74", "#FB923C", "#F97316", "#EA580C", "#9A3412"] },
  { key: "red", label: "红色", shades: ["#FEF2F2", "#FEE2E2", "#FCA5A5", "#F87171", "#DC2626", "#B91C1C", "#7F1D1D"] },
  { key: "purple", label: "紫色", shades: ["#F5F3FF", "#EDE9FE", "#C4B5FD", "#A78BFA", "#7C3AED", "#6D28D9", "#4C1D95"] },
  { key: "pink", label: "粉色", shades: ["#FDF2F8", "#FCE7F3", "#F9A8D4", "#F472B6", "#DB2777", "#BE185D", "#831843"] },
  { key: "brown", label: "棕色", shades: ["#FAF5F0", "#F5E6D3", "#D6B08D", "#B98762", "#8B5E3C", "#6B4423", "#3F2D1E"] },
  { key: "gray", label: "灰色", shades: ["#F8FAFC", "#E2E8F0", "#CBD5E1", "#94A3B8", "#64748B", "#334155", "#0F172A"] },
];
const NAMED_COLORS = Object.freeze({
  black: "#111827", white: "#FFFFFF", gray: "#64748B", lightgray: "#E2E8F0", darkgray: "#334155", silver: "#CBD5E1",
  blue: "#2563EB", lightblue: "#93C5FD", darkblue: "#1E3A8A", skyblue: "#38BDF8", navy: "#0F172A",
  cyan: "#0891B2", lightcyan: "#A5F3FC", teal: "#0D9488", lightteal: "#5EEAD4", turquoise: "#2DD4BF", aqua: "#22D3EE",
  green: "#16A34A", lightgreen: "#86EFAC", darkgreen: "#14532D", lime: "#84CC16", olive: "#65A30D", mint: "#6EE7B7",
  yellow: "#EAB308", lightyellow: "#FEF08A", gold: "#D97706", amber: "#F59E0B",
  orange: "#F97316", lightorange: "#FDBA74", darkorange: "#C2410C", peach: "#FDBA74", coral: "#FB7185", salmon: "#FCA5A5",
  red: "#DC2626", lightred: "#FCA5A5", darkred: "#991B1B", crimson: "#B91C1C", tomato: "#EF4444", rose: "#E11D48",
  pink: "#DB2777", lightpink: "#F9A8D4", hotpink: "#EC4899", magenta: "#C026D3",
  purple: "#7C3AED", lightpurple: "#C4B5FD", darkpurple: "#4C1D95", violet: "#8B5CF6", lavender: "#DDD6FE", indigo: "#4F46E5",
  brown: "#8B5E3C", lightbrown: "#D6B08D", chocolate: "#7C2D12", beige: "#F5E6D3", ivory: "#FFFDF5",
});
const COLOR_NAME_ALIASES = Object.freeze({
  "蓝": "blue", "蓝色": "blue", "浅蓝": "lightblue", "淡蓝": "lightblue", "深蓝": "darkblue", "天蓝": "skyblue",
  "青": "teal", "青色": "teal", "绿": "green", "绿色": "green", "浅绿": "lightgreen", "深绿": "darkgreen", "薄荷": "mint",
  "黄": "yellow", "黄色": "yellow", "金": "gold", "金色": "gold", "橙": "orange", "橙色": "orange", "浅橙": "lightorange",
  "红": "red", "红色": "red", "浅红": "lightred", "深红": "darkred", "粉": "pink", "粉色": "pink", "浅粉": "lightpink",
  "紫": "purple", "紫色": "purple", "浅紫": "lightpurple", "深紫": "darkpurple", "棕": "brown", "棕色": "brown",
  "灰": "gray", "灰色": "gray", "浅灰": "lightgray", "深灰": "darkgray", "黑": "black", "黑色": "black", "白": "white", "白色": "white",
  grey: "gray", lightgrey: "lightgray", darkgrey: "darkgray",
});
const ACCOUNT_UI_ENABLED = true;
const CONFIG_KIND_META = {
  domain: { label: "电源域", listId: "configDomainList", color: "#4F7CFF" },
  pvt: { label: "PVT", listId: "configPvtList", color: "#845EF7" },
  scenario: { label: "Scenario", listId: "configScenarioList", color: "#0FAF98" },
};
const INSTANCE_DISPLAY_STORAGE_KEY = "power2d.instanceDisplay";
const FLOORPLAN_FIELDS_STORAGE_KEY = "power2d.floorplanFields";
const POWER_FIELDS_STORAGE_KEY = "power2d.powerFields.v2";
const POWER_ANNOTATE_ALL_KEY = "power2d.powerAnnotateAll";
const DEFAULT_FLOORPLAN_FIELDS = ["instanceName", "moduleName", "dimensions", "area"];
const DEFAULT_POWER_FIELDS = ["moduleName", "dimensions", "coordinates", "power", "density", "effectiveDate"];
const ANNOTATION_CUSTOM_LIMIT = 4;
const storedInstanceDisplay = (() => {
  try {
    return JSON.parse(localStorage.getItem(INSTANCE_DISPLAY_STORAGE_KEY) || "{}") || {};
  } catch {
    return {};
  }
})();
function loadStoredFieldSet(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return new Set(Array.isArray(value) && value.length ? value : fallback);
  } catch {
    return new Set(fallback);
  }
}

function loadStoredFlag(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    if (value === null) return fallback;
    return value === "1" || value === "true";
  } catch {
    return fallback;
  }
}

function saveStoredFlag(key, value) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // Display preferences are optional and must never block editing.
  }
}

const state = {
  authMode: "local",
  externalHomeUrl: "",
  user: null,
  page: "workbench",
  projects: [],
  activeProjectId: null,
  activeProject: null,
  projectDatasets: new Map(),
  modules: [],
  chips: [],
  keys: [],
  baseConfig: { domains: [], pvts: [], scenarios: [] },
  adminUsers: [],
  activeChipId: null,
  activeChip: null,
  moduleScope: "mine",
  moduleSearch: "",
  selectedModuleId: null,
  editingModule: null,
  moduleDirty: false,
  moduleRevision: 0,
  moduleSaving: false,
  moduleSaveQueued: false,
  selectedInstanceIds: new Set(),
  chipScale: null,
  chipDirty: false,
  chipRevision: 0,
  chipSaving: false,
  chipSaveQueued: false,
  snapToGrid: true,
  showInstanceLabels: storedInstanceDisplay.showInstanceLabels !== false,
  showInstanceDimensions: storedInstanceDisplay.showInstanceDimensions !== false,
  instanceLabelSize: clamp(numberValue(storedInstanceDisplay.instanceLabelSize, 13), 9, 28),
  instanceLabelColor: safeColor(storedInstanceDisplay.instanceLabelColor || "#0F172A", "#0F172A"),
  floorplanFields: loadStoredFieldSet(FLOORPLAN_FIELDS_STORAGE_KEY, DEFAULT_FLOORPLAN_FIELDS),
  powerFields: loadStoredFieldSet(POWER_FIELDS_STORAGE_KEY, DEFAULT_POWER_FIELDS),
  powerAnnotateAll: loadStoredFlag(POWER_ANNOTATE_ALL_KEY, true),
  powerMode: "single",
  powerCompareProjectIds: new Set(),
  powerCompareDates: new Set(),
  powerFloorplanMetric: "peak",
  powerFloorplanHeat: true,
  powerChartType: "bar",
  powerFilterPvt: "",
  powerFilterScenario: "__all__",
  powerFilterDomain: "__all__",
  powerFilterDate: "",
  powerShowDomains: true,
  powerCustomKeys: new Set(),
  powerLastChipId: null,
  powerWorkFilterPvt: "__all__",
  powerWorkFilterDomain: "__all__",
  powerWorkFilterDate: "",
  powerWorkLastChipId: null,
  powerWorkCollapsed: new Set(),
  powerWorkActiveProfileId: "",
};

let chipSaveTimer = null;
let moduleSaveTimer = null;
let dragState = null;
let workspaceResize = null;
let modulePropagationRenderQueued = false;

const MODULE_AUTO_SAVE_DELAY = 650;
const PLACEMENT_EPSILON = 1e-6;
const INSTANCE_ROTATIONS = [0, 90, 180, 270];
const WORKSPACE_LEFT_MIN = 390;
const WORKSPACE_RIGHT_MIN = 480;
const WORKSPACE_SPLITTER_WIDTH = 16;
const WORKSPACE_SPLIT_STORAGE_KEY = "power2d.workspaceSplitWidth";

function uid(prefix) {
  const random = globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 12)
    || Math.random().toString(16).slice(2, 14);
  return `${prefix}_${random}`;
}

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeColorKey(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function parseColorInput(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const longHex = raw.match(/^#?([0-9a-f]{6})$/i);
  if (longHex) {
    const hex = `#${longHex[1].toUpperCase()}`;
    return { value: hex, hex, isName: false, label: hex };
  }
  const shortHex = raw.match(/^#?([0-9a-f]{3})$/i);
  if (shortHex) {
    const hex = `#${shortHex[1].split("").map((part) => part + part).join("").toUpperCase()}`;
    return { value: hex, hex, isName: false, label: hex };
  }
  const key = normalizeColorKey(raw);
  const canonical = COLOR_NAME_ALIASES[key] || (NAMED_COLORS[key] ? key : "");
  const hex = NAMED_COLORS[canonical];
  if (!hex) return null;
  return { value: canonical, hex, isName: true, label: canonical };
}

function safeColor(value, fallback = "#4F7CFF") {
  const parsed = parseColorInput(value);
  if (parsed) return parsed.hex;
  return parseColorInput(fallback)?.hex || "#4F7CFF";
}

function numberValue(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeInstanceRotation(value) {
  const numeric = Number(value);
  if (INSTANCE_ROTATIONS.includes(numeric)) return numeric;
  const snapped = Math.round(numberValue(value, 0) / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

function instanceTransform(instance) {
  return {
    rotation: normalizeInstanceRotation(instance?.rotation),
    mirrorX: Boolean(instance?.mirrorX),
    mirrorY: Boolean(instance?.mirrorY),
  };
}

function transformFootprintSize(baseWidth, baseHeight, rotation) {
  const width = Math.max(1, numberValue(baseWidth, 1));
  const height = Math.max(1, numberValue(baseHeight, 1));
  return normalizeInstanceRotation(rotation) % 180 === 90
    ? { width: height, height: width }
    : { width, height };
}

function moduleFootprintSize(module, rotation) {
  return transformFootprintSize(module?.width, module?.height, rotation);
}

function transformCss(transform) {
  const steps = ["translate(-50%, -50%)"];
  if (transform.mirrorX || transform.mirrorY) {
    steps.push(`scale(${transform.mirrorX ? -1 : 1}, ${transform.mirrorY ? -1 : 1})`);
  }
  if (transform.rotation) steps.push(`rotate(${transform.rotation}deg)`);
  return steps.join(" ");
}

function instanceTransformLabel(value) {
  const rotation = normalizeInstanceRotation(value?.rotation);
  const mirrorX = Boolean(value?.mirrorX);
  const mirrorY = Boolean(value?.mirrorY);
  const parts = [];
  if (rotation) parts.push(`${rotation}°`);
  if (mirrorX) parts.push("X镜像");
  if (mirrorY) parts.push("Y镜像");
  return parts.length ? parts.join(" · ") : "0°";
}

function fmtLength(value) {
  const n = numberValue(value);
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 2)} mm`;
  return `${n.toFixed(n % 1 === 0 ? 0 : 1)} µm`;
}

function fmtArea(value) {
  return `${(numberValue(value) / 1_000_000).toFixed(2)} mm²`;
}

// 坐标与网格尺寸一律按 µm 展示，避免同一行里混用 mm。
function fmtMicro(value) {
  const n = numberValue(value);
  return n.toFixed(Math.abs(n % 1) > 1e-9 ? 1 : 0);
}

function fmtCoord(value) {
  return fmtMicro(value);
}

function fmtPower(value) {
  const n = numberValue(value);
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(2)} W`;
  return `${n.toFixed(n >= 10 ? 1 : 2)} mW`;
}

function fmtCurrent(value) {
  const n = numberValue(value);
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(2)} A`;
  return `${n.toFixed(n >= 10 ? 1 : 2)} mA`;
}

function fmtVoltage(value) {
  return `${numberValue(value).toFixed(2)} V`;
}

function fmtPercent(value) {
  return `${(numberValue(value) * 100).toFixed(1)}%`;
}

function saveInstanceDisplayPreferences() {
  try {
    localStorage.setItem(INSTANCE_DISPLAY_STORAGE_KEY, JSON.stringify({
      showInstanceLabels: state.showInstanceLabels,
      showInstanceDimensions: state.showInstanceDimensions,
      instanceLabelSize: state.instanceLabelSize,
      instanceLabelColor: state.instanceLabelColor,
    }));
  } catch {
    // Display preferences are optional and must never block editing.
  }
}

function saveDisplayFieldPreferences(storageKey, fields) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(fields)));
  } catch {
    // Display preferences are optional and must never block editing.
  }
}

function displayFieldDefinitions() {
  return [
    { key: "instanceName", label: "实例名" },
    { key: "moduleName", label: "模块名" },
    { key: "dimensions", label: "尺寸" },
    { key: "coordinates", label: "坐标" },
    { key: "area", label: "面积" },
    { key: "power", label: "功耗" },
    { key: "density", label: "功耗密度" },
    { key: "pvt", label: "PVT" },
    { key: "scenario", label: "Scenario" },
    { key: "effectiveDate", label: "有效日期" },
    ...state.keys.map((entry) => ({ key: `custom:${entry.key}`, label: entry.label || entry.key })),
  ];
}

function renderDisplayFieldControls(container, fields, storageKey, onChange = null) {
  if (!container) return;
  container.innerHTML = displayFieldDefinitions().map((field) => `
    <label class="display-field-option">
      <input type="checkbox" value="${escapeHtml(field.key)}" ${fields.has(field.key) ? "checked" : ""} />
      <span>${escapeHtml(field.label)}</span>
    </label>`).join("");
  container.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) fields.add(input.value);
      else fields.delete(input.value);
      saveDisplayFieldPreferences(storageKey, fields);
      if (onChange) onChange();
    });
  });
}

function syncFloorplanFieldControls() {
  const dimensions = $("#showInstanceDimensions");
  if (dimensions) dimensions.checked = state.floorplanFields.has("dimensions");
  renderDisplayFieldControls(
    $("#floorplanDisplayFields"),
    state.floorplanFields,
    FLOORPLAN_FIELDS_STORAGE_KEY,
    () => {
      state.showInstanceDimensions = state.floorplanFields.has("dimensions");
      if (state.page === "workbench") renderChipStage();
    },
  );
}

function syncInstanceDisplayControls() {
  const labels = $("#showInstanceLabels");
  const dimensions = $("#showInstanceDimensions");
  const size = $("#instanceLabelSize");
  const color = $("#instanceLabelColor");
  if (labels) labels.checked = state.showInstanceLabels;
  if (dimensions) dimensions.checked = state.showInstanceDimensions;
  if (size) size.value = String(state.instanceLabelSize);
  if (color) color.value = state.instanceLabelColor;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function toast(message, type = "info") {
  const root = $("#toastRoot");
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.textContent = message;
  root.append(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transform = "translateY(6px)";
    node.style.transition = "all .2s ease";
    setTimeout(() => node.remove(), 230);
  }, 3300);
}

function errorText(error) {
  if (!error) return "未知错误";
  return error.message || String(error);
}

function isExternalAuth(mode = state.authMode) {
  return mode === "fp3d" || mode === "proxy";
}

async function api(path, options = {}) {
  const { silent = false, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, {
    credentials: "same-origin",
    ...fetchOptions,
    headers,
  });
  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    data = await response.text();
  }
  if (!response.ok) {
    if (response.status === 401 && !silent) {
      if (isExternalAuth()) {
        window.location.assign("/");
      } else {
        showLogin();
      }
    }
    let detail = data?.detail ?? data ?? response.statusText;
    if (Array.isArray(detail)) {
      detail = detail.map((item) => `${item.loc?.slice(1)?.join(".") || "字段"}: ${item.msg}`).join("；");
    }
    throw new Error(detail || `请求失败 (${response.status})`);
  }
  return data;
}

function moduleDomains(module) {
  return Array.isArray(module?.domains) ? module.domains : [];
}

function ensureModuleDomainVoltages(module) {
  if (!module) return false;
  let changed = false;
  const configuredByName = new Map(
    (state.baseConfig.domains || []).map((option) => [String(option.name || "").toLowerCase(), option]),
  );
  for (const domain of moduleDomains(module)) {
    const configured = configuredByName.get(String(domain.name || "").toLowerCase());
    let voltage = numberValue(domain.voltage, 0);
    if (module.editable !== false && configured && numberValue(configured.voltage, 0) > 0 && voltage !== numberValue(configured.voltage)) {
      voltage = numberValue(configured.voltage);
      domain.voltage = voltage;
      changed = true;
    }
    if (voltage <= 0) {
      const legacyCondition = moduleConditions(module).find((condition) => condition.domainId === domain.id && numberValue(condition.voltage) > 0);
      voltage = numberValue(legacyCondition?.voltage, 0) || numberValue(configured?.voltage, 0) || 0.8;
      domain.voltage = voltage;
      changed = true;
    }
  }
  for (const condition of moduleConditions(module)) {
    const domain = moduleDomains(module).find((entry) => entry.id === condition.domainId);
    if (domain && numberValue(condition.voltage) !== numberValue(domain.voltage)) {
      condition.voltage = numberValue(domain.voltage, 0.8);
      if (condition.basis === "power") condition.current = condition.power / condition.voltage;
      else condition.power = condition.voltage * condition.current;
      changed = true;
    }
  }
  return changed;
}

function moduleConditions(module) {
  return Array.isArray(module?.conditions) ? module.conditions : [];
}

function moduleChildren(module) {
  return Array.isArray(module?.composition?.instances) ? module.composition.instances : [];
}

function moduleKindLabel(module) {
  return module?.kind === "composite" ? "组合模块" : "基础模块";
}

function collectModuleEntries(module, scopePrefix = null, depth = 0) {
  if (!module || depth > 24) return [];
  const scope = scopePrefix || module.id || "module";
  const entries = [];
  const domainMap = new Map(moduleDomains(module).map((domain) => [domain.id, domain.name]));
  for (const condition of moduleConditions(module)) {
    entries.push({
      ...condition,
      moduleName: module.name,
      domainName: domainMap.get(condition.domainId) || condition.domainId || "Unknown domain",
      scope,
    });
  }
  if (module.kind === "composite") {
    for (const child of moduleChildren(module)) {
      if (!child?.module) continue;
      const childScope = `${scope}/${child.id || child.moduleId || child.name}`;
      entries.push(...collectModuleEntries(child.module, childScope, depth + 1));
    }
  }
  return entries;
}

function summarizeEntries(entries) {
  const scenarioMap = new Map();
  const domainMap = new Map();
  const allDomains = new Set();
  for (const entry of entries) {
    const scenario = String(entry.scenario || "UNSPECIFIED");
    const domain = String(entry.domainName || "Unknown domain");
    const power = Math.max(0, numberValue(entry.power));
    allDomains.add(domain);
    if (!scenarioMap.has(scenario)) scenarioMap.set(scenario, new Map());
    const scenarioDomains = scenarioMap.get(scenario);
    const scopeKey = `${entry.scope || ""}|${domain}`;
    scenarioDomains.set(scopeKey, Math.max(scenarioDomains.get(scopeKey) || 0, power));
    const domainKey = `${entry.scope || ""}|${domain}`;
    domainMap.set(domainKey, Math.max(domainMap.get(domainKey) || 0, power));
  }
  const scenarios = Array.from(scenarioMap.entries())
    .map(([name, scopedDomains]) => ({
      name,
      total: Array.from(scopedDomains.values()).reduce((sum, value) => sum + value, 0),
      domains: Array.from(scopedDomains.entries()).map(([key, value]) => ({
        name: key.split("|").slice(1).join("|"),
        power: value,
      })),
    }))
    .sort((a, b) => b.total - a.total);
  const peak = scenarios.length ? scenarios[0].total : 0;
  const domainTotals = Array.from(
    Array.from(domainMap.entries()).reduce((map, [key, value]) => {
      const name = key.split("|").slice(1).join("|");
      map.set(name, (map.get(name) || 0) + value);
      return map;
    }, new Map()).entries(),
  )
    .map(([name, power]) => ({ name, power }))
    .sort((a, b) => b.power - a.power);
  return {
    entries,
    scenarios,
    domainTotals,
    allDomains: Array.from(allDomains),
    peak,
    conditionCount: entries.length,
  };
}

function moduleSummary(module) {
  return summarizeEntries(collectModuleEntries(module));
}

function chipSummary(chip) {
  const entries = [];
  for (const instance of chip?.instances || []) {
    if (!instance?.module) continue;
    entries.push(...collectModuleEntries(instance.module, instance.id));
  }
  return summarizeEntries(entries);
}

function chipPowerGroups(chip) {
  const groups = new Map();
  for (const instance of chip?.instances || []) {
    const module = instance?.module && typeof instance.module === "object"
      ? instance.module
      : state.modules.find((entry) => entry.id === instance?.moduleId);
    if (!module) continue;
    const key = instance.moduleId || module.id || `name:${module.name || instance.name || ""}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        moduleId: instance.moduleId || module.id || "",
        name: module.name || instance.name || "未命名模块",
        color: instance.color || module.color,
        kind: module.kind,
        module,
        count: 0,
        instances: [],
      });
    }
    const group = groups.get(key);
    group.count += 1;
    group.instances.push(instance);
  }
  return Array.from(groups.values());
}

function fmtSummaryPowerCell(value, hasData) {
  return hasData ? fmtPower(value) : '<span class="muted">—</span>';
}

function powerGroupSizeText(row) {
  const sizes = uniquePowerLabels((row.instances || []).map(
    (instance) => `${fmtMicro(instance.width)} × ${fmtMicro(instance.height)}`,
  ));
  if (!sizes.length) return "—";
  if (sizes.length <= 3) return sizes.join(" / ");
  return `${sizes.slice(0, 3).join(" / ")} +${sizes.length - 3}`;
}

function powerGroupCoordText(row) {
  const coords = uniquePowerLabels((row.instances || []).map(
    (instance) => `${fmtMicro(instance.x)}, ${fmtMicro(instance.y)}`,
  ));
  if (!coords.length) return "—";
  if (coords.length <= 3) return coords.join(" / ");
  return `${coords.slice(0, 3).join(" / ")} +${coords.length - 3}`;
}

function resetPowerFilters() {
  state.powerFilterPvt = "";
  state.powerFilterScenario = "__all__";
  state.powerFilterDomain = "__all__";
  state.powerFilterDate = "";
  state.powerLastChipId = null;
}

function uniquePowerLabels(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const label = String(value || "").trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(label);
  }
  return result;
}

function powerModuleKey(module) {
  return module?.id || `${module?.kind || "leaf"}:${module?.name || ""}:${numberValue(module?.width)}x${numberValue(module?.height)}`;
}

function powerModuleUsageGroups(chip) {
  return chipPowerGroups(chip).map((group) => ({
    ...group,
    entries: collectModuleEntries(group.module).map((entry) => ({
      ...entry,
      moduleId: entry.moduleId || group.moduleId,
      moduleName: entry.moduleName || group.name,
      date: String(entry.date || "").trim(),
      custom: entry.custom && typeof entry.custom === "object" ? entry.custom : {},
    })),
  }));
}

function powerFilterMatches(value, selected) {
  return selected === "__all__" || !selected || String(value || "").toLowerCase() === String(selected || "").toLowerCase();
}

function selectEffectiveDateEntries(entries, targetDate) {
  if (!targetDate || targetDate === "__all__") {
    return { entries, fallback: false, effectiveDates: uniquePowerLabels(entries.map((entry) => entry.date)) };
  }
  const byScope = new Map();
  for (const entry of entries) {
    const scope = entry.scope || "_";
    if (!byScope.has(scope)) byScope.set(scope, []);
    byScope.get(scope).push(entry);
  }
  const selected = [];
  const effectiveDates = [];
  let fallback = false;
  for (const scoped of byScope.values()) {
    const dated = scoped.filter((entry) => String(entry.date || "").trim());
    if (!dated.length) {
      selected.push(...scoped);
      continue;
    }
    const before = dated
      .filter((entry) => entry.date <= targetDate)
      .sort((left, right) => right.date.localeCompare(left.date, "en"))[0];
    const after = dated
      .filter((entry) => entry.date > targetDate)
      .sort((left, right) => left.date.localeCompare(right.date, "en"))[0];
    const chosen = before || after;
    if (!before && after) fallback = true;
    if (chosen) {
      effectiveDates.push(chosen.date);
      selected.push(...scoped.filter((entry) => !entry.date || entry.date === chosen.date));
    }
  }
  return { entries: selected, fallback, effectiveDates: uniquePowerLabels(effectiveDates) };
}

function powerCustomText(entries, key) {
  return uniquePowerLabels(entries.map((entry) => entry.custom?.[key])).join(" / ");
}

function buildPowerReportModel(chip) {
  if (!chip) return null;
  const groups = powerModuleUsageGroups(chip);
  const allEntries = groups.flatMap((group) => group.entries);
  const rawPvts = uniquePowerLabels([
    ...(state.baseConfig.pvts || []).map((option) => option.name),
    ...allEntries.map((entry) => entry.pvt),
  ]);
  const rawScenarios = uniquePowerLabels([
    ...(state.baseConfig.scenarios || []).map((option) => option.name),
    ...allEntries.map((entry) => entry.scenario),
  ]);
  const rawDomains = uniquePowerLabels([
    ...(state.baseConfig.domains || []).map((option) => option.name),
    ...allEntries.map((entry) => entry.domainName),
  ]);
  const dates = uniquePowerLabels(allEntries.map((entry) => entry.date))
    .sort((left, right) => right.localeCompare(left, "en"));
  const pvtOptions = ["__all__", ...rawPvts];
  const scenarioOptions = ["__all__", ...rawScenarios];
  const domainOptions = ["__all__", ...rawDomains];
  const dateOptions = ["__all__", ...dates];

  if (!pvtOptions.includes(state.powerFilterPvt)) {
    state.powerFilterPvt = uniquePowerLabels(allEntries.map((entry) => entry.pvt))[0] || rawPvts[0] || "__all__";
  }
  if (!scenarioOptions.includes(state.powerFilterScenario)) state.powerFilterScenario = "__all__";
  if (!domainOptions.includes(state.powerFilterDomain)) state.powerFilterDomain = "__all__";
  if (!dateOptions.includes(state.powerFilterDate)) state.powerFilterDate = dates[0] || "__all__";

  for (const key of Array.from(state.powerCustomKeys)) {
    if (!state.keys.some((entry) => entry.key === key)) state.powerCustomKeys.delete(key);
  }
  const visibleCustomKeys = state.keys.filter((key) => state.powerCustomKeys.has(key.key));

  const rows = groups.map((group) => {
    const filteredEntries = group.entries.filter((entry) => (
      powerFilterMatches(entry.pvt, state.powerFilterPvt)
      && powerFilterMatches(entry.scenario, state.powerFilterScenario)
      && powerFilterMatches(entry.domainName, state.powerFilterDomain)
    ));
    const effective = selectEffectiveDateEntries(filteredEntries, state.powerFilterDate);
    const entries = effective.entries;
    if (!entries.length) return null;
    const summary = summarizeEntries(entries);
    const unit = summary.peak;
    const domainMap = new Map(summary.domainTotals.map((item) => [item.name, item.power]));
    return {
      ...group,
      entries,
      summary,
      unit,
      aggregate: unit * group.count,
      domainMap,
      peakScenario: summary.scenarios[0]?.name || "",
      datesLabel: effective.effectiveDates.join(" / ") || "—",
      dateFallback: effective.fallback,
      effectiveDates: effective.effectiveDates,
      customValues: Object.fromEntries(visibleCustomKeys.map((key) => [key.key, powerCustomText(entries, key.key)])),
      hasData: summary.conditionCount > 0,
    };
  }).filter(Boolean).sort((left, right) => right.aggregate - left.aggregate || left.name.localeCompare(right.name, "zh-CN"));

  const domainOrder = uniquePowerLabels([
    ...(state.baseConfig.domains || []).map((option) => option.name),
    ...rows.flatMap((row) => Array.from(row.domainMap.keys())),
  ]).filter((domain) => rows.some((row) => row.domainMap.has(domain)));
  const totalCount = rows.reduce((sum, row) => sum + row.count, 0);
  const totalAggregate = rows.reduce((sum, row) => sum + row.aggregate, 0);
  const domainTotals = Object.fromEntries(domainOrder.map((domain) => [
    domain,
    rows.reduce((sum, row) => sum + (row.domainMap.get(domain) || 0) * row.count, 0),
  ]));
  return {
    chip,
    groups,
    rows,
    pvtOptions,
    scenarioOptions,
    domainOptions,
    dateOptions,
    dates,
    domains: domainOrder,
    visibleCustomKeys,
    totalCount,
    totalAggregate,
    domainTotals,
    fallbackRowCount: rows.filter((row) => row.dateFallback).length,
    filteredEntryCount: rows.reduce((sum, row) => sum + row.entries.length, 0),
    filterLabels: {
      pvt: state.powerFilterPvt === "__all__" ? "全部 PVT" : state.powerFilterPvt,
      scenario: state.powerFilterScenario === "__all__" ? "全部场景" : state.powerFilterScenario,
      domain: state.powerFilterDomain === "__all__" ? "全部电源域" : state.powerFilterDomain,
      date: state.powerFilterDate === "__all__"
        ? "全部日期"
        : `${state.powerFilterDate}${rows.some((row) => row.dateFallback) ? "（部分模块向后退回）" : ""}`,
    },
  };
}

function powerSelectOptionsHtml(options, current, allLabel) {
  return options.map((value) => {
    const label = value === "__all__" ? allLabel : value;
    return `<option value="${escapeHtml(value)}" ${value === current ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
}

function resetPowerWorkFilters() {
  state.powerWorkFilterPvt = "__all__";
  state.powerWorkFilterDomain = "__all__";
  state.powerWorkFilterDate = "";
  state.powerWorkLastChipId = null;
  state.powerWorkCollapsed = new Set();
  state.powerWorkActiveProfileId = "";
}

function instancePowerModule(instance) {
  if (instance?.module && typeof instance.module === "object") return instance.module;
  return state.modules.find((entry) => entry.id === instance?.moduleId) || null;
}

function collectPowerWorkRawEntries(module, scopePrefix, depth = 0) {
  if (!module || depth > 24) return [];
  const domainMap = new Map(moduleDomains(module).map((domain) => [domain.id, domain.name]));
  const entries = moduleConditions(module).map((condition) => ({
    ...condition,
    moduleId: module.id || "",
    moduleName: module.name || "",
    domainName: domainMap.get(condition.domainId) || condition.domainId || "Unknown domain",
    date: String(condition.date || "").trim(),
    custom: condition.custom && typeof condition.custom === "object" ? condition.custom : {},
    scope: scopePrefix,
  }));
  if (module.kind === "composite") {
    for (const child of moduleChildren(module)) {
      if (!child?.module) continue;
      const childScope = `${scopePrefix}/${child.id || child.moduleId || child.name || "child"}`;
      entries.push(...collectPowerWorkRawEntries(child.module, childScope, depth + 1));
    }
  }
  return entries;
}

function collectModuleScenarioNames(module, depth = 0) {
  if (!module || depth > 24) return [];
  const names = moduleConditions(module).map((condition) => condition.scenario);
  if (module.kind === "composite") {
    for (const child of moduleChildren(module)) {
      names.push(...collectModuleScenarioNames(child.module, depth + 1));
    }
  }
  return names;
}

function powerWorkScenarioNames(module, current = "") {
  return uniquePowerLabels([
    ...(state.baseConfig.scenarios || []).map((option) => option.name),
    ...collectModuleScenarioNames(module),
    current,
  ]);
}

function powerWorkEntryAllowed(entry) {
  return powerFilterMatches(entry.pvt, state.powerWorkFilterPvt)
    && powerFilterMatches(entry.domainName, state.powerWorkFilterDomain);
}

function mergeDomainTotals(lists) {
  const totals = new Map();
  for (const list of lists) {
    for (const item of list || []) {
      const name = String(item?.name || "Unknown domain");
      totals.set(name, (totals.get(name) || 0) + numberValue(item?.power));
    }
  }
  return Array.from(totals.entries())
    .map(([name, power]) => ({ name, power }))
    .sort((left, right) => right.power - left.power || left.name.localeCompare(right.name, "zh-CN"));
}

function computePowerWorkModuleNode(module, { scopePrefix, forcedScenario = "", depth = 0 } = {}) {
  const scenario = String(forcedScenario || "").trim();
  if (!module || depth > 24) {
    return {
      key: scopePrefix || "missing",
      type: "module",
      name: "缺失模块",
      moduleName: "",
      moduleId: "",
      kind: "leaf",
      color: "#94A3B8",
      forcedScenario: scenario,
      scenarioLabel: scenario || "无数据",
      primaryScenario: scenario,
      total: 0,
      domains: [],
      ownDomains: [],
      children: [],
      conditionCount: 0,
      entriesCount: 0,
      effectiveDates: [],
      fallbackCount: 0,
    };
  }
  const domainMap = new Map(moduleDomains(module).map((domain) => [domain.id, domain.name]));
  const ownRaw = moduleConditions(module).map((condition) => ({
    ...condition,
    moduleId: module.id || "",
    moduleName: module.name || "",
    domainName: domainMap.get(condition.domainId) || condition.domainId || "Unknown domain",
    date: String(condition.date || "").trim(),
    custom: condition.custom && typeof condition.custom === "object" ? condition.custom : {},
    scope: scopePrefix,
  }));
  let ownCandidates = ownRaw.filter(powerWorkEntryAllowed);
  if (scenario) ownCandidates = ownCandidates.filter((entry) => powerFilterMatches(entry.scenario, scenario));
  const ownEffective = selectEffectiveDateEntries(ownCandidates, state.powerWorkFilterDate);
  const ownSummary = summarizeEntries(ownEffective.entries);

  const children = [];
  if (module.kind === "composite") {
    for (const child of moduleChildren(module)) {
      const childScenario = scenario || String(child?.scenario || "").trim();
      const childScope = `${scopePrefix}/${child?.id || child?.moduleId || child?.name || "child"}`;
      const childNode = computePowerWorkModuleNode(child?.module, {
        scopePrefix: childScope,
        forcedScenario: childScenario,
        depth: depth + 1,
      });
      childNode.childName = child?.name || child?.module?.name || "子实例";
      childNode.childModuleId = child?.moduleId || "";
      childNode.transformLabel = instanceTransformLabel(child);
      children.push(childNode);
    }
  }
  const total = ownSummary.peak + children.reduce((sum, child) => sum + child.total, 0);
  const domains = mergeDomainTotals([ownSummary.domainTotals, ...children.map((child) => child.domains)]);
  const effectiveDates = uniquePowerLabels([
    ...ownEffective.effectiveDates,
    ...children.flatMap((child) => child.effectiveDates || []),
  ]).sort((left, right) => right.localeCompare(left, "en"));
  const conditionCount = ownSummary.conditionCount + children.reduce((sum, child) => sum + child.conditionCount, 0);
  const entriesCount = ownEffective.entries.length + children.reduce((sum, child) => sum + child.entriesCount, 0);
  const fallbackCount = (ownEffective.fallback ? 1 : 0) + children.reduce((sum, child) => sum + child.fallbackCount, 0);

  let scenarioLabel = scenario || "自动（峰值）";
  let primaryScenario = scenario;
  if (!scenario) {
    if (ownSummary.scenarios.length && !children.length) {
      primaryScenario = ownSummary.scenarios[0]?.name || "";
      scenarioLabel = primaryScenario ? `自动峰值 · ${primaryScenario}` : "自动（峰值）";
    } else if (children.length) {
      const childScenarios = uniquePowerLabels(children.map((child) => {
        if (child.forcedScenario) return child.forcedScenario;
        return child.primaryScenario || "";
      }));
      if (childScenarios.length === 1) {
        primaryScenario = childScenarios[0];
        scenarioLabel = `自动 · ${primaryScenario}`;
      } else if (childScenarios.length > 1) {
        scenarioLabel = `自动 · ${childScenarios.join(" / ")}`;
      }
    }
  }
  return {
    key: scopePrefix,
    type: "module",
    name: module.name || "未命名模块",
    moduleName: module.name || "",
    moduleId: module.id || "",
    kind: module.kind || "leaf",
    color: safeColor(module.color),
    forcedScenario: scenario,
    scenarioLabel,
    primaryScenario,
    total,
    domains,
    ownDomains: ownSummary.domainTotals,
    children,
    conditionCount,
    entriesCount,
    effectiveDates,
    fallbackCount,
  };
}

function buildPowerWorkModel(chip) {
  if (!chip) return null;
  const rawEntries = (chip.instances || []).flatMap((instance) => {
    const module = instancePowerModule(instance);
    return module ? collectPowerWorkRawEntries(module, instance.id) : [];
  });
  const rawPvts = uniquePowerLabels([
    ...(state.baseConfig.pvts || []).map((option) => option.name),
    ...rawEntries.map((entry) => entry.pvt),
  ]);
  const rawDomains = uniquePowerLabels([
    ...(state.baseConfig.domains || []).map((option) => option.name),
    ...rawEntries.map((entry) => entry.domainName),
  ]);
  const dates = uniquePowerLabels(rawEntries.map((entry) => entry.date))
    .sort((left, right) => right.localeCompare(left, "en"));
  const pvtOptions = ["__all__", ...rawPvts];
  const domainOptions = ["__all__", ...rawDomains];
  const dateOptions = ["__all__", ...dates];
  if (!pvtOptions.includes(state.powerWorkFilterPvt)) state.powerWorkFilterPvt = "__all__";
  if (!domainOptions.includes(state.powerWorkFilterDomain)) state.powerWorkFilterDomain = "__all__";
  if (!dateOptions.includes(state.powerWorkFilterDate)) state.powerWorkFilterDate = dates[0] || "__all__";

  const rows = (chip.instances || []).map((instance) => {
    const module = instancePowerModule(instance) || {};
    const scenario = String(instance.scenario || "").trim();
    const node = computePowerWorkModuleNode(module, { scopePrefix: instance.id, forcedScenario: scenario });
    const transform = instanceTransform(instance);
    const domainMap = new Map(node.domains.map((item) => [item.name, item.power]));
    return {
      id: instance.id,
      instance,
      module,
      name: instance.name || "未命名实例",
      moduleName: module.name || instance.moduleId || "缺失模块",
      moduleId: instance.moduleId || module.id || "",
      kind: module.kind || "leaf",
      color: safeColor(instance.color || module.color),
      x: numberValue(instance.x),
      y: numberValue(instance.y),
      width: numberValue(instance.width),
      height: numberValue(instance.height),
      transform,
      transformLabel: instanceTransformLabel(transform),
      scenario,
      scenarioOptions: powerWorkScenarioNames(module, scenario),
      scenarioLabel: node.scenarioLabel,
      power: node.total,
      domains: node.domains,
      domainMap,
      conditionCount: node.conditionCount,
      entriesCount: node.entriesCount,
      effectiveDates: node.effectiveDates,
      fallbackCount: node.fallbackCount,
      node,
      hasData: node.conditionCount > 0,
    };
  });
  const domainOrder = uniquePowerLabels([
    ...(state.baseConfig.domains || []).map((option) => option.name),
    ...rows.flatMap((row) => Array.from(row.domainMap.keys())),
  ]).filter((domain) => rows.some((row) => row.domainMap.has(domain)));
  const domainTotals = Object.fromEntries(domainOrder.map((domain) => [
    domain,
    rows.reduce((sum, row) => sum + (row.domainMap.get(domain) || 0), 0),
  ]));
  const totalPower = rows.reduce((sum, row) => sum + row.power, 0);
  const scenarioCounts = new Map();
  for (const row of rows) {
    const key = row.scenario || (row.node.primaryScenario ? `自动(${row.node.primaryScenario})` : "自动");
    scenarioCounts.set(key, (scenarioCounts.get(key) || 0) + 1);
  }
  const scenarioMix = Array.from(scenarioCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, "zh-CN"));

  const moduleGroups = new Map();
  for (const row of rows) {
    const key = row.moduleId || `name:${row.moduleName}`;
    if (!moduleGroups.has(key)) {
      moduleGroups.set(key, {
        key,
        moduleId: row.moduleId,
        name: row.moduleName,
        kind: row.kind,
        color: row.color,
        instances: [],
        power: 0,
        conditionCount: 0,
        scenarioCounts: new Map(),
      });
    }
    const group = moduleGroups.get(key);
    group.instances.push(row);
    group.power += row.power;
    group.conditionCount += row.conditionCount;
    const scenarioKey = row.scenario || (row.node.primaryScenario ? `自动(${row.node.primaryScenario})` : "自动");
    group.scenarioCounts.set(scenarioKey, (group.scenarioCounts.get(scenarioKey) || 0) + 1);
  }
  const groups = Array.from(moduleGroups.values()).map((group) => ({
    ...group,
    scenarioMix: Array.from(group.scenarioCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, "zh-CN")),
    instances: group.instances.slice().sort((left, right) => left.name.localeCompare(right.name, "zh-CN")),
  })).sort((left, right) => right.power - left.power || left.name.localeCompare(right.name, "zh-CN"));

  return {
    chip,
    rows,
    groups,
    pvtOptions,
    domainOptions,
    dateOptions,
    dates,
    domains: domainOrder,
    domainTotals,
    totalPower,
    scenarioMix,
    fallbackRowCount: rows.filter((row) => row.fallbackCount > 0).length,
    noDataRowCount: rows.filter((row) => !row.hasData).length,
    filterLabels: {
      pvt: state.powerWorkFilterPvt === "__all__" ? "全部 PVT（峰值）" : state.powerWorkFilterPvt,
      domain: state.powerWorkFilterDomain === "__all__" ? "全部电源域" : state.powerWorkFilterDomain,
      date: state.powerWorkFilterDate === "__all__" ? "全部日期" : state.powerWorkFilterDate,
    },
  };
}

function powerWorkScenarioSelectHtml(row, editable) {
  const options = [
    `<option value="" ${row.scenario ? "" : "selected"}>自动（峰值）</option>`,
    ...row.scenarioOptions.map((name) => `<option value="${escapeHtml(name)}" ${name.toLowerCase() === row.scenario.toLowerCase() ? "selected" : ""}>${escapeHtml(name)}</option>`),
  ].join("");
  return `<select class="power-work-scenario-select" data-power-work-scenario="${escapeHtml(row.id)}" ${editable ? "" : "disabled"} title="${editable ? "为这个实例选择 Scenario；自动表示按模块自身峰值场景计算" : "共享 Chip 只读"}">${options}</select>`;
}

function renderPowerWorkStats(model) {
  const container = $("#powerWorkStats");
  if (!container) return;
  if (!model) {
    container.innerHTML = `
      <article class="power-stat-card"><span>总功耗</span><strong>—</strong><small>请选择 Chip</small></article>
      <article class="power-stat-card"><span>实例</span><strong>0</strong><small>—</small></article>
      <article class="power-stat-card"><span>场景分布</span><strong>—</strong><small>—</small></article>
      <article class="power-stat-card"><span>当前筛选</span><strong>—</strong><small>—</small></article>`;
    return;
  }
  const dataRows = model.rows.length - model.noDataRowCount;
  const scenarioText = model.scenarioMix.length
    ? model.scenarioMix.map((item) => `${item.name} × ${item.count}`).join(" · ")
    : "—";
  container.innerHTML = `
    <article class="power-stat-card accent"><span>实例总功耗</span><strong>${fmtPower(model.totalPower)}</strong><small>${model.rows.length} 个实例按各自 Scenario 叠加</small></article>
    <article class="power-stat-card"><span>实例覆盖</span><strong>${model.rows.length}</strong><small>${dataRows} 个有数据 · ${model.noDataRowCount} 个无数据</small></article>
    <article class="power-stat-card"><span>场景分布</span><strong class="power-work-stat-text">${escapeHtml(scenarioText)}</strong><small>显式场景 / 自动峰值</small></article>
    <article class="power-stat-card"><span>当前筛选</span><strong class="power-work-stat-text">${escapeHtml(model.filterLabels.pvt)}</strong><small>${escapeHtml(model.filterLabels.date)} · ${escapeHtml(model.filterLabels.domain)}</small></article>`;
}

function renderPowerWorkTable(model) {
  const container = $("#powerWorkTable");
  const hint = $("#powerWorkTableHint");
  const count = $("#powerWorkTableCount");
  if (!container) return;
  if (!model || !state.activeChip) {
    if (hint) hint.textContent = "请先在 Floorplan 中选择或创建 Chip。";
    if (count) count.textContent = "0 个实例";
    container.innerHTML = '<div class="power-table-empty"><strong>还没有可用的 Chip</strong><span>先在 Floorplan 放置模块，再回来为实例分配 Scenario。</span></div>';
    return;
  }
  if (hint) {
    hint.textContent = `${model.filterLabels.pvt} · ${model.filterLabels.domain} · 日期 ${model.filterLabels.date} · 表格内可直接修改每个实例的 Scenario，修改会随 Chip 自动保存。`;
  }
  if (count) count.textContent = `${model.rows.length} 个实例`;
  if (!model.rows.length) {
    container.innerHTML = '<div class="power-table-empty"><strong>当前 Chip 还没有实例</strong><span>请先到 Floorplan 添加模块。</span></div>';
    return;
  }
  const editable = Boolean(state.activeChip.editable);
  const domains = model.domains;
  const domainHeaders = domains.map((domain) => `<th class="num" title="${escapeHtml(domain)} 实例功耗">${escapeHtml(domain)}</th>`).join("");
  const body = model.rows.map((row) => {
    const domainCells = domains.map((domain) => (
      `<td class="num">${row.domainMap.has(domain) ? fmtPower(row.domainMap.get(domain)) : '<span class="muted">—</span>'}</td>`
    )).join("");
    const dateText = row.effectiveDates.length ? row.effectiveDates.join(" / ") : "—";
    const fallback = row.fallbackCount > 0 ? `<span class="date-fallback" title="目标日期之前无数据，已向后退回最近日期">↩</span>` : "";
    return `<tr class="${row.hasData ? "" : "power-work-row-empty"}">
      <td><div class="power-module-cell"><span class="power-module-swatch" style="background:${safeColor(row.color)}"></span><span class="power-module-copy"><strong title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</strong><small>${escapeHtml(row.moduleName)} · ${row.x.toFixed(0)}, ${row.y.toFixed(0)} · ${fmtMicro(row.width)}×${fmtMicro(row.height)} µm</small></span></div></td>
      <td><span class="badge muted">${escapeHtml(row.transformLabel)}</span></td>
      <td><div class="power-work-scenario-cell">${powerWorkScenarioSelectHtml(row, editable)}<small>${escapeHtml(row.scenarioLabel)}</small></div></td>
      <td>${escapeHtml(dateText)}${fallback}</td>
      ${domainCells}
      <td class="num power-value">${row.hasData ? fmtPower(row.power) : '<span class="muted">—</span>'}</td>
    </tr>`;
  }).join("");
  const domainFooter = domains.map((domain) => {
    const value = model.domainTotals[domain] || 0;
    return `<td class="num">${value > 0 ? fmtPower(value) : '<span class="muted">—</span>'}</td>`;
  }).join("");
  const mixText = model.scenarioMix.map((item) => `${item.name} × ${item.count}`).join(" · ") || "—";
  container.innerHTML = `
    <table class="power-table power-work-table">
      <thead><tr>
        <th>实例 / 模块</th><th>方向</th><th>Scenario</th><th>有效日期</th>
        ${domainHeaders}
        <th class="num">实例功耗</th>
      </tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr>
        <td>合计 <span class="muted">${model.rows.length} 个实例</span></td>
        <td></td><td colspan="2">${escapeHtml(mixText)}</td>
        ${domainFooter}
        <td class="num power-value">${fmtPower(model.totalPower)}</td>
      </tr></tfoot>
    </table>`;
}

function powerTreeMeterHtml(power, rootTotal) {
  const ratio = rootTotal > 0 ? clamp(numberValue(power) / rootTotal, 0, 1) : 0;
  return `<span class="power-tree-meter" aria-hidden="true"><i style="width:${(ratio * 100).toFixed(1)}%"></i></span>`;
}

function powerTreeOpenAttr(key) {
  return state.powerWorkCollapsed.has(key) ? "" : "open";
}

function powerTreeScenarioBadge(node, forcedScenario = "") {
  if (forcedScenario) return `<span class="badge accent">${escapeHtml(forcedScenario)}</span>`;
  return `<span class="badge muted">${escapeHtml(node.scenarioLabel || "自动（峰值）")}</span>`;
}

function powerWorkDomainTreeHtml(domain, rootTotal) {
  return `<div class="power-tree-row power-tree-domain-row">
    <span class="power-tree-bullet"></span>
    <span class="power-tree-label-copy"><strong>${escapeHtml(domain.name)}</strong><small>电源域</small></span>
    ${powerTreeMeterHtml(domain.power, rootTotal)}
    <strong class="power-tree-power">${fmtPower(domain.power)}</strong>
  </div>`;
}

function powerWorkModuleTreeHtml(node, { keyPrefix, rootTotal }) {
  const key = `${keyPrefix}/mod:${node.key}`;
  const childHtml = [
    ...(node.children || []).map((child) => powerWorkModuleTreeHtml(child, { keyPrefix: key, rootTotal })),
    ...(node.ownDomains || []).map((domain) => powerWorkDomainTreeHtml(domain, rootTotal)),
  ].join("");
  const scenarioBadge = powerTreeScenarioBadge(node, node.forcedScenario);
  return `<details class="power-tree-node power-tree-module-node" data-tree-key="${escapeHtml(key)}" ${powerTreeOpenAttr(key)}>
    <summary>
      <span class="power-tree-color" style="background:${safeColor(node.color)}"></span>
      <span class="power-tree-label-copy"><strong>${escapeHtml(node.childName || node.name)}</strong><small>${escapeHtml(node.name)}${node.transformLabel ? ` · ${escapeHtml(node.transformLabel)}` : ""}</small></span>
      <span class="power-tree-meta">${scenarioBadge}</span>
      ${powerTreeMeterHtml(node.total, rootTotal)}
      <strong class="power-tree-power">${node.conditionCount ? fmtPower(node.total) : '<span class="muted">—</span>'}</strong>
    </summary>
    ${childHtml ? `<div class="power-tree-children">${childHtml}</div>` : ""}
  </details>`;
}

function powerWorkInstanceTreeHtml(row, rootTotal) {
  const key = `inst:${row.id}`;
  const childHtml = [
    ...(row.node.children || []).map((child) => powerWorkModuleTreeHtml(child, { keyPrefix: key, rootTotal })),
    ...(row.node.ownDomains || []).map((domain) => powerWorkDomainTreeHtml(domain, rootTotal)),
  ].join("");
  const scenarioBadge = row.scenario
    ? `<span class="badge accent">${escapeHtml(row.scenario)}</span>`
    : `<span class="badge muted">${escapeHtml(row.scenarioLabel)}</span>`;
  return `<details class="power-tree-node power-tree-instance-node" data-tree-key="${escapeHtml(key)}" ${powerTreeOpenAttr(key)}>
    <summary>
      <span class="power-tree-color" style="background:${safeColor(row.color)}"></span>
      <span class="power-tree-label-copy"><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.moduleName)} · ${fmtMicro(row.width)}×${fmtMicro(row.height)} µm · ${escapeHtml(row.transformLabel)}</small></span>
      <span class="power-tree-meta">${scenarioBadge}</span>
      ${powerTreeMeterHtml(row.power, rootTotal)}
      <strong class="power-tree-power">${row.hasData ? fmtPower(row.power) : '<span class="muted">—</span>'}</strong>
    </summary>
    ${childHtml ? `<div class="power-tree-children">${childHtml}</div>` : ""}
  </details>`;
}

function powerWorkGroupTreeHtml(group, rootTotal) {
  const key = `group:${group.key}`;
  const mixHtml = group.scenarioMix.map((item) => `<span class="badge muted">${escapeHtml(item.name)} × ${item.count}</span>`).join("");
  return `<details class="power-tree-node power-tree-group" data-tree-key="${escapeHtml(key)}" ${powerTreeOpenAttr(key)}>
    <summary>
      <span class="power-tree-color" style="background:${safeColor(group.color)}"></span>
      <span class="power-tree-label-copy"><strong>${escapeHtml(group.name)}</strong><small>${group.kind === "composite" ? "组合模块" : "基础模块"} · ${group.instances.length} 个实例</small></span>
      <span class="power-tree-meta power-tree-scenario-mix">${mixHtml || '<span class="badge muted">无数据</span>'}</span>
      ${powerTreeMeterHtml(group.power, rootTotal)}
      <strong class="power-tree-power">${fmtPower(group.power)}</strong>
    </summary>
    <div class="power-tree-children">${group.instances.map((row) => powerWorkInstanceTreeHtml(row, rootTotal)).join("")}</div>
  </details>`;
}

function renderPowerWorkTree(model) {
  const container = $("#powerWorkTree");
  if (!container) return;
  if (!model || !state.activeChip) {
    container.innerHTML = '<div class="power-table-empty"><strong>还没有可用的 Chip</strong><span>先在 Floorplan 放置模块后，这里会显示 Chip → 模块 → 实例 → 子模块 / 电源域的功耗树。</span></div>';
    return;
  }
  if (!model.rows.length) {
    container.innerHTML = '<div class="power-table-empty"><strong>当前 Chip 还没有实例</strong><span>请先到 Floorplan 添加模块。</span></div>';
    return;
  }
  const rootTotal = model.totalPower;
  const rootKey = "chip";
  container.innerHTML = `<details class="power-tree-node power-tree-root" data-tree-key="${rootKey}" ${powerTreeOpenAttr(rootKey)}>
    <summary>
      <span class="power-tree-root-icon">P<sup>2</sup></span>
      <span class="power-tree-label-copy"><strong>${escapeHtml(state.activeChip.name)}</strong><small>Chip 汇总 · ${model.rows.length} 个实例 · ${model.groups.length} 种模块</small></span>
      ${powerTreeMeterHtml(rootTotal, rootTotal)}
      <strong class="power-tree-power">${fmtPower(rootTotal)}</strong>
    </summary>
    <div class="power-tree-children">${model.groups.map((group) => powerWorkGroupTreeHtml(group, rootTotal)).join("")}</div>
  </details>`;
  container.querySelectorAll("details[data-tree-key]").forEach((details) => {
    details.addEventListener("toggle", () => {
      const key = details.dataset.treeKey;
      if (!key) return;
      if (details.open) state.powerWorkCollapsed.delete(key);
      else state.powerWorkCollapsed.add(key);
    });
  });
}

function chipScenarioProfiles(chip) {
  if (!Array.isArray(chip?.scenarioProfiles)) return [];
  return chip.scenarioProfiles.filter((profile) => profile && typeof profile === "object");
}

function ensureChipScenarioProfiles(chip) {
  if (!chip) return [];
  if (!Array.isArray(chip.scenarioProfiles)) chip.scenarioProfiles = [];
  chip.scenarioProfiles = chip.scenarioProfiles.filter((profile) => profile && typeof profile === "object");
  return chip.scenarioProfiles;
}

function currentScenarioAssignments(chip) {
  const assignments = {};
  for (const instance of chip?.instances || []) {
    const scenario = String(instance?.scenario || "").trim();
    if (instance?.id && scenario) assignments[instance.id] = scenario;
  }
  return assignments;
}

function scenarioProfileMatchesChip(profile, chip) {
  if (!profile || !chip) return false;
  const assignments = profile.assignments && typeof profile.assignments === "object" ? profile.assignments : {};
  for (const instance of chip.instances || []) {
    const current = String(instance?.scenario || "").trim();
    const saved = String(assignments[instance.id] || "").trim();
    if (current !== saved) return false;
  }
  return true;
}

function scenarioProfileDistribution(profile, chip) {
  const assignments = profile?.assignments && typeof profile.assignments === "object" ? profile.assignments : {};
  const instances = chip?.instances || [];
  const instanceIds = new Set(instances.map((instance) => instance.id));
  const counts = new Map();
  let autoCount = 0;
  for (const instance of instances) {
    const scenario = String(assignments[instance.id] || "").trim();
    if (!scenario) autoCount += 1;
    else counts.set(scenario, (counts.get(scenario) || 0) + 1);
  }
  const parts = Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, "zh-CN"))
    .map((item) => `${item.name} × ${item.count}`);
  if (autoCount) parts.push(`自动 × ${autoCount}`);
  const staleCount = Object.keys(assignments).filter((id) => !instanceIds.has(id)).length;
  if (staleCount) parts.push(`失效 × ${staleCount}`);
  return parts.length ? parts.join(" · ") : "尚无实例设置";
}

function activePowerWorkProfile(chip) {
  const profiles = chipScenarioProfiles(chip);
  if (!profiles.length) {
    state.powerWorkActiveProfileId = "";
    return null;
  }
  let activeId = String(state.powerWorkActiveProfileId || "");
  if (!profiles.some((profile) => profile.id === activeId)) {
    const persistedId = String(chip?.activeScenarioProfileId || "");
    activeId = profiles.some((profile) => profile.id === persistedId) ? persistedId : "";
  }
  state.powerWorkActiveProfileId = activeId;
  return profiles.find((profile) => profile.id === activeId) || null;
}

function scenarioProfileNameTaken(chip, name, excludeId = "") {
  const normalized = String(name || "").trim().toLowerCase();
  return chipScenarioProfiles(chip).some((profile) => (
    profile.id !== excludeId && String(profile.name || "").trim().toLowerCase() === normalized
  ));
}

function renderPowerWorkProfiles() {
  const list = $("#powerWorkProfileList");
  const actions = $("#powerWorkProfileActions");
  const status = $("#powerWorkProfileStatus");
  const newButton = $("#powerWorkNewProfileBtn");
  const chip = state.activeChip;
  const editable = Boolean(chip?.editable);
  const profiles = chipScenarioProfiles(chip);
  const active = activePowerWorkProfile(chip);
  const dirty = Boolean(active) && !scenarioProfileMatchesChip(active, chip);
  if (newButton) {
    newButton.disabled = !editable || !(chip?.instances || []).length;
    newButton.title = !chip
      ? "请先选择 Chip"
      : !editable
        ? "共享 Chip 只读"
        : !(chip.instances || []).length ? "请先在 Floorplan 放置实例" : "把当前每个实例的 Scenario 选择保存为一个命名方案";
  }
  if (status) {
    if (!chip) {
      status.textContent = "无 Chip";
      status.className = "badge muted";
    } else if (!profiles.length) {
      status.textContent = "未保存方案";
      status.className = "badge muted";
    } else if (!active) {
      status.textContent = `${profiles.length} 个方案`;
      status.className = "badge muted";
    } else if (!editable) {
      status.textContent = `共享方案 · ${active.name}`;
      status.className = "badge amber";
    } else if (dirty) {
      status.textContent = `当前方案已修改 · ${active.name}`;
      status.className = "badge amber";
    } else {
      status.textContent = `当前方案 · ${active.name}`;
      status.className = "badge teal";
    }
  }
  if (!list) return;
  if (!profiles.length) {
    list.innerHTML = '<div class="power-profile-empty">还没有场景方案。先在下方表格为每个实例选择 Scenario，再点击右上角“保存为新方案”，即可保存多个可切换的场景。</div>';
  } else {
    list.innerHTML = profiles.map((profile) => {
      const selected = profile.id === state.powerWorkActiveProfileId;
      const applied = scenarioProfileMatchesChip(profile, chip);
      const badge = selected
        ? (applied ? '<span class="badge teal">已应用</span>' : '<span class="badge amber">已修改</span>')
        : "";
      return `<button class="power-profile-card ${selected ? "active" : ""}" data-profile-select="${escapeHtml(profile.id)}" type="button" title="点击应用此方案${profile.description ? ` · ${escapeHtml(profile.description)}` : ""}">
        <span class="power-profile-card-head"><strong>${escapeHtml(profile.name || "未命名方案")}</strong>${badge}</span>
        <small>${escapeHtml(scenarioProfileDistribution(profile, chip))}</small>
        ${profile.description ? `<small class="power-profile-desc">${escapeHtml(profile.description)}</small>` : ""}
      </button>`;
    }).join("");
  }
  if (!actions) return;
  if (!active) {
    actions.innerHTML = profiles.length
      ? '<div class="power-profile-actions-copy"><strong>未选择方案</strong><small>点击上方方案卡片以选择，再应用或维护该方案。</small></div>'
      : "";
    return;
  }
  actions.innerHTML = `
    <div class="power-profile-actions-copy">
      <strong>${escapeHtml(active.name)}</strong>
      <small>${dirty ? "当前实例选择与该方案不一致。可把修改保存到当前方案，或用右上角“保存为新方案”另存。" : "当前实例选择与该方案一致。点击其他方案卡片即可切换；修改后可保存到当前方案或另存为新方案。"}</small>
    </div>
    <div class="power-profile-action-buttons">
      <button class="btn btn-small btn-primary" data-profile-action="overwrite" type="button" ${dirty && editable ? "" : "disabled"} title="用当前每个实例的 Scenario 覆盖保存到当前方案">保存修改到当前方案</button>
      <button class="btn btn-small" data-profile-action="rename" type="button" ${editable ? "" : "disabled"}>重命名</button>
      <button class="btn btn-small btn-danger-ghost" data-profile-action="delete" type="button" ${editable ? "" : "disabled"}>删除</button>
    </div>`;
}

function savePowerWorkProfileAsNewDialog() {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  if (!(chip.instances || []).length) return toast("当前 Chip 还没有实例。", "error");
  const count = chipScenarioProfiles(chip).length;
  const distribution = scenarioProfileDistribution({ assignments: currentScenarioAssignments(chip) }, chip);
  openFormDialog({
    eyebrow: "NEW SCENARIO PROFILE",
    title: "保存为新的场景方案",
    fields: [
      { id: "scenarioProfileName", label: "方案名称", value: `方案 ${count + 1}`, span: 2, maxlength: 120 },
      { id: "scenarioProfileDescription", label: "说明（可选）", value: "", span: 2, maxlength: 500 },
    ],
    bodyPrefix: `<div class="readonly-note" style="margin-bottom:14px">将保存当前 ${(chip.instances || []).length} 个实例的 Scenario 选择：${escapeHtml(distribution)}。</div>`,
    submitLabel: "保存方案",
    onSubmit: async (values) => {
      const name = values.scenarioProfileName.trim();
      if (!name) throw new Error("请填写方案名称");
      if (scenarioProfileNameTaken(chip, name)) throw new Error("已存在同名场景方案，请换一个名称");
      const profiles = ensureChipScenarioProfiles(chip);
      const now = new Date().toISOString();
      const profile = {
        id: uid("scn"),
        name,
        description: values.scenarioProfileDescription.trim(),
        assignments: currentScenarioAssignments(chip),
        createdAt: now,
        updatedAt: now,
      };
      profiles.push(profile);
      chip.activeScenarioProfileId = profile.id;
      state.powerWorkActiveProfileId = profile.id;
      markChipDirty();
      renderPowerWorkPage();
      toast(`场景方案“${name}”已保存并设为当前方案。`, "success");
    },
  });
}

function applyPowerWorkProfile(profileId) {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  const profile = chipScenarioProfiles(chip).find((entry) => entry.id === profileId);
  if (!profile) return;
  const assignments = profile.assignments && typeof profile.assignments === "object" ? profile.assignments : {};
  for (const instance of chip.instances || []) {
    instance.scenario = String(assignments[instance.id] || "").trim();
  }
  chip.activeScenarioProfileId = profile.id;
  state.powerWorkActiveProfileId = profile.id;
  markChipDirty();
  renderPowerWorkPage();
  toast(`已应用场景方案“${profile.name}”。`, "success");
}

function activatePowerWorkProfile(profileId) {
  const chip = state.activeChip;
  if (!chip) return;
  const target = chipScenarioProfiles(chip).find((entry) => entry.id === profileId);
  if (!target) return;
  const current = activePowerWorkProfile(chip);
  if (!chip.editable) {
    state.powerWorkActiveProfileId = profileId;
    renderPowerWorkPage();
    return;
  }
  if (current && current.id === profileId) {
    state.powerWorkActiveProfileId = profileId;
    renderPowerWorkPage();
    return;
  }
  const targetAssignments = target.assignments && typeof target.assignments === "object" ? target.assignments : {};
  const activeDirty = Boolean(current) && !scenarioProfileMatchesChip(current, chip);
  const manualUnsaved = !current && (chip.instances || []).some((instance) => (
    String(instance?.scenario || "").trim() !== String(targetAssignments[instance.id] || "").trim()
  ));
  if (activeDirty || manualUnsaved) {
    const message = activeDirty
      ? `当前方案“${current.name}”有未保存的修改，切换到“${target.name}”会丢弃这些修改。继续吗？`
      : `当前实例的 Scenario 选择尚未保存为方案，切换到“${target.name}”会覆盖当前选择。继续吗？`;
    if (!confirm(message)) return;
  }
  applyPowerWorkProfile(profileId);
}

function overwritePowerWorkProfile(profileId) {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  const profile = chipScenarioProfiles(chip).find((entry) => entry.id === profileId);
  if (!profile) return;
  if (!confirm(`用当前每个实例的 Scenario 选择覆盖保存方案“${profile.name}”？`)) return;
  profile.assignments = currentScenarioAssignments(chip);
  profile.updatedAt = new Date().toISOString();
  chip.activeScenarioProfileId = profile.id;
  state.powerWorkActiveProfileId = profile.id;
  markChipDirty();
  renderPowerWorkPage();
  toast(`已把当前 Scenario 选择保存到方案“${profile.name}”。`, "success");
}

function renamePowerWorkProfileDialog(profileId) {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  const profile = chipScenarioProfiles(chip).find((entry) => entry.id === profileId);
  if (!profile) return;
  openFormDialog({
    eyebrow: "RENAME SCENARIO PROFILE",
    title: "重命名场景方案",
    fields: [
      { id: "renameProfileName", label: "方案名称", value: profile.name || "", span: 2, maxlength: 120 },
      { id: "renameProfileDescription", label: "说明（可选）", value: profile.description || "", span: 2, maxlength: 500 },
    ],
    submitLabel: "保存",
    onSubmit: async (values) => {
      const name = values.renameProfileName.trim();
      if (!name) throw new Error("请填写方案名称");
      if (scenarioProfileNameTaken(chip, name, profile.id)) throw new Error("已存在同名场景方案，请换一个名称");
      profile.name = name;
      profile.description = values.renameProfileDescription.trim();
      profile.updatedAt = new Date().toISOString();
      markChipDirty();
      renderPowerWorkPage();
      toast(`场景方案已重命名为“${name}”。`, "success");
    },
  });
}

function deletePowerWorkProfile(profileId) {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  const profiles = ensureChipScenarioProfiles(chip);
  const index = profiles.findIndex((entry) => entry.id === profileId);
  if (index < 0) return;
  const profile = profiles[index];
  if (!confirm(`删除场景方案“${profile.name}”？\n这不会修改当前实例的 Scenario 选择。`)) return;
  profiles.splice(index, 1);
  if (chip.activeScenarioProfileId === profileId) chip.activeScenarioProfileId = "";
  state.powerWorkActiveProfileId = "";
  markChipDirty();
  renderPowerWorkPage();
  toast(`场景方案“${profile.name}”已删除。`, "success");
}

function renderPowerWorkPage() {
  const chip = state.activeChip;
  const chipId = chip?.id || null;
  if (state.powerWorkLastChipId !== chipId) {
    resetPowerWorkFilters();
    state.powerWorkLastChipId = chipId;
    state.powerWorkActiveProfileId = String(chip?.activeScenarioProfileId || "");
  }
  const model = buildPowerWorkModel(chip);
  const subtitle = $("#powerWorkSubtitle");
  if (subtitle) {
    subtitle.textContent = model
      ? `${chip.name} · ${model.rows.length} 个实例 · 实例总功耗 ${fmtPower(model.totalPower)}。为每个实例选择 Scenario，或保存/应用自定义场景方案，同时查看明细表与模块功耗树。`
      : "创建或选择 Chip 后，为每个实例分配 Scenario，并通过表格和模块功耗树查看汇总。";
  }
  const pvt = $("#powerWorkFilterPvt");
  const domain = $("#powerWorkFilterDomain");
  const date = $("#powerWorkFilterDate");
  if (pvt) pvt.innerHTML = model ? powerSelectOptionsHtml(model.pvtOptions, state.powerWorkFilterPvt, "全部 PVT（峰值）") : '<option value="__all__">全部 PVT（峰值）</option>';
  if (domain) domain.innerHTML = model ? powerSelectOptionsHtml(model.domainOptions, state.powerWorkFilterDomain, "全部电源域") : '<option value="__all__">全部电源域</option>';
  if (date) date.innerHTML = model ? powerSelectOptionsHtml(model.dateOptions, state.powerWorkFilterDate, "全部日期") : '<option value="__all__">全部日期</option>';
  for (const select of [pvt, domain, date]) if (select) select.disabled = !model;
  const filterHint = $("#powerWorkFilterHint");
  if (filterHint) {
    filterHint.textContent = model
      ? `${model.filterLabels.pvt} · ${model.filterLabels.domain} · 日期 ${model.filterLabels.date}${model.fallbackRowCount ? ` · ${model.fallbackRowCount} 个实例使用回退日期` : ""} · 修改 Scenario 后自动保存。`
      : "请选择 Chip 后调整筛选条件。";
  }
  const badge = $("#powerWorkReadonlyBadge");
  if (badge) {
    if (!chip) {
      badge.textContent = "无 Chip";
      badge.className = "badge muted";
    } else if (!chip.editable) {
      badge.textContent = "共享只读";
      badge.className = "badge amber";
    } else {
      badge.textContent = "可编辑 · 自动保存";
      badge.className = "badge teal";
    }
  }
  const clearButton = $("#powerWorkClearScenariosBtn");
  if (clearButton) {
    clearButton.disabled = !chip?.editable || !(model?.rows || []).some((row) => row.scenario);
  }
  renderPowerWorkProfiles();
  renderPowerWorkStats(model);
  renderPowerWorkTable(model);
  renderPowerWorkTree(model);
}

function renderPowerCustomFilters(model) {
  const container = $("#powerCustomFilters");
  if (!container) return;
  if (!state.keys.length) {
    container.innerHTML = '<span class="power-custom-empty">暂无扩展字段，可在“配置”页面新增。</span>';
    return;
  }
  container.innerHTML = state.keys.map((key) => {
    const checked = state.powerCustomKeys.has(key.key);
    return `<label class="filter-chip ${checked ? "active" : ""}"><input data-power-key="${escapeHtml(key.key)}" type="checkbox" ${checked ? "checked" : ""} /> ${escapeHtml(key.label || key.key)}</label>`;
  }).join("");
}

function renderPowerStats(model) {
  const container = $("#powerStats");
  if (!container) return;
  if (!model) {
    container.innerHTML = `
      <article class="power-stat-card"><span>汇总功耗</span><strong>—</strong><small>请选择 Chip</small></article>
      <article class="power-stat-card"><span>模块组</span><strong>0</strong><small>—</small></article>
      <article class="power-stat-card"><span>数据条目</span><strong>0</strong><small>—</small></article>
      <article class="power-stat-card"><span>数据日期</span><strong>—</strong><small>—</small></article>`;
    return;
  }
  const peakScenario = model.rows.length ? uniquePowerLabels(model.rows.map((row) => row.peakScenario)).filter(Boolean).join(" / ") || "—" : "—";
  container.innerHTML = `
    <article class="power-stat-card accent"><span>汇总功耗</span><strong>${fmtPower(model.totalAggregate)}</strong><small>各模块按当前筛选峰值 × 数量累加</small></article>
    <article class="power-stat-card"><span>模块组</span><strong>${model.rows.length}</strong><small>${model.totalCount} 个实例 · ${escapeHtml(peakScenario)}</small></article>
    <article class="power-stat-card"><span>数据条目</span><strong>${model.filteredEntryCount}</strong><small>日期 ${escapeHtml(model.filterLabels.date)}</small></article>
    <article class="power-stat-card"><span>当前条件</span><strong style="font-size:15px;line-height:1.25">${escapeHtml(model.filterLabels.pvt)}</strong><small>${escapeHtml(model.filterLabels.scenario)} · ${escapeHtml(model.filterLabels.domain)}</small></article>`;
}

function renderPowerTable(model) {
  const container = $("#powerResultTable");
  const hint = $("#powerResultHint");
  const count = $("#powerResultCount");
  const exportButton = $("#powerExportBtn");
  if (!container) return;
  if (exportButton) exportButton.disabled = !model || !model.rows.length;
  if (!model) {
    if (hint) hint.textContent = "创建或选择 Chip 后展示功耗。";
    if (count) count.textContent = "0 组";
    container.innerHTML = '<div class="power-table-empty"><strong>还没有可展示的 Chip</strong><span>请在顶部选择 Chip，或先到 Floorplan 添加模块。</span></div>';
    return;
  }
  if (hint) {
    hint.textContent = `PVT ${model.filterLabels.pvt} · ${model.filterLabels.scenario} · ${model.filterLabels.domain} · 日期 ${model.filterLabels.date} · 单实例取筛选范围内峰值`;
  }
  if (count) count.textContent = `${model.rows.length} 组`;
  if (!model.rows.length) {
    container.innerHTML = '<div class="power-table-empty"><strong>当前筛选条件下没有功耗数据</strong><span>请调整 PVT、Scenario、电源域或日期。</span></div>';
    return;
  }
  const showDomains = Boolean(state.powerShowDomains);
  const domains = showDomains ? model.domains : [];
  const domainHeaders = domains.map((domain) => `<th class="num" title="${escapeHtml(domain)} 单实例功耗">${escapeHtml(domain)}</th>`).join("");
  const customHeaders = model.visibleCustomKeys.map((key) => `<th>${escapeHtml(key.label || key.key)}</th>`).join("");
  const body = model.rows.map((row) => {
    const domainCells = domains.map((domain) => (
      `<td class="num">${fmtSummaryPowerCell(row.domainMap.get(domain) || 0, row.domainMap.has(domain))}</td>`
    )).join("");
    const customCells = model.visibleCustomKeys.map((key) => (
      `<td>${escapeHtml(row.customValues[key.key] || "—")}</td>`
    )).join("");
    const kind = row.kind === "composite" ? "组合模块" : "基础模块";
    const scenario = row.peakScenario ? `峰值 ${row.peakScenario}` : "无场景";
    return `<tr>
      <td><div class="power-module-cell"><span class="power-module-swatch" style="background:${safeColor(row.color)}"></span><span class="power-module-copy"><strong title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</strong><small>${kind} · ${escapeHtml(scenario)}</small></span></div></td>
      <td class="num">${row.count}</td>
      <td class="mono">${escapeHtml(powerGroupSizeText(row))}</td>
      <td class="mono">${escapeHtml(powerGroupCoordText(row))}</td>
      <td>${escapeHtml(row.datesLabel)}${row.dateFallback ? '<span class="date-fallback" title="目标日期之前无数据，已向后退回最近日期">↩</span>' : ""}</td>
      ${domainCells}
      <td class="num power-unit">${fmtPower(row.unit)}</td>
      <td class="num power-value">${fmtPower(row.aggregate)}</td>
      ${customCells}
    </tr>`;
  }).join("");
  const totalDomainCells = domains.map((domain) => `<td class="num">${fmtSummaryPowerCell(model.domainTotals[domain] || 0, (model.domainTotals[domain] || 0) > 0)}</td>`).join("");
  const totalCustomCells = model.visibleCustomKeys.map(() => "<td></td>").join("");
  container.innerHTML = `
    <table class="power-table">
      <thead><tr>
        <th>模块</th><th class="num">数量</th><th>尺寸 (µm)</th><th>坐标 (µm)</th><th>日期</th>
        ${domainHeaders}
        <th class="num" title="筛选范围内的单实例峰值">单实例峰值</th>
        <th class="num" title="单实例峰值 × 数量">汇总功耗</th>
        ${customHeaders}
      </tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr>
        <td>合计 <span class="muted">${model.rows.length} 种模块</span></td>
        <td class="num">${model.totalCount}</td><td></td><td></td><td></td>
        ${totalDomainCells}
        <td class="num muted">—</td>
        <td class="num power-value">${fmtPower(model.totalAggregate)}</td>
        ${totalCustomCells}
      </tr></tfoot>
    </table>`;
}

async function loadProjectDataset(projectId, { force = false } = {}) {
  if (!projectId) return null;
  if (!force && state.projectDatasets.has(projectId)) return state.projectDatasets.get(projectId);
  const project = state.projects.find((entry) => entry.id === projectId)
    || await api(`/api/projects/${encodeURIComponent(projectId)}`);
  const query = `&projectId=${encodeURIComponent(projectId)}`;
  const [modules, chips] = await Promise.all([
    api(`/api/modules?scope=mine${query}`),
    api(`/api/chips?scope=mine${query}`),
  ]);
  const dataset = { project, modules: modules || [], chips: chips || [] };
  state.projectDatasets.set(projectId, dataset);
  return dataset;
}

function filterEntriesForPower(entries) {
  return entries.filter((entry) => (
    powerFilterMatches(entry.pvt, state.powerFilterPvt)
    && powerFilterMatches(entry.scenario, state.powerFilterScenario)
    && powerFilterMatches(entry.domainName, state.powerFilterDomain)
  ));
}

function buildComparisonModel(datasets) {
  const selectedProjects = (state.projects || []).filter((project) => state.powerCompareProjectIds.has(project.id));
  const available = selectedProjects
    .map((project) => datasets.get(project.id))
    .filter(Boolean);
  const allEntries = available.flatMap((dataset) => (
    dataset.modules.flatMap((module) => collectModuleEntries(module))
  ));
  const rawPvts = uniquePowerLabels([
    ...(state.baseConfig.pvts || []).map((option) => option.name),
    ...allEntries.map((entry) => entry.pvt),
  ]);
  const rawScenarios = uniquePowerLabels([
    ...(state.baseConfig.scenarios || []).map((option) => option.name),
    ...allEntries.map((entry) => entry.scenario),
  ]);
  const rawDomains = uniquePowerLabels([
    ...(state.baseConfig.domains || []).map((option) => option.name),
    ...allEntries.map((entry) => entry.domainName),
  ]);
  const pvtOptions = ["__all__", ...rawPvts];
  const scenarioOptions = ["__all__", ...rawScenarios];
  const domainOptions = ["__all__", ...rawDomains];
  if (!pvtOptions.includes(state.powerFilterPvt)) {
    state.powerFilterPvt = uniquePowerLabels(allEntries.map((entry) => entry.pvt))[0] || rawPvts[0] || "__all__";
  }
  if (!scenarioOptions.includes(state.powerFilterScenario)) state.powerFilterScenario = "__all__";
  if (!domainOptions.includes(state.powerFilterDomain)) state.powerFilterDomain = "__all__";

  const rowMap = new Map();
  for (const dataset of available) {
    for (const module of dataset.modules) {
      const name = String(module.name || "").trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      if (!rowMap.has(key)) {
        rowMap.set(key, {
          key,
          name,
          kind: module.kind,
          color: module.color,
          byProject: new Map(),
          modules: [],
        });
      }
      const row = rowMap.get(key);
      if (module.kind === "composite") row.kind = "composite";
      const entries = filterEntriesForPower(collectModuleEntries(module));
      row.byProject.set(dataset.project.id, { module, entries });
      row.modules.push(module);
    }
  }

  const availableDates = uniquePowerLabels(
    Array.from(rowMap.values()).flatMap((row) => (
      Array.from(row.byProject.values()).flatMap((item) => item.entries.map((entry) => entry.date))
    )),
  ).sort((left, right) => left.localeCompare(right, "en"));
  const selectedDates = Array.from(state.powerCompareDates)
    .filter((date) => availableDates.includes(date))
    .sort((left, right) => left.localeCompare(right, "en"));
  if (!selectedDates.length && availableDates.length) {
    const latest = availableDates[availableDates.length - 1];
    state.powerCompareDates = new Set([latest]);
    selectedDates.push(latest);
  } else {
    state.powerCompareDates = new Set(selectedDates);
  }

  const columns = [];
  for (const project of selectedProjects) {
    for (const date of selectedDates) {
      columns.push({
        key: `${project.id}|${date}`,
        projectId: project.id,
        projectName: project.name,
        date,
      });
    }
  }

  const rows = Array.from(rowMap.values()).map((row) => {
    const cells = columns.map((column) => {
      const item = row.byProject.get(column.projectId);
      if (!item || !item.entries.length) return { hasData: false, column };
      const effective = selectEffectiveDateEntries(item.entries, column.date);
      if (!effective.entries.length) return { hasData: false, column };
      const summary = summarizeEntries(effective.entries);
      return {
        hasData: summary.conditionCount > 0,
        column,
        unit: summary.peak,
        summary,
        domainMap: new Map(summary.domainTotals.map((entry) => [entry.name, entry.power])),
        effectiveDates: effective.effectiveDates,
        fallback: effective.fallback,
        peakScenario: summary.scenarios[0]?.name || "",
      };
    });
    return {
      ...row,
      cells,
      max: cells.reduce((value, cell) => Math.max(value, cell.hasData ? cell.unit : 0), 0),
      hasData: cells.some((cell) => cell.hasData),
    };
  }).sort((left, right) => right.max - left.max || left.name.localeCompare(right.name, "zh-CN"));

  const domains = uniquePowerLabels([
    ...(state.baseConfig.domains || []).map((option) => option.name),
    ...rows.flatMap((row) => row.cells.flatMap((cell) => cell.hasData ? Array.from(cell.domainMap.keys()) : [])),
  ]).filter((domain) => rows.some((row) => row.cells.some((cell) => cell.hasData && cell.domainMap.has(domain))));
  const totals = columns.map((column, index) => {
    const domainTotals = Object.fromEntries(domains.map((domain) => [
      domain,
      rows.reduce((sum, row) => {
        const cell = row.cells[index];
        return sum + (cell.hasData ? cell.domainMap.get(domain) || 0 : 0);
      }, 0),
    ]));
    return {
      column,
      power: rows.reduce((sum, row) => sum + (row.cells[index]?.hasData ? row.cells[index].unit : 0), 0),
      domainTotals,
    };
  });
  return {
    projects: selectedProjects,
    datasets: available,
    rows,
    columns,
    selectedDates,
    availableDates,
    domains,
    totals,
    pvtOptions,
    scenarioOptions,
    domainOptions,
    dataRowCount: rows.filter((row) => row.hasData).length,
    fallbackCellCount: rows.reduce((sum, row) => sum + row.cells.filter((cell) => cell.hasData && cell.fallback).length, 0),
    filterLabels: {
      pvt: state.powerFilterPvt === "__all__" ? "全部 PVT" : state.powerFilterPvt,
      scenario: state.powerFilterScenario === "__all__" ? "全部场景" : state.powerFilterScenario,
      domain: state.powerFilterDomain === "__all__" ? "全部电源域" : state.powerFilterDomain,
    },
  };
}

function renderPowerCompareControls(model) {
  const projects = $("#powerCompareProjects");
  if (projects) {
    projects.innerHTML = state.projects.map((project) => {
      const active = state.powerCompareProjectIds.has(project.id);
      return `<button class="compare-chip ${active ? "active" : ""}" data-compare-project="${escapeHtml(project.id)}" type="button">
        <span class="compare-chip-dot"></span>${escapeHtml(project.name)}
      </button>`;
    }).join("") || '<span class="power-custom-empty">暂无项目</span>';
  }
  const dates = $("#powerCompareDates");
  if (dates) {
    const available = model?.availableDates || [];
    dates.innerHTML = available.length
      ? available.map((date) => `<button class="compare-chip ${state.powerCompareDates.has(date) ? "active" : ""}" data-compare-date="${escapeHtml(date)}" type="button">${escapeHtml(date)}</button>`).join("")
      : '<span class="power-custom-empty">当前筛选下没有日期数据</span>';
  }
  const hint = $("#powerCompareHint");
  if (hint) {
    hint.textContent = model
      ? `${model.projects.length} 个项目 · ${model.selectedDates.length} 个目标日期 · ${model.dataRowCount} 个有数据的同名模块${model.fallbackCellCount ? ` · ${model.fallbackCellCount} 个单元格向后退回` : ""}`
      : "选择项目与目标日期后开始比较。";
  }
}

function renderCompareStats(model) {
  const container = $("#powerCompareStats");
  if (!container) return;
  if (!model || !model.columns.length) {
    container.innerHTML = `
      <article class="power-stat-card"><span>比较列</span><strong>0</strong><small>选择项目与日期</small></article>
      <article class="power-stat-card"><span>同名模块</span><strong>0</strong><small>—</small></article>
      <article class="power-stat-card"><span>有数据模块</span><strong>0</strong><small>—</small></article>
      <article class="power-stat-card"><span>向后回退</span><strong>0</strong><small>—</small></article>`;
    return;
  }
  const maxTotal = Math.max(0, ...model.totals.map((total) => total.power));
  container.innerHTML = `
    <article class="power-stat-card"><span>比较列</span><strong>${model.columns.length}</strong><small>${model.projects.length} 个项目 · ${model.selectedDates.length} 个日期</small></article>
    <article class="power-stat-card"><span>同名模块</span><strong>${model.rows.length}</strong><small>${model.dataRowCount} 个有数据</small></article>
    <article class="power-stat-card"><span>最高列汇总</span><strong>${fmtPower(maxTotal)}</strong><small>按当前 PVT / Scenario / 电源域</small></article>
    <article class="power-stat-card"><span>日期回退</span><strong>${model.fallbackCellCount}</strong><small>目标日期前无数据，取之后最近日期</small></article>`;
}

function renderComparisonTable(model) {
  const container = $("#powerCompareTable");
  const count = $("#powerCompareResultCount");
  const hint = $("#powerCompareTableHint");
  if (!container) return;
  if (!model || !model.projects.length) {
    if (count) count.textContent = "0 行";
    if (hint) hint.textContent = "至少选择一个项目。";
    container.innerHTML = '<div class="power-table-empty"><strong>还没有选择比较项目</strong><span>在上方勾选两个或更多项目，也可以只选一个项目比较多个日期。</span></div>';
    return;
  }
  if (!model.columns.length) {
    if (count) count.textContent = "0 行";
    if (hint) hint.textContent = "当前筛选下没有可选日期。";
    container.innerHTML = '<div class="power-table-empty"><strong>没有日期数据</strong><span>请调整 PVT、Scenario 或电源域筛选。</span></div>';
    return;
  }
  if (count) count.textContent = `${model.rows.length} 行`;
  if (hint) hint.textContent = `${model.filterLabels.pvt} · ${model.filterLabels.scenario} · ${model.filterLabels.domain} · 同名模块按名称对齐，缺失数据显示为 —。`;
  const showDomains = Boolean(state.powerShowDomains);
  const header = model.columns.map((column) => `
    <th class="num compare-power-head">
      <span>${escapeHtml(column.projectName)}</span>
      <small>${escapeHtml(column.date)}</small>
    </th>`).join("");
  const body = model.rows.map((row) => {
    const cells = row.cells.map((cell) => {
      if (!cell.hasData) return '<td class="num muted" title="无可用的功耗数据">—</td>';
      const domainDetails = showDomains && cell.domainMap.size
        ? `<span class="compare-domain-breakdown">${model.domains.filter((domain) => cell.domainMap.has(domain)).map((domain) => `${escapeHtml(domain)} ${escapeHtml(fmtPower(cell.domainMap.get(domain)))}`).join(" · ")}</span>`
        : "";
      const fallback = cell.fallback
        ? `<span class="date-fallback" title="目标日期之前无数据，使用 ${escapeHtml(cell.effectiveDates.join(" / "))}">↩</span>`
        : "";
      return `<td class="num compare-power-cell" title="${escapeHtml(`${cell.effectiveDates.join(" / ")}${cell.peakScenario ? ` · ${cell.peakScenario}` : ""}`)}">
        <strong>${fmtPower(cell.unit)}</strong>${fallback}
        <small>${escapeHtml(cell.effectiveDates.join(" / ") || "—")}</small>
        ${domainDetails}
      </td>`;
    }).join("");
    return `<tr>
      <td><div class="power-module-cell"><span class="power-module-swatch" style="background:${safeColor(row.color)}"></span><span class="power-module-copy"><strong>${escapeHtml(row.name)}</strong><small>${row.kind === "composite" ? "组合模块" : "基础模块"} · ${row.modules.length} 个项目记录</small></span></div></td>
      <td>${row.kind === "composite" ? "组合" : "基础"}</td>
      ${cells}
    </tr>`;
  }).join("");
  const footer = model.totals.map((total) => `<td class="num power-value">${fmtPower(total.power)}</td>`).join("");
  container.innerHTML = `
    <table class="power-table compare-power-table">
      <thead><tr><th>同名模块</th><th>类型</th>${header}</tr></thead>
      <tbody>${body || `<tr><td colspan="${2 + model.columns.length}" class="muted">没有模块数据</td></tr>`}</tbody>
      <tfoot><tr><td>列合计</td><td>${model.dataRowCount} 有数据</td>${footer}</tr></tfoot>
    </table>`;
}

function powerHeatColor(ratio) {
  const value = clamp(numberValue(ratio), 0, 1);
  const hue = 214 - 214 * value;
  const lightness = 58 - 8 * value;
  return `hsl(${hue.toFixed(0)} 78% ${lightness.toFixed(0)}%)`;
}

function powerFloorplanInstances(chip) {
  return (chip?.instances || []).map((instance) => {
    const module = instance.module || state.modules.find((entry) => entry.id === instance.moduleId) || {};
    const filtered = filterEntriesForPower(collectModuleEntries(module));
    const effective = selectEffectiveDateEntries(filtered, state.powerFilterDate);
    const summary = summarizeEntries(effective.entries);
    const area = Math.max(1e-9, numberValue(instance.width) * numberValue(instance.height) / 1_000_000);
    return {
      instance,
      module,
      summary,
      entries: effective.entries,
      effectiveDates: effective.effectiveDates,
      fallback: effective.fallback,
      density: summary.peak / area,
      area,
    };
  });
}

function renderPowerFloorplan() {
  const stage = $("#powerFloorplanStage");
  const summaryBox = $("#powerFloorplanSummary");
  const hint = $("#powerFloorplanHint");
  const chip = state.activeChip;
  const metric = $("#powerFloorplanMetric");
  const heat = $("#powerFloorplanHeat");
  const annotateAll = $("#powerAnnotateAll");
  if (metric) metric.value = state.powerFloorplanMetric;
  if (heat) heat.checked = state.powerFloorplanHeat;
  if (annotateAll) annotateAll.checked = Boolean(state.powerAnnotateAll);
  renderDisplayFieldControls(
    $("#powerDisplayFields"),
    state.powerFields,
    POWER_FIELDS_STORAGE_KEY,
    () => renderPowerFloorplan(),
  );
  if (!stage || !summaryBox) return;
  if (!chip) {
    stage.innerHTML = '<div class="power-table-empty"><strong>没有可展示的 Chip</strong><span>请先在 Floorplan 页面创建或选择 Chip。</span></div>';
    summaryBox.innerHTML = "";
    if (hint) hint.textContent = "单项目模式下展示当前 Chip 的只读功耗视图。";
    return;
  }
  const instances = powerFloorplanInstances(chip);
  const totalPower = instances.reduce((sum, item) => sum + item.summary.peak, 0);
  const totalArea = instances.reduce((sum, item) => sum + numberValue(item.instance.width) * numberValue(item.instance.height) / 1_000_000, 0);
  const chipDensity = totalArea > 0 ? totalPower / totalArea : 0;
  const maxMetric = Math.max(0, ...instances.map((item) => state.powerFloorplanMetric === "density" ? item.density : item.summary.peak));
  const fallbackCount = instances.filter((item) => item.fallback).length;
  summaryBox.innerHTML = `
    <span><small>Chip 汇总</small><strong>${fmtPower(totalPower)}</strong></span>
    <span><small>芯片功耗密度</small><strong>${chipDensity.toFixed(2)} mW/mm²</strong></span>
    <span><small>实例</small><strong>${instances.length}</strong></span>
    <span><small>日期回退</small><strong>${fallbackCount}</strong></span>`;
  if (hint) {
    hint.textContent = `${state.powerFilterPvt === "__all__" ? "全部 PVT" : state.powerFilterPvt} · ${state.powerFilterScenario === "__all__" ? "全部场景" : state.powerFilterScenario} · ${state.powerFilterDomain === "__all__" ? "全部电源域" : state.powerFilterDomain} · 日期 ${state.powerFilterDate || "全部"} · 只读`;
  }
  const panelWidth = Math.max(360, (stage.clientWidth || stage.parentElement?.clientWidth || 920) - 34);
  const scale = clamp(Math.min(panelWidth / Math.max(1, chip.width), 560 / Math.max(1, chip.height)), 0.002, 2.5);
  const width = Math.max(120, chip.width * scale);
  const height = Math.max(90, chip.height * scale);
  const powerFields = selectedDisplayFieldKeys(state.powerFields);
  const dimensionOwners = annotationDimensionOwners(instances.map((item) => item.instance));
  stage.style.setProperty("--instance-label-size", `${state.instanceLabelSize}px`);
  stage.style.setProperty("--instance-label-color", state.instanceLabelColor);
  const nodes = instances.map(({ instance, module, summary, entries, effectiveDates, fallback, density }) => {
    const left = numberValue(instance.x) * scale;
    const top = numberValue(instance.y) * scale;
    const nodeWidth = Math.max(2, numberValue(instance.width) * scale);
    const nodeHeight = Math.max(2, numberValue(instance.height) * scale);
    const metricValue = state.powerFloorplanMetric === "density" ? density : summary.peak;
    const ratio = maxMetric > 0 ? metricValue / maxMetric : 0;
    const color = state.powerFloorplanHeat && summary.conditionCount
      ? powerHeatColor(ratio)
      : safeColor(instance.color || module.color);
    const dimensionKey = annotationModuleKey(instance, module);
    const getAnnotationValue = (field) => {
      if (field === "power") return summary.conditionCount ? fmtPower(summary.peak) : "—";
      if (field === "density") return summary.conditionCount ? `${density.toFixed(2)} mW/mm²` : "—";
      if (field === "effectiveDate") return effectiveDates.join(" / ") || "—";
      if (field === "pvt") return uniquePowerLabels(entries.map((entry) => entry.pvt)).join(" / ") || "—";
      if (field === "scenario") return uniquePowerLabels(entries.map((entry) => entry.scenario)).join(" / ") || "—";
      if (field.startsWith("custom:")) return uniquePowerLabels(entries.map((entry) => entry.custom?.[field.slice(7)])).join(" / ") || "—";
      return displayFieldValue(field, instance, module, summary);
    };
    const badgeHtml = fallback ? '<span class="annotation-badge" title="目标日期之前无数据，已向后退回">↩</span>' : "";
    const annotation = buildInstanceAnnotation({
      fields: powerFields,
      getValue: getAnnotationValue,
      width: nodeWidth,
      height: nodeHeight,
      hideDimensions: state.powerAnnotateAll ? false : dimensionOwners.get(dimensionKey) !== instance.id,
      badgeHtml,
      extraTitle: fallback ? "日期回退：目标日期之前无数据，已向后取最近数据" : "",
    });
    const fallbackBadge = fallback && annotation.mode === "hidden" ? '<span class="annotation-badge annotation-floating-badge" title="目标日期之前无数据，已向后退回">↩</span>' : "";
    const baseTitle = `${instance.name} · ${module.name || ""} · ${fmtPower(summary.peak)} · ${density.toFixed(2)} mW/mm²`;
    return `<div class="power-floorplan-instance ${summary.conditionCount ? "" : "empty"}" style="left:${left}px;top:${top}px;width:${nodeWidth}px;height:${nodeHeight}px;background:${color}" title="${escapeHtml(annotation.title || baseTitle)}">
      ${fallbackBadge}
      ${annotation.html}
    </div>`;
  }).join("");
  stage.innerHTML = `
    <div class="power-floorplan-shell">
      <div class="power-floorplan-canvas" style="width:${width}px;height:${height}px;background-size:${Math.max(4, numberValue(chip.grid, 100) * scale)}px ${Math.max(4, numberValue(chip.grid, 100) * scale)}px">
        ${nodes}
      </div>
      <div class="power-heat-legend"><span>低</span><i></i><span>高</span><small>${state.powerFloorplanMetric === "density" ? "功耗密度" : "单实例功耗"}</small></div>
    </div>`;
}

function comparisonChartEmpty(message) {
  return `<div class="power-table-empty"><strong>${escapeHtml(message)}</strong><span>调整项目、日期或筛选条件后重试。</span></div>`;
}

function renderCompareBarChart(model) {
  const rows = model.rows.filter((row) => row.hasData).slice(0, 8);
  const columns = model.columns.slice(0, 8);
  if (!rows.length) return comparisonChartEmpty("没有可用于图表的功耗数据");
  const width = 960;
  const height = 390;
  const left = 58;
  const top = 26;
  const right = 24;
  const bottom = 92;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const max = Math.max(0.0001, ...rows.flatMap((row) => columns.map((column) => {
    const index = model.columns.indexOf(column);
    return row.cells[index]?.hasData ? row.cells[index].unit : 0;
  })));
  const groupWidth = plotWidth / rows.length;
  const barWidth = Math.max(3, Math.min(24, (groupWidth - 12) / Math.max(1, columns.length)));
  const grid = Array.from({ length: 5 }, (_, index) => {
    const y = top + plotHeight * index / 4;
    const value = max * (1 - index / 4);
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" class="chart-grid-line"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-label">${escapeHtml(fmtPower(value))}</text>`;
  }).join("");
  const groups = rows.map((row, rowIndex) => {
    const x0 = left + rowIndex * groupWidth + 6;
    const bars = columns.map((column, columnIndex) => {
      const index = model.columns.indexOf(column);
      const cell = row.cells[index];
      if (!cell?.hasData) return "";
      const barHeight = cell.unit / max * plotHeight;
      const x = x0 + columnIndex * barWidth;
      const y = top + plotHeight - barHeight;
      return `<rect x="${x}" y="${y}" width="${Math.max(2, barWidth - 2)}" height="${barHeight}" rx="2" fill="${PALETTE[columnIndex % PALETTE.length]}" opacity="${cell.fallback ? ".62" : ".9"}"><title>${escapeHtml(`${row.name} · ${column.projectName} ${column.date}: ${fmtPower(cell.unit)}`)}</title></rect>`;
    }).join("");
    return `${bars}<text x="${x0 + groupWidth / 2 - 6}" y="${height - bottom + 24}" text-anchor="middle" class="chart-axis-label">${escapeHtml(row.name.slice(0, 12))}${row.name.length > 12 ? "…" : ""}</text>`;
  }).join("");
  const legend = columns.map((column, index) => `<span><i style="background:${PALETTE[index % PALETTE.length]}"></i>${escapeHtml(column.projectName)} · ${escapeHtml(column.date)}</span>`).join("");
  return `<div class="power-chart-scroll"><svg viewBox="0 0 ${width} ${height}" class="power-chart-svg" role="img" aria-label="同名模块功耗分组柱状图">${grid}${groups}<line x1="${left}" y1="${top + plotHeight}" x2="${width - right}" y2="${top + plotHeight}" class="chart-axis-line"/></svg></div><div class="chart-legend">${legend}</div>${model.columns.length > columns.length ? '<p class="chart-note">图表最多展示 8 个比较列；Excel 导出保留全部列。</p>' : ""}`;
}

function renderCompareStackedChart(model) {
  if (!model.columns.length || !model.domains.length) return comparisonChartEmpty("没有电源域数据可堆叠");
  const width = 900;
  const height = 360;
  const left = 58;
  const top = 24;
  const right = 24;
  const bottom = 84;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const max = Math.max(0.0001, ...model.totals.map((total) => total.power));
  const slot = plotWidth / model.totals.length;
  const barWidth = Math.min(64, slot * 0.55);
  const grid = Array.from({ length: 5 }, (_, index) => {
    const y = top + plotHeight * index / 4;
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" class="chart-grid-line"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-label">${escapeHtml(fmtPower(max * (1 - index / 4)))}</text>`;
  }).join("");
  const bars = model.totals.map((total, index) => {
    let y = top + plotHeight;
    const segments = model.domains.map((domain, domainIndex) => {
      const value = total.domainTotals[domain] || 0;
      if (!value) return "";
      const segmentHeight = value / max * plotHeight;
      y -= segmentHeight;
      return `<rect x="${left + index * slot + (slot - barWidth) / 2}" y="${y}" width="${barWidth}" height="${segmentHeight}" fill="${PALETTE[domainIndex % PALETTE.length]}"><title>${escapeHtml(`${domain}: ${fmtPower(value)}`)}</title></rect>`;
    }).join("");
    return `${segments}<text x="${left + index * slot + slot / 2}" y="${height - bottom + 24}" text-anchor="middle" class="chart-axis-label">${escapeHtml(total.column.projectName.slice(0, 8))}</text><text x="${left + index * slot + slot / 2}" y="${height - bottom + 40}" text-anchor="middle" class="chart-axis-mini">${escapeHtml(total.column.date)}</text>`;
  }).join("");
  const legend = model.domains.map((domain, index) => `<span><i style="background:${PALETTE[index % PALETTE.length]}"></i>${escapeHtml(domain)}</span>`).join("");
  return `<div class="power-chart-scroll"><svg viewBox="0 0 ${width} ${height}" class="power-chart-svg" role="img" aria-label="电源域堆叠柱状图">${grid}${bars}</svg></div><div class="chart-legend">${legend}</div>`;
}

function renderCompareLineChart(model) {
  if (model.selectedDates.length < 3) return comparisonChartEmpty("趋势图需要至少 3 个目标日期");
  const width = 900;
  const height = 360;
  const left = 58;
  const top = 26;
  const right = 28;
  const bottom = 72;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const totalsByProject = model.projects.map((project) => ({
    project,
    values: model.selectedDates.map((date) => {
      const index = model.columns.findIndex((column) => column.projectId === project.id && column.date === date);
      return index >= 0 ? model.totals[index].power : 0;
    }),
  }));
  const max = Math.max(0.0001, ...totalsByProject.flatMap((series) => series.values));
  const xFor = (index) => left + (model.selectedDates.length === 1 ? plotWidth / 2 : index * plotWidth / (model.selectedDates.length - 1));
  const yFor = (value) => top + plotHeight - value / max * plotHeight;
  const grid = Array.from({ length: 5 }, (_, index) => {
    const y = top + plotHeight * index / 4;
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" class="chart-grid-line"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-label">${escapeHtml(fmtPower(max * (1 - index / 4)))}</text>`;
  }).join("");
  const lines = totalsByProject.map((series, seriesIndex) => {
    const color = PALETTE[seriesIndex % PALETTE.length];
    const points = series.values.map((value, index) => `${xFor(index)},${yFor(value)}`).join(" ");
    const circles = series.values.map((value, index) => `<circle cx="${xFor(index)}" cy="${yFor(value)}" r="3.5" fill="${color}"><title>${escapeHtml(`${series.project.name} · ${model.selectedDates[index]}: ${fmtPower(value)}`)}</title></circle>`).join("");
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${circles}`;
  }).join("");
  const dateLabels = model.selectedDates.map((date, index) => `<text x="${xFor(index)}" y="${height - bottom + 26}" text-anchor="middle" class="chart-axis-label">${escapeHtml(date)}</text>`).join("");
  const legend = totalsByProject.map((series, index) => `<span><i style="background:${PALETTE[index % PALETTE.length]}"></i>${escapeHtml(series.project.name)}</span>`).join("");
  return `<div class="power-chart-scroll"><svg viewBox="0 0 ${width} ${height}" class="power-chart-svg" role="img" aria-label="项目总功耗趋势折线图">${grid}${dateLabels}${lines}</svg></div><div class="chart-legend">${legend}</div>`;
}

function renderComparePieChart(model) {
  if (model.columns.length !== 1) return comparisonChartEmpty("占比图仅支持单个项目、单个日期快照");
  const parts = model.rows
    .map((row, index) => ({ name: row.name, value: row.cells[0]?.hasData ? row.cells[0].unit : 0, color: safeColor(row.color, PALETTE[index % PALETTE.length]) }))
    .filter((item) => item.value > 0)
    .sort((left, right) => right.value - left.value);
  const total = parts.reduce((sum, item) => sum + item.value, 0);
  if (!total) return comparisonChartEmpty("当前快照没有功耗数据");
  const cx = 190;
  const cy = 190;
  const radius = 132;
  let angle = -Math.PI / 2;
  const slices = parts.map((item) => {
    const sweep = item.value / total * Math.PI * 2;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    if (sweep >= Math.PI * 2 - 1e-6) {
      return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${item.color}"><title>${escapeHtml(`${item.name}: ${fmtPower(item.value)}`)}</title></circle>`;
    }
    const x1 = cx + radius * Math.cos(start);
    const y1 = cy + radius * Math.sin(start);
    const x2 = cx + radius * Math.cos(end);
    const y2 = cy + radius * Math.sin(end);
    const large = sweep > Math.PI ? 1 : 0;
    return `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z" fill="${item.color}"><title>${escapeHtml(`${item.name}: ${fmtPower(item.value)} (${(item.value / total * 100).toFixed(1)}%)`)}</title></path>`;
  }).join("");
  const legend = parts.map((item) => `<span><i style="background:${item.color}"></i>${escapeHtml(item.name)} · ${fmtPower(item.value)} · ${(item.value / total * 100).toFixed(1)}%</span>`).join("");
  return `<div class="power-pie-layout"><div class="power-chart-scroll"><svg viewBox="0 0 380 380" class="power-chart-svg power-pie-svg" role="img" aria-label="功耗占比饼图"><circle cx="${cx}" cy="${cy}" r="${radius + 6}" fill="#fff"/>${slices}<circle cx="${cx}" cy="${cy}" r="58" fill="#fff"/><text x="${cx}" y="${cy - 4}" text-anchor="middle" class="chart-pie-total-label">${escapeHtml(fmtPower(total))}</text><text x="${cx}" y="${cy + 18}" text-anchor="middle" class="chart-axis-mini">合计</text></svg></div><div class="chart-legend pie-legend">${legend}</div></div>`;
}

function renderCompareChart(model) {
  const container = $("#powerCompareChart");
  if (!container) return;
  $$("#powerChartTypeTabs [data-chart-type]").forEach((button) => {
    button.classList.toggle("active", button.dataset.chartType === state.powerChartType);
  });
  const hint = $("#powerChartHint");
  if (!model || !model.rows.length) {
    if (hint) hint.textContent = "没有可绘制的数据。";
    container.innerHTML = comparisonChartEmpty("没有可绘制的数据");
    return;
  }
  if (hint) {
    hint.textContent = state.powerChartType === "line"
      ? `折线图显示选定项目在 ${model.selectedDates.length} 个日期上的总功耗趋势；至少需要 3 个日期。`
      : state.powerChartType === "pie"
        ? "占比图只允许单项目、单日期快照。"
        : state.powerChartType === "stacked"
          ? "堆叠图按电源域展示每个项目/日期列的功耗组成。"
          : "分组柱状图用于横向比较同名模块在不同项目、不同日期下的功耗。";
  }
  if (state.powerChartType === "stacked") container.innerHTML = renderCompareStackedChart(model);
  else if (state.powerChartType === "line") container.innerHTML = renderCompareLineChart(model);
  else if (state.powerChartType === "pie") container.innerHTML = renderComparePieChart(model);
  else container.innerHTML = renderCompareBarChart(model);
}

async function renderPowerPage() {
  const compareMode = state.powerMode === "compare";
  $$("#powerModeTabs [data-power-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.powerMode === state.powerMode);
  });
  const singleView = $("#powerSingleView");
  const compareView = $("#powerCompareView");
  const compareControls = $("#powerCompareControls");
  const singleDateField = $("#powerSingleDateField");
  if (singleView) singleView.hidden = compareMode;
  if (compareView) compareView.hidden = !compareMode;
  if (compareControls) compareControls.hidden = !compareMode;
  if (singleDateField) singleDateField.hidden = compareMode;

  let model = null;
  if (compareMode) {
    if (!state.powerCompareProjectIds.size && state.activeProjectId) {
      state.powerCompareProjectIds.add(state.activeProjectId);
    }
    const projectIds = state.projects
      .filter((project) => state.powerCompareProjectIds.has(project.id))
      .map((project) => project.id);
    const datasets = new Map();
    try {
      const loaded = await Promise.all(projectIds.map((projectId) => loadProjectDataset(projectId)));
      loaded.filter(Boolean).forEach((dataset) => datasets.set(dataset.project.id, dataset));
      model = buildComparisonModel(datasets);
    } catch (error) {
      toast(`加载项目对比数据失败：${errorText(error)}`, "error");
    }
  } else {
    const chip = state.activeChip;
    const chipId = chip?.id || null;
    if (state.powerLastChipId !== chipId) {
      resetPowerFilters();
      state.powerLastChipId = chipId;
    }
    model = buildPowerReportModel(chip);
  }

  const subtitle = $("#powerPageSubtitle");
  if (subtitle) {
    subtitle.textContent = compareMode
      ? `${model?.projects.length || 0} 个项目 · ${model?.selectedDates.length || 0} 个目标日期。按同名模块对齐，保留项目来源并标注日期回退。`
      : state.activeChip
        ? `${state.activeChip.name} · ${fmtLength(state.activeChip.width)} × ${fmtLength(state.activeChip.height)} · ${(state.activeChip.instances || []).length} 个实例。包含只读功耗 Floorplan，可导出带格式的 Excel。`
        : "创建或选择 Chip 后，在这里按 PVT、场景、电源域和日期查看功耗。";
  }

  const pvt = $("#powerFilterPvt");
  const scenario = $("#powerFilterScenario");
  const domain = $("#powerFilterDomain");
  const date = $("#powerFilterDate");
  if (pvt) pvt.innerHTML = model ? powerSelectOptionsHtml(model.pvtOptions, state.powerFilterPvt, "全部 PVT") : '<option value="__all__">全部 PVT</option>';
  if (scenario) scenario.innerHTML = model ? powerSelectOptionsHtml(model.scenarioOptions, state.powerFilterScenario, "全部场景") : '<option value="__all__">全部场景</option>';
  if (domain) domain.innerHTML = model ? powerSelectOptionsHtml(model.domainOptions, state.powerFilterDomain, "全部电源域") : '<option value="__all__">全部电源域</option>';
  if (date) date.innerHTML = model && !compareMode ? powerSelectOptionsHtml(model.dateOptions, state.powerFilterDate, "全部日期") : '<option value="__all__">全部日期</option>';
  for (const select of [pvt, scenario, domain]) if (select) select.disabled = !model;
  if (date) date.disabled = !model || compareMode;
  const domainsToggle = $("#powerShowDomains");
  if (domainsToggle) domainsToggle.checked = Boolean(state.powerShowDomains);
  renderPowerCustomFilters(model);

  if (compareMode) {
    renderPowerCompareControls(model);
    renderCompareStats(model);
    renderComparisonTable(model);
    renderCompareChart(model);
  } else {
    renderPowerStats(model);
    renderPowerTable(model);
    renderPowerFloorplan();
  }
}

function powerReportFilename(model) {
  const name = String(model?.chip?.name || "fp-power-2d").replace(/[\\/:*?"<>|]+/g, "-").trim() || "fp-power-2d";
  const date = state.powerFilterDate && state.powerFilterDate !== "__all__" ? state.powerFilterDate : todayIso();
  return `${name}-power-${date}.xlsx`;
}

async function exportComparisonExcel() {
  const projectIds = state.projects
    .filter((project) => state.powerCompareProjectIds.has(project.id))
    .map((project) => project.id);
  if (!projectIds.length) {
    toast("请至少选择一个比较项目。", "error");
    return;
  }
  const button = $("#powerExportBtn");
  const originalText = button?.textContent || "导出 Excel";
  if (button) {
    button.disabled = true;
    button.textContent = "导出中…";
  }
  try {
    const datasets = new Map();
    const loaded = await Promise.all(projectIds.map((projectId) => loadProjectDataset(projectId)));
    loaded.filter(Boolean).forEach((dataset) => datasets.set(dataset.project.id, dataset));
    const model = buildComparisonModel(datasets);
    if (!model.columns.length || !model.rows.some((row) => row.hasData)) {
      throw new Error("当前筛选下没有可导出的功耗数据");
    }
    const showDomains = Boolean(state.powerShowDomains);
    const columns = [{ label: "同名模块", numeric: false }, { label: "类型", numeric: false }];
    for (const column of model.columns) {
      columns.push({ label: `${column.projectName} · ${column.date} (mW)`, numeric: true, format: "0.00" });
      if (showDomains) {
        for (const domain of model.domains) {
          columns.push({ label: `${column.projectName} · ${column.date} · ${domain} (mW)`, numeric: true, format: "0.00" });
        }
      }
    }
    const rows = model.rows.map((row) => {
      const values = [row.name, row.kind === "composite" ? "组合模块" : "基础模块"];
      row.cells.forEach((cell) => {
        values.push(cell.hasData ? cell.unit : null);
        if (showDomains) {
          model.domains.forEach((domain) => {
            values.push(cell.hasData && cell.domainMap.has(domain) ? cell.domainMap.get(domain) : null);
          });
        }
      });
      return values;
    });
    const totals = ["列合计", `${model.dataRowCount} 个有数据模块`];
    model.totals.forEach((total) => {
      totals.push(total.power);
      if (showDomains) model.domains.forEach((domain) => totals.push(total.domainTotals[domain] || 0));
    });
    const filename = `power-compare-${todayIso()}.xlsx`;
    const response = await fetch("/api/power-report", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "跨项目功耗对比",
        chipName: model.projects.map((project) => project.name).join(" / "),
        filters: [
          `Projects: ${model.projects.map((project) => project.name).join(", ")}`,
          `Dates: ${model.selectedDates.join(", ")}`,
          `PVT: ${model.filterLabels.pvt}`,
          `Scenario: ${model.filterLabels.scenario}`,
          `Domain: ${model.filterLabels.domain}`,
          `日期回退单元格: ${model.fallbackCellCount}`,
        ],
        columns,
        rows,
        totals,
        filename,
      }),
    });
    if (!response.ok) {
      let detail = `导出失败 (${response.status})`;
      try {
        const payload = await response.json();
        detail = payload.detail || detail;
      } catch {
        // Keep the status-based message when the server returns no JSON.
      }
      throw new Error(detail);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("跨项目功耗对比 Excel 已导出。", "success");
  } catch (error) {
    toast(`导出失败：${errorText(error)}`, "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

async function exportPowerExcel() {
  if (state.powerMode === "compare") return exportComparisonExcel();
  const chip = state.activeChip;
  const model = buildPowerReportModel(chip);
  if (!chip || !model?.rows.length) {
    toast("当前没有可导出的功耗数据。", "error");
    return;
  }
  const button = $("#powerExportBtn");
  const originalText = button?.textContent || "导出 Excel";
  if (button) {
    button.disabled = true;
    button.textContent = "导出中…";
  }
  try {
    const showDomains = Boolean(state.powerShowDomains);
    const columns = [
      { label: "模块", numeric: false },
      { label: "类型", numeric: false },
      { label: "数量", numeric: true, format: "0" },
      { label: "X 尺寸 (µm)", numeric: true, format: "0" },
      { label: "Y 尺寸 (µm)", numeric: true, format: "0" },
      { label: "坐标 (µm)", numeric: false },
      { label: "日期", numeric: false },
      ...(showDomains ? model.domains.map((domain) => ({ label: `${domain} 单实例 (mW)`, numeric: true, format: "0.00" })) : []),
      { label: "单实例峰值 (mW)", numeric: true, format: "0.00" },
      { label: "汇总功耗 (mW)", numeric: true, format: "0.00" },
      ...model.visibleCustomKeys.map((key) => ({ label: key.label || key.key, numeric: false })),
    ];
    const rows = model.rows.map((row) => [
      row.name,
      row.kind === "composite" ? "组合模块" : "基础模块",
      row.count,
      numberValue((row.instances || [])[0]?.width),
      numberValue((row.instances || [])[0]?.height),
      powerGroupCoordText(row),
      row.datesLabel,
      ...(showDomains ? model.domains.map((domain) => row.domainMap.has(domain) ? row.domainMap.get(domain) : null) : []),
      row.unit,
      row.aggregate,
      ...model.visibleCustomKeys.map((key) => row.customValues[key.key] || ""),
    ]);
    const totals = [
      "合计",
      `${model.rows.length} 种模块`,
      model.totalCount,
      null,
      null,
      "",
      "",
      ...(showDomains ? model.domains.map((domain) => model.domainTotals[domain] || 0) : []),
      null,
      model.totalAggregate,
      ...model.visibleCustomKeys.map(() => ""),
    ];
    const response = await fetch("/api/power-report", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${chip.name} 功耗报告`,
        chipName: chip.name,
        filters: [
          `PVT: ${model.filterLabels.pvt}`,
          `Scenario: ${model.filterLabels.scenario}`,
          `Domain: ${model.filterLabels.domain}`,
          `Date: ${model.filterLabels.date}`,
        ],
        columns,
        rows,
        totals,
        filename: powerReportFilename(model),
      }),
    });
    if (!response.ok) {
      let detail = `导出失败 (${response.status})`;
      try {
        const payload = await response.json();
        detail = payload.detail || detail;
      } catch {
        // Keep the status-based message when the server returns no JSON.
      }
      throw new Error(detail);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = powerReportFilename(model);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Excel 功耗报告已导出。", "success");
  } catch (error) {
    toast(`导出失败：${errorText(error)}`, "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

/* ------------------------------------------------------------------ *
 * Power Map 导出：与「导出 Excel」的功耗明细是两份独立文件
 *   PNG  : 前端用 SVG 绘制后栅格化，中文与颜色与页面一致
 *   Excel: POST /api/power-map，生成 Power Map 网格 + Modules 明细
 * ------------------------------------------------------------------ */

function powerMapBaseName(model) {
  const chipName = String(model?.chip?.name || "fp-power-2d").replace(/[\\/:*?"<>|]+/g, "-").trim() || "fp-power-2d";
  const date = state.powerFilterDate && state.powerFilterDate !== "__all__" ? state.powerFilterDate : todayIso();
  return `${chipName}-power-map-${date}`;
}

function buildPowerMapModel(chip) {
  const instances = powerFloorplanInstances(chip);
  const totalPower = instances.reduce((sum, item) => sum + item.summary.peak, 0);
  const totalArea = instances.reduce((sum, item) => sum + item.area, 0);
  const metricOf = (item) => (state.powerFloorplanMetric === "density" ? item.density : item.summary.peak);
  const maxMetric = Math.max(0, ...instances.map(metricOf));
  return {
    chip,
    instances,
    totalPower,
    totalArea,
    chipDensity: totalArea > 0 ? totalPower / totalArea : 0,
    maxMetric,
    metric: state.powerFloorplanMetric,
    filterLabels: {
      pvt: state.powerFilterPvt === "__all__" ? "全部 PVT" : state.powerFilterPvt,
      scenario: state.powerFilterScenario === "__all__" ? "全部场景" : state.powerFilterScenario,
      domain: state.powerFilterDomain === "__all__" ? "全部电源域" : state.powerFilterDomain,
      date: state.powerFilterDate && state.powerFilterDate !== "__all__" ? state.powerFilterDate : "全部日期",
    },
  };
}

function niceScaleBarMicro(target) {
  const value = Math.max(1, numberValue(target));
  const exponent = Math.floor(Math.log10(value));
  const base = Math.pow(10, exponent);
  for (const factor of [5, 2, 1]) {
    if (base * factor <= value) return base * factor;
  }
  return base;
}

function powerMapSvg(model, { widthPx = 1920, showLabels = true } = {}) {
  const chip = model.chip;
  const margin = 40;
  const headerH = 104;
  const footerH = 68;
  const mapW = Math.max(320, widthPx - margin * 2);
  const scale = mapW / Math.max(1, numberValue(chip.width, 1));
  const mapH = Math.max(120, numberValue(chip.height, 1) * scale);
  const totalH = headerH + mapH + footerH;
  const originX = margin;
  const originY = headerH;
  const fontFamily = "'Microsoft YaHei','PingFang SC','Noto Sans SC','Segoe UI',sans-serif";
  const metricLabel = model.metric === "density" ? "功耗密度" : "单实例功耗";
  const fmtMetric = (item) => (model.metric === "density" ? `${item.density.toFixed(2)} mW/mm²` : fmtPower(item.summary.peak));
  const parts = [];
  parts.push(`<rect x="0" y="0" width="${widthPx}" height="${totalH}" fill="#ffffff"/>`);
  parts.push(`<rect x="${originX}" y="${originY}" width="${mapW.toFixed(1)}" height="${mapH.toFixed(1)}" fill="#f8fafc" stroke="#aab9cf" stroke-width="1.2"/>`);

  const grid = numberValue(chip.grid, 0);
  if (grid > 0) {
    const step = grid * scale;
    if (step >= 10) {
      const lines = [];
      for (let x = originX + step; x < originX + mapW - 0.5; x += step) {
        lines.push(`<line x1="${x.toFixed(1)}" y1="${originY}" x2="${x.toFixed(1)}" y2="${(originY + mapH).toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`);
      }
      for (let y = originY + step; y < originY + mapH - 0.5; y += step) {
        lines.push(`<line x1="${originX}" y1="${y.toFixed(1)}" x2="${(originX + mapW).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`);
      }
      parts.push(`<g>${lines.join("")}</g>`);
    }
  }

  const labelledModules = new Set();
  for (const item of model.instances) {
    const { instance, summary, density } = item;
    const x = originX + numberValue(instance.x) * scale;
    const y = originY + numberValue(instance.y) * scale;
    const w = Math.max(1, numberValue(instance.width) * scale);
    const h = Math.max(1, numberValue(instance.height) * scale);
    const metricValue = model.metric === "density" ? density : summary.peak;
    const ratio = model.maxMetric > 0 ? metricValue / model.maxMetric : 0;
    const fill = summary.conditionCount ? powerHeatColor(ratio) : "#e2e8f0";
    parts.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" fill-opacity="0.92" stroke="#0f172a" stroke-opacity="0.55" stroke-width="1.4"/>`);
    if (!showLabels || w < 52 || h < 24) continue;
    if (state.powerAnnotateAll === false) {
      const moduleKey = instance.moduleId || instance.name || "";
      if (labelledModules.has(moduleKey)) continue;
      labelledModules.add(moduleKey);
    }
    const rows = [];
    const name = String(instance.name || "");
    if (name) rows.push({ text: name, size: 12, weight: 700 });
    if (w >= 92 && h >= 42) {
      rows.push({ text: `${fmtMicro(instance.width)} × ${fmtMicro(instance.height)} µm`, size: 11, weight: 400 });
      rows.push({ text: `${fmtMicro(instance.x)}, ${fmtMicro(instance.y)} µm`, size: 11, weight: 400 });
    }
    if (w >= 140 && h >= 62) rows.push({ text: fmtMetric(item), size: 10.5, weight: 400 });
    if (!rows.length) continue;
    const lineH = 13.5;
    let textWidth = 0;
    for (const row of rows) textWidth = Math.max(textWidth, row.text.length * row.size * 0.56);
    const boxW = Math.min(w - 6, textWidth + 8);
    const boxH = rows.length * lineH + 5;
    if (boxW < 18 || boxH > h - 6) continue;
    const bx = x + 3;
    const by = y + 3;
    parts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" rx="3" fill="#ffffff" fill-opacity="0.88"/>`);
    rows.forEach((row, index) => {
      const ty = by + 3 + row.size + index * lineH;
      parts.push(`<text x="${(bx + 4).toFixed(1)}" y="${ty.toFixed(1)}" font-family="${fontFamily}" font-size="${row.size}" font-weight="${row.weight}" fill="#0f172a">${escapeHtml(row.text)}</text>`);
    });
  }

  parts.push(`<text x="${margin}" y="42" font-family="${fontFamily}" font-size="26" font-weight="700" fill="#0f172a">${escapeHtml(String(chip.name || "Chip"))} · Power Map</text>`);
  const subtitle = `${model.filterLabels.pvt} · ${model.filterLabels.scenario} · ${model.filterLabels.domain} · 日期 ${model.filterLabels.date} · 标注 ${metricLabel}`;
  parts.push(`<text x="${margin}" y="70" font-family="${fontFamily}" font-size="14" fill="#475569">${escapeHtml(subtitle)}</text>`);
  parts.push(`<text x="${widthPx - margin}" y="42" text-anchor="end" font-family="${fontFamily}" font-size="14" font-weight="600" fill="#475569">${escapeHtml(fmtPower(model.totalPower))} · ${model.chipDensity.toFixed(2)} mW/mm²</text>`);
  parts.push(`<text x="${widthPx - margin}" y="70" text-anchor="end" font-family="${fontFamily}" font-size="12" fill="#64748b">${escapeHtml(`${fmtMicro(chip.width)} × ${fmtMicro(chip.height)} µm`)}</text>`);

  const legendY = totalH - 34;
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => `<stop offset="${t * 100}%" stop-color="${powerHeatColor(t)}"/>`).join("");
  parts.push(`<defs><linearGradient id="pm-heat" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient></defs>`);
  parts.push(`<rect x="${margin}" y="${legendY}" width="180" height="12" rx="3" fill="url(#pm-heat)" stroke="#cbd5e1"/>`);
  parts.push(`<text x="${margin}" y="${legendY + 26}" font-family="${fontFamily}" font-size="11" fill="#64748b">低</text>`);
  parts.push(`<text x="${margin + 180}" y="${legendY + 26}" text-anchor="end" font-family="${fontFamily}" font-size="11" fill="#64748b">高</text>`);
  parts.push(`<text x="${margin + 194}" y="${legendY + 12}" font-family="${fontFamily}" font-size="12" fill="#475569">${escapeHtml(metricLabel)}（相对当前最大值）</text>`);

  const barMicro = niceScaleBarMicro(chip.width / 6);
  const barPx = Math.max(20, barMicro * scale);
  const barX = widthPx - margin - barPx;
  const barY = legendY + 6;
  parts.push(`<line x1="${barX.toFixed(1)}" y1="${barY.toFixed(1)}" x2="${(barX + barPx).toFixed(1)}" y2="${barY.toFixed(1)}" stroke="#334155" stroke-width="3"/>`);
  parts.push(`<text x="${(barX + barPx / 2).toFixed(1)}" y="${(barY - 6).toFixed(1)}" text-anchor="middle" font-family="${fontFamily}" font-size="11" fill="#475569">${escapeHtml(barMicro >= 1000 ? `${(barMicro / 1000).toFixed(barMicro % 1000 ? 1 : 0)} mm` : `${barMicro} µm`)}</text>`);
  parts.push(`<text x="${margin}" y="${totalH - 6}" font-family="${fontFamily}" font-size="10" fill="#94a3b8">FP POWER 2D · 单位 µm / mW / mW·mm⁻² · 生成 ${escapeHtml(new Date().toLocaleString("zh-CN"))}</text>`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${totalH}" viewBox="0 0 ${widthPx} ${totalH}">${parts.join("")}</svg>`;
  return { svg, width: widthPx, height: totalH };
}

async function svgToPngBlob(svgText, widthPx, heightPx, pixelRatio = 2) {
  const source = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.decoding = "sync";
    await new Promise((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("PNG 渲染失败"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(widthPx * pixelRatio);
    canvas.height = Math.round(heightPx * pixelRatio);
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG 编码失败");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportPowerMapPng(model, showLabels) {
  const rendered = powerMapSvg(model, { widthPx: 1920, showLabels });
  const blob = await svgToPngBlob(rendered.svg, rendered.width, rendered.height, 2);
  triggerDownload(blob, `${powerMapBaseName(model)}.png`);
}

async function exportPowerMapExcel(model, gridSize) {
  const payload = {
    chipName: model.chip.name || "",
    chipWidth: numberValue(model.chip.width),
    chipHeight: numberValue(model.chip.height),
    filters: [
      `PVT: ${model.filterLabels.pvt}`,
      `Scenario: ${model.filterLabels.scenario}`,
      `Domain: ${model.filterLabels.domain}`,
      `Date: ${model.filterLabels.date}`,
      `Metric: ${model.metric === "density" ? "density" : "peak"}`,
    ],
    metric: model.metric,
    gridCols: gridSize,
    gridRows: gridSize,
    instances: model.instances.map(({ instance, module, summary, density, effectiveDates }) => ({
      name: instance.name || "",
      moduleName: module.name || "",
      kind: module.kind === "composite" ? "composite" : "leaf",
      x: numberValue(instance.x),
      y: numberValue(instance.y),
      width: numberValue(instance.width),
      height: numberValue(instance.height),
      power: summary.peak,
      density,
      color: safeColor(instance.color || module.color),
      domains: moduleDomains(module).map((domain) => domain.name).join(" / "),
      dates: (effectiveDates || []).join(" / "),
    })),
    filename: `${powerMapBaseName(model)}.xlsx`,
  };
  const response = await fetch("/api/power-map", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let detail = `导出失败 (${response.status})`;
    try {
      const body = await response.json();
      detail = body.detail || detail;
    } catch {
      // Keep the status-based message when the server returns no JSON.
    }
    throw new Error(detail);
  }
  const blob = await response.blob();
  triggerDownload(blob, `${powerMapBaseName(model)}.xlsx`);
}

function powerMapDialog() {
  const chip = state.activeChip;
  if (!chip) {
    toast("请先选择 Chip。", "error");
    return;
  }
  const model = buildPowerMapModel(chip);
  const body = `
    <div class="form-grid" style="grid-template-columns:1fr">
      <label class="toggle-line"><input id="powerMapPng" type="checkbox" checked /> PNG 热力图（1920 px，含实例标注）</label>
      <label class="toggle-line"><input id="powerMapXlsx" type="checkbox" checked /> Excel 数据（Power Map 网格 + Modules 明细）</label>
      <label class="field"><span>Excel 网格精度</span>
        <select id="powerMapGrid">
          <option value="50">50 × 50</option>
          <option value="100" selected>100 × 100</option>
          <option value="200">200 × 200</option>
        </select>
      </label>
      <label class="toggle-line"><input id="powerMapLabels" type="checkbox" checked /> PNG 显示名称 / 尺寸 / 坐标 / 功耗</label>
    </div>
    <p class="dialog-help" style="margin-top:8px">导出内容取自当前筛选：${escapeHtml(model.filterLabels.pvt)} · ${escapeHtml(model.filterLabels.scenario)} · ${escapeHtml(model.filterLabels.domain)} · 日期 ${escapeHtml(model.filterLabels.date)}。Power Map 与「导出 Excel」的功耗明细是两份独立文件。</p>`;
  openDialog({
    eyebrow: "EXPORT POWER MAP",
    title: `${chip.name} · Power Map`,
    body,
    actions: [
      { label: "取消", kind: "ghost", onClick: (close) => close() },
      {
        label: "导出",
        kind: "primary",
        onClick: async (close, button) => {
          const png = $("#powerMapPng")?.checked;
          const xlsx = $("#powerMapXlsx")?.checked;
          const labels = $("#powerMapLabels")?.checked;
          const gridSize = numberValue($("#powerMapGrid")?.value, 100);
          if (!png && !xlsx) {
            toast("请至少选择一种导出内容。", "error");
            return;
          }
          const originalText = button.textContent;
          button.disabled = true;
          button.textContent = "导出中…";
          try {
            if (png) await exportPowerMapPng(model, labels);
            if (xlsx) await exportPowerMapExcel(model, gridSize);
            close();
            toast("Power Map 已导出。", "success");
          } catch (error) {
            toast(`Power Map 导出失败：${errorText(error)}`, "error");
          } finally {
            button.disabled = false;
            button.textContent = originalText;
          }
        },
      },
    ],
  });
}

function statusChipHtml(chip) {
  if (!chip) return "";
  const parts = [];
  if (chip.shared) parts.push(`<span class="badge shared">共享${chip.owner ? ` · ${escapeHtml(chip.owner)}` : ""}</span>`);
  if (!chip.editable) parts.push('<span class="badge muted">只读</span>');
  return parts.join("");
}

function showLogin() {
  $("#appView").hidden = true;
  $("#loginView").hidden = false;
}

function showApp() {
  $("#loginView").hidden = true;
  $("#appView").hidden = false;
  requestAnimationFrame(restoreWorkspaceSplit);
}

function applyWorkspaceSplit(width, { persist = false } = {}) {
  const grid = $(".workspace-grid");
  const moduleZone = $(".module-zone");
  if (!grid || !moduleZone) return;
  const total = grid.clientWidth;
  const maxWidth = total - WORKSPACE_RIGHT_MIN - WORKSPACE_SPLITTER_WIDTH;
  const minWidth = Math.min(WORKSPACE_LEFT_MIN, Math.max(240, maxWidth));
  const next = maxWidth <= minWidth ? Math.max(240, maxWidth) : clamp(width, minWidth, maxWidth);
  grid.style.setProperty("--module-pane-width", `${Math.round(next)}px`);
  if (persist) localStorage.setItem(WORKSPACE_SPLIT_STORAGE_KEY, String(Math.round(next)));
}

function restoreWorkspaceSplit() {
  const grid = $(".workspace-grid");
  if (!grid || grid.clientWidth <= 0) return;
  const stored = Number(localStorage.getItem(WORKSPACE_SPLIT_STORAGE_KEY));
  applyWorkspaceSplit(Number.isFinite(stored) && stored > 0 ? stored : grid.clientWidth * 0.52);
}

function handleWorkspaceSplitterDown(event) {
  if (event.button !== 0 || window.matchMedia("(max-width: 1120px)").matches) return;
  const moduleZone = $(".module-zone");
  if (!moduleZone) return;
  workspaceResize = {
    startX: event.clientX,
    startWidth: moduleZone.getBoundingClientRect().width,
  };
  document.body.classList.add("workspace-resizing");
  event.currentTarget.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function handleWorkspaceResizeMove(event) {
  if (!workspaceResize) return;
  applyWorkspaceSplit(workspaceResize.startWidth + event.clientX - workspaceResize.startX);
}

function handleWorkspaceResizeEnd() {
  if (!workspaceResize) return;
  workspaceResize = null;
  document.body.classList.remove("workspace-resizing");
  const moduleZone = $(".module-zone");
  if (moduleZone) applyWorkspaceSplit(moduleZone.getBoundingClientRect().width, { persist: true });
}

function handleWorkspaceSplitterKey(event) {
  if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  const moduleZone = $(".module-zone");
  if (!moduleZone) return;
  event.preventDefault();
  const delta = event.key === "ArrowLeft" ? -24 : 24;
  applyWorkspaceSplit(moduleZone.getBoundingClientRect().width + delta, { persist: true });
}

function resetWorkspaceSplit() {
  const grid = $(".workspace-grid");
  if (!grid) return;
  applyWorkspaceSplit(grid.clientWidth * 0.52, { persist: true });
}

function resetWorkspaceState() {
  clearTimeout(chipSaveTimer);
  clearTimeout(moduleSaveTimer);
  chipSaveTimer = null;
  moduleSaveTimer = null;
  dragState = null;
  workspaceResize = null;
  state.modules = [];
  state.chips = [];
  state.projects = [];
  state.activeProjectId = null;
  state.activeProject = null;
  state.projectDatasets.clear();
  state.keys = [];
  state.baseConfig = { domains: [], pvts: [], scenarios: [] };
  state.adminUsers = [];
  state.activeChipId = null;
  state.activeChip = null;
  state.moduleScope = "mine";
  state.moduleSearch = "";
  state.selectedModuleId = null;
  state.editingModule = null;
  state.moduleDirty = false;
  state.moduleRevision = 0;
  state.moduleSaving = false;
  state.moduleSaveQueued = false;
  state.selectedInstanceIds = new Set();
  state.chipScale = null;
  state.chipDirty = false;
  state.chipRevision = 0;
  state.chipSaving = false;
  state.chipSaveQueued = false;
  state.powerMode = "single";
  state.powerCompareProjectIds = new Set();
  state.powerCompareDates = new Set();
  resetPowerWorkFilters();
  const search = $("#moduleSearch");
  if (search) search.value = "";
}

async function init() {
  bindStaticEvents();
  try {
    const status = await api("/api/auth/me", { silent: true });
    state.authMode = status.authMode || "local";
    state.externalHomeUrl = status.loginUrl || "";
    if (status.authenticated && status.user) {
      await enterApp(status.user);
    } else {
      prepareLogin(status.authMode);
    }
  } catch (error) {
    prepareLogin("local");
    $("#loginError").textContent = errorText(error);
  }
}

function prepareLogin(authMode) {
  showLogin();
  const external = isExternalAuth(authMode);
  $("#loginButton").disabled = external;
  $("#loginButton").textContent = external ? "请从 FP-3D 登录" : "进入 FP POWER 2D";
  $("#loginUsername").disabled = external;
  $("#loginPassword").disabled = external;
  const hint = $(".login-hint");
  if (hint) hint.hidden = external;
  $("#loginError").textContent = authMode === "fp3d"
    ? "FP-POWER 已接入 Silicon Desk 统一账号，请从主页的 Floorplan 入口进入。"
    : authMode === "proxy"
      ? "当前由 FP-3D 统一认证接管登录，请从 FP-3D 入口访问。"
      : "";
  setTimeout(() => (!external && $("#loginUsername"))?.focus(), 30);
}

async function enterApp(user) {
  resetWorkspaceState();
  state.user = user;
  state.authMode = user.authMode || state.authMode || "local";
  showApp();
  $("#userNameLabel").textContent = user.username;
  $("#userRoleLabel").textContent = user.role === "admin" ? "管理员" : "成员";
  $("#userAvatar").textContent = (user.username || "U").slice(0, 1).toUpperCase();
  await refreshAll();
  chooseInitialChip();
  await goToPage("workbench", { force: true });
}

async function refreshAll() {
  state.projects = await api("/api/projects");
  const rememberedKey = `power2d.activeProject.${state.user?.username || "anon"}`;
  const remembered = localStorage.getItem(rememberedKey);
  const project = state.projects.find((entry) => entry.id === remembered)
    || state.projects[0]
    || null;
  state.activeProjectId = project?.id || null;
  state.activeProject = project ? clone(project) : null;
  if (project) localStorage.setItem(rememberedKey, project.id);
  if (state.powerCompareProjectIds.size === 0 && project) {
    state.powerCompareProjectIds.add(project.id);
  }
  const projectQuery = state.activeProjectId ? `&projectId=${encodeURIComponent(state.activeProjectId)}` : "";
  const [modules, chips, keys, baseConfig] = await Promise.all([
    api(`/api/modules?scope=all${projectQuery}`),
    api(`/api/chips?scope=all${projectQuery}`),
    api("/api/config/keys"),
    api("/api/config/base"),
  ]);
  state.modules = modules || [];
  state.chips = chips || [];
  state.keys = keys || [];
  state.baseConfig = baseConfig || { domains: [], pvts: [], scenarios: [] };
  state.projectDatasets.clear();
}

async function refreshModules() {
  const query = state.activeProjectId ? `&projectId=${encodeURIComponent(state.activeProjectId)}` : "";
  state.modules = await api(`/api/modules?scope=all${query}`);
  if (state.activeProjectId) state.projectDatasets.delete(state.activeProjectId);
}

async function refreshChips() {
  const query = state.activeProjectId ? `&projectId=${encodeURIComponent(state.activeProjectId)}` : "";
  state.chips = await api(`/api/chips?scope=all${query}`);
  if (state.activeProjectId) state.projectDatasets.delete(state.activeProjectId);
}

async function refreshBaseConfig() {
  state.baseConfig = await api("/api/config/base");
}

function projectQueryString() {
  return state.activeProjectId ? `?projectId=${encodeURIComponent(state.activeProjectId)}` : "";
}

function projectScopedQuery(prefix = "?") {
  return state.activeProjectId
    ? `${prefix}projectId=${encodeURIComponent(state.activeProjectId)}`
    : "";
}

function renderProjectSwitcher() {
  const select = $("#projectSelect");
  if (!select) return;
  if (!state.projects.length) {
    select.innerHTML = '<option value="">无项目</option>';
    return;
  }
  select.innerHTML = state.projects.map((project) => `
    <option value="${escapeHtml(project.id)}" ${project.id === state.activeProjectId ? "selected" : ""}>
      ${escapeHtml(project.name)} · ${project.moduleCount || 0}M / ${project.chipCount || 0}C
    </option>`).join("");
}

async function loadActiveProjectData() {
  const query = projectScopedQuery("&");
  const [modules, chips] = await Promise.all([
    api(`/api/modules?scope=all${query}`),
    api(`/api/chips?scope=all${query}`),
  ]);
  state.modules = modules || [];
  state.chips = chips || [];
  if (state.activeProjectId) state.projectDatasets.delete(state.activeProjectId);
}

async function switchActiveProject(projectId) {
  if (!projectId || projectId === state.activeProjectId) return;
  const project = state.projects.find((entry) => entry.id === projectId);
  if (!project) return;
  if (state.moduleDirty) {
    await flushModuleSave();
    if (state.moduleDirty) return;
  }
  if (state.chipDirty) await saveChipNow();
  state.activeProjectId = project.id;
  state.activeProject = clone(project);
  localStorage.setItem(`power2d.activeProject.${state.user?.username || "anon"}`, project.id);
  state.moduleSearch = "";
  state.selectedModuleId = null;
  state.editingModule = null;
  state.powerCompareProjectIds = new Set([project.id]);
  state.powerCompareDates = new Set();
  await loadActiveProjectData();
  chooseInitialChip();
  renderProjectSwitcher();
  if (state.page === "workbench") renderWorkbench();
  if (state.page === "power") renderPowerPage();
  if (state.page === "settings") renderSettingsPage();
  toast(`已切换到项目“${project.name}”。`, "success");
}

async function refreshProjectsOnly() {
  state.projects = await api("/api/projects");
  state.activeProject = state.projects.find((entry) => entry.id === state.activeProjectId) || null;
  renderProjectSwitcher();
}

function createProjectDialog() {
  openFormDialog({
    eyebrow: "NEW PROJECT",
    title: "新建项目",
    fields: [
      { id: "projectName", label: "项目名称", value: "新项目", span: 2, maxlength: 160 },
      { id: "projectDescription", label: "描述", value: "", span: 2, maxlength: 4000 },
    ],
    submitLabel: "创建项目",
    onSubmit: async (values) => {
      const name = values.projectName.trim();
      if (!name) throw new Error("请填写项目名称");
      const project = await api("/api/projects", {
        method: "POST",
        body: JSON.stringify({ name, description: values.projectDescription.trim() }),
      });
      await refreshProjectsOnly();
      await switchActiveProject(project.id);
      toast("项目已创建。", "success");
    },
  });
}

function copyProjectDialog() {
  if (!state.activeProjectId) return toast("当前没有可复制的项目。", "error");
  openFormDialog({
    eyebrow: "COPY PROJECT",
    title: "复制整个项目",
    fields: [
      {
        id: "copyProjectName",
        label: "新项目名称",
        value: `${state.activeProject?.name || "项目"} (copy)`,
        span: 2,
        maxlength: 160,
      },
      { id: "copyProjectDescription", label: "描述", value: "", span: 2, maxlength: 4000 },
    ],
    submitLabel: "深拷贝项目",
    onSubmit: async (values) => {
      const name = values.copyProjectName.trim();
      if (!name) throw new Error("请填写新项目名称");
      const project = await api(`/api/projects/${state.activeProjectId}/copy`, {
        method: "POST",
        body: JSON.stringify({ name, description: values.copyProjectDescription.trim() }),
      });
      await refreshProjectsOnly();
      await switchActiveProject(project.id);
      toast("项目及其模块、Chip 已完整复制，数据彼此独立。", "success");
    },
  });
}

function editProjectDialog() {
  const project = state.activeProject;
  if (!project) return;
  openFormDialog({
    eyebrow: "PROJECT SETTINGS",
    title: "项目属性",
    fields: [
      { id: "editProjectName", label: "项目名称", value: project.name, span: 2, maxlength: 160 },
      { id: "editProjectDescription", label: "描述", value: project.description || "", span: 2, maxlength: 4000 },
    ],
    submitLabel: "保存项目",
    onSubmit: async (values) => {
      const name = values.editProjectName.trim();
      if (!name) throw new Error("请填写项目名称");
      const updated = await api(`/api/projects/${project.id}`, {
        method: "PUT",
        body: JSON.stringify({ name, description: values.editProjectDescription.trim() }),
      });
      await refreshProjectsOnly();
      state.activeProject = clone(updated);
      renderProjectSwitcher();
      toast("项目属性已更新。", "success");
    },
  });
}

function chooseInitialChip() {
  const rememberedKey = `power2d.activeChip.${state.user?.username || "anon"}.${state.activeProjectId || "none"}`;
  const remembered = localStorage.getItem(rememberedKey);
  const candidate = state.chips.find((chip) => chip.id === remembered)
    || state.chips.find((chip) => chip.editable)
    || state.chips[0]
    || null;
  setActiveChipData(candidate);
}

function setActiveChipData(chip) {
  state.activeChipId = chip?.id || null;
  state.activeChip = chip ? clone(chip) : null;
  state.selectedInstanceIds = new Set();
  state.chipScale = null;
  state.chipDirty = false;
  resetPowerFilters();
  resetPowerWorkFilters();
  if (chip) {
    localStorage.setItem(
      `power2d.activeChip.${state.user?.username || "anon"}.${state.activeProjectId || "none"}`,
      chip.id,
    );
  }
  renderChipSwitcher();
}

async function goToPage(page, { force = false } = {}) {
  if (!["workbench", "settings", "power", "power-work"].includes(page)) page = "workbench";
  if (!force) {
    if (state.page === "workbench" && page !== "workbench" && state.moduleDirty) {
      await flushModuleSave();
      if (state.moduleDirty) return;
    }
  }
  if (state.chipDirty) await saveChipNow();
  state.page = page;
  $$(".page").forEach((node) => { node.hidden = node.id !== `page-${page}`; });
  $$(".nav-item").forEach((node) => node.classList.toggle("active", node.dataset.page === page));
  const backHome = $("#backHomeBtn");
  if (backHome) backHome.hidden = page !== "workbench";
  if (page === "workbench") renderWorkbench();
  if (page === "settings") renderSettingsPage();
  if (page === "power") renderPowerPage();
  if (page === "power-work") renderPowerWorkPage();
}

function returnToHome() {
  window.location.assign(state.externalHomeUrl || "/");
}

function bindStaticEvents() {
  $("#loginForm").addEventListener("submit", handleLogin);
  $("#fillAdminBtn").addEventListener("click", () => {
    $("#loginUsername").value = "A00000000";
    $("#loginPassword").value = "000000";
    $("#loginPassword").focus();
  });
  $("#logoutBtn").addEventListener("click", handleLogout);
  $("#brandHomeBtn").addEventListener("click", () => goToPage("workbench"));
  $("#backHomeBtn").addEventListener("click", returnToHome);
  $$(".nav-item").forEach((node) => node.addEventListener("click", () => goToPage(node.dataset.page)));
  $$("[data-goto]").forEach((node) => node.addEventListener("click", () => goToPage(node.dataset.goto)));
  $("#projectSelect").addEventListener("change", (event) => switchActiveProject(event.target.value));
  $("#newProjectBtn").addEventListener("click", createProjectDialog);
  $("#copyProjectBtn").addEventListener("click", copyProjectDialog);
  $("#projectSettingsBtn").addEventListener("click", editProjectDialog);
  $("#activeChipSelect").addEventListener("change", (event) => switchActiveChip(event.target.value));
  $("#newChipBtn").addEventListener("click", createChipDialog);
  $("#moduleScopeTabs").addEventListener("click", (event) => handleScopeClick(event, "moduleScope", renderModuleList));
  $("#moduleSearch").addEventListener("input", (event) => {
    state.moduleSearch = event.target.value.trim().toLowerCase();
    renderModuleList();
  });
  $("#newModuleBtn").addEventListener("click", () => newModuleDraft());
  $("#importModuleBtn").addEventListener("click", () => $("#moduleImportFile").click());
  $("#exportModulesBtn").addEventListener("click", exportMyModules);
  $("#moduleImportFile").addEventListener("change", importModuleFile);
  $("#chipImportFile").addEventListener("change", importChipFile);
  $("#loadSampleFromChipBtn").addEventListener("click", loadSample);
  $("#chipAddModuleBtn").addEventListener("click", openChipModulePicker);
  $("#chipShareBtn").addEventListener("click", toggleActiveChipShare);
  $("#chipExportBtn").addEventListener("click", exportActiveChip);
  $("#chipImportBtn").addEventListener("click", () => $("#chipImportFile").click());
  $("#chipDuplicateBtn").addEventListener("click", duplicateActiveChip);
  $("#chipDeleteBtn").addEventListener("click", deleteActiveChip);
  $("#chipSettingsBtn").addEventListener("click", editChipSettings);
  $("#saveChipAsModuleBtn").addEventListener("click", saveChipAsModuleDialog);
  $("#saveSelectionBtn").addEventListener("click", saveSelectionAsModuleDialog);
  $("#selectAllBtn").addEventListener("click", selectAllInstances);
  $("#zoomInBtn").addEventListener("click", () => zoomChip(1.22));
  $("#zoomOutBtn").addEventListener("click", () => zoomChip(1 / 1.22));
  $("#zoomFitBtn").addEventListener("click", fitChip);
  $("#snapToggle").addEventListener("change", (event) => { state.snapToGrid = event.target.checked; });
  $("#showInstanceLabels").addEventListener("change", (event) => {
    state.showInstanceLabels = event.target.checked;
    saveInstanceDisplayPreferences();
    if (state.page === "workbench") renderChipStage();
  });
  $("#showInstanceDimensions").addEventListener("change", (event) => {
    state.showInstanceDimensions = event.target.checked;
    if (event.target.checked) state.floorplanFields.add("dimensions");
    else state.floorplanFields.delete("dimensions");
    saveDisplayFieldPreferences(FLOORPLAN_FIELDS_STORAGE_KEY, state.floorplanFields);
    syncFloorplanFieldControls();
    saveInstanceDisplayPreferences();
    if (state.page === "workbench") renderChipStage();
  });
  $("#instanceLabelSize").addEventListener("input", (event) => {
    state.instanceLabelSize = clamp(numberValue(event.target.value, 13), 9, 28);
    saveInstanceDisplayPreferences();
    if (state.page === "workbench") renderChipStage();
  });
  $("#instanceLabelColor").addEventListener("input", (event) => {
    state.instanceLabelColor = safeColor(event.target.value, "#0F172A");
    saveInstanceDisplayPreferences();
    if (state.page === "workbench") renderChipStage();
  });
  $("#powerFilterPvt").addEventListener("change", (event) => {
    state.powerFilterPvt = event.target.value;
    renderPowerPage();
  });
  $("#powerFilterScenario").addEventListener("change", (event) => {
    state.powerFilterScenario = event.target.value;
    renderPowerPage();
  });
  $("#powerFilterDomain").addEventListener("change", (event) => {
    state.powerFilterDomain = event.target.value;
    renderPowerPage();
  });
  $("#powerFilterDate").addEventListener("change", (event) => {
    state.powerFilterDate = event.target.value;
    renderPowerPage();
  });
  $("#powerShowDomains").addEventListener("change", (event) => {
    state.powerShowDomains = event.target.checked;
    renderPowerPage();
  });
  $("#powerModeTabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-power-mode]");
    if (!button) return;
    state.powerMode = button.dataset.powerMode;
    renderPowerPage();
  });
  $("#powerCompareProjects").addEventListener("click", (event) => {
    const button = event.target.closest("[data-compare-project]");
    if (!button) return;
    const projectId = button.dataset.compareProject;
    if (state.powerCompareProjectIds.has(projectId)) state.powerCompareProjectIds.delete(projectId);
    else state.powerCompareProjectIds.add(projectId);
    state.powerCompareDates = new Set();
    renderPowerPage();
  });
  $("#powerCompareDates").addEventListener("click", (event) => {
    const button = event.target.closest("[data-compare-date]");
    if (!button) return;
    const date = button.dataset.compareDate;
    if (state.powerCompareDates.has(date)) state.powerCompareDates.delete(date);
    else state.powerCompareDates.add(date);
    renderPowerPage();
  });
  $("#powerChartTypeTabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-chart-type]");
    if (!button) return;
    state.powerChartType = button.dataset.chartType;
    renderPowerPage();
  });
  $("#powerFloorplanMetric").addEventListener("change", (event) => {
    state.powerFloorplanMetric = event.target.value;
    renderPowerPage();
  });
  $("#powerFloorplanHeat").addEventListener("change", (event) => {
    state.powerFloorplanHeat = event.target.checked;
    renderPowerPage();
  });
  $("#powerAnnotateAll").addEventListener("change", (event) => {
    state.powerAnnotateAll = event.target.checked;
    saveStoredFlag(POWER_ANNOTATE_ALL_KEY, state.powerAnnotateAll);
    renderPowerPage();
  });
  $("#powerMapBtn").addEventListener("click", powerMapDialog);
  $("#powerCustomFilters").addEventListener("change", (event) => {
    const input = event.target.closest("[data-power-key]");
    if (!input) return;
    if (input.checked) state.powerCustomKeys.add(input.dataset.powerKey);
    else state.powerCustomKeys.delete(input.dataset.powerKey);
    renderPowerPage();
  });
  $("#powerExportBtn").addEventListener("click", exportPowerExcel);
  $("#powerWorkFilterPvt").addEventListener("change", (event) => {
    state.powerWorkFilterPvt = event.target.value;
    renderPowerWorkPage();
  });
  $("#powerWorkFilterDomain").addEventListener("change", (event) => {
    state.powerWorkFilterDomain = event.target.value;
    renderPowerWorkPage();
  });
  $("#powerWorkFilterDate").addEventListener("change", (event) => {
    state.powerWorkFilterDate = event.target.value;
    renderPowerWorkPage();
  });
  $("#powerWorkGoFloorplanBtn").addEventListener("click", () => goToPage("workbench"));
  $("#powerWorkClearScenariosBtn").addEventListener("click", () => {
    const chip = state.activeChip;
    if (!chip?.editable) return;
    const assigned = (chip.instances || []).filter((instance) => String(instance.scenario || "").trim());
    if (!assigned.length) return;
    if (!confirm(`将 ${assigned.length} 个实例的 Scenario 重置为“自动（峰值）”？`)) return;
    for (const instance of chip.instances || []) instance.scenario = "";
    chip.activeScenarioProfileId = "";
    state.powerWorkActiveProfileId = "";
    markChipDirty();
    renderPowerWorkPage();
    toast("已将全部实例恢复为自动峰值。", "success");
  });
  $("#powerWorkNewProfileBtn").addEventListener("click", savePowerWorkProfileAsNewDialog);
  $("#powerWorkProfileList").addEventListener("click", (event) => {
    const card = event.target.closest("[data-profile-select]");
    if (!card) return;
    activatePowerWorkProfile(card.dataset.profileSelect);
  });
  $("#powerWorkProfileActions").addEventListener("click", (event) => {
    const button = event.target.closest("[data-profile-action]");
    if (!button || button.disabled) return;
    const profile = activePowerWorkProfile(state.activeChip);
    if (!profile) return;
    if (button.dataset.profileAction === "overwrite") overwritePowerWorkProfile(profile.id);
    else if (button.dataset.profileAction === "rename") renamePowerWorkProfileDialog(profile.id);
    else if (button.dataset.profileAction === "delete") deletePowerWorkProfile(profile.id);
  });
  $("#powerWorkTable").addEventListener("change", (event) => {
    const select = event.target.closest("[data-power-work-scenario]");
    if (!select) return;
    const chip = state.activeChip;
    const instance = (chip?.instances || []).find((entry) => entry.id === select.dataset.powerWorkScenario);
    if (!instance || !chip?.editable) {
      select.value = instance?.scenario || "";
      return;
    }
    instance.scenario = select.value;
    markChipDirty();
    renderPowerWorkPage();
  });
  $("#powerWorkExpandAllBtn").addEventListener("click", () => {
    state.powerWorkCollapsed.clear();
    $$("#powerWorkTree details[data-tree-key]").forEach((details) => { details.open = true; });
  });
  $("#powerWorkCollapseAllBtn").addEventListener("click", () => {
    $$("#powerWorkTree details[data-tree-key]").forEach((details) => {
      details.open = false;
      if (details.dataset.treeKey) state.powerWorkCollapsed.add(details.dataset.treeKey);
    });
  });
  $("#newPropertyKeyBtn").addEventListener("click", () => propertyKeyDialog());
  $$("[data-config-add]").forEach((button) => {
    button.addEventListener("click", () => configOptionDialog(button.dataset.configAdd));
  });
  $("#createUserBtn").addEventListener("click", createUserDialog);
  $("#workspaceSplitter").addEventListener("pointerdown", handleWorkspaceSplitterDown);
  $("#workspaceSplitter").addEventListener("keydown", handleWorkspaceSplitterKey);
  $("#workspaceSplitter").addEventListener("dblclick", resetWorkspaceSplit);
  $("#chipStage").addEventListener("pointerdown", handleStagePointerDown);
  window.addEventListener("pointermove", handleStagePointerMove);
  window.addEventListener("pointerup", handleStagePointerUp);
  window.addEventListener("pointermove", handleWorkspaceResizeMove);
  window.addEventListener("pointerup", handleWorkspaceResizeEnd);
  window.addEventListener("keydown", handleGlobalKeydown);
  window.addEventListener("beforeunload", (event) => {
    if (state.chipDirty || state.moduleDirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  window.addEventListener("resize", debounce(() => {
    restoreWorkspaceSplit();
    if (state.page === "workbench") renderChipStage();
  }, 160));
  syncInstanceDisplayControls();
  syncFloorplanFieldControls();
  renderDisplayFieldControls(
    $("#powerDisplayFields"),
    state.powerFields,
    POWER_FIELDS_STORAGE_KEY,
    () => {
      if (state.page === "power" && state.powerMode === "single") renderPowerFloorplan();
    },
  );
}

async function handleLogin(event) {
  event.preventDefault();
  const button = $("#loginButton");
  const errorNode = $("#loginError");
  errorNode.textContent = "";
  button.disabled = true;
  button.textContent = "正在登录…";
  try {
    const status = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("#loginUsername").value.trim(),
        password: $("#loginPassword").value,
      }),
    });
    await enterApp(status.user);
  } catch (error) {
    errorNode.textContent = errorText(error);
  } finally {
    button.disabled = isExternalAuth();
    button.textContent = "进入 FP POWER 2D";
  }
}

async function handleLogout() {
  let redirectUrl = "";
  try {
    await flushModuleSave();
    if (state.chipDirty) await saveChipNow();
    const result = await api("/api/auth/logout", { method: "POST" });
    redirectUrl = result?.redirectUrl || "";
  } catch (error) {
    toast(errorText(error), "error");
  }
  state.user = null;
  resetWorkspaceState();
  if (isExternalAuth()) {
    window.location.assign(redirectUrl || state.externalHomeUrl || "/");
    return;
  }
  showLogin();
}

function handleScopeClick(event, stateKey, renderFn) {
  const button = event.target.closest("[data-scope]");
  if (!button) return;
  state[stateKey] = button.dataset.scope;
  const container = button.parentElement;
  $$(".segment", container).forEach((node) => node.classList.toggle("active", node === button));
  renderFn();
}

function visibleModules(scope, search = "") {
  return state.modules.filter((module) => {
    if (scope === "mine" && !module.editable) return false;
    if (scope === "shared" && !module.shared) return false;
    if (search) {
      const haystack = [
        module.name,
        module.description,
        ...moduleDomains(module).map((domain) => domain.name),
        ...moduleConditions(module).map((condition) => `${condition.scenario} ${condition.pvt}`),
      ].join(" ").toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

function visibleChips() {
  return state.chips.filter((chip) => chip.editable || chip.shared);
}

function renderChipSwitcher() {
  const select = $("#activeChipSelect");
  const chips = visibleChips();
  if (!chips.length) {
    select.innerHTML = '<option value="">无 Chip</option>';
    return;
  }
  select.innerHTML = chips.map((chip) => {
    const suffix = chip.shared ? " · 共享" : "";
    return `<option value="${escapeHtml(chip.id)}" ${chip.id === state.activeChipId ? "selected" : ""}>${escapeHtml(chip.name)}${suffix}</option>`;
  }).join("");
}

async function switchActiveChip(id) {
  if (!id) return;
  if (state.chipDirty) await saveChipNow();
  const chip = state.chips.find((entry) => entry.id === id) || null;
  setActiveChipData(chip);
  if (state.page === "workbench") {
    renderModuleList();
    renderChipPage();
  }
  if (state.page === "power") renderPowerPage();
}

function renderWorkbench() {
  restoreWorkspaceSplit();
  renderProjectSwitcher();
  renderChipSwitcher();
  syncFloorplanFieldControls();
  renderModulePage();
  renderChipPage();
}

function renderWorkbenchModules() {
  const container = $("#workbenchModuleList");
  const modules = visibleModules(state.workbenchScope, state.workbenchSearch);
  if (!modules.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h4>${state.workbenchScope === "shared" ? "还没有共享模块" : "模块库还是空的"}</h4>
        <p>${state.workbenchScope === "shared" ? "作者共享后会出现在这里。" : "新建模块，或从 JSON 导入现成的模块库。"}</p>
        <button class="btn btn-small btn-primary" data-empty-new-module type="button">新建模块</button>
      </div>`;
    $("[data-empty-new-module]", container)?.addEventListener("click", () => newModuleDraft());
    return;
  }
  container.innerHTML = modules.map((module) => {
    const summary = moduleSummary(module);
    const domainNames = moduleDomains(module).map((domain) => domain.name);
    const scenarios = summary.scenarios.slice(0, 3).map((scenario) => scenario.name);
    return `
      <article class="module-card" data-workbench-module="${escapeHtml(module.id)}">
        <span class="module-color" style="--module-color:${safeColor(module.color)}"></span>
        <div class="module-card-main">
          <div class="module-card-title">
            <strong title="${escapeHtml(module.name)}">${escapeHtml(module.name)}</strong>
            <span class="badge ${module.kind === "composite" ? "amber" : "muted"}">${moduleKindLabel(module)}</span>
          </div>
          <div class="module-card-meta">
            <span>${fmtLength(module.width)} × ${fmtLength(module.height)}</span>
            <span>·</span>
            <span>${summary.allDomains.length} 电源域</span>
            <span>·</span>
            <span>${summary.conditionCount} 条功耗</span>
          </div>
          ${module.description ? `<div class="module-card-desc">${escapeHtml(module.description)}</div>` : ""}
          <div class="module-card-foot">
            <div class="module-card-tags">
              ${(domainNames.length ? domainNames.slice(0, 3) : scenarios).map((name) => `<span class="domain-tag">${escapeHtml(name)}</span>`).join("")}
              ${module.shared ? '<span class="badge shared">共享</span>' : ""}
            </div>
            <strong class="condition-power">${summary.peak ? `峰值 ${fmtPower(summary.peak)}` : "暂无功耗"}</strong>
          </div>
        </div>
      </article>`;
  }).join("");
  $$("[data-workbench-module]", container).forEach((card) => {
    card.addEventListener("click", async () => {
      const module = state.modules.find((entry) => entry.id === card.dataset.workbenchModule);
      if (!module) return;
      await flushModuleSave();
      if (state.moduleDirty) return;
      state.moduleScope = module.editable ? "mine" : "shared";
      state.selectedModuleId = module.id;
      state.editingModule = clone(module);
      await goToPage("workbench", { force: true });
      renderModulePage();
      setTimeout(() => $("#moduleList .module-list-row.active")?.scrollIntoView({ block: "nearest" }), 20);
    });
  });
}

function renderWorkbenchOverview() {
  const chip = state.activeChip;
  const title = $("#workbenchChipTitle");
  const subtitle = $("#workbenchChipSubtitle");
  const body = $("#workbenchOverview");
  const shareButton = $("#workbenchShareChipBtn");
  const exportButton = $("#workbenchExportChipBtn");
  if (!chip) {
    title.textContent = "还没有 Chip";
    subtitle.textContent = "创建 Chip 后，这里会显示面积、峰值功耗与实例构成。";
    shareButton.disabled = true;
    exportButton.disabled = true;
    body.innerHTML = `
      <div class="empty-state" style="padding:70px 20px">
        <h4>从空白 Chip 开始，或载入一组示例</h4>
        <p>示例包含 CPU / GPU / SRAM / NoC，并会生成一个可直接编辑的 2D floorplan。</p>
        <div class="button-row" style="justify-content:center;margin-top:16px">
          <button class="btn btn-primary" data-empty-create-chip type="button">新建 Chip</button>
          <button class="btn" data-empty-load-sample type="button">载入示例</button>
          <button class="btn" data-empty-import-chip type="button">导入 JSON</button>
        </div>
      </div>`;
    $("[data-empty-create-chip]", body)?.addEventListener("click", createChipDialog);
    $("[data-empty-load-sample]", body)?.addEventListener("click", loadSample);
    $("[data-empty-import-chip]", body)?.addEventListener("click", () => $("#chipImportFile").click());
    return;
  }
  title.textContent = chip.name;
  subtitle.innerHTML = `${escapeHtml(chip.description || "未填写描述")} ${statusChipHtml(chip)}`;
  shareButton.disabled = !chip.editable;
  exportButton.disabled = false;
  shareButton.textContent = chip.shared ? "取消共享" : "共享";
  const summary = chipSummary(chip);
  const instanceCount = chip.instances?.length || 0;
  const moduleArea = (chip.instances || []).reduce((sum, inst) => sum + numberValue(inst.width) * numberValue(inst.height), 0);
  const chipArea = numberValue(chip.width) * numberValue(chip.height);
  const utilization = chipArea > 0 ? moduleArea / chipArea : 0;
  const maxScenario = summary.scenarios[0]?.total || 1;
  body.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">实例</div><div class="stat-value">${instanceCount}<small>个</small></div><div class="stat-sub">${summary.allDomains.length} 个电源域</div></div>
      <div class="stat-card"><div class="stat-label">Chip 面积</div><div class="stat-value">${(chipArea / 1_000_000).toFixed(2)}<small>mm²</small></div><div class="stat-sub">${fmtLength(chip.width)} × ${fmtLength(chip.height)}</div></div>
      <div class="stat-card"><div class="stat-label">面积利用率</div><div class="stat-value">${(utilization * 100).toFixed(1)}<small>%</small></div><div class="stat-sub">模块面积 ${fmtArea(moduleArea)}</div></div>
      <div class="stat-card"><div class="stat-label">峰值功耗</div><div class="stat-value">${summary.peak ? (summary.peak / 1000).toFixed(2) : "0.00"}<small>W</small></div><div class="stat-sub">${summary.scenarios[0] ? escapeHtml(summary.scenarios[0].name) : "暂无场景"}</div></div>
    </div>
    <div class="overview-grid">
      <div class="card-block">
        <div class="card-block-head"><h3>Floorplan 预览</h3><span class="subtle">${escapeHtml(chip.grid ? `Grid ${chip.grid}` : "")}</span></div>
        <div class="mini-map" id="workbenchMiniMap"><div class="mini-chip-stage" id="workbenchMiniStage"></div></div>
      </div>
      <div class="card-block">
        <div class="card-block-head"><h3>场景功耗</h3><span class="subtle">各域峰值之和</span></div>
        <div class="scenario-list">
          ${summary.scenarios.length ? summary.scenarios.map((scenario) => `
            <div class="scenario-row">
              <span class="scenario-name" title="${escapeHtml(scenario.name)}">${escapeHtml(scenario.name)}</span>
              <span class="scenario-bar-track"><span class="scenario-bar-fill" style="width:${clamp((scenario.total / maxScenario) * 100, 0, 100)}%"></span></span>
              <span class="scenario-value">${fmtPower(scenario.total)}</span>
            </div>`).join("") : '<div class="subtle" style="padding:12px 0">暂无功耗条目</div>'}
        </div>
      </div>
    </div>
    <div class="card-block">
      <div class="card-block-head"><h3>实例明细</h3><span class="subtle">${instanceCount} 个模块实例</span></div>
      <div class="instance-table-wrap">
        <table class="data-table">
          <thead><tr><th>实例</th><th>模块</th><th>坐标</th><th>尺寸</th><th>电源域</th><th>峰值功耗</th></tr></thead>
          <tbody>
            ${(chip.instances || []).map((instance) => {
              const instSummary = moduleSummary(instance.module);
              return `<tr>
                <td><span class="table-color" style="background:${safeColor(instance.color || instance.module?.color)}"></span><strong>${escapeHtml(instance.name)}</strong></td>
                <td>${escapeHtml(instance.module?.name || "缺失模块")}</td>
                <td class="mono">${numberValue(instance.x).toFixed(0)}, ${numberValue(instance.y).toFixed(0)}</td>
                <td>${fmtLength(instance.width)} × ${fmtLength(instance.height)}</td>
                <td><div class="domain-tags">${moduleDomains(instance.module).slice(0, 3).map((domain) => `<span class="domain-tag">${escapeHtml(domain.name)}</span>`).join("") || "—"}</div></td>
                <td class="condition-power">${instSummary.peak ? fmtPower(instSummary.peak) : "—"}</td>
              </tr>`;
            }).join("") || '<tr><td colspan="6" class="subtle" style="text-align:center;padding:24px">还没有实例</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
  requestAnimationFrame(paintMiniMap);
}

function paintMiniMap() {
  const viewport = $("#workbenchMiniMap");
  const stage = $("#workbenchMiniStage");
  const chip = state.activeChip;
  if (!viewport || !stage || !chip) return;
  const width = Math.max(200, viewport.clientWidth - 28);
  const height = Math.max(150, viewport.clientHeight - 28);
  const scale = Math.min(width / chip.width, height / chip.height);
  stage.style.width = `${chip.width * scale}px`;
  stage.style.height = `${chip.height * scale}px`;
  stage.innerHTML = (chip.instances || []).map((instance) => {
    const color = safeColor(instance.color || instance.module?.color);
    return `<div class="mini-instance" title="${escapeHtml(instance.name)}" style="left:${instance.x * scale}px;top:${instance.y * scale}px;width:${Math.max(2, instance.width * scale)}px;height:${Math.max(2, instance.height * scale)}px;background:${color}">${instance.width * scale > 48 ? escapeHtml(instance.name) : ""}</div>`;
  }).join("");
}

function handleGlobalKeydown(event) {
  if (event.key === "Escape" && $("#appDialog").open) $("#appDialog").close();
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    if (state.page === "workbench") {
      event.preventDefault();
      if (state.moduleDirty && state.editingModule && !isModuleReadOnly()) flushModuleSave();
      if (state.chipDirty) saveChipNow();
    }
  }
  if (state.page === "workbench" && (event.key === "Delete" || event.key === "Backspace") && state.selectedInstanceIds.size) {
    const activeElement = document.activeElement;
    if (activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(activeElement.tagName)) return;
    if ($("#moduleEditor")?.contains(activeElement)) return;
    event.preventDefault();
    deleteSelectedInstances();
  }
}

/* ------------------------------------------------------------------ */
/* Module configuration                                                */
/* ------------------------------------------------------------------ */

function isModuleReadOnly() {
  return Boolean(state.editingModule && state.editingModule.editable === false);
}

async function newModuleDraft() {
  await flushModuleSave();
  if (state.moduleDirty) return;
  const defaultDomain = state.baseConfig.domains[0] || { name: "VDD", description: "Default power supply", voltage: 0.8 };
  state.moduleScope = "mine";
  state.selectedModuleId = null;
  state.editingModule = {
    id: null,
    name: "新模块",
    description: "",
    kind: "leaf",
    width: 2000,
    height: 1500,
    color: PALETTE[state.modules.length % PALETTE.length],
    domains: [{ id: uid("dom"), name: defaultDomain.name, description: defaultDomain.description || "", voltage: numberValue(defaultDomain.voltage, 0.8) }],
    conditions: [],
    composition: null,
    editable: true,
    shared: false,
    owner: state.user?.username || "",
    _isNew: true,
  };
  state.moduleDirty = false;
  state.moduleRevision = 0;
  renderModulePage();
  $("#moduleEditor input[data-field='name']")?.focus();
}

function renderModulePage() {
  $$("#moduleScopeTabs .segment").forEach((node) => node.classList.toggle("active", node.dataset.scope === state.moduleScope));
  renderModuleList();
  renderModuleEditor();
}

function renderModuleList() {
  const container = $("#moduleList");
  const modules = visibleModules(state.moduleScope, state.moduleSearch);
  $("#moduleLibraryCount").textContent = `${modules.length} 个模块`;
  const addTitle = state.activeChip && !state.activeChip.editable
    ? "当前 Chip 只读，点击可复制后添加"
    : "加入当前 Chip";
  if (!modules.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h4>${state.moduleScope === "shared" ? "暂无共享模块" : "暂无模块"}</h4>
        <p>${state.moduleScope === "shared" ? "其他用户共享的模块会出现在这里。" : "点击右上角新建模块，或导入 JSON。"}</p>
      </div>`;
    return;
  }
  container.innerHTML = modules.map((module) => {
    const active = module.id === state.selectedModuleId && !state.editingModule?._isNew;
    return `
      <div class="module-list-row ${active ? "active" : ""}" data-open-module="${escapeHtml(module.id)}">
        <span class="module-color" style="background:${safeColor(module.color)}"></span>
        <div>
          <div class="module-list-title">${escapeHtml(module.name)}</div>
          <div class="module-list-meta" title="${escapeHtml(`${moduleKindLabel(module)} · ${fmtLength(module.width)} × ${fmtLength(module.height)}`)}">${module.kind === "composite" ? "组合 · " : ""}${fmtLength(module.width)} × ${fmtLength(module.height)}</div>
        </div>
        <div class="module-list-actions">
          ${module.shared ? '<span class="badge shared">共享</span>' : '<span class="badge muted">私有</span>'}
          <button class="add-module-btn" data-module-add="${escapeHtml(module.id)}" type="button" title="${addTitle}">＋</button>
        </div>
      </div>`;
  }).join("");
  $$("[data-open-module]", container).forEach((row) => {
    row.addEventListener("click", () => openModuleFromList(row.dataset.openModule));
  });
  $$("[data-module-add]", container).forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      addModuleToChip(button.dataset.moduleAdd);
    });
  });
}

async function openModuleFromList(id) {
  const module = state.modules.find((entry) => entry.id === id);
  if (!module) return;
  await flushModuleSave();
  if (state.moduleDirty) return;
  state.moduleDirty = false;
  state.moduleRevision = 0;
  state.selectedModuleId = module.id;
  state.editingModule = clone(module);
  state.editingModule.domains = moduleDomains(state.editingModule);
  state.editingModule.conditions = moduleConditions(state.editingModule);
  if (ensureModuleDomainVoltages(state.editingModule)) markModuleDirty();
  renderModulePage();
}

function renderModuleEditor() {
  const container = $("#moduleEditor");
  const module = state.editingModule;
  if (!module) {
    container.innerHTML = `
      <div class="editor-empty">
        <span class="empty-orbit">＋</span>
        <h3>选择一个模块开始配置</h3>
        <p>维护 X / Y 尺寸、电源域、P / V / T / Scenario 与可扩展的 KEY-VALUE。功耗与电流会按 P = V × I 自动联动。</p>
        <button class="btn btn-primary" id="editorEmptyNewBtn" type="button">新建模块</button>
      </div>`;
    $("#editorEmptyNewBtn").addEventListener("click", newModuleDraft);
    return;
  }
  module.domains = moduleDomains(module);
  module.conditions = moduleConditions(module);
  const voltageChanged = ensureModuleDomainVoltages(module);
  const readOnly = isModuleReadOnly();
  const isNew = Boolean(module._isNew || !module.id);
  const summary = moduleSummary(module);
  const disabled = readOnly ? "disabled" : "";
  const kindBadge = module.kind === "composite" ? '<span class="badge amber">组合模块</span>' : '<span class="badge muted">基础模块</span>';
  const sharedBadge = module.shared ? `<span class="badge shared">共享 · ${escapeHtml(module.owner || "")}</span>` : "";
  const saveStatus = isNew
    ? "编辑后自动保存"
    : (state.moduleSaving ? "自动保存中…" : (state.moduleDirty ? "等待自动保存…" : "已自动保存"));
  container.innerHTML = `
    <div class="editor-head">
      <div>
        <div class="eyebrow" id="editorModuleEyebrow">${isNew ? "NEW MODULE" : "MODULE CONFIGURATION"}</div>
        <div class="editor-title-line"><h2 id="editorModuleTitle">${escapeHtml(module.name || "未命名模块")}</h2>${kindBadge}${sharedBadge}</div>
        <p class="subtle" style="margin-top:6px"><span id="editorModuleMeta">${isNew ? "本地草稿" : `${escapeHtml(module.owner || "")} · 更新于 ${escapeHtml((module.updatedAt || "").replace("T", " ").slice(0, 16) || "—")}`}</span> <span id="moduleSaveStatus" class="save-status ${state.moduleSaving ? "saving" : (state.moduleDirty ? "pending" : "saved")}">· ${saveStatus}</span></p>
      </div>
      <div class="editor-actions">
        <button class="btn btn-small" data-editor-action="add-to-chip" type="button" title="把当前模块加入右侧 Chip">＋ 加入 Chip</button>
        ${readOnly ? '<button class="btn btn-primary btn-small" data-editor-action="copy" type="button">复制到我的模块</button>' : ""}
        ${!isNew && module.editable ? `<button class="btn btn-small" data-editor-action="share" type="button">${module.shared ? "取消共享" : "共享"}</button>` : ""}
        ${!isNew && !readOnly ? '<button class="btn btn-small" data-editor-action="copy" type="button">复制</button>' : ""}
        ${!isNew ? '<button class="btn btn-small" data-editor-action="export" type="button">导出 JSON</button>' : ""}
        ${!isNew && module.editable ? '<button class="btn btn-small btn-danger-ghost" data-editor-action="delete" type="button">删除</button>' : ""}
      </div>
    </div>
    ${readOnly ? '<div style="padding:14px 24px 0"><div class="readonly-note">这是其他作者共享的模块，只读。可以复制一份到自己的模块库后继续编辑。</div></div>' : ""}
    <div class="editor-body">
      <section class="editor-section">
        <div class="editor-section-head"><div><h3>基础信息</h3><p class="subtle">尺寸使用 µm，面积按 mm² 展示。</p></div><span class="subtle">模块 ID · ${escapeHtml(module.id || "尚未分配")}</span></div>
        <div class="editor-section-body">
          <div class="form-grid">
            <label class="field span-2"><span>模块名称</span><input data-field="name" value="${escapeHtml(module.name)}" maxlength="160" ${disabled} /></label>
            <label class="field"><span>X 尺寸 (µm)</span><input data-field="width" type="number" min="0.001" step="1" value="${numberValue(module.width)}" ${disabled} /></label>
            <label class="field"><span>Y 尺寸 (µm)</span><input data-field="height" type="number" min="0.001" step="1" value="${numberValue(module.height)}" ${disabled} /></label>
            <div class="field span-2"><span>颜色</span>${colorControlHtml({ value: module.color, disabled, textAttributes: 'data-field="color"', pickerAttributes: 'data-field="colorPicker"' })}</div>
            <label class="field span-2"><span>描述</span><input data-field="description" value="${escapeHtml(module.description || "")}" maxlength="4000" ${disabled} /></label>
          </div>
        </div>
      </section>

      ${module.kind === "composite" ? renderCompositeSection(module, summary) : renderLeafSections(module, summary, disabled, readOnly)}
    </div>`;
  bindModuleEditorEvents(container, readOnly);
  if (voltageChanged && !readOnly && !isNew) markModuleDirty();
}

function renderLeafSections(module, summary, disabled, readOnly) {
  const configured = state.baseConfig.domains || [];
  const configuredNames = new Set(configured.map((option) => option.name.toLowerCase()));
  const legacyDomains = module.domains.filter((domain) => !configuredNames.has(String(domain.name || "").toLowerCase()));
  const domainChoices = [
    ...configured.map((option) => {
      const existing = module.domains.find((domain) => domain.name.toLowerCase() === option.name.toLowerCase());
      return {
        id: existing?.id || "",
        name: option.name,
        description: option.description || "",
        voltage: numberValue(existing?.voltage, numberValue(option.voltage, 0.8)),
        legacy: false,
      };
    }),
    ...legacyDomains.map((domain) => ({ ...domain, legacy: true })),
  ];
  return `
    <section class="editor-section">
      <div class="editor-section-head">
        <div><h3>电源域</h3><p class="subtle">从配置页已定义的电源域中选择；电压由配置页固定，工作台不可修改。</p></div>
        <button class="btn btn-small" data-open-config="domain" type="button" ${readOnly ? "disabled" : ""}>管理配置</button>
      </div>
      <div class="editor-section-body">
        <div class="domain-choice-grid">
          ${domainChoices.length ? domainChoices.map((choice, index) => {
            const selected = Boolean(choice.id);
            return `<button class="domain-choice ${selected ? "selected" : ""}" data-domain-pick="${escapeHtml(choice.name)}" type="button" ${readOnly ? "disabled" : ""}>
              <span class="domain-dot" style="background:${choice.legacy ? "#94A3B8" : PALETTE[index % PALETTE.length]}"></span>
              <span class="domain-choice-copy"><strong>${escapeHtml(choice.name)}</strong><small>${escapeHtml(`${fmtVoltage(choice.voltage)} · ${choice.description || (choice.legacy ? "历史电源域" : "已配置")}`)}</small></span>
              <span class="domain-check">${selected ? "✓" : ""}</span>
            </button>`;
          }).join("") : '<div class="subtle">配置页还没有电源域。请先到“配置 → 电源域”新增。</div>'}
        </div>
      </div>
    </section>

    <section class="editor-section">
      <div class="editor-section-head">
        <div><h3>功耗条目</h3><p class="subtle">选择配置页维护的 Scenario / PVT，电压随电源域自动继承，只需填写电流或功耗。</p></div>
        ${readOnly ? "" : `<div class="button-row">
          <button class="btn btn-small" data-condition-action="import" type="button" ${module.domains.length ? "" : "disabled"}>批量导入</button>
          <button class="btn btn-small btn-primary" data-condition-action="add" type="button" ${module.domains.length ? "" : "disabled"}>＋ 添加条目</button>
        </div>`}
      </div>
      <div class="module-total-strip" style="padding:14px 16px 0">
        <div class="total-box"><span>峰值场景功耗</span><strong>${summary.peak ? fmtPower(summary.peak) : "—"}</strong></div>
        <div class="total-box"><span>场景</span><strong>${summary.scenarios.length}</strong></div>
        <div class="total-box"><span>条目</span><strong>${summary.conditionCount}</strong></div>
      </div>
      <div class="conditions-scroll" style="padding:14px 16px 16px">
        ${module.conditions.length ? `
          <table class="conditions-table">
            <thead><tr><th>电源域</th><th>Scenario / PVT</th><th>V（固定）</th><th>I</th><th>P</th><th>T</th><th>Date</th><th>扩展</th><th></th></tr></thead>
            <tbody>
              ${module.conditions.map((condition, index) => {
                const domainName = module.domains.find((domain) => domain.id === condition.domainId)?.name || "失效域";
                const customCount = Object.keys(condition.custom || {}).length;
                return `<tr data-condition-index="${index}">
                  <td><span class="domain-tag">${escapeHtml(domainName)}</span></td>
                  <td><div class="condition-scenario">${escapeHtml(condition.scenario || "—")}</div><div class="condition-pvt">${escapeHtml(condition.pvt || "未填写 PVT")}</div></td>
                  <td>${numberValue(condition.voltage).toFixed(2)} V</td>
                  <td>${fmtCurrent(condition.current)}</td>
                  <td class="condition-power">${fmtPower(condition.power)}</td>
                  <td>${numberValue(condition.temperature).toFixed(0)} °C</td>
                  <td>${escapeHtml(condition.date || "—")}</td>
                  <td>${customCount ? `<span class="badge accent">${customCount} 项</span>` : "—"}</td>
                  <td style="white-space:nowrap;text-align:right">${readOnly ? "" : `<button class="text-button" data-condition-action="edit" data-index="${index}" type="button">编辑</button> <button class="icon-delete" data-condition-action="remove" data-index="${index}" type="button" title="删除">×</button>`}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>` : `<div class="empty-state" style="padding:26px 14px"><h4>还没有功耗条目</h4><p>添加一条 MAX_READ / MAX_WRITE / IDLE，或者你自定义的场景。</p></div>`}
      </div>
    </section>`;
}

function renderCompositeSection(module, summary) {
  const children = moduleChildren(module);
  return `
    <section class="editor-section">
      <div class="editor-section-head"><div><h3>层级构成</h3><p class="subtle">保存时冻结了子模块快照，因此组合模块可以独立复用，不依赖其他用户是否拥有原始模块。</p></div><span class="badge amber">${children.length} 个子实例</span></div>
      <div class="module-total-strip" style="padding:14px 16px 0">
        <div class="total-box"><span>组合尺寸</span><strong>${fmtLength(module.width)} × ${fmtLength(module.height)}</strong></div>
        <div class="total-box"><span>递归峰值功耗</span><strong>${summary.peak ? fmtPower(summary.peak) : "—"}</strong></div>
        <div class="total-box"><span>电源域</span><strong>${summary.allDomains.length}</strong></div>
      </div>
      <div class="conditions-scroll" style="padding:14px 16px 16px">
        ${children.length ? `<table class="conditions-table composition-table">
          <thead><tr><th>实例</th><th>来源模块</th><th>相对坐标</th><th>方向</th><th>尺寸</th><th>颜色</th><th>峰值功耗</th></tr></thead>
          <tbody>${children.map((child) => {
            const childSummary = moduleSummary(child.module);
            return `<tr>
              <td><strong>${escapeHtml(child.name)}</strong></td>
              <td>${escapeHtml(child.module?.name || child.moduleId || "缺失快照")}</td>
              <td class="mono">${numberValue(child.x).toFixed(0)}, ${numberValue(child.y).toFixed(0)}</td>
              <td><span class="badge muted">${escapeHtml(instanceTransformLabel(child))}</span></td>
              <td>${fmtLength(child.width)} × ${fmtLength(child.height)}</td>
              <td><span class="table-color" style="background:${safeColor(child.color || child.module?.color)}"></span>${escapeHtml(child.color || child.module?.color || "")}</td>
              <td class="condition-power">${childSummary.peak ? fmtPower(childSummary.peak) : "—"}</td>
            </tr>`;
          }).join("")}</tbody>
        </table>` : '<div class="subtle">这个组合模块还没有子实例。</div>'}
      </div>
    </section>`;
}

function toggleModuleDomain(name) {
  const module = state.editingModule;
  if (!module || isModuleReadOnly()) return;
  const normalized = String(name || "").toLowerCase();
  const existing = module.domains.find((domain) => String(domain.name || "").toLowerCase() === normalized);
  if (existing) {
    const count = module.conditions.filter((condition) => condition.domainId === existing.id).length;
    if (count && !confirm(`电源域“${existing.name}”有 ${count} 条功耗条目，移除后这些条目也会删除。继续吗？`)) return;
    module.domains = module.domains.filter((domain) => domain.id !== existing.id);
    module.conditions = module.conditions.filter((condition) => condition.domainId !== existing.id);
  } else {
    const option = (state.baseConfig.domains || []).find((entry) => entry.name.toLowerCase() === normalized);
    if (!option) return;
    module.domains.push({ id: uid("dom"), name: option.name, description: option.description || "", voltage: numberValue(option.voltage, 0.8) });
  }
  markModuleDirty();
  renderModuleEditor();
}

function jsonEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function moduleSnapshotForReference(module) {
  const snapshot = clone(module);
  delete snapshot._isNew;
  return snapshot;
}

function referenceColorHex(reference) {
  return parseColorInput(reference?.color)?.hex || "";
}

function referenceFollowsModuleColor(reference, oldSnapshot) {
  const referenceHex = referenceColorHex(reference);
  const oldHex = parseColorInput(oldSnapshot?.color)?.hex || "";
  return !referenceHex || Boolean(oldHex && referenceHex === oldHex);
}

function syncReferenceDimensions(reference, module) {
  const baseWidth = Number(module?.width);
  const baseHeight = Number(module?.height);
  if (!Number.isFinite(baseWidth) || baseWidth <= 0 || !Number.isFinite(baseHeight) || baseHeight <= 0) return false;
  const next = transformFootprintSize(baseWidth, baseHeight, normalizeInstanceRotation(reference?.rotation));
  let changed = false;
  for (const field of ["width", "height"]) {
    if (numberValue(reference[field]) !== next[field]) {
      reference[field] = next[field];
      changed = true;
    }
  }
  return changed;
}

function syncModuleReference(reference, updatedModule) {
  const result = { changed: false, resized: false };
  if (!reference || !updatedModule) return result;
  const oldSnapshot = reference.module;
  const followsColor = referenceFollowsModuleColor(reference, oldSnapshot);
  if (syncReferenceDimensions(reference, updatedModule)) {
    result.changed = true;
    result.resized = true;
  }
  const nextSnapshot = moduleSnapshotForReference(updatedModule);
  if (!parseColorInput(nextSnapshot.color)) {
    nextSnapshot.color = safeColor(reference.module?.color || reference.color);
  }
  if (followsColor) {
    const nextColor = safeColor(nextSnapshot.color);
    if (referenceColorHex(reference) !== nextColor) {
      reference.color = nextColor;
      result.changed = true;
    }
  }
  if (!jsonEqual(reference.module, nextSnapshot)) {
    reference.module = nextSnapshot;
    result.changed = true;
  }
  return result;
}

function containerReferences(container) {
  if (Array.isArray(container?.instances)) return container.instances;
  if (Array.isArray(container?.composition?.instances)) return container.composition.instances;
  return [];
}

function expandContainerBounds(container) {
  const references = containerReferences(container);
  if (!references.length) return false;
  let changed = false;
  let neededWidth = 0;
  let neededHeight = 0;
  for (const reference of references) {
    if (!reference || typeof reference !== "object") continue;
    let x = numberValue(reference.x);
    let y = numberValue(reference.y);
    if (x < 0) {
      reference.x = 0;
      x = 0;
      changed = true;
    }
    if (y < 0) {
      reference.y = 0;
      y = 0;
      changed = true;
    }
    neededWidth = Math.max(neededWidth, x + numberValue(reference.width));
    neededHeight = Math.max(neededHeight, y + numberValue(reference.height));
  }
  if (neededWidth > numberValue(container.width) + 1e-6) {
    container.width = neededWidth;
    changed = true;
  }
  if (neededHeight > numberValue(container.height) + 1e-6) {
    container.height = neededHeight;
    changed = true;
  }
  return changed;
}

function syncModuleTree(container, moduleId, updatedModule, depth = 0) {
  const result = { changed: false, resizedIds: new Set() };
  if (!container || typeof container !== "object" || depth > 32) return result;
  for (const reference of containerReferences(container)) {
    if (!reference || typeof reference !== "object") continue;
    if (reference.moduleId === moduleId) {
      const synced = syncModuleReference(reference, updatedModule);
      if (synced.changed) result.changed = true;
      if (synced.resized && reference.id) result.resizedIds.add(reference.id);
      continue;
    }
    if (!reference.module || typeof reference.module !== "object") continue;
    const followsColor = referenceFollowsModuleColor(reference, reference.module);
    const nested = syncModuleTree(reference.module, moduleId, updatedModule, depth + 1);
    if (!nested.changed) continue;
    result.changed = true;
    if (syncReferenceDimensions(reference, reference.module)) {
      if (reference.id) result.resizedIds.add(reference.id);
    }
    if (followsColor) {
      const nextColor = safeColor(reference.module.color);
      if (referenceColorHex(reference) !== nextColor) reference.color = nextColor;
    }
  }
  if (expandContainerBounds(container)) result.changed = true;
  return result;
}

function moduleSnapshotCandidates() {
  const candidates = new Map();
  for (const module of state.modules) {
    if (module?.id) candidates.set(module.id, module);
  }
  if (state.editingModule?.id) candidates.set(state.editingModule.id, state.editingModule);
  return Array.from(candidates.values());
}

function scheduleChipPropagationRender() {
  if (modulePropagationRenderQueued) return;
  modulePropagationRenderQueued = true;
  requestAnimationFrame(() => {
    modulePropagationRenderQueued = false;
    if (state.page === "workbench") renderChipPage();
  });
}

function propagateModuleToChips(updatedModule) {
  if (!updatedModule?.id) return false;
  const libraryEntry = state.modules.find((module) => module.id === updatedModule.id);
  if (libraryEntry && libraryEntry !== updatedModule) {
    Object.assign(libraryEntry, moduleSnapshotForReference(updatedModule));
  }
  const updatedModules = new Map([[updatedModule.id, moduleSnapshotForReference(updatedModule)]]);
  let anyChanged = false;
  for (let pass = 0; pass < 64; pass += 1) {
    let waveChanged = false;
    const candidates = moduleSnapshotCandidates();
    for (const composite of candidates) {
      if (composite.kind !== "composite" || !composite.id) continue;
      let compositeChanged = false;
      for (const [changedId, changedModule] of Array.from(updatedModules.entries())) {
        if (changedId === composite.id) continue;
        const synced = syncModuleTree(composite, changedId, changedModule);
        if (synced.changed) compositeChanged = true;
      }
      if (!compositeChanged) continue;
      updatedModules.set(composite.id, moduleSnapshotForReference(composite));
      anyChanged = true;
      waveChanged = true;
    }
    if (!waveChanged) break;
  }

  const chips = new Map();
  if (state.activeChip?.id) chips.set(state.activeChip.id, state.activeChip);
  for (const chip of state.chips) {
    if (chip?.id && !chips.has(chip.id)) chips.set(chip.id, chip);
  }
  let activeChanged = false;
  for (const [chipId, chip] of chips.entries()) {
    let chipChanged = false;
    for (const [changedId, changedModule] of updatedModules.entries()) {
      const synced = syncModuleTree(chip, changedId, changedModule);
      if (synced.changed) chipChanged = true;
    }
    if (!chipChanged) continue;
    anyChanged = true;
    if (chipId === state.activeChip?.id) activeChanged = true;
  }

  if (activeChanged) {
    settleChipCollisions(state.activeChip);
    markChipDirty();
    scheduleChipPropagationRender();
  }
  return anyChanged;
}

function bindModuleEditorEvents(container, readOnly) {
  container.querySelectorAll("[data-field]").forEach((input) => {
    const field = input.dataset.field;
    input.addEventListener("input", () => {
      if (readOnly) return;
      if (field === "colorPicker" || field === "color") return;
      if (field === "width" || field === "height") {
        state.editingModule[field] = Math.max(0.001, numberValue(input.value, 0));
      } else {
        state.editingModule[field] = input.value;
      }
      if (field === "name") {
        const title = $("#editorModuleTitle");
        if (title) title.textContent = input.value || "未命名模块";
      }
      markModuleDirty();
    });
  });
  attachColorControl($(".color-control", container), {
    readOnly,
    getValue: () => state.editingModule.color,
    setColor: (hex) => {
      state.editingModule.color = hex;
      markModuleDirty();
    },
  });
  container.querySelectorAll("[data-domain-pick]").forEach((button) => {
    button.addEventListener("click", () => {
      if (readOnly) return;
      toggleModuleDomain(button.dataset.domainPick);
    });
  });
  container.querySelectorAll("[data-open-config]").forEach((button) => {
    button.addEventListener("click", () => goToPage("settings"));
  });
  container.querySelectorAll("[data-condition-action]").forEach((button) => {
    button.addEventListener("click", () => {
      if (readOnly) return;
      const action = button.dataset.conditionAction;
      if (action === "add") openConditionDialog();
      if (action === "import") openConditionImportDialog();
      if (action === "edit") openConditionDialog(Number(button.dataset.index));
      if (action === "remove") {
        const index = Number(button.dataset.index);
        const condition = state.editingModule.conditions[index];
        if (!condition || !confirm("删除这条功耗条目？")) return;
        state.editingModule.conditions.splice(index, 1);
        markModuleDirty();
        renderModuleEditor();
      }
    });
  });
  container.querySelectorAll("[data-editor-action]").forEach((button) => {
    button.addEventListener("click", () => handleEditorAction(button.dataset.editorAction));
  });
}

function markModuleDirty() {
  if (!state.editingModule || isModuleReadOnly()) return;
  propagateModuleToChips(state.editingModule);
  state.moduleDirty = true;
  state.moduleRevision += 1;
  setModuleSaveStatus("等待自动保存…", "pending");
  scheduleModuleSave();
}

async function handleEditorAction(action) {
  if (action === "save") return flushModuleSave();
  if (action === "share") return toggleModuleShare();
  if (action === "copy") return duplicateEditingModule();
  if (action === "export") return exportEditingModule();
  if (action === "delete") return deleteEditingModule();
  if (action === "add-to-chip") return addEditingModuleToChip();
}

async function addEditingModuleToChip() {
  if (!state.editingModule) return;
  if (!state.editingModule?.id) {
    state.moduleDirty = true;
    state.moduleRevision += 1;
  }
  await flushModuleSave();
  if (state.moduleDirty || !state.editingModule?.id) return;
  await addModuleToChip(state.editingModule.id);
}

function validateModuleDraft() {
  const module = state.editingModule;
  if (!module) throw new Error("没有正在编辑的模块");
  if (!String(module.name || "").trim()) throw new Error("请填写模块名称");
  if (numberValue(module.width) <= 0 || numberValue(module.height) <= 0) throw new Error("X / Y 尺寸必须大于 0");
  if (module.kind !== "composite") {
    if (!module.domains.length) throw new Error("请至少添加一个电源域");
    const names = module.domains.map((domain) => domain.name.trim().toLowerCase());
    if (names.some((name) => !name)) throw new Error("电源域名称不能为空");
    if (new Set(names).size !== names.length) throw new Error("电源域名称不能重复");
    const ids = new Set(module.domains.map((domain) => domain.id));
    for (const condition of module.conditions) {
      if (!ids.has(condition.domainId)) throw new Error("存在功耗条目引用了不存在的电源域");
    }
  }
}

function moduleRequestBody(module) {
  return {
    name: String(module.name || "").trim(),
    description: module.description || "",
    kind: module.kind || "leaf",
    width: numberValue(module.width, 1000),
    height: numberValue(module.height, 1000),
    color: safeColor(module.color),
    domains: module.kind === "composite" ? [] : moduleDomains(module).map((domain) => ({
      id: domain.id,
      name: String(domain.name || "").trim(),
      description: domain.description || "",
      voltage: numberValue(domain.voltage, 0.8),
    })),
    conditions: module.kind === "composite" ? [] : moduleConditions(module).map((condition) => ({
      ...condition,
      voltage: numberValue(condition.voltage),
      temperature: numberValue(condition.temperature, 25),
      current: numberValue(condition.current),
      power: numberValue(condition.power),
    })),
    composition: module.kind === "composite" ? (module.composition || { sourceChipName: "", instances: [] }) : null,
  };
}

function setModuleSaveStatus(text, tone = "saved") {
  const status = $("#moduleSaveStatus");
  if (!status) return;
  status.textContent = `· ${text}`;
  status.className = `save-status ${tone}`;
}

function updateModuleEditorMeta(module) {
  if (!module || state.editingModule !== module) return;
  const eyebrow = $("#editorModuleEyebrow");
  const meta = $("#editorModuleMeta");
  if (eyebrow) eyebrow.textContent = module.id ? "MODULE CONFIGURATION" : "NEW MODULE";
  if (meta) {
    meta.textContent = module.id
      ? `${module.owner || ""} · 更新于 ${(module.updatedAt || "").replace("T", " ").slice(0, 16) || "—"}`
      : "本地草稿";
  }
  const moduleId = $("#editorModuleId");
  if (moduleId) moduleId.textContent = module.id || "尚未分配";
}

function scheduleModuleSave(delay = MODULE_AUTO_SAVE_DELAY) {
  if (!state.editingModule || isModuleReadOnly()) return;
  clearTimeout(moduleSaveTimer);
  moduleSaveTimer = setTimeout(() => saveModuleDraft({ auto: true }), delay);
}

async function flushModuleSave() {
  clearTimeout(moduleSaveTimer);
  moduleSaveTimer = null;
  while (state.moduleSaving) {
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  if (!state.moduleDirty || !state.editingModule || isModuleReadOnly()) return true;
  return saveModuleDraft({ auto: false });
}

async function saveModuleDraft({ auto = false } = {}) {
  if (isModuleReadOnly() || !state.editingModule) return false;
  if (state.moduleSaving) {
    state.moduleSaveQueued = true;
    return false;
  }
  const module = state.editingModule;
  try {
    validateModuleDraft();
  } catch (error) {
    setModuleSaveStatus("请先完善模块信息", "error");
    if (!auto) toast(errorText(error), "error");
    return false;
  }
  clearTimeout(moduleSaveTimer);
  moduleSaveTimer = null;
  const revision = state.moduleRevision;
  const wasNew = !module.id;
  state.moduleSaving = true;
  setModuleSaveStatus("自动保存中…", "saving");
  try {
    const body = moduleRequestBody(module);
    const saved = module.id
      ? await api(`/api/modules/${module.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await api(`/api/modules${projectScopedQuery()}`, { method: "POST", body: JSON.stringify(body) });
    state.moduleScope = "mine";
    state.selectedModuleId = saved.id;
    if (state.editingModule === module) {
      if (revision === state.moduleRevision) {
        Object.assign(module, clone(saved));
        state.moduleDirty = false;
        setModuleSaveStatus(`已自动保存 ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}`, "saved");
        propagateModuleToChips(module);
      } else {
        module.id = saved.id;
        module.owner = saved.owner || module.owner;
        module.createdAt = saved.createdAt || module.createdAt;
        module.updatedAt = saved.updatedAt || module.updatedAt;
        state.moduleDirty = true;
        setModuleSaveStatus("等待自动保存…", "pending");
      }
      module._isNew = false;
      updateModuleEditorMeta(module);
    }
    await refreshModules();
    renderModuleList();
    if (!auto && wasNew) toast("模块已自动创建。", "success");
    return true;
  } catch (error) {
    state.moduleDirty = true;
    setModuleSaveStatus("自动保存失败，编辑后重试", "error");
    if (!auto) toast(`自动保存失败：${errorText(error)}`, "error");
    return false;
  } finally {
    state.moduleSaving = false;
    if (state.moduleSaveQueued || (revision !== state.moduleRevision && state.moduleDirty)) {
      state.moduleSaveQueued = false;
      scheduleModuleSave(220);
    }
  }
}

async function toggleModuleShare() {
  if (!state.editingModule?.id || !state.editingModule.editable) return;
  try {
    await flushModuleSave();
    if (state.moduleDirty) return;
    const module = state.editingModule;
    const updated = await api(`/api/modules/${module.id}/share`, {
      method: "POST",
      body: JSON.stringify({ shared: !module.shared }),
    });
    await refreshModules();
    state.editingModule = clone(updated);
    state.selectedModuleId = updated.id;
    toast(updated.shared ? "模块已共享，所有登录用户可见且只读。" : "已取消共享。", "success");
    renderModulePage();
  } catch (error) {
    toast(errorText(error), "error");
  }
}

async function duplicateEditingModule() {
  const module = state.editingModule;
  if (!module?.id) return;
  try {
    const copy = await api(`/api/modules/${module.id}/duplicate${projectScopedQuery()}`, { method: "POST" });
    await refreshModules();
    state.moduleScope = "mine";
    state.selectedModuleId = copy.id;
    state.editingModule = clone(copy);
    state.moduleDirty = false;
    toast("已复制到我的模块库。", "success");
    renderModulePage();
  } catch (error) {
    toast(errorText(error), "error");
  }
}

async function deleteEditingModule() {
  const module = state.editingModule;
  if (!module?.id || !module.editable) return;
  if (!confirm(`删除模块“${module.name}”？已放入 Chip 的实例会保留其快照。`)) return;
  try {
    await api(`/api/modules/${module.id}`, { method: "DELETE" });
    await refreshModules();
    state.editingModule = null;
    state.selectedModuleId = null;
    state.moduleDirty = false;
    toast("模块已删除。", "success");
    renderModulePage();
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function exportEditingModule() {
  const module = state.editingModule;
  if (!module?.id) return;
  downloadJson(`${safeFilename(module.name)}.json`, {
    format: "fp-power-2d/module",
    version: 1,
    exportedAt: new Date().toISOString(),
    modules: [exportableModule(module)],
  });
}

function exportMyModules() {
  const modules = state.modules.filter((module) => module.editable);
  if (!modules.length) return toast("我的模块库为空。", "error");
  downloadJson(`fp-power-2d-modules-${todayIso()}.json`, {
    format: "fp-power-2d/modules",
    version: 1,
    exportedAt: new Date().toISOString(),
    modules: modules.map(exportableModule),
  });
}

function exportableModule(module) {
  const copy = clone(module);
  delete copy.owner;
  delete copy.shared;
  delete copy.editable;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.id;
  return copy;
}

function safeFilename(name) {
  return String(name || "export").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 100) || "export";
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast("JSON 已导出。", "success");
}

async function importModuleFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    const modules = Array.isArray(raw) ? raw : (raw.modules || (raw.module ? [raw.module] : []));
    if (!Array.isArray(modules) || !modules.length) throw new Error("JSON 中没有可导入的模块");
    const created = await api(`/api/modules/import${projectScopedQuery()}`, {
      method: "POST",
      body: JSON.stringify({ modules }),
    });
    if (!created.length) throw new Error("没有模块通过校验，请检查 JSON 格式");
    await refreshModules();
    state.moduleScope = "mine";
    state.selectedModuleId = created[0].id;
    state.editingModule = clone(created[0]);
    toast(`已导入 ${created.length} 个模块。`, "success");
    renderModulePage();
  } catch (error) {
    toast(`导入失败：${errorText(error)}`, "error");
  }
}

function configChoiceValues(kindKey, current) {
  const values = (state.baseConfig[kindKey] || []).map((option) => option.name);
  if (current && !values.some((value) => value.toLowerCase() === String(current).toLowerCase())) {
    values.push(current);
  }
  return values;
}

function inferPvtValues(name) {
  const text = String(name || "");
  const voltageMatch = text.match(/(\d+(?:\.\d+)?)\s*V/i);
  const temperatureMatch = text.match(/(\d+(?:\.\d+)?)\s*C/i);
  return {
    voltage: voltageMatch ? Number(voltageMatch[1]) : null,
    temperature: temperatureMatch ? Number(temperatureMatch[1]) : null,
  };
}

function openConditionDialog(index = null) {
  const module = state.editingModule;
  if (!module || isModuleReadOnly()) return;
  if (!module.domains.length) return toast("请先添加电源域。", "error");
  const existing = index == null ? null : module.conditions[index];
  const defaultScenario = state.baseConfig.scenarios[0]?.name || "READ";
  const defaultPvt = state.baseConfig.pvts[0]?.name || "TT_NV_85C";
  const defaultValues = inferPvtValues(defaultPvt);
  const defaultDomain = module.domains[0];
  const condition = existing ? clone(existing) : {
    id: uid("cond"),
    domainId: defaultDomain.id,
    scenario: defaultScenario,
    pvt: defaultPvt,
    voltage: numberValue(defaultDomain.voltage, 0.8),
    temperature: defaultValues.temperature ?? 25,
    current: 0,
    power: 0,
    basis: "current",
    date: todayIso(),
    comment: "",
    custom: {},
  };
  const scenarioValues = configChoiceValues("scenarios", condition.scenario);
  const pvtValues = configChoiceValues("pvts", condition.pvt);
  condition.custom = condition.custom || {};
  const keyDefinitions = [...state.keys];
  const knownKeys = new Set(keyDefinitions.map((key) => key.key));
  const legacyKeys = Object.keys(condition.custom).filter((key) => !knownKeys.has(key));
  const customHtml = keyDefinitions.length || legacyKeys.length ? `
    <div class="custom-fields-box">
      <h4>扩展字段 <span class="subtle">（KEY 在配置页维护）</span></h4>
      <div class="custom-fields-grid">
        ${keyDefinitions.map((key) => `
          <label class="field"><span>${escapeHtml(key.label || key.key)} <code>${escapeHtml(key.key)}</code></span><input data-custom-key="${escapeHtml(key.key)}" type="${key.type === "number" ? "number" : key.type === "date" ? "date" : "text"}" value="${escapeHtml(condition.custom[key.key] ?? "")}" placeholder="${escapeHtml(key.description || "")}" /></label>`).join("")}
        ${legacyKeys.map((key) => `<label class="field"><span>${escapeHtml(key)} <span class="badge muted">历史字段</span></span><input data-custom-key="${escapeHtml(key)}" value="${escapeHtml(condition.custom[key] ?? "")}" /></label>`).join("")}
      </div>
    </div>` : `<div class="dialog-help">还没有扩展字段。可在“配置 → 扩展字段”中先定义 KEY。</div>`;
  const body = `
    <div class="condition-modal">
      <div class="form-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <label class="field"><span>电源域</span><select id="condDomain">${module.domains.map((domain) => `<option value="${escapeHtml(domain.id)}" ${domain.id === condition.domainId ? "selected" : ""}>${escapeHtml(domain.name)}</option>`).join("")}</select></label>
        <label class="field"><span>Scenario</span><select id="condScenario">${scenarioValues.map((scenario) => `<option value="${escapeHtml(scenario)}" ${scenario === condition.scenario ? "selected" : ""}>${escapeHtml(scenario)}</option>`).join("")}</select></label>
        <label class="field"><span>PVT</span><select id="condPvt">${pvtValues.map((pvt) => `<option value="${escapeHtml(pvt)}" ${pvt === condition.pvt ? "selected" : ""}>${escapeHtml(pvt)}</option>`).join("")}</select></label>
        <div class="field"><span>Voltage (V)</span><div class="fixed-voltage" id="condVoltageValue">${fmtVoltage(condition.voltage)}<small>由电源域配置锁定</small></div></div>
        <label class="field"><span>Temperature (°C)</span><input id="condTemperature" type="number" step="0.1" value="${numberValue(condition.temperature, 25)}" /></label>
        <label class="field"><span>Date</span><input id="condDate" type="date" value="${escapeHtml(condition.date || todayIso())}" /></label>
      </div>
      <div class="dialog-help" style="margin-top:6px">Scenario / PVT 选项由“配置”页面统一维护；电压由电源域配置固定，切换 PVT 只会尝试读取温度。</div>
      <div class="form-grid" style="grid-template-columns:1fr 18px 1fr;margin-top:13px">
        <label class="field"><span>电流 (mA)</span><input id="condCurrent" type="number" step="0.001" min="0" value="${numberValue(condition.current)}" /></label>
        <div class="calc-arrow" title="P = V × I，输入任意一侧会自动计算另一侧">⇄</div>
        <label class="field"><span>功耗 (mW)</span><input id="condPower" type="number" step="0.001" min="0" value="${numberValue(condition.power)}" /></label>
      </div>
      <div class="calc-note" id="condCalcNote">输入电流或功耗，另一侧会按电源域固定电压自动计算；当前以 ${condition.basis === "power" ? "功耗" : "电流"} 为准。</div>
      <div class="field" style="margin-top:13px"><span>Comment</span><textarea id="condComment" placeholder="测试条件、负载说明…">${escapeHtml(condition.comment || "")}</textarea></div>
      ${customHtml}
    </div>`;
  const modal = openDialog({
    eyebrow: existing ? "EDIT POWER CONDITION" : "NEW POWER CONDITION",
    title: existing ? "编辑功耗条目" : "添加功耗条目",
    body,
    wide: true,
    actions: [
      { label: "取消", kind: "ghost", onClick: (close) => close() },
      {
        label: existing ? "保存条目" : "添加条目",
        kind: "primary",
        onClick: (close) => {
          try {
            const domainId = $("#condDomain").value;
            const domain = module.domains.find((entry) => entry.id === domainId);
            if (!domain) throw new Error("请选择电源域");
            const voltage = numberValue(domain.voltage, 0.8);
            const basis = modal.basis || condition.basis || "current";
            let current = Math.max(0, numberValue($("#condCurrent").value));
            let power = Math.max(0, numberValue($("#condPower").value));
            if (voltage > 0) {
              if (basis === "power") current = power / voltage;
              else power = voltage * current;
            }
            const custom = {};
            $$("[data-custom-key]", modal.bodyEl).forEach((input) => {
              if (input.value !== "") custom[input.dataset.customKey] = input.value;
            });
            const next = {
              id: condition.id || uid("cond"),
              domainId,
              scenario: $("#condScenario").value.trim() || "TYPICAL",
              pvt: $("#condPvt").value.trim(),
              voltage,
              temperature: numberValue($("#condTemperature").value, 25),
              current,
              power,
              basis,
              date: $("#condDate").value || todayIso(),
              comment: $("#condComment").value.trim(),
              custom,
            };
            if (index == null) module.conditions.push(next);
            else module.conditions[index] = next;
            markModuleDirty();
            close();
            renderModuleEditor();
          } catch (error) {
            toast(errorText(error), "error");
          }
        },
      },
    ],
  });
  modal.basis = condition.basis || "current";
  const currentInput = $("#condCurrent");
  const powerInput = $("#condPower");
  const domainSelect = $("#condDomain");
  const voltageValue = $("#condVoltageValue");
  const pvtSelect = $("#condPvt");
  const note = $("#condCalcNote");
  const selectedDomainVoltage = () => numberValue(
    module.domains.find((domain) => domain.id === domainSelect.value)?.voltage,
    0.8,
  );
  const recalc = () => {
    const voltage = selectedDomainVoltage();
    if (voltage <= 0) {
      note.textContent = "当前电源域没有有效电压，请先到配置页设置。";
      return;
    }
    if (modal.basis === "current") {
      powerInput.value = (voltage * Math.max(0, numberValue(currentInput.value))).toFixed(6).replace(/\.?0+$/, "");
      note.textContent = `以电流为准：P = ${voltage} V × I，自动更新功耗。`;
    } else {
      currentInput.value = (Math.max(0, numberValue(powerInput.value)) / voltage).toFixed(6).replace(/\.?0+$/, "");
      note.textContent = `以功耗为准：I = P / ${voltage} V，自动更新电流。`;
    }
  };
  currentInput.addEventListener("input", () => { modal.basis = "current"; recalc(); });
  powerInput.addEventListener("input", () => { modal.basis = "power"; recalc(); });
  domainSelect.addEventListener("change", () => {
    voltageValue.innerHTML = `${fmtVoltage(selectedDomainVoltage())}<small>由电源域配置锁定</small>`;
    recalc();
  });
  pvtSelect.addEventListener("change", () => {
    const inferred = inferPvtValues(pvtSelect.value);
    if (inferred.temperature != null) $("#condTemperature").value = String(inferred.temperature);
  });
}

function splitDelimitedLine(line, delimiter) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function parseConditionImport(text) {
  const lines = String(text || "").replaceAll("\r", "").split("\n").filter((line) => line.trim().length);
  if (lines.length < 2) throw new Error("至少需要表头和一行数据");
  const delimiter = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const headers = splitDelimitedLine(lines[0], delimiter).map((header) => header.trim().toLowerCase());
  const headerIndex = (...names) => headers.findIndex((header) => names.includes(header));
  const indexes = {
    x: headerIndex("x", "width", "x尺寸", "x 尺寸"),
    y: headerIndex("y", "height", "y尺寸", "y 尺寸"),
    domain: headerIndex("domain", "电源域"),
    scenario: headerIndex("scenario", "场景"),
    pvt: headerIndex("pvt", "工艺角"),
    voltage: headerIndex("voltage", "v", "电压"),
    current: headerIndex("current", "i", "电流"),
    power: headerIndex("power", "p", "功耗"),
    temperature: headerIndex("temperature", "temp", "t", "温度"),
    date: headerIndex("date", "日期"),
    comment: headerIndex("comment", "备注", "说明"),
  };
  if (![indexes.domain, indexes.scenario, indexes.pvt].some((index) => index >= 0)) {
    throw new Error("表头至少需要 domain、scenario、pvt 中任意一列");
  }
  const rows = lines.slice(1).map((line) => splitDelimitedLine(line, delimiter));
  const cell = (row, index) => (index >= 0 ? String(row[index] ?? "").trim() : "");
  return { indexes, rows, cell };
}

function openConditionImportDialog() {
  const module = state.editingModule;
  if (!module || isModuleReadOnly() || !module.domains.length) return;
  const template = "x\ty\tdomain\tscenario\tpvt\tcurrent\tpower\ttemperature\tdate\tcomment";
  openDialog({
    eyebrow: "IMPORT POWER ROWS",
    title: "批量导入功耗条目",
    wide: true,
    body: `
      <div class="dialog-help" style="margin-bottom:10px">
        从 Excel 直接粘贴为 TSV，或使用 CSV。X / Y 会更新当前模块尺寸；其余每一行生成一条功耗条目。Scenario 与 PVT 必须已在配置页存在。电压由电源域固定，导入表中的 voltage 列会被忽略。
      </div>
      <div class="import-template"><code>${escapeHtml(template)}</code></div>
      <textarea id="conditionImportText" class="import-textarea" rows="12" spellcheck="false" placeholder="粘贴 Excel 数据…"></textarea>
      <div class="form-error" id="conditionImportError"></div>`,
    actions: [
      { label: "取消", kind: "ghost", onClick: (close) => close() },
      {
        label: "导入条目",
        kind: "primary",
        onClick: (close) => {
          try {
            const parsed = parseConditionImport($("#conditionImportText").value);
            const domainMap = new Map(module.domains.map((domain) => [domain.name.toLowerCase(), domain]));
            const scenarioMap = new Map((state.baseConfig.scenarios || []).map((option) => [option.name.toLowerCase(), option.name]));
            const pvtMap = new Map((state.baseConfig.pvts || []).map((option) => [option.name.toLowerCase(), option.name]));
            const firstDomain = module.domains[0];
            const firstScenario = state.baseConfig.scenarios[0]?.name || "READ";
            const firstPvt = state.baseConfig.pvts[0]?.name || "TT_NV_85C";
            const imported = [];
            let width = null;
            let height = null;
            const errors = [];
            parsed.rows.forEach((row, rowIndex) => {
              const lineNo = rowIndex + 2;
              if (row.every((value) => !String(value).trim())) return;
              const readNumber = (index, fallback = 0) => {
                const text = parsed.cell(row, index);
                if (!text) return fallback;
                const value = Number(text);
                return Number.isFinite(value) ? value : fallback;
              };
              const domainText = parsed.cell(row, parsed.indexes.domain) || firstDomain.name;
              const domain = domainMap.get(domainText.toLowerCase());
              if (!domain) errors.push(`第 ${lineNo} 行：电源域“${domainText}”未在模块中选择`);
              const voltage = numberValue(domain?.voltage, 0.8);
              if (voltage <= 0) errors.push(`第 ${lineNo} 行：电源域“${domainText}”没有有效电压，请先到配置页设置`);
              const scenarioText = parsed.cell(row, parsed.indexes.scenario) || firstScenario;
              const scenario = scenarioMap.get(scenarioText.toLowerCase());
              if (!scenario) errors.push(`第 ${lineNo} 行：Scenario“${scenarioText}”未在配置页定义`);
              const pvtText = parsed.cell(row, parsed.indexes.pvt) || firstPvt;
              const pvt = pvtMap.get(pvtText.toLowerCase());
              if (!pvt) errors.push(`第 ${lineNo} 行：PVT“${pvtText}”未在配置页定义`);
              const inferred = inferPvtValues(pvtText);
              let current = Math.max(0, readNumber(parsed.indexes.current, 0));
              let power = Math.max(0, readNumber(parsed.indexes.power, 0));
              const currentText = parsed.cell(row, parsed.indexes.current);
              const powerText = parsed.cell(row, parsed.indexes.power);
              const basis = powerText && !currentText ? "power" : "current";
              if (voltage > 0) {
                if (basis === "power") current = power / voltage;
                else power = voltage * current;
              }
              if (width == null && parsed.cell(row, parsed.indexes.x)) width = Math.max(0.001, readNumber(parsed.indexes.x));
              if (height == null && parsed.cell(row, parsed.indexes.y)) height = Math.max(0.001, readNumber(parsed.indexes.y));
              if (!domain || !scenario || !pvt) return;
              imported.push({
                id: uid("cond"),
                domainId: domain.id,
                scenario,
                pvt,
                voltage,
                temperature: readNumber(parsed.indexes.temperature, inferred.temperature ?? 25),
                current,
                power,
                basis,
                date: parsed.cell(row, parsed.indexes.date) || todayIso(),
                comment: parsed.cell(row, parsed.indexes.comment),
                custom: {},
              });
            });
            if (errors.length) throw new Error(errors.slice(0, 4).join("；") + (errors.length > 4 ? `；另有 ${errors.length - 4} 条错误` : ""));
            if (!imported.length) throw new Error("没有解析到有效数据行");
            if (width != null) module.width = width;
            if (height != null) module.height = height;
            module.conditions.push(...imported);
            markModuleDirty();
            close();
            renderModuleEditor();
            toast(`已导入 ${imported.length} 条功耗条目。`, "success");
          } catch (error) {
            $("#conditionImportError").textContent = errorText(error);
          }
        },
      },
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Dialog helpers                                                      */
/* ------------------------------------------------------------------ */

function openDialog({ eyebrow = "DIALOG", title = "", body = "", actions = [], wide = false }) {
  const dialog = $("#appDialog");
  const form = $(".dialog-shell", dialog);
  dialog.classList.toggle("dialog-wide", Boolean(wide));
  $("#dialogEyebrow").textContent = eyebrow;
  $("#dialogTitle").textContent = title;
  const bodyEl = $("#dialogBody");
  const footerEl = $("#dialogFooter");
  bodyEl.innerHTML = body;
  footerEl.innerHTML = "";
  const close = () => {
    if (dialog.open) dialog.close();
  };
  const closeButton = $(".dialog-head .icon-button", dialog);
  closeButton.type = "button";
  closeButton.onclick = close;
  form.onsubmit = (event) => event.preventDefault();
  for (const action of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `btn ${action.kind === "primary" ? "btn-primary" : action.kind === "danger" ? "btn-danger" : action.kind === "ghost" ? "" : ""}`;
    button.textContent = action.label;
    button.addEventListener("click", () => action.onClick(close, button));
    footerEl.append(button);
  }
  if (!actions.length) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = "关闭";
    button.onclick = close;
    footerEl.append(button);
  }
  if (!dialog.open) dialog.showModal();
  return { dialog, bodyEl, footerEl, close, basis: null };
}

function colorFamilyForHex(hex) {
  const normalized = parseColorInput(hex)?.hex;
  if (!normalized) return "";
  return COLOR_FAMILIES.find((family) => family.shades.includes(normalized))?.key || "";
}

function colorHintMarkup(value) {
  const examples = "支持 blue / orange / lightblue";
  const parsed = parseColorInput(value);
  if (!parsed) {
    return `<span class="color-hint invalid">未识别颜色；可输入 blue / orange / lightblue 或 #2563EB</span>`;
  }
  const label = parsed.isName ? `${parsed.value} → ${parsed.hex}` : `HEX ${parsed.hex}`;
  return `<span class="color-hint"><span class="color-hint-dot" style="background:${parsed.hex}"></span><strong>${escapeHtml(label)}</strong><span class="color-hint-tip">${examples}</span></span>`;
}

function colorControlHtml({ value, disabled = "", pickerAttributes = "", textAttributes = "" }) {
  const parsed = parseColorInput(value);
  const hex = parsed?.hex || "#4F7CFF";
  const activeFamily = colorFamilyForHex(hex);
  const familyButtons = COLOR_FAMILIES.map((family) => {
    const base = family.shades[4];
    const active = family.key === activeFamily ? "active" : "";
    return `<button class="color-family ${active}" data-color-family="${family.key}" style="background:${base}" type="button" title="${escapeHtml(family.label)} / ${family.key}" aria-label="${escapeHtml(family.label)}" aria-expanded="false" ${disabled}></button>`;
  }).join("");
  const shadeGroups = COLOR_FAMILIES.map((family) => `
    <div class="color-shade-group" data-shade-group="${family.key}" hidden>
      <span class="color-shade-label">${escapeHtml(family.label)}</span>
      ${family.shades.map((shade) => `<button class="color-shade ${shade.toUpperCase() === hex ? "active" : ""}" data-color-choice="${shade}" style="background:${shade}" type="button" title="${escapeHtml(family.label)} ${shade}" aria-label="${escapeHtml(family.label)} ${shade}" ${disabled}></button>`).join("")}
    </div>`).join("");
  return `<div class="color-control">
    <div class="color-field-row">
      <input ${pickerAttributes} data-color-picker type="color" value="${hex}" title="打开系统取色器" ${disabled} />
      <input ${textAttributes} data-color-text type="text" value="${escapeHtml(String(value || ""))}" maxlength="32" placeholder="blue / orange / lightblue / #2563EB" autocomplete="off" spellcheck="false" ${disabled} />
    </div>
    <div class="color-hint-slot" data-color-hint-slot>${colorHintMarkup(value)}</div>
    <div class="color-family-panel">
      <div class="color-family-head"><span>标准色</span><span>点击基础色展开同色系</span></div>
      <div class="color-family-bar">${familyButtons}</div>
      <div class="color-shades">${shadeGroups}</div>
    </div>
  </div>`;
}

function updateColorControlState(control, value) {
  if (!control) return;
  const parsed = parseColorInput(value);
  const picker = $("[data-color-picker]", control);
  if (picker && parsed) picker.value = parsed.hex;
  const hintSlot = $("[data-color-hint-slot]", control);
  if (hintSlot) hintSlot.innerHTML = colorHintMarkup(value);
  const activeFamily = parsed ? colorFamilyForHex(parsed.hex) : "";
  $$("[data-color-family]", control).forEach((button) => {
    button.classList.toggle("active", button.dataset.colorFamily === activeFamily);
  });
  $$("[data-color-choice]", control).forEach((button) => {
    button.classList.toggle("active", Boolean(parsed) && button.dataset.colorChoice === parsed.hex);
  });
}

function attachColorControl(control, { readOnly = false, getValue = () => "", setColor = () => {} } = {}) {
  if (!control) return;
  const text = $("[data-color-text]", control);
  const picker = $("[data-color-picker]", control);
  if (!text || !picker) return;
  updateColorControlState(control, text.value);
  if (readOnly || text.disabled || picker.disabled) return;
  const apply = (raw, normalize = false) => {
    const parsed = parseColorInput(raw);
    if (!parsed) {
      updateColorControlState(control, text.value);
      return false;
    }
    if (normalize) text.value = parsed.value;
    picker.value = parsed.hex;
    updateColorControlState(control, text.value);
    setColor(parsed.hex, parsed);
    return true;
  };
  text.addEventListener("input", () => apply(text.value));
  text.addEventListener("change", () => {
    if (apply(text.value, true)) return;
    text.value = getValue();
    updateColorControlState(control, text.value);
  });
  picker.addEventListener("input", () => {
    text.value = picker.value;
    apply(picker.value);
  });
  control.addEventListener("click", (event) => {
    const familyButton = event.target.closest("[data-color-family]");
    if (familyButton && control.contains(familyButton)) {
      const familyKey = familyButton.dataset.colorFamily;
      const target = $(`[data-shade-group="${CSS.escape(familyKey)}"]`, control);
      const shouldOpen = Boolean(target?.hidden);
      $$("[data-shade-group]", control).forEach((group) => { group.hidden = true; });
      if (target && shouldOpen) target.hidden = false;
      $$("[data-color-family]", control).forEach((button) => {
        const open = Boolean(target && shouldOpen && button === familyButton);
        button.classList.toggle("open", open);
        button.setAttribute("aria-expanded", String(open));
      });
      return;
    }
    const choice = event.target.closest("[data-color-choice]");
    if (choice && control.contains(choice)) {
      text.value = choice.dataset.colorChoice;
      apply(text.value, true);
    }
  });
}

function fieldHtml(field) {
  const id = field.id || `dlg_${Math.random().toString(16).slice(2)}`;
  const span = field.span ? `span-${field.span}` : "";
  const disabled = field.disabled ? "disabled" : "";
  const placeholder = `placeholder="${escapeHtml(field.placeholder || "")}"`;
  const value = escapeHtml(field.value ?? "");
  let control = "";
  if (field.type === "select") {
    control = `<select id="${id}" ${disabled}>${(field.options || []).map((option) => {
      const optionValue = typeof option === "string" ? option : option.value;
      const optionLabel = typeof option === "string" ? option : option.label;
      return `<option value="${escapeHtml(optionValue)}" ${String(optionValue) === String(field.value) ? "selected" : ""}>${escapeHtml(optionLabel)}</option>`;
    }).join("")}</select>`;
  } else if (field.type === "textarea") {
    control = `<textarea id="${id}" ${placeholder} ${disabled} rows="${field.rows || 3}">${value}</textarea>`;
  } else if (field.type === "checkbox") {
    control = `<label class="toggle-line" style="height:38px"><input id="${id}" type="checkbox" ${field.value ? "checked" : ""} ${disabled} /> ${escapeHtml(field.checkboxLabel || "")}</label>`;
  } else if (field.type === "color") {
    control = colorControlHtml({ value: field.value, disabled, pickerAttributes: `id="${id}"` });
  } else {
    control = `<input id="${id}" type="${field.type || "text"}" value="${value}" ${placeholder} ${disabled} ${field.min != null ? `min="${field.min}"` : ""} ${field.max != null ? `max="${field.max}"` : ""} ${field.step != null ? `step="${field.step}"` : ""} ${field.maxlength ? `maxlength="${field.maxlength}"` : ""} />`;
  }
  return `<label class="field ${span}"><span>${escapeHtml(field.label)}</span>${control}${field.help ? `<small class="subtle">${escapeHtml(field.help)}</small>` : ""}</label>`;
}

function readDialogFields(fields) {
  const values = {};
  for (const field of fields) {
    const node = document.getElementById(field.id);
    if (!node) continue;
    values[field.id] = field.type === "checkbox" ? node.checked : node.value;
  }
  return values;
}

function openFormDialog({
  eyebrow = "FORM",
  title,
  fields,
  submitLabel = "保存",
  submitKind = "primary",
  onSubmit,
  bodyPrefix = "",
  wide = false,
  help = "",
}) {
  fields = fields.map((field, index) => ({
    ...field,
    id: field.id || `dialogField${index}`,
    span: field.span || (field.type === "textarea" || field.type === "color" ? 2 : 1),
  }));
  const body = `
    ${bodyPrefix}
    <div class="dialog-grid">${fields.map(fieldHtml).join("")}</div>
    ${help ? `<p class="dialog-help" style="margin-top:12px">${help}</p>` : ""}
    <div class="dialog-error" id="dialogError"></div>`;
  let modal;
  modal = openDialog({
    eyebrow,
    title,
    body,
    wide,
    actions: [
      { label: "取消", kind: "ghost", onClick: (close) => close() },
      {
        label: submitLabel,
        kind: submitKind,
        onClick: async (close, button) => {
          const errorNode = $("#dialogError");
          errorNode.textContent = "";
          button.disabled = true;
          const originalText = button.textContent;
          button.textContent = "处理中…";
          try {
            const result = await onSubmit(readDialogFields(fields), modal);
            if (result !== false) close();
          } catch (error) {
            errorNode.textContent = errorText(error);
          } finally {
            button.disabled = false;
            button.textContent = originalText;
          }
        },
      },
    ],
  });
  $$(".color-control", modal.bodyEl).forEach((control) => {
    const picker = $("[data-color-picker]", control);
    attachColorControl(control, {
      readOnly: Boolean(picker?.disabled),
      getValue: () => picker?.value || "#4F7CFF",
      setColor: (hex) => {
        if (picker) picker.value = hex;
      },
    });
  });
  const firstInput = $("input,select,textarea", modal.bodyEl);
  if (firstInput) setTimeout(() => firstInput.focus(), 40);
  return modal;
}

/* ------------------------------------------------------------------ */
/* Chip editor                                                         */
/* ------------------------------------------------------------------ */

async function createChipDialog() {
  if (state.chipDirty) await saveChipNow();
  await flushModuleSave();
  if (state.moduleDirty) return;
  openFormDialog({
    eyebrow: "NEW CHIP",
    title: "新建 Chip",
    fields: [
      { id: "chipName", label: "Chip 名称", value: "Untitled Chip", span: 2, maxlength: 160 },
      { id: "chipWidth", label: "X 尺寸 (µm)", type: "number", value: 10000, min: 1, step: 100 },
      { id: "chipHeight", label: "Y 尺寸 (µm)", type: "number", value: 8000, min: 1, step: 100 },
      { id: "chipGrid", label: "网格 (µm)", type: "number", value: 100, min: 1, step: 10 },
      { id: "chipDescription", label: "描述", value: "", span: 2, maxlength: 4000 },
    ],
    submitLabel: "创建 Chip",
    onSubmit: async (values) => {
      const name = values.chipName.trim();
      if (!name) throw new Error("请填写 Chip 名称");
      const chip = await api(`/api/chips${projectScopedQuery()}`, {
        method: "POST",
        body: JSON.stringify({
          name,
          description: values.chipDescription.trim(),
          width: Math.max(1, numberValue(values.chipWidth, 10000)),
          height: Math.max(1, numberValue(values.chipHeight, 8000)),
          grid: Math.max(1, numberValue(values.chipGrid, 100)),
          backgroundColor: "#F8FAFC",
          instances: [],
        }),
      });
      await refreshChips();
      setActiveChipData(chip);
      await goToPage("workbench", { force: true });
      renderChipPage();
      toast("Chip 已创建。", "success");
    },
  });
}

async function loadSample() {
  try {
    await flushModuleSave();
    if (state.moduleDirty) return;
    if (state.chipDirty) await saveChipNow();
    await api(`/api/sample${projectScopedQuery()}`, { method: "POST" });
    await refreshAll();
    const chip = state.chips.find((entry) => entry.editable) || state.chips[0] || null;
    setActiveChipData(chip);
    if (state.page !== "workbench" && state.page !== "chip") state.page = "workbench";
    await goToPage("workbench", { force: true });
    toast("示例数据已载入。", "success");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function renderChipPage() {
  renderChipSwitcher();
  const chip = state.activeChip;
  if (chip?.editable && settleChipCollisions(chip)) markChipDirty();
  renderChipHeader();
  if (!chip) {
    $("#chipStage").hidden = true;
    const empty = $("#chipCanvasEmpty");
    empty.hidden = false;
    empty.innerHTML = `
      <button class="empty-orbit empty-orbit-button" data-chip-empty-action="add" type="button" title="选择模块并自动创建 Chip" aria-label="选择模块">＋</button>
      <h3>还没有可用的 Chip</h3>
      <p>点击上方 ＋ 选择模块并自动创建 Chip，或新建一个空白 Chip。</p>
      <div class="button-row" style="justify-content:center">
        <button class="btn btn-primary" data-chip-empty-action="add" type="button">＋ 选择模块</button>
        <button class="btn" data-chip-empty-action="new" type="button">新建空白 Chip</button>
        <button class="btn" data-chip-empty-action="sample" type="button">载入示例</button>
        <button class="btn" data-chip-empty-action="import" type="button">导入 JSON</button>
      </div>`;
    empty.querySelectorAll("[data-chip-empty-action='add']").forEach((button) => button.addEventListener("click", openChipModulePicker));
    empty.querySelector("[data-chip-empty-action='new']")?.addEventListener("click", createChipDialog);
    empty.querySelector("[data-chip-empty-action='sample']")?.addEventListener("click", loadSample);
    empty.querySelector("[data-chip-empty-action='import']")?.addEventListener("click", () => $("#chipImportFile").click());
    renderChipSelectionUI();
    return;
  }
  $("#chipStage").hidden = false;
  const empty = $("#chipCanvasEmpty");
  empty.hidden = (chip.instances || []).length > 0;
  if (!empty.hidden) {
    empty.innerHTML = `
      <button class="empty-orbit empty-orbit-button" data-chip-empty-action="add" type="button" title="选择模块加入 Chip" aria-label="添加模块">＋</button>
      <h3>从左侧或上方添加第一个模块</h3>
      <p>点击 ＋ 直接选择模块，也可以载入示例数据快速体验。</p>
      <div class="button-row" style="justify-content:center">
        <button class="btn btn-primary" data-chip-empty-action="add" type="button">＋ 选择模块</button>
        <button class="btn" data-chip-empty-action="sample" type="button">载入示例</button>
      </div>`;
    empty.querySelectorAll("[data-chip-empty-action='add']").forEach((button) => button.addEventListener("click", openChipModulePicker));
    empty.querySelector("[data-chip-empty-action='sample']")?.addEventListener("click", loadSample);
  }
  renderChipStage();
  renderChipSelectionUI();
  if (state.chipScale === null) {
    requestAnimationFrame(fitChip);
  }
}

function renderChipHeader() {
  const chip = state.activeChip;
  const title = $("#chipEditorTitle");
  const subtitle = $("#chipEditorSubtitle");
  const sharedBadge = $("#chipSharedBadge");
  const editable = Boolean(chip?.editable);
  title.textContent = chip?.name || "Chip 设计";
  subtitle.innerHTML = chip
    ? `${fmtLength(chip.width)} × ${fmtLength(chip.height)} · ${(chip.instances || []).length} 个实例 · ${escapeHtml(chip.owner || "")}${statusChipHtml(chip)}`
    : "创建芯片后即可放置模块、拖拽定位并保存层级。";
  sharedBadge.classList.toggle("hidden", !chip?.shared);
  sharedBadge.textContent = chip?.editable ? "已共享" : "共享只读";
  $("#chipAddModuleBtn").title = chip && !chip.editable
    ? "当前 Chip 只读；点击后复制到你的账户并添加模块"
    : "从模块库选择模块加入 Chip";
  $("#chipSettingsBtn").disabled = !editable;
  $("#saveChipAsModuleBtn").disabled = !editable || !(chip?.instances || []).length;
  $("#chipShareBtn").disabled = !editable;
  $("#chipShareBtn").textContent = chip?.shared ? "取消共享" : "共享";
  $("#chipExportBtn").disabled = !chip;
  $("#chipDeleteBtn").disabled = !editable;
  $("#chipDuplicateBtn").disabled = !chip;
  updateChipDirtyBadge();
}

function updateChipDirtyBadge() {
  const badge = $("#chipDirtyBadge");
  if (!badge) return;
  if (!state.activeChip) {
    badge.textContent = "无 Chip";
    badge.className = "badge muted";
    return;
  }
  if (state.chipSaving) {
    badge.textContent = "自动保存中…";
    badge.className = "badge accent";
  } else if (state.chipDirty) {
    badge.textContent = "等待自动保存…";
    badge.className = "badge amber";
  } else {
    badge.textContent = "已自动保存";
    badge.className = "badge muted";
  }
}

function openChipModulePicker() {
  const chip = state.activeChip;
  const modules = visibleModules("all").slice().sort((left, right) => {
    if (left.editable !== right.editable) return left.editable ? -1 : 1;
    return String(left.name || "").localeCompare(String(right.name || ""), "zh-CN");
  });
  if (!modules.length) {
    toast("模块库为空，请先在左侧新建或导入模块。", "error");
    return;
  }
  const note = chip && !chip.editable
    ? "当前 Chip 为共享只读。添加模块时会先复制一份到你的账户，再继续编辑。"
    : chip
      ? "选择模块后会按默认编号加入当前 Chip，并自动保存。"
      : "当前没有 Chip，选择模块后会自动创建一个尺寸适配的 Chip。";
  let pickerRotation = 0;
  let pickerMirrorX = false;
  let pickerMirrorY = false;
  const body = `
    <p class="dialog-help" style="margin-bottom:12px">${escapeHtml(note)}</p>
    <div class="picker-orientation-bar">
      <div class="picker-orientation-group">
        <span class="picker-orientation-label">例化方向</span>
        <div class="segmented picker-rotation-segmented" id="pickerRotation" aria-label="例化旋转角度">
          ${INSTANCE_ROTATIONS.map((rotation) => `<button class="segment ${rotation === 0 ? "active" : ""}" data-picker-rotation="${rotation}" type="button">${rotation}°</button>`).join("")}
        </div>
      </div>
      <label class="toggle-line"><input id="pickerMirrorX" type="checkbox" /> X 镜像</label>
      <label class="toggle-line"><input id="pickerMirrorY" type="checkbox" /> Y 镜像</label>
      <span id="pickerOrientationSummary" class="picker-orientation-summary"></span>
    </div>
    <div class="chip-add-picker">
      ${modules.map((module) => `
        <div class="chip-add-picker-row">
          <span class="module-color" style="background:${safeColor(module.color)}"></span>
          <div class="chip-add-picker-copy">
            <strong>${escapeHtml(module.name)}</strong>
            <small>${moduleKindLabel(module)} · ${fmtLength(module.width)} × ${fmtLength(module.height)} · ${module.shared ? `共享 · ${escapeHtml(module.owner || "")}` : "我的模块"}</small>
          </div>
          <button class="btn btn-small btn-primary" data-picker-add-module="${escapeHtml(module.id)}" type="button">＋ 添加</button>
        </div>`).join("")}
    </div>`;
  const modal = openDialog({
    eyebrow: "ADD MODULE",
    title: "添加模块到 Chip",
    body,
    wide: true,
    actions: [{ label: "取消", kind: "ghost", onClick: (close) => close() }],
  });
  const orientationSummary = modal.bodyEl.querySelector("#pickerOrientationSummary");
  const rotationButtons = Array.from(modal.bodyEl.querySelectorAll("[data-picker-rotation]"));
  const mirrorXInput = modal.bodyEl.querySelector("#pickerMirrorX");
  const mirrorYInput = modal.bodyEl.querySelector("#pickerMirrorY");
  const syncOrientationControls = () => {
    rotationButtons.forEach((button) => {
      button.classList.toggle("active", numberValue(button.dataset.pickerRotation) === pickerRotation);
    });
    if (orientationSummary) {
      const parts = [`旋转 ${pickerRotation}°`];
      if (pickerMirrorX) parts.push("X 镜像");
      if (pickerMirrorY) parts.push("Y 镜像");
      parts.push(pickerRotation % 180 === 90 ? "占地宽高互换" : "保持原始占地");
      orientationSummary.textContent = `当前方向：${parts.join(" · ")}`;
    }
  };
  rotationButtons.forEach((button) => {
    button.addEventListener("click", () => {
      pickerRotation = normalizeInstanceRotation(button.dataset.pickerRotation);
      syncOrientationControls();
    });
  });
  mirrorXInput?.addEventListener("change", () => {
    pickerMirrorX = Boolean(mirrorXInput.checked);
    syncOrientationControls();
  });
  mirrorYInput?.addEventListener("change", () => {
    pickerMirrorY = Boolean(mirrorYInput.checked);
    syncOrientationControls();
  });
  syncOrientationControls();
  modal.bodyEl.querySelectorAll("[data-picker-add-module]").forEach((button) => {
    button.addEventListener("click", async () => {
      const moduleId = button.dataset.pickerAddModule;
      if (!state.modules.some((module) => module.id === moduleId)) {
        toast("模块不存在，请刷新后重试。", "error");
        return;
      }
      button.disabled = true;
      button.textContent = "添加中…";
      modal.close();
      await addModuleToChip(moduleId, {
        rotation: pickerRotation,
        mirrorX: pickerMirrorX,
        mirrorY: pickerMirrorY,
      });
    });
  });
}

async function addModuleToChip(moduleId, options = {}) {
  if (state.editingModule?.id === moduleId && (state.moduleDirty || state.moduleSaving)) {
    await flushModuleSave();
    if (state.moduleDirty) return;
  }
  let chip = state.activeChip;
  const sourceModule = state.modules.find((entry) => entry.id === moduleId);
  if (!sourceModule) return toast("模块不存在。", "error");
  const rotation = normalizeInstanceRotation(options.rotation);
  const mirrorX = Boolean(options.mirrorX);
  const mirrorY = Boolean(options.mirrorY);
  const sourceFootprint = moduleFootprintSize(sourceModule, rotation);
  if (chip && !chip.editable) {
    if (!confirm(`当前 Chip“${chip.name}”是共享只读。\n是否复制一份到你的账户，并继续添加模块？`)) {
      return toast("未添加模块：当前 Chip 为只读。", "error");
    }
    try {
      if (state.chipDirty) await saveChipNow();
      const copy = await api(`/api/chips/${chip.id}/duplicate${projectScopedQuery()}`, { method: "POST" });
      await refreshChips();
      setActiveChipData(state.chips.find((entry) => entry.id === copy.id) || copy);
      chip = state.activeChip;
      renderChipPage();
      toast("已复制为你的 Chip，正在添加模块。", "success");
    } catch (error) {
      toast(`复制 Chip 失败：${errorText(error)}`, "error");
      return;
    }
  }
  if (!chip) {
    try {
      const width = Math.max(3000, Math.ceil((numberValue(sourceFootprint.width, 1000) * 2 + 400) / 100) * 100);
      const height = Math.max(2200, Math.ceil((numberValue(sourceFootprint.height, 1000) * 2 + 400) / 100) * 100);
      const created = await api(`/api/chips${projectScopedQuery()}`, {
        method: "POST",
        body: JSON.stringify({
          name: "Untitled Chip",
          description: "由模块加入操作自动创建",
          width,
          height,
          grid: 100,
          backgroundColor: "#F8FAFC",
          instances: [],
        }),
      });
      await refreshChips();
      setActiveChipData(state.chips.find((entry) => entry.id === created.id) || created);
      chip = state.activeChip;
    } catch (error) {
      toast(`自动创建 Chip 失败：${errorText(error)}`, "error");
      return;
    }
  }
  const module = state.modules.find((entry) => entry.id === moduleId);
  if (!module) return toast("模块不存在。", "error");
  const grid = Math.max(1, numberValue(chip.grid, 100));
  const { width, height } = moduleFootprintSize(module, rotation);
  if (width + grid * 2 > chip.width) chip.width = Math.ceil((width + grid * 4) / grid) * grid;
  if (height + grid * 2 > chip.height) chip.height = Math.ceil((height + grid * 4) / grid) * grid;
  const position = findPlacement(chip, width, height, grid);
  const moduleSnapshot = clone(module);
  ensureModuleDomainVoltages(moduleSnapshot);
  const instance = {
    id: uid("inst"),
    name: nextInstanceName(chip, module.name),
    moduleId: module.id,
    x: position.x,
    y: position.y,
    width,
    height,
    color: safeColor(module.color),
    rotation,
    mirrorX,
    mirrorY,
    scenario: "",
    module: moduleSnapshot,
  };
  chip.instances = chip.instances || [];
  chip.instances.push(instance);
  state.selectedInstanceIds = new Set([instance.id]);
  markChipDirty();
  renderChipPage();
  renderModuleList();
  requestAnimationFrame(fitChip);
  toast(`${instance.name} 已加入 Chip。`, "success");
}

function nextInstanceName(chip, moduleName) {
  const base = String(moduleName || "MODULE").trim().slice(0, 112) || "MODULE";
  const used = new Set((chip.instances || []).map((instance) => String(instance.name || "").toLowerCase()));
  let index = 0;
  let candidate = `${base}_${index}`;
  while (used.has(candidate.toLowerCase())) {
    index += 1;
    candidate = `${base}_${index}`;
  }
  return candidate;
}

function rectsOverlap(a, b, gap = 0) {
  return !(a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y);
}

function instanceRect(instance) {
  return {
    x: numberValue(instance.x),
    y: numberValue(instance.y),
    width: Math.max(0, numberValue(instance.width)),
    height: Math.max(0, numberValue(instance.height)),
  };
}

function findPlacementCollision(chip, candidates, excludeIds = new Set()) {
  const rects = Array.isArray(candidates) ? candidates : [candidates];
  const others = (chip?.instances || []).filter((instance) => !excludeIds.has(instance.id));
  for (const rect of rects) {
    for (const other of others) {
      if (rectsOverlap(rect, instanceRect(other))) return { other, rect };
    }
  }
  return null;
}

function overlappingInstanceIds(instances) {
  const ids = new Set();
  const list = instances || [];
  for (let index = 0; index < list.length; index += 1) {
    for (let next = index + 1; next < list.length; next += 1) {
      if (rectsOverlap(instanceRect(list[index]), instanceRect(list[next]))) {
        ids.add(list[index].id);
        ids.add(list[next].id);
      }
    }
  }
  return ids;
}

function firstOverlappingPair(instances) {
  const list = instances || [];
  for (let index = 0; index < list.length; index += 1) {
    for (let next = index + 1; next < list.length; next += 1) {
      if (rectsOverlap(instanceRect(list[index]), instanceRect(list[next]))) return [list[index], list[next]];
    }
  }
  return null;
}

function settleChipCollisions(chip) {
  if (!chip?.editable || !Array.isArray(chip.instances)) return false;
  const grid = Math.max(1, numberValue(chip.grid, 100));
  let changed = false;
  for (let move = 0; move < 500; move += 1) {
    const pair = firstOverlappingPair(chip.instances);
    if (!pair) break;
    const mover = pair[1];
    const width = Math.max(1, numberValue(mover.width, 1));
    const height = Math.max(1, numberValue(mover.height, 1));
    if (width + grid * 2 > numberValue(chip.width)) {
      chip.width = Math.ceil((width + grid * 2) / grid) * grid;
      changed = true;
    }
    if (height + grid * 2 > numberValue(chip.height)) {
      chip.height = Math.ceil((height + grid * 2) / grid) * grid;
      changed = true;
    }
    const placement = nearestStaticPlacement(chip, { ...instanceRect(mover), width, height }, new Set([mover.id]));
    if (placement) {
      const nextX = cleanPlacementValue(placement.x);
      const nextY = cleanPlacementValue(placement.y);
      if (mover.x !== nextX || mover.y !== nextY) {
        mover.x = nextX;
        mover.y = nextY;
        changed = true;
      }
      if (!findPlacementCollision(chip, instanceRect(mover), new Set([mover.id]))) continue;
    }
    const maxX = Math.max(0, numberValue(chip.width) - width);
    const bottom = (chip.instances || [])
      .filter((instance) => instance.id !== mover.id)
      .reduce((max, instance) => Math.max(max, numberValue(instance.y) + numberValue(instance.height)), 0);
    mover.x = cleanPlacementValue(clamp(0, 0, maxX));
    mover.y = cleanPlacementValue(Math.ceil((bottom + grid) / grid) * grid);
    chip.height = Math.max(numberValue(chip.height), numberValue(mover.y) + height + grid);
    changed = true;
  }
  return changed;
}

function rectGroupBounds(rects) {
  const list = rects.length ? rects : [{ x: 0, y: 0, width: 0, height: 0 }];
  return {
    x: Math.min(...list.map((rect) => rect.x)),
    y: Math.min(...list.map((rect) => rect.y)),
    width: Math.max(...list.map((rect) => rect.x + rect.width)) - Math.min(...list.map((rect) => rect.x)),
    height: Math.max(...list.map((rect) => rect.y + rect.height)) - Math.min(...list.map((rect) => rect.y)),
  };
}

function translatedRects(rects, dx, dy) {
  return rects.map((rect) => ({ ...rect, x: rect.x + dx, y: rect.y + dy }));
}

function clampPlacementDelta(chip, movingRects, dx, dy) {
  const bounds = rectGroupBounds(movingRects);
  return {
    dx: clamp(dx, -bounds.x, Math.max(0, chip.width - bounds.x - bounds.width)),
    dy: clamp(dy, -bounds.y, Math.max(0, chip.height - bounds.y - bounds.height)),
  };
}

function sweepOverlapInterval(startMin, startMax, delta, obstacleMin, obstacleMax) {
  if (Math.abs(delta) < PLACEMENT_EPSILON) {
    return startMax <= obstacleMin || obstacleMax <= startMin ? null : [0, 1];
  }
  const enter = (obstacleMin - startMax) / delta;
  const exit = (obstacleMax - startMin) / delta;
  return enter <= exit ? [enter, exit] : [exit, enter];
}

function translationHitForRect(rect, other, dx, dy) {
  if (rectsOverlap(rect, other)) return null;
  const xInterval = sweepOverlapInterval(rect.x, rect.x + rect.width, dx, other.x, other.x + other.width);
  const yInterval = sweepOverlapInterval(rect.y, rect.y + rect.height, dy, other.y, other.y + other.height);
  if (!xInterval || !yInterval) return null;
  const entry = Math.max(xInterval[0], yInterval[0]);
  const exit = Math.min(xInterval[1], yInterval[1]);
  if (entry > exit + PLACEMENT_EPSILON || exit <= PLACEMENT_EPSILON || entry >= 1 - PLACEMENT_EPSILON) return null;
  const startTime = clamp(entry, 0, 1);
  const available = Math.max(0, Math.min(1, exit) - startTime);
  const probe = Math.min(1, startTime + Math.max(PLACEMENT_EPSILON, Math.min(1e-5, available / 4)));
  if (probe >= 1 - PLACEMENT_EPSILON) return null;
  const probeRect = { ...rect, x: rect.x + dx * probe, y: rect.y + dy * probe };
  return rectsOverlap(probeRect, other) ? { other, t: startTime } : null;
}

function firstTranslationHit(rects, dx, dy, others) {
  let best = null;
  for (const rect of rects) {
    for (const other of others) {
      const otherRect = instanceRect(other);
      const hit = translationHitForRect(rect, otherRect, dx, dy);
      if (hit && (!best || hit.t < best.t)) best = hit;
      if (best?.t === 0) return best;
    }
  }
  return best;
}

function addPlacementCandidate(list, value, name = "", id = "") {
  if (!Number.isFinite(value)) return;
  const clean = Math.abs(value) < PLACEMENT_EPSILON ? 0 : Math.round(value * 1e6) / 1e6;
  const existing = list.find((candidate) => Math.abs(candidate.value - clean) < PLACEMENT_EPSILON);
  if (existing) {
    if (!existing.name && name) existing.name = name;
    if (!existing.id && id) existing.id = id;
    return;
  }
  list.push({ value: clean, name, id });
}

function cleanPlacementValue(value) {
  return Math.abs(value) < PLACEMENT_EPSILON ? 0 : Number(value.toFixed(6));
}

function resolveMovementDelta(chip, movingRects, desiredDx, desiredDy, excludeIds = new Set()) {
  const moving = movingRects.map((rect) => ({
    x: numberValue(rect.x),
    y: numberValue(rect.y),
    width: Math.max(0, numberValue(rect.width)),
    height: Math.max(0, numberValue(rect.height)),
  }));
  if (!moving.length) return { dx: 0, dy: 0, snapped: false, collisionName: "", collisionId: "" };
  const clamped = clampPlacementDelta(chip, moving, desiredDx, desiredDy);
  const others = (chip.instances || []).filter((instance) => !excludeIds.has(instance.id));
  const directRects = translatedRects(moving, clamped.dx, clamped.dy);
  const directCollision = findPlacementCollision(chip, directRects, excludeIds);
  const directPathHit = directCollision ? null : firstTranslationHit(moving, clamped.dx, clamped.dy, others);
  const clampedByChip = Math.abs(clamped.dx - desiredDx) > PLACEMENT_EPSILON || Math.abs(clamped.dy - desiredDy) > PLACEMENT_EPSILON;
  if (!directCollision && !directPathHit) {
    return {
      dx: cleanPlacementValue(clamped.dx),
      dy: cleanPlacementValue(clamped.dy),
      snapped: clampedByChip,
      collisionName: "",
      collisionId: "",
    };
  }

  const bounds = rectGroupBounds(moving);
  const minDx = -bounds.x;
  const maxDx = Math.max(0, chip.width - bounds.x - bounds.width);
  const minDy = -bounds.y;
  const maxDy = Math.max(0, chip.height - bounds.y - bounds.height);
  const xCandidates = [];
  const yCandidates = [];
  addPlacementCandidate(xCandidates, 0);
  addPlacementCandidate(yCandidates, 0);
  addPlacementCandidate(xCandidates, clamped.dx);
  addPlacementCandidate(yCandidates, clamped.dy);
  for (const rect of moving) {
    for (const other of others) {
      const otherRect = instanceRect(other);
      addPlacementCandidate(xCandidates, otherRect.x - (rect.x + rect.width), other.name, other.id);
      addPlacementCandidate(xCandidates, otherRect.x + otherRect.width - rect.x, other.name, other.id);
      addPlacementCandidate(yCandidates, otherRect.y - (rect.y + rect.height), other.name, other.id);
      addPlacementCandidate(yCandidates, otherRect.y + otherRect.height - rect.y, other.name, other.id);
    }
  }

  let best = null;
  let bestDistance = Infinity;
  for (const xCandidate of xCandidates) {
    const dx = clamp(xCandidate.value, minDx, maxDx);
    for (const yCandidate of yCandidates) {
      const dy = clamp(yCandidate.value, minDy, maxDy);
      const candidateRects = translatedRects(moving, dx, dy);
      if (findPlacementCollision(chip, candidateRects, excludeIds)) continue;
      if (firstTranslationHit(moving, dx, dy, others)) continue;
      const distance = (dx - clamped.dx) ** 2 + (dy - clamped.dy) ** 2;
      if (distance >= bestDistance - PLACEMENT_EPSILON) continue;
      bestDistance = distance;
      best = {
        dx,
        dy,
        collisionName: (Math.abs(dx - xCandidate.value) < PLACEMENT_EPSILON ? xCandidate.name : "")
          || (Math.abs(dy - yCandidate.value) < PLACEMENT_EPSILON ? yCandidate.name : ""),
        collisionId: (Math.abs(dx - xCandidate.value) < PLACEMENT_EPSILON ? xCandidate.id : "")
          || (Math.abs(dy - yCandidate.value) < PLACEMENT_EPSILON ? yCandidate.id : ""),
      };
    }
  }

  if (!best) {
    return {
      dx: 0,
      dy: 0,
      snapped: true,
      collisionName: directCollision?.other.name || directPathHit?.other.name || "",
      collisionId: directCollision?.other.id || directPathHit?.other.id || "",
    };
  }
  return {
    dx: cleanPlacementValue(best.dx),
    dy: cleanPlacementValue(best.dy),
    snapped: Math.abs(best.dx - clamped.dx) > PLACEMENT_EPSILON || Math.abs(best.dy - clamped.dy) > PLACEMENT_EPSILON || clampedByChip,
    collisionName: best.collisionName,
    collisionId: best.collisionId,
  };
}

function nearestStaticPlacement(chip, rect, excludeIds = new Set()) {
  const width = Math.max(0, numberValue(rect.width));
  const height = Math.max(0, numberValue(rect.height));
  const maxX = Math.max(0, chip.width - width);
  const maxY = Math.max(0, chip.height - height);
  const candidateRect = { x: numberValue(rect.x), y: numberValue(rect.y), width, height };
  if (!findPlacementCollision(chip, candidateRect, excludeIds)) return { x: candidateRect.x, y: candidateRect.y, snapped: false };

  const others = (chip.instances || []).filter((instance) => !excludeIds.has(instance.id));
  const xValues = [{ value: candidateRect.x, name: "" }];
  const yValues = [{ value: candidateRect.y, name: "" }];
  for (const other of others) {
    const otherRect = instanceRect(other);
    addPlacementCandidate(xValues, otherRect.x - width, other.name);
    addPlacementCandidate(xValues, otherRect.x + otherRect.width, other.name);
    addPlacementCandidate(yValues, otherRect.y - height, other.name);
    addPlacementCandidate(yValues, otherRect.y + otherRect.height, other.name);
  }

  let best = null;
  let bestDistance = Infinity;
  for (const xCandidate of xValues) {
    const x = clamp(xCandidate.value, 0, maxX);
    for (const yCandidate of yValues) {
      const y = clamp(yCandidate.value, 0, maxY);
      const candidate = { x, y, width, height };
      if (findPlacementCollision(chip, candidate, excludeIds)) continue;
      const distance = (x - candidateRect.x) ** 2 + (y - candidateRect.y) ** 2;
      if (distance >= bestDistance - PLACEMENT_EPSILON) continue;
      bestDistance = distance;
      best = { x: cleanPlacementValue(x), y: cleanPlacementValue(y), snapped: true };
    }
  }
  return best;
}

function placeResizedInstance(chip, instance, width, height) {
  if (!chip || !instance) return { moved: false };
  const grid = Math.max(1, numberValue(chip.grid, 100));
  const nextWidth = Math.max(1, numberValue(width, numberValue(instance.width, 1)));
  const nextHeight = Math.max(1, numberValue(height, numberValue(instance.height, 1)));
  const previousX = numberValue(instance.x);
  const previousY = numberValue(instance.y);
  if (nextWidth + grid * 2 > numberValue(chip.width, 0)) {
    chip.width = Math.ceil((nextWidth + grid * 2) / grid) * grid;
  }
  if (nextHeight + grid * 2 > numberValue(chip.height, 0)) {
    chip.height = Math.ceil((nextHeight + grid * 2) / grid) * grid;
  }
  instance.width = nextWidth;
  instance.height = nextHeight;
  const candidate = {
    x: clamp(previousX, 0, Math.max(0, numberValue(chip.width) - nextWidth)),
    y: clamp(previousY, 0, Math.max(0, numberValue(chip.height) - nextHeight)),
    width: nextWidth,
    height: nextHeight,
  };
  const placement = nearestStaticPlacement(chip, candidate, new Set([instance.id]));
  if (placement) {
    instance.x = cleanPlacementValue(placement.x);
    instance.y = cleanPlacementValue(placement.y);
    return { moved: instance.x !== previousX || instance.y !== previousY };
  }
  const others = (chip.instances || []).filter((entry) => entry.id !== instance.id);
  const bottom = others.length
    ? Math.max(...others.map((entry) => numberValue(entry.y) + numberValue(entry.height))) + grid
    : grid;
  instance.x = grid;
  instance.y = bottom;
  chip.height = Math.max(numberValue(chip.height), bottom + nextHeight + grid);
  return { moved: true };
}

function applyInstanceTransform(instance, patch = {}) {
  const chip = state.activeChip;
  if (!chip?.editable || !instance) return false;
  const previous = instanceTransform(instance);
  const nextRotation = normalizeInstanceRotation(patch.rotation ?? previous.rotation);
  const nextMirrorX = "mirrorX" in patch ? Boolean(patch.mirrorX) : previous.mirrorX;
  const nextMirrorY = "mirrorY" in patch ? Boolean(patch.mirrorY) : previous.mirrorY;
  const module = instance.module || state.modules.find((entry) => entry.id === instance.moduleId) || {};
  const baseWidth = numberValue(module.width, previous.rotation % 180 === 90 ? instance.height : instance.width);
  const baseHeight = numberValue(module.height, previous.rotation % 180 === 90 ? instance.width : instance.height);
  const nextSize = transformFootprintSize(baseWidth, baseHeight, nextRotation);
  instance.rotation = nextRotation;
  instance.mirrorX = nextMirrorX;
  instance.mirrorY = nextMirrorY;
  if (
    Math.abs(numberValue(instance.width) - nextSize.width) > 1e-6
    || Math.abs(numberValue(instance.height) - nextSize.height) > 1e-6
  ) {
    placeResizedInstance(chip, instance, nextSize.width, nextSize.height);
  }
  markChipDirty();
  return true;
}

function moveInstanceTo(instance, x, y) {
  const chip = state.activeChip;
  if (!chip) return null;
  const start = instanceRect(instance);
  const targetX = clamp(numberValue(x, instance.x), 0, Math.max(0, chip.width - start.width));
  const targetY = clamp(numberValue(y, instance.y), 0, Math.max(0, chip.height - start.height));
  const resolved = resolveMovementDelta(chip, [start], targetX - start.x, targetY - start.y, new Set([instance.id]));
  instance.x = cleanPlacementValue(start.x + resolved.dx);
  instance.y = cleanPlacementValue(start.y + resolved.dy);
  return { x: instance.x, y: instance.y, snapped: resolved.snapped, collisionName: resolved.collisionName, collisionId: resolved.collisionId };
}

function findPlacement(chip, width, height, grid) {
  const existing = (chip.instances || []).map((instance) => ({
    x: numberValue(instance.x),
    y: numberValue(instance.y),
    width: numberValue(instance.width),
    height: numberValue(instance.height),
  }));
  const step = Math.max(1, grid);
  const maxX = Math.max(step, chip.width - width);
  const maxY = Math.max(step, chip.height - height);
  for (let y = step; y <= maxY; y += step) {
    for (let x = step; x <= maxX; x += step) {
      const candidate = { x, y, width, height };
      if (!existing.some((rect) => rectsOverlap(candidate, rect, step * 0.35))) return { x, y };
    }
  }
  const bottom = existing.length ? Math.max(...existing.map((rect) => rect.y + rect.height)) + step : step;
  if (bottom + height > chip.height) chip.height = Math.ceil((bottom + height + grid * 2) / grid) * grid;
  return { x: step, y: bottom };
}

function displayFieldValue(field, instance, module, summary = null) {
  if (field === "instanceName") return instance.name || "";
  if (field === "moduleName") return module.name || "";
  if (field === "dimensions") return `${fmtLength(instance.width)} × ${fmtLength(instance.height)}`;
  if (field === "coordinates") return `${fmtCoord(instance.x)}, ${fmtCoord(instance.y)} µm`;
  if (field === "area") return fmtArea(numberValue(instance.width) * numberValue(instance.height));
  if (field === "power") return summary ? fmtPower(summary.peak) : "—";
  if (field === "density") {
    const area = numberValue(instance.width) * numberValue(instance.height) / 1_000_000;
    return area > 0 && summary ? `${(summary.peak / area).toFixed(2)} mW/mm²` : "—";
  }
  const entries = collectModuleEntries(module);
  if (field === "pvt") return uniquePowerLabels(entries.map((entry) => entry.pvt)).join(" / ") || "—";
  if (field === "scenario") return uniquePowerLabels(entries.map((entry) => entry.scenario)).join(" / ") || "—";
  if (field === "effectiveDate") return uniquePowerLabels(entries.map((entry) => entry.date)).sort().reverse().join(" / ") || "—";
  if (field.startsWith("custom:")) {
    const key = field.slice(7);
    return uniquePowerLabels(entries.map((entry) => entry.custom?.[key])).join(" / ") || "—";
  }
  return "";
}

function selectedDisplayFieldKeys(fields) {
  return displayFieldDefinitions().map((field) => field.key).filter((key) => fields.has(key));
}

function annotationGroupForField(field) {
  if (field === "instanceName" || field === "moduleName") return "name";
  if (field === "dimensions" || field === "area" || field === "coordinates") return "size";
  if (field === "power" || field === "density") return "power";
  if (field === "pvt" || field === "scenario" || field === "effectiveDate") return "meta";
  if (field.startsWith("custom:")) return "custom";
  return "other";
}

function annotationFieldLabel(field) {
  const definition = displayFieldDefinitions().find((entry) => entry.key === field);
  if (definition) return definition.label;
  return field.startsWith("custom:") ? field.slice(7) : field;
}

function collectAnnotationModel(fields, getValue) {
  const groups = { name: [], size: [], power: [], meta: [], custom: [], other: [] };
  const all = [];
  for (const field of fields) {
    const value = getValue(field);
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (!text) continue;
    const item = { field, label: annotationFieldLabel(field), value: text };
    const group = annotationGroupForField(field);
    (groups[group] || groups.other).push(item);
    all.push(item);
  }
  return { groups, all };
}

function annotationModeFor(width, height, labelSize = 13) {
  const scale = clamp(numberValue(labelSize, 13) / 13, 0.72, 2.4);
  if (width >= 136 * scale && height >= 78 * scale) return "full";
  if (width >= 72 * scale && height >= 30 * scale) return "compact";
  if (width >= 46 * scale && height >= 20 * scale) return "name";
  return "hidden";
}

function annotationModuleKey(instance, module = instance?.module || {}) {
  return instance?.moduleId || module?.id || module?.name || instance?.name || instance?.id || "";
}

function annotationDimensionOwners(instances) {
  const owners = new Map();
  for (const instance of instances) {
    const key = annotationModuleKey(instance);
    if (!key) continue;
    const area = numberValue(instance.width) * numberValue(instance.height);
    const current = owners.get(key);
    if (!current || area > current.area + 1e-9) owners.set(key, { id: instance.id, area });
  }
  return new Map(Array.from(owners, ([key, owner]) => [key, owner.id]));
}

function annotationTooltipText(model, extraTitle = "") {
  const lines = model.all.map((item) => `${item.label}: ${item.value}`);
  if (extraTitle) lines.push(extraTitle);
  return lines.join("\n");
}

function annotationLineHtml(text, primary = false) {
  return `<span class="${primary ? "instance-label-name annotation-line annotation-primary" : "instance-label-line annotation-line"}">${escapeHtml(text)}</span>`;
}

function buildInstanceAnnotation({
  fields = [],
  getValue = () => "",
  width = 0,
  height = 0,
  hideDimensions = false,
  enabled = true,
  badgeHtml = "",
  extraTitle = "",
} = {}) {
  const model = collectAnnotationModel(fields, getValue);
  const title = annotationTooltipText(model, extraTitle);
  const mode = enabled ? annotationModeFor(width, height, state.instanceLabelSize) : "hidden";
  if (mode === "hidden") return { html: "", title, mode };
  const groups = { ...model.groups, size: hideDimensions ? [] : model.groups.size };
  const compactItems = [];
  const seen = new Set();
  for (const item of [...groups.name, ...groups.power, ...groups.size, ...groups.meta, ...groups.custom, ...groups.other]) {
    const key = `${item.label}|${item.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    compactItems.push(item);
    if (compactItems.length >= 3) break;
  }
  const wrap = (body, modeClass) => `<div class="instance-label instance-annotations ${modeClass}" aria-hidden="true">${body}</div>`;

  if (mode === "name") {
    const nameItems = groups.name.length ? groups.name : compactItems.slice(0, 1);
    const text = nameItems.map((item) => item.value).join(" · ");
    if (!text && !badgeHtml) return { html: "", title, mode: "hidden" };
    return {
      mode,
      title,
      html: wrap(`<div class="annotation-zone annotation-compact has-content"><span class="instance-label-name annotation-line annotation-primary">${escapeHtml(text)}</span>${badgeHtml}</div>`, "name-only"),
    };
  }

  if (mode === "compact") {
    const text = compactItems.map((item) => item.value).join(" · ");
    if (!text && !badgeHtml) return { html: "", title, mode: "hidden" };
    return {
      mode,
      title,
      html: wrap(`<div class="annotation-zone annotation-compact has-content"><span class="instance-label-name annotation-line annotation-primary">${escapeHtml(text)}</span>${badgeHtml}</div>`, "compact"),
    };
  }

  const topItems = groups.name.slice(0, 2);
  const leftItems = groups.size.slice(0, 2);
  const rightItems = groups.power.slice(0, 2);
  const metaText = groups.meta.map((item) => item.value).join(" · ");
  const bottomItems = [];
  if (metaText) bottomItems.push(metaText);
  for (const item of groups.custom.slice(0, ANNOTATION_CUSTOM_LIMIT)) bottomItems.push(`${item.label}: ${item.value}`);
  for (const item of groups.other.slice(0, 2)) bottomItems.push(item.value);

  const labelSize = clamp(numberValue(state.instanceLabelSize, 13), 9, 28);
  const usableRows = Math.max(1, Math.floor(Math.max(1, height - 12) / (labelSize * 1.25)));
  const middleRows = Math.min(2, Math.max(leftItems.length, rightItems.length));
  const bottomLimit = Math.max(0, Math.min(bottomItems.length, usableRows - topItems.length - middleRows));
  const visibleBottom = bottomItems.slice(0, bottomLimit);

  const topBody = `${topItems.length ? `<span class="annotation-stack">${topItems.map((item, index) => annotationLineHtml(item.value, index === 0)).join("")}</span>` : ""}${badgeHtml}`;
  const topHtml = topItems.length || badgeHtml ? `<div class="annotation-zone annotation-top has-content">${topBody}</div>` : "";
  const leftHtml = leftItems.length ? `<div class="annotation-zone annotation-left has-content">${leftItems.map((item) => annotationLineHtml(item.value)).join("")}</div>` : "";
  const rightHtml = rightItems.length ? `<div class="annotation-zone annotation-right has-content">${rightItems.map((item) => annotationLineHtml(item.value)).join("")}</div>` : "";
  const bottomHtml = visibleBottom.length ? `<div class="annotation-zone annotation-bottom has-content">${visibleBottom.map((text) => annotationLineHtml(text)).join("")}</div>` : "";
  const body = `${topHtml}${leftHtml}${rightHtml}${bottomHtml}`;
  if (!body) return { html: "", title, mode: "hidden" };
  return { mode, title, html: wrap(body, "full") };
}

function instanceOrientationMarkHtml(transform) {
  if (!transform.rotation && !transform.mirrorX && !transform.mirrorY) return "";
  return '<span class="instance-orientation-mark" aria-hidden="true"></span>';
}

function compositeChildNodesHtml(module, depth = 0) {
  if (!module || module.kind !== "composite" || depth > 24) return "";
  const parentWidth = Math.max(1, numberValue(module.width, 1));
  const parentHeight = Math.max(1, numberValue(module.height, 1));
  return moduleChildren(module).map((child) => {
    const childModule = child?.module || {};
    const transform = instanceTransform(child);
    const footprintWidth = Math.max(1, numberValue(child?.width, 1));
    const footprintHeight = Math.max(1, numberValue(child?.height, 1));
    const rotated = transform.rotation % 180 === 90;
    const childNativeWidth = Math.max(1, numberValue(childModule.width, rotated ? footprintHeight : footprintWidth));
    const childNativeHeight = Math.max(1, numberValue(childModule.height, rotated ? footprintWidth : footprintHeight));
    const centerX = (numberValue(child?.x) + footprintWidth / 2) / parentWidth * 100;
    const centerY = (numberValue(child?.y) + footprintHeight / 2) / parentHeight * 100;
    const widthPercent = childNativeWidth / parentWidth * 100;
    const heightPercent = childNativeHeight / parentHeight * 100;
    const color = safeColor(child?.color || childModule.color);
    const nestedChildren = childModule.kind === "composite" ? compositeChildNodesHtml(childModule, depth + 1) : "";
    return `<span class="instance-child" style="left:${centerX}%;top:${centerY}%;width:${widthPercent}%;height:${heightPercent}%;background:${color};transform:${transformCss(transform)}">${nestedChildren}${instanceOrientationMarkHtml(transform)}</span>`;
  }).join("");
}

function renderChipStage() {
  const chip = state.activeChip;
  const stage = $("#chipStage");
  if (!chip) {
    stage.innerHTML = "";
    return;
  }
  const scale = state.chipScale || Math.min(1, 900 / Math.max(chip.width, 1));
  stage.style.width = `${Math.max(80, chip.width * scale)}px`;
  stage.style.height = `${Math.max(60, chip.height * scale)}px`;
  stage.style.backgroundSize = `${Math.max(4, numberValue(chip.grid, 100) * scale)}px ${Math.max(4, numberValue(chip.grid, 100) * scale)}px`;
  stage.style.backgroundImage = "radial-gradient(circle, #d7e0ec 1px, transparent 1px)";
  stage.style.setProperty("--instance-label-size", `${state.instanceLabelSize}px`);
  stage.style.setProperty("--instance-label-color", state.instanceLabelColor);
  const overlapIds = overlappingInstanceIds(chip.instances || []);
  const dimensionOwners = annotationDimensionOwners(chip.instances || []);
  const selectedFields = selectedDisplayFieldKeys(state.floorplanFields);
  const summaryCache = new Map();
  stage.innerHTML = (chip.instances || []).map((instance) => {
    const module = instance.module || {};
    const transform = instanceTransform(instance);
    const color = safeColor(instance.color || module.color);
    const left = numberValue(instance.x) * scale;
    const top = numberValue(instance.y) * scale;
    const width = Math.max(2, numberValue(instance.width) * scale);
    const height = Math.max(2, numberValue(instance.height) * scale);
    const rotated = transform.rotation % 180 === 90;
    const contentWidth = Math.max(2, width - 4);
    const contentHeight = Math.max(2, height - 4);
    const surfaceWidth = rotated ? contentHeight : contentWidth;
    const surfaceHeight = rotated ? contentWidth : contentHeight;
    const selected = state.selectedInstanceIds.has(instance.id);
    const classes = ["chip-instance"];
    if (selected) classes.push("selected");
    if (overlapIds.has(instance.id)) classes.push("overlap-existing");
    const dimensionKey = annotationModuleKey(instance, module);
    let summary = summaryCache.get(dimensionKey);
    if (!summary) {
      summary = moduleSummary(module);
      summaryCache.set(dimensionKey, summary);
    }
    const annotation = buildInstanceAnnotation({
      fields: selectedFields,
      getValue: (field) => displayFieldValue(field, instance, module, summary),
      width,
      height,
      hideDimensions: dimensionOwners.get(dimensionKey) !== instance.id,
      enabled: state.showInstanceLabels,
      extraTitle: [overlapIds.has(instance.id) ? "存在重叠" : "", `方向 ${instanceTransformLabel(transform)}`].filter(Boolean).join(" · "),
    });
    const baseTitle = `${instance.name} · ${module.name || "模块"} · ${fmtLength(instance.width)} × ${fmtLength(instance.height)} · 方向 ${instanceTransformLabel(transform)}${overlapIds.has(instance.id) ? " · 存在重叠" : ""}`;
    const children = compositeChildNodesHtml(module);
    return `<div class="${classes.join(" ")}" data-instance-id="${escapeHtml(instance.id)}" data-module-id="${escapeHtml(dimensionKey)}" title="${escapeHtml(annotation.title || baseTitle)}" style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;background:${color}">
      <div class="instance-surface" style="width:${surfaceWidth}px;height:${surfaceHeight}px;transform:${transformCss(transform)};background:${color}">
        ${children}
        ${instanceOrientationMarkHtml(transform)}
      </div>
      ${annotation.html}
    </div>`;
  }).join("");
  $("#zoomLabel").textContent = `${Math.round(scale * 100)}%`;
  applySelectionClasses();
}

function fitChip() {
  const chip = state.activeChip;
  const viewport = $("#chipViewport");
  if (!chip || !viewport) return;
  const availableWidth = Math.max(120, viewport.clientWidth - 42);
  const availableHeight = Math.max(100, viewport.clientHeight - 42);
  const scale = clamp(Math.min(availableWidth / chip.width, availableHeight / chip.height), 0.005, 4);
  state.chipScale = scale;
  renderChipStage();
}

function zoomChip(factor) {
  if (!state.activeChip) return;
  state.chipScale = clamp((state.chipScale || 0.1) * factor, 0.005, 5);
  renderChipStage();
}

function applySelectionClasses() {
  $$(".chip-instance", $("#chipStage")).forEach((node) => {
    node.classList.toggle("selected", state.selectedInstanceIds.has(node.dataset.instanceId));
  });
}

function selectedInstances() {
  const chip = state.activeChip;
  if (!chip) return [];
  return (chip.instances || []).filter((instance) => state.selectedInstanceIds.has(instance.id));
}

function setSelection(ids) {
  state.selectedInstanceIds = new Set(ids);
  applySelectionClasses();
  renderChipSelectionUI();
}

function toggleSelection(id) {
  if (state.selectedInstanceIds.has(id)) state.selectedInstanceIds.delete(id);
  else state.selectedInstanceIds.add(id);
  applySelectionClasses();
  renderChipSelectionUI();
}

function selectAllInstances() {
  const chip = state.activeChip;
  if (!chip) return;
  state.selectedInstanceIds = new Set((chip.instances || []).map((instance) => instance.id));
  applySelectionClasses();
  renderChipSelectionUI();
}

function renderChipSelectionUI() {
  const selected = selectedInstances();
  $("#selectionCount").textContent = selected.length ? `已选择 ${selected.length} 个` : "未选择";
  $("#inspectorSelectedBadge").textContent = String(selected.length);
  const composeButton = $("#saveSelectionBtn");
  composeButton.disabled = !state.activeChip?.editable || selected.length === 0;
  renderInstanceInspector(selected);
  renderLayerList();
  applySelectionClasses();
}

function renderInstanceInspector(selected) {
  const container = $("#instanceInspector");
  const chip = state.activeChip;
  if (!chip) {
    container.innerHTML = '<div class="inspector-empty">创建或选择一个 Chip 后，这里显示实例属性。</div>';
    return;
  }
  if (!selected.length) {
    const summary = chipSummary(chip);
    container.innerHTML = `
      <div class="inspector-card">
        <div class="inspector-card-head"><span class="inspector-card-title">Chip 摘要</span><span class="badge muted">${(chip.instances || []).length} 实例</span></div>
        <div class="inspector-card-body">
          <div class="inspector-info"><span>Chip</span><strong>${escapeHtml(chip.name)}</strong></div>
          <div class="inspector-info"><span>尺寸</span><strong>${fmtLength(chip.width)} × ${fmtLength(chip.height)}</strong></div>
          <div class="inspector-info"><span>电源域</span><strong>${summary.allDomains.length}</strong></div>
          <div class="inspector-info"><span>峰值功耗</span><strong>${summary.peak ? fmtPower(summary.peak) : "—"}</strong></div>
          <div class="readonly-note" style="margin-top:2px">点击实例查看坐标与功耗。Ctrl / Shift 点击、勾选实例列表，或空白拖拽均可多选。</div>
        </div>
      </div>`;
    return;
  }
  if (selected.length === 1) {
    const instance = selected[0];
    const module = instance.module || {};
    const summary = moduleSummary(module);
    const transform = instanceTransform(instance);
    const scenarioOptions = powerWorkScenarioNames(module, String(instance.scenario || "").trim());
    const disabled = chip.editable ? "" : "disabled";
    const libraryModule = state.modules.find((entry) => entry.id === instance.moduleId);
    const orphanModule = Boolean(instance.module && !libraryModule);
    container.innerHTML = `
      <div class="inspector-actions">
        ${chip.editable ? `<button class="btn btn-small" data-inspector-action="sync" type="button">同步模块</button>${orphanModule ? '<button class="btn btn-small" data-inspector-action="adopt" type="button" title="把这个实例的来源模块快照写入模块库，之后就能编辑功耗并自动同步">存入模块库</button>' : ""}<button class="btn btn-small" data-inspector-action="compose" type="button">存为大模块</button><button class="btn btn-small btn-danger-ghost" data-inspector-action="delete" type="button">删除</button>` : ""}
      </div>
      <div class="inspector-card">
        <div class="inspector-card-head">
          <span class="inspector-card-title"><span class="table-color" style="background:${safeColor(instance.color || module.color)}"></span>${escapeHtml(instance.name)}</span>
          <div class="inspector-card-tags">
            <span class="badge muted" title="当前旋转 / 镜像方向">${escapeHtml(instanceTransformLabel(transform))}</span>
            <span class="badge ${module.kind === "composite" ? "amber" : "muted"}">${moduleKindLabel(module)}</span>
          </div>
        </div>
        <div class="inspector-card-body">
          <label class="field"><span>实例名称</span><input id="instName" value="${escapeHtml(instance.name)}" maxlength="120" ${disabled} /></label>
          <div class="inspector-grid">
            <label class="field"><span>X (µm)</span><input id="instX" type="number" step="1" value="${numberValue(instance.x).toFixed(0)}" ${disabled} /></label>
            <label class="field"><span>Y (µm)</span><input id="instY" type="number" step="1" value="${numberValue(instance.y).toFixed(0)}" ${disabled} /></label>
          </div>
          <div class="inspector-grid">
            <label class="field"><span>旋转</span>
              <select id="instRotation" ${disabled}>
                ${INSTANCE_ROTATIONS.map((rotation) => `<option value="${rotation}" ${transform.rotation === rotation ? "selected" : ""}>${rotation}°</option>`).join("")}
              </select>
            </label>
            <div class="field"><span>镜像</span>
              <div class="inspector-mirror-row">
                <label class="toggle-line"><input id="instMirrorX" type="checkbox" ${transform.mirrorX ? "checked" : ""} ${disabled} /> X</label>
                <label class="toggle-line"><input id="instMirrorY" type="checkbox" ${transform.mirrorY ? "checked" : ""} ${disabled} /> Y</label>
              </div>
            </div>
          </div>
          <div class="inspector-grid">
            <div class="inspector-info"><span>尺寸</span><strong>${fmtLength(instance.width)} × ${fmtLength(instance.height)}</strong></div>
            <div class="inspector-info"><span>峰值</span><strong>${summary.peak ? fmtPower(summary.peak) : "—"}</strong></div>
          </div>
          <label class="field"><span>功耗 Scenario（仅此实例）</span>
            <select id="instScenario" ${disabled}>
              <option value="" ${String(instance.scenario || "").trim() ? "" : "selected"}>自动（峰值）</option>
              ${scenarioOptions.map((name) => `<option value="${escapeHtml(name)}" ${String(instance.scenario || "").trim().toLowerCase() === name.toLowerCase() ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}
            </select>
          </label>
          <div class="field"><span>实例颜色</span>${colorControlHtml({ value: instance.color || module.color, disabled, pickerAttributes: 'id="instColorPicker"', textAttributes: 'id="instColor"' })}</div>
          <div class="inspector-info"><span>来源模块</span><strong title="${escapeHtml(module.name || "")}">${escapeHtml(module.name || "缺失")}</strong>${orphanModule ? ' <span class="badge amber">未入库</span>' : ""}</div>
          <div class="inspector-info"><span>电源域</span><strong>${moduleDomains(module).length}</strong></div>
          <div class="domain-tags">${moduleDomains(module).map((domain) => `<span class="domain-tag">${escapeHtml(domain.name)}</span>`).join("") || "—"}</div>
          ${module.kind === "composite" ? `<div class="readonly-note">组合模块包含 ${moduleChildren(module).length} 个子实例快照。</div>` : ""}
        </div>
      </div>`;
    const updateStage = () => {
      renderChipStage();
      renderLayerList();
    };
    const nameInput = $("#instName");
    nameInput?.addEventListener("input", () => {
      instance.name = nameInput.value;
      markChipDirty();
      renderChipStage();
      renderLayerList();
    });
    $("#instX")?.addEventListener("change", (event) => {
      const nextX = clamp(numberValue(event.target.value, instance.x), 0, Math.max(0, chip.width - instance.width));
      const result = moveInstanceTo(instance, nextX, instance.y);
      event.target.value = instance.x.toFixed(0);
      if (result?.snapped) {
        event.target.classList.add("snapped-input");
        setTimeout(() => event.target.classList.remove("snapped-input"), 900);
      }
      markChipDirty();
      updateStage();
    });
    $("#instY")?.addEventListener("change", (event) => {
      const nextY = clamp(numberValue(event.target.value, instance.y), 0, Math.max(0, chip.height - instance.height));
      const result = moveInstanceTo(instance, instance.x, nextY);
      event.target.value = instance.y.toFixed(0);
      if (result?.snapped) {
        event.target.classList.add("snapped-input");
        setTimeout(() => event.target.classList.remove("snapped-input"), 900);
      }
      markChipDirty();
      updateStage();
    });
    $("#instRotation")?.addEventListener("change", (event) => {
      applyInstanceTransform(instance, { rotation: numberValue(event.target.value) });
      renderChipStage();
      renderChipSelectionUI();
    });
    $("#instMirrorX")?.addEventListener("change", (event) => {
      applyInstanceTransform(instance, { mirrorX: event.target.checked });
      renderChipStage();
      renderLayerList();
    });
    $("#instMirrorY")?.addEventListener("change", (event) => {
      applyInstanceTransform(instance, { mirrorY: event.target.checked });
      renderChipStage();
      renderLayerList();
    });
    $("#instScenario")?.addEventListener("change", (event) => {
      instance.scenario = event.target.value;
      markChipDirty();
      renderLayerList();
    });
    attachColorControl($(".color-control", container), {
      readOnly: !chip.editable,
      getValue: () => instance.color,
      setColor: (hex) => {
        instance.color = hex;
        renderChipStage();
        markChipDirty();
      },
    });
    container.querySelectorAll("[data-inspector-action]").forEach((button) => {
      button.addEventListener("click", () => handleInspectorAction(button.dataset.inspectorAction));
    });
    return;
  }
  const bounds = selectionBounds(selected);
  const entries = [];
  for (const instance of selected) entries.push(...collectModuleEntries(instance.module, instance.id));
  const summary = summarizeEntries(entries);
  container.innerHTML = `
    <div class="inspector-actions">
      ${chip.editable ? `<button class="btn btn-small btn-primary" data-inspector-action="compose" type="button">所选存为大模块</button><button class="btn btn-small btn-danger-ghost" data-inspector-action="delete" type="button">删除所选</button>` : ""}
      <button class="btn btn-small" data-inspector-action="clear" type="button">取消选择</button>
    </div>
    <div class="inspector-card">
      <div class="inspector-card-head"><span class="inspector-card-title">多选摘要</span><span class="badge accent">${selected.length} 个实例</span></div>
      <div class="inspector-card-body">
        <div class="inspector-info"><span>外包框</span><strong>${fmtLength(bounds.width)} × ${fmtLength(bounds.height)}</strong></div>
        <div class="inspector-info"><span>坐标</span><strong class="mono">${bounds.x.toFixed(0)}, ${bounds.y.toFixed(0)}</strong></div>
        <div class="inspector-info"><span>递归峰值</span><strong>${summary.peak ? fmtPower(summary.peak) : "—"}</strong></div>
        <div class="readonly-note">保存为大模块后，所选实例会冻结为一个可复用的组合模块。</div>
      </div>
    </div>`;
  container.querySelectorAll("[data-inspector-action]").forEach((button) => {
    button.addEventListener("click", () => handleInspectorAction(button.dataset.inspectorAction));
  });
}

function selectionBounds(instances) {
  const minX = Math.min(...instances.map((instance) => numberValue(instance.x)));
  const minY = Math.min(...instances.map((instance) => numberValue(instance.y)));
  const maxX = Math.max(...instances.map((instance) => numberValue(instance.x) + numberValue(instance.width)));
  const maxY = Math.max(...instances.map((instance) => numberValue(instance.y) + numberValue(instance.height)));
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

function renderLayerList() {
  const container = $("#layerList");
  const chip = state.activeChip;
  const instances = chip?.instances || [];
  $("#layerCount").textContent = `${instances.length} 个`;
  if (!instances.length) {
    container.innerHTML = '<div class="empty-state" style="padding:16px 8px"><p>暂无实例</p></div>';
    return;
  }
  container.innerHTML = instances.map((instance) => {
    const selected = state.selectedInstanceIds.has(instance.id);
    const direction = instanceTransformLabel(instance);
    return `<div class="layer-row ${selected ? "active" : ""}" data-layer-id="${escapeHtml(instance.id)}">
      <input type="checkbox" ${selected ? "checked" : ""} aria-label="选择 ${escapeHtml(instance.name)}" />
      <span class="layer-color" style="background:${safeColor(instance.color || instance.module?.color)}"></span>
      <div style="min-width:0"><div class="layer-name">${escapeHtml(instance.name)}</div><div class="layer-meta">${escapeHtml(instance.module?.name || "")} · ${escapeHtml(direction)}</div></div>
      <span class="layer-coord">${numberValue(instance.x).toFixed(0)},${numberValue(instance.y).toFixed(0)}</span>
    </div>`;
  }).join("");
  $$("[data-layer-id]", container).forEach((row) => {
    const id = row.dataset.layerId;
    const checkbox = $("input", row);
    checkbox.addEventListener("change", (event) => {
      event.stopPropagation();
      if (checkbox.checked) state.selectedInstanceIds.add(id);
      else state.selectedInstanceIds.delete(id);
      applySelectionClasses();
      renderChipSelectionUI();
    });
    row.addEventListener("click", (event) => {
      if (event.target === checkbox) return;
      setSelection([id]);
    });
  });
}

async function adoptInstanceModule() {
  const selected = selectedInstances();
  if (selected.length !== 1 || !state.activeChip?.editable) return;
  const instance = selected[0];
  const snapshot = instance.module;
  if (!snapshot || typeof snapshot !== "object") {
    toast("该实例没有模块快照，无法存入模块库。", "error");
    return;
  }
  const body = {
    name: snapshot.name || instance.name || "Imported module",
    description: snapshot.description || "",
    kind: snapshot.kind === "composite" ? "composite" : "leaf",
    width: numberValue(snapshot.width, instance.width),
    height: numberValue(snapshot.height, instance.height),
    color: safeColor(snapshot.color || instance.color),
    domains: Array.isArray(snapshot.domains) ? snapshot.domains : [],
    conditions: Array.isArray(snapshot.conditions) ? snapshot.conditions : [],
    composition: snapshot.composition && typeof snapshot.composition === "object" ? snapshot.composition : null,
  };
  try {
    const created = await api(`/api/modules${projectScopedQuery()}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    await refreshModules();
    instance.moduleId = created.id;
    instance.module = clone(created);
    const footprint = moduleFootprintSize(created, instance.rotation);
    placeResizedInstance(state.activeChip, instance, footprint.width, footprint.height);
    markChipDirty();
    await saveChipNow();
    renderChipStage();
    renderLayerList();
    renderChipSelectionUI();
    renderModuleList();
    toast(`“${created.name}”已存入模块库，可在左侧编辑功耗，改动会同步回这个 Chip。`, "success");
  } catch (error) {
    toast(`存入模块库失败：${errorText(error)}`, "error");
  }
}

function handleInspectorAction(action) {
  if (action === "compose") return saveSelectionAsModuleDialog();
  if (action === "adopt") return adoptInstanceModule();
  if (action === "clear") return setSelection([]);
  if (action === "delete") return deleteSelectedInstances();
  if (action === "sync") return syncSelectedInstanceModule();
}

async function syncSelectedInstanceModule() {
  const selected = selectedInstances();
  if (selected.length !== 1 || !state.activeChip?.editable) return;
  const instance = selected[0];
  if (!instance.moduleId) return toast("该实例没有来源模块 ID。", "error");
  try {
    const module = await api(`/api/modules/${instance.moduleId}`);
    ensureModuleDomainVoltages(module);
    instance.module = clone(module);
    const footprint = moduleFootprintSize(module, instance.rotation);
    placeResizedInstance(state.activeChip, instance, footprint.width, footprint.height);
    if (!instance.color) instance.color = safeColor(module.color);
    markChipDirty();
    renderChipPage();
    toast("实例已同步到模块库中的最新版本。", "success");
  } catch (error) {
    toast(`同步失败：${errorText(error)}`, "error");
  }
}

function deleteSelectedInstances() {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  const selected = selectedInstances();
  if (!selected.length) return;
  if (!confirm(`删除所选 ${selected.length} 个实例？`)) return;
  const ids = new Set(selected.map((instance) => instance.id));
  chip.instances = (chip.instances || []).filter((instance) => !ids.has(instance.id));
  state.selectedInstanceIds.clear();
  markChipDirty();
  renderChipPage();
}

function markChipDirty() {
  if (!state.activeChip?.editable) return;
  state.chipDirty = true;
  state.chipRevision += 1;
  updateChipDirtyBadge();
  clearTimeout(chipSaveTimer);
  chipSaveTimer = setTimeout(() => saveChipNow(), 500);
}

function chipRequestBody(chip) {
  return {
    name: chip.name,
    description: chip.description || "",
    width: numberValue(chip.width, 10000),
    height: numberValue(chip.height, 8000),
    grid: numberValue(chip.grid, 100),
    backgroundColor: safeColor(chip.backgroundColor, "#F8FAFC"),
    instances: (chip.instances || []).map((instance) => ({
      id: instance.id,
      name: instance.name,
      moduleId: instance.moduleId,
      x: numberValue(instance.x),
      y: numberValue(instance.y),
      width: numberValue(instance.width, 1),
      height: numberValue(instance.height, 1),
      color: safeColor(instance.color),
      rotation: normalizeInstanceRotation(instance.rotation),
      mirrorX: Boolean(instance.mirrorX),
      mirrorY: Boolean(instance.mirrorY),
      scenario: String(instance.scenario || "").trim(),
      module: instance.module || null,
    })),
    scenarioProfiles: chipScenarioProfiles(chip).map((profile) => ({
      id: String(profile.id || "").trim(),
      name: String(profile.name || "").trim() || "未命名方案",
      description: String(profile.description || "").trim(),
      assignments: Object.fromEntries(
        Object.entries(profile.assignments && typeof profile.assignments === "object" ? profile.assignments : {})
          .map(([instanceId, scenario]) => [String(instanceId || "").trim(), String(scenario || "").trim()])
          .filter(([instanceId, scenario]) => instanceId && scenario),
      ),
      createdAt: String(profile.createdAt || "").trim(),
      updatedAt: String(profile.updatedAt || "").trim(),
    })),
    activeScenarioProfileId: String(chip.activeScenarioProfileId || "").trim(),
  };
}

async function saveChipNow() {
  const chip = state.activeChip;
  if (!chip?.editable || !state.chipDirty) return;
  if (state.chipSaving) {
    state.chipSaveQueued = true;
    return;
  }
  clearTimeout(chipSaveTimer);
  const revision = state.chipRevision;
  state.chipSaving = true;
  updateChipDirtyBadge();
  try {
    const saved = await api(`/api/chips/${chip.id}`, {
      method: "PUT",
      body: JSON.stringify(chipRequestBody(chip)),
    });
    state.chips = state.chips.map((entry) => entry.id === saved.id ? saved : entry);
    if (state.activeChip?.id === saved.id) {
      state.activeChip.updatedAt = saved.updatedAt;
      state.activeChip.createdAt = saved.createdAt;
    }
    if (revision === state.chipRevision) state.chipDirty = false;
  } catch (error) {
    toast(`Chip 保存失败：${errorText(error)}`, "error");
  } finally {
    state.chipSaving = false;
    updateChipDirtyBadge();
    if (state.chipSaveQueued || (revision !== state.chipRevision && state.chipDirty)) {
      state.chipSaveQueued = false;
      setTimeout(() => saveChipNow(), 250);
    }
  }
}

async function toggleActiveChipShare() {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  try {
    if (state.chipDirty) await saveChipNow();
    const updated = await api(`/api/chips/${chip.id}/share`, {
      method: "POST",
      body: JSON.stringify({ shared: !chip.shared }),
    });
    await refreshChips();
    const source = state.chips.find((entry) => entry.id === updated.id) || updated;
    state.activeChip = clone(source);
    setActiveChipData(source);
    toast(updated.shared ? "Chip 已共享，所有登录用户可见且只读。" : "已取消共享。", "success");
    if (state.page === "workbench") renderWorkbench();
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function chipReferencedModules(chip) {
  const collected = new Map();
  const visit = (module) => {
    if (!module || typeof module !== "object") return;
    const key = typeof module.id === "string" && module.id ? module.id : `name:${module.name || ""}`;
    if (collected.has(key)) return;
    collected.set(key, module);
    for (const child of module.composition?.instances || []) visit(child.module);
  };
  for (const instance of chip?.instances || []) {
    const module = instance?.module && typeof instance.module === "object"
      ? instance.module
      : state.modules.find((entry) => entry.id === instance?.moduleId);
    visit(module);
  }
  return Array.from(collected.values());
}

function bundleModulePayload(module) {
  const copy = clone(module);
  for (const key of ["owner", "shared", "editable", "createdAt", "updatedAt", "projectId"]) delete copy[key];
  return copy;
}

function exportActiveChip() {
  const chip = state.activeChip;
  if (!chip) return;
  const copy = clone(chip);
  delete copy.owner;
  delete copy.shared;
  delete copy.editable;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.id;
  for (const instance of copy.instances || []) {
    if (!instance.moduleId && instance.module?.id) instance.moduleId = instance.module.id;
  }
  const modules = chipReferencedModules(chip).map(bundleModulePayload);
  downloadJson(`${safeFilename(chip.name)}.chip.json`, {
    format: "fp-power-2d/chip-bundle",
    version: 2,
    exportedAt: new Date().toISOString(),
    chip: copy,
    modules,
  });
  toast(`已导出 Chip“${chip.name}”和它引用的 ${modules.length} 个模块。`, "success");
}

async function duplicateActiveChip() {
  const chip = state.activeChip;
  if (!chip) return;
  try {
    if (state.chipDirty) await saveChipNow();
    const copy = await api(`/api/chips/${chip.id}/duplicate${projectScopedQuery()}`, { method: "POST" });
    await refreshChips();
    setActiveChipData(copy);
    await goToPage("workbench", { force: true });
    toast("Chip 已复制。", "success");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

async function deleteActiveChip() {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  if (!confirm(`删除 Chip“${chip.name}”？模块库不会受影响。`)) return;
  try {
    await api(`/api/chips/${chip.id}`, { method: "DELETE" });
    state.chipDirty = false;
    await refreshChips();
    const next = state.chips.find((entry) => entry.editable) || state.chips[0] || null;
    setActiveChipData(next);
    await goToPage("workbench", { force: true });
    toast("Chip 已删除。", "success");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function editChipSettings() {
  const chip = state.activeChip;
  if (!chip?.editable) return;
  openFormDialog({
    eyebrow: "CHIP PROPERTIES",
    title: "Chip 属性",
    fields: [
      { id: "editChipName", label: "Chip 名称", value: chip.name, span: 2, maxlength: 160 },
      { id: "editChipWidth", label: "X 尺寸 (µm)", type: "number", value: chip.width, min: 1, step: 100 },
      { id: "editChipHeight", label: "Y 尺寸 (µm)", type: "number", value: chip.height, min: 1, step: 100 },
      { id: "editChipGrid", label: "网格 (µm)", type: "number", value: chip.grid, min: 1, step: 10 },
      { id: "editChipBg", label: "画布背景", type: "color", value: safeColor(chip.backgroundColor, "#F8FAFC") },
      { id: "editChipDescription", label: "描述", type: "textarea", value: chip.description || "", span: 2, maxlength: 4000 },
    ],
    submitLabel: "应用",
    onSubmit: async (values) => {
      const name = values.editChipName.trim();
      if (!name) throw new Error("请填写 Chip 名称");
      chip.name = name;
      chip.description = values.editChipDescription.trim();
      chip.width = Math.max(1, numberValue(values.editChipWidth, chip.width));
      chip.height = Math.max(1, numberValue(values.editChipHeight, chip.height));
      chip.grid = Math.max(1, numberValue(values.editChipGrid, chip.grid));
      chip.backgroundColor = safeColor(values.editChipBg, "#F8FAFC");
      markChipDirty();
      renderChipPage();
      await saveChipNow();
    },
  });
}

function saveSelectionAsModuleDialog() {
  const chip = state.activeChip;
  const selected = selectedInstances();
  if (!chip?.editable || !selected.length) return;
  const bounds = selectionBounds(selected);
  const defaultName = selected.length === 1 ? `${selected[0].module?.name || selected[0].name} Macro` : `${chip.name} Selection`;
  openFormDialog({
    eyebrow: "COMPOSE MODULE",
    title: "把所选实例保存为组合模块",
    fields: [
      { id: "macroName", label: "新模块名称", value: defaultName, span: 2, maxlength: 160 },
      { id: "macroColor", label: "模块颜色", type: "color", value: PALETTE[(state.modules.length + 2) % PALETTE.length] },
      { id: "macroDescription", label: "描述", value: `由 ${chip.name} 的 ${selected.length} 个实例组合而成`, span: 2, maxlength: 4000 },
    ],
    bodyPrefix: `<div class="readonly-note" style="margin-bottom:14px">外包框 ${fmtLength(bounds.width)} × ${fmtLength(bounds.height)}，子实例快照会随组合模块一起保存，可继续放入更高层级 Chip。</div>`,
    submitLabel: "创建组合模块",
    onSubmit: async (values) => {
      const name = values.macroName.trim();
      if (!name) throw new Error("请填写模块名称");
      const body = {
        name,
        description: values.macroDescription.trim(),
        kind: "composite",
        width: bounds.width,
        height: bounds.height,
        color: values.macroColor,
        domains: [],
        conditions: [],
        composition: {
          sourceChipName: chip.name,
          instances: selected.map((instance) => ({
            id: uid("ci"),
            name: instance.name,
            moduleId: instance.moduleId,
            x: numberValue(instance.x) - bounds.x,
            y: numberValue(instance.y) - bounds.y,
            width: numberValue(instance.width),
            height: numberValue(instance.height),
            color: safeColor(instance.color || instance.module?.color),
            rotation: normalizeInstanceRotation(instance.rotation),
            mirrorX: Boolean(instance.mirrorX),
            mirrorY: Boolean(instance.mirrorY),
            scenario: String(instance.scenario || "").trim(),
            module: instance.module || null,
          })),
        },
      };
      const created = await api(`/api/modules${projectScopedQuery()}`, { method: "POST", body: JSON.stringify(body) });
      await refreshModules();
      renderModuleList();
      toast(`组合模块“${created.name}”已加入模块库。`, "success");
    },
  });
}

function saveChipAsModuleDialog() {
  const chip = state.activeChip;
  if (!chip?.editable || !(chip.instances || []).length) return;
  openFormDialog({
    eyebrow: "WHOLE CHIP → MODULE",
    title: "把整个 Chip 保存为可复用模块",
    fields: [
      { id: "chipMacroName", label: "新模块名称", value: `${chip.name} Macro`, span: 2, maxlength: 160 },
      { id: "chipMacroColor", label: "模块颜色", type: "color", value: PALETTE[state.modules.length % PALETTE.length] },
      { id: "chipMacroDescription", label: "描述", value: `由 ${chip.name} 完整层级冻结而成`, span: 2, maxlength: 4000 },
    ],
    bodyPrefix: `<div class="readonly-note" style="margin-bottom:14px">Chip 尺寸 ${fmtLength(chip.width)} × ${fmtLength(chip.height)}，${chip.instances.length} 个实例将作为子模块快照进入更高层级。</div>`,
    submitLabel: "创建模块",
    onSubmit: async (values) => {
      const name = values.chipMacroName.trim();
      if (!name) throw new Error("请填写模块名称");
      const body = {
        name,
        description: values.chipMacroDescription.trim(),
        kind: "composite",
        width: numberValue(chip.width),
        height: numberValue(chip.height),
        color: values.chipMacroColor,
        domains: [],
        conditions: [],
        composition: {
          sourceChipName: chip.name,
          instances: (chip.instances || []).map((instance) => ({
            id: uid("ci"),
            name: instance.name,
            moduleId: instance.moduleId,
            x: numberValue(instance.x),
            y: numberValue(instance.y),
            width: numberValue(instance.width),
            height: numberValue(instance.height),
            color: safeColor(instance.color || instance.module?.color),
            rotation: normalizeInstanceRotation(instance.rotation),
            mirrorX: Boolean(instance.mirrorX),
            mirrorY: Boolean(instance.mirrorY),
            scenario: String(instance.scenario || "").trim(),
            module: instance.module || null,
          })),
        },
      };
      const created = await api(`/api/modules${projectScopedQuery()}`, { method: "POST", body: JSON.stringify(body) });
      await refreshModules();
      renderModuleList();
      toast(`“${created.name}”已加入模块库，可在任意 Chip 中继续复用。`, "success");
    },
  });
}

async function importChipFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (state.chipDirty) await saveChipNow();
    const raw = JSON.parse(await file.text());
    const chips = Array.isArray(raw) ? raw : (raw.chips || (raw.chip ? [raw.chip] : []));
    const modules = !Array.isArray(raw) && Array.isArray(raw.modules) ? raw.modules : [];
    if (!Array.isArray(chips) || !chips.length) throw new Error("JSON 中没有可导入的 Chip");
    const created = await api(`/api/chips/import${projectScopedQuery()}`, {
      method: "POST",
      body: JSON.stringify({ chips, modules }),
    });
    if (!created.length) throw new Error("没有 Chip 通过校验，请检查 JSON 格式");
    await Promise.all([refreshChips(), refreshModules()]);
    setActiveChipData(created[0]);
    await goToPage("workbench", { force: true });
    toast(
      modules.length
        ? `已导入 ${created.length} 个 Chip 和 ${modules.length} 个模块，可直接编辑模块功耗。`
        : `已导入 ${created.length} 个 Chip。若来源模块不在模块库，请在实例面板点「存入模块库」。`,
      "success",
    );
  } catch (error) {
    toast(`导入失败：${errorText(error)}`, "error");
  }
}

function handleStagePointerDown(event) {
  if (event.button !== 0) return;
  const chip = state.activeChip;
  if (!chip) return;
  const stage = $("#chipStage");
  const instanceNode = event.target.closest(".chip-instance");
  const additive = event.ctrlKey || event.metaKey || event.shiftKey;
  if (instanceNode) {
    const id = instanceNode.dataset.instanceId;
    if (additive) {
      toggleSelection(id);
      if (!state.selectedInstanceIds.has(id)) return;
    } else if (!state.selectedInstanceIds.has(id)) {
      setSelection([id]);
    } else {
      applySelectionClasses();
      renderChipSelectionUI();
    }
    if (!chip.editable) return;
    const selected = selectedInstances();
    if (!selected.length) return;
    event.preventDefault();
    dragState = {
      type: "drag",
      startClientX: event.clientX,
      startClientY: event.clientY,
      startInstances: selected.map((instance) => ({
        id: instance.id,
        x: numberValue(instance.x),
        y: numberValue(instance.y),
        width: numberValue(instance.width),
        height: numberValue(instance.height),
      })),
      moved: false,
      changed: false,
      collisionName: "",
      collisionId: "",
      snapped: false,
      additive,
    };
    $$(".chip-instance.drag-blocked, .chip-instance.collision-target", stage).forEach((node) => {
      node.classList.remove("drag-blocked", "collision-target");
    });
    $$(".chip-instance.selected", stage).forEach((node) => node.classList.add("dragging"));
    return;
  }
  if (!additive) {
    state.selectedInstanceIds.clear();
    applySelectionClasses();
    renderChipSelectionUI();
  }
  const rect = stage.getBoundingClientRect();
  const scale = state.chipScale || 1;
  const x = (event.clientX - rect.left) / scale;
  const y = (event.clientY - rect.top) / scale;
  const marquee = document.createElement("div");
  marquee.className = "marquee";
  marquee.style.left = `${x * scale}px`;
  marquee.style.top = `${y * scale}px`;
  marquee.style.width = "0px";
  marquee.style.height = "0px";
  stage.append(marquee);
  dragState = { type: "marquee", startX: x, startY: y, additive, marquee, moved: false };
  event.preventDefault();
}

function handleStagePointerMove(event) {
  if (!dragState) {
    const stage = $("#chipStage");
    if (state.page === "workbench" && stage && stage.contains(event.target) && state.chipScale) {
      const rect = stage.getBoundingClientRect();
      const x = (event.clientX - rect.left) / state.chipScale;
      const y = (event.clientY - rect.top) / state.chipScale;
      $("#canvasCursorLabel").textContent = `x ${x.toFixed(0)} / y ${y.toFixed(0)}`;
    }
    return;
  }
  const chip = state.activeChip;
  if (!chip) return;
  const scale = state.chipScale || 1;
  if (dragState.type === "drag") {
    let dx = (event.clientX - dragState.startClientX) / scale;
    let dy = (event.clientY - dragState.startClientY) / scale;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) dragState.moved = true;
    const group = {
      minX: Math.min(...dragState.startInstances.map((instance) => instance.x)),
      minY: Math.min(...dragState.startInstances.map((instance) => instance.y)),
      maxX: Math.max(...dragState.startInstances.map((instance) => instance.x + instance.width)),
      maxY: Math.max(...dragState.startInstances.map((instance) => instance.y + instance.height)),
    };
    dx = clamp(dx, -group.minX, Math.max(0, chip.width - group.maxX));
    dy = clamp(dy, -group.minY, Math.max(0, chip.height - group.maxY));
    const grid = Math.max(1, numberValue(chip.grid, 100));
    if (state.snapToGrid && !event.altKey) {
      dx = Math.round(dx / grid) * grid;
      dy = Math.round(dy / grid) * grid;
      dx = clamp(dx, -group.minX, Math.max(0, chip.width - group.maxX));
      dy = clamp(dy, -group.minY, Math.max(0, chip.height - group.maxY));
    }
    const movingIds = new Set(dragState.startInstances.map((instance) => instance.id));
    const resolved = resolveMovementDelta(chip, dragState.startInstances, dx, dy, movingIds);
    const proposed = dragState.startInstances.map((start) => ({
      ...start,
      x: start.x + resolved.dx,
      y: start.y + resolved.dy,
    }));
    dragState.collisionName = resolved.collisionName || "";
    dragState.snapped = resolved.snapped;
    let changed = false;
    for (const next of proposed) {
      const instance = chip.instances.find((entry) => entry.id === next.id);
      if (!instance) continue;
      if (instance.x !== next.x || instance.y !== next.y) changed = true;
      instance.x = next.x;
      instance.y = next.y;
      const node = $(`.chip-instance[data-instance-id="${CSS.escape(instance.id)}"]`);
      if (node) {
        node.style.left = `${instance.x * scale}px`;
        node.style.top = `${instance.y * scale}px`;
        node.classList.toggle("drag-blocked", resolved.snapped);
      }
    }
    dragState.changed = dragState.changed || changed;
    const collisionTargetId = resolved.snapped ? resolved.collisionId : "";
    $$(".chip-instance", $("#chipStage")).forEach((node) => {
      node.classList.toggle("collision-target", Boolean(collisionTargetId) && node.dataset.instanceId === collisionTargetId);
    });
    if (dragState.startInstances.length === 1) {
      const instance = chip.instances.find((entry) => entry.id === dragState.startInstances[0].id);
      if (instance && $("#instX")) $("#instX").value = instance.x.toFixed(0);
      if (instance && $("#instY")) $("#instY").value = instance.y.toFixed(0);
    }
    $("#canvasCursorLabel").textContent = resolved.snapped
      ? (resolved.collisionName ? `已停在 ${resolved.collisionName} 边界` : "已停在 Chip 边界")
      : `Δ ${resolved.dx.toFixed(0)} / ${resolved.dy.toFixed(0)}`;
    event.preventDefault();
  } else if (dragState.type === "marquee") {
    const rect = $("#chipStage").getBoundingClientRect();
    const scaleNow = state.chipScale || 1;
    const x = clamp((event.clientX - rect.left) / scaleNow, 0, chip.width);
    const y = clamp((event.clientY - rect.top) / scaleNow, 0, chip.height);
    const left = Math.min(dragState.startX, x);
    const top = Math.min(dragState.startY, y);
    const width = Math.abs(x - dragState.startX);
    const height = Math.abs(y - dragState.startY);
    if (width > 2 || height > 2) dragState.moved = true;
    dragState.endX = x;
    dragState.endY = y;
    dragState.marquee.style.left = `${left * scaleNow}px`;
    dragState.marquee.style.top = `${top * scaleNow}px`;
    dragState.marquee.style.width = `${width * scaleNow}px`;
    dragState.marquee.style.height = `${height * scaleNow}px`;
    event.preventDefault();
  }
}

function handleStagePointerUp(event) {
  if (!dragState) return;
  const drag = dragState;
  dragState = null;
  $$(".chip-instance.dragging, .chip-instance.drag-blocked, .chip-instance.collision-target").forEach((node) => {
    node.classList.remove("dragging", "drag-blocked", "collision-target");
  });
  if (drag.type === "drag") {
    if (drag.moved && drag.changed) {
      markChipDirty();
      renderChipStage();
      renderLayerList();
    }
    $("#canvasCursorLabel").textContent = "x — / y —";
    return;
  }
  if (drag.type === "marquee") {
    drag.marquee.remove();
    if (drag.moved) {
      const x1 = Math.min(drag.startX, drag.endX ?? drag.startX);
      const y1 = Math.min(drag.startY, drag.endY ?? drag.startY);
      const x2 = Math.max(drag.startX, drag.endX ?? drag.startX);
      const y2 = Math.max(drag.startY, drag.endY ?? drag.startY);
      const ids = (state.activeChip?.instances || [])
        .filter((instance) => !(
          numberValue(instance.x) + numberValue(instance.width) < x1
          || numberValue(instance.x) > x2
          || numberValue(instance.y) + numberValue(instance.height) < y1
          || numberValue(instance.y) > y2
        ))
        .map((instance) => instance.id);
      if (drag.additive) ids.forEach((id) => state.selectedInstanceIds.add(id));
      else state.selectedInstanceIds = new Set(ids);
      applySelectionClasses();
      renderChipSelectionUI();
    }
  }
  $("#canvasCursorLabel").textContent = "x — / y —";
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

function renderSettingsPage() {
  const isAdmin = state.user?.role === "admin";
  const badge = $("#configPermissionBadge");
  const hint = $("#configPermissionHint");
  if (badge) {
    badge.textContent = isAdmin ? "管理员可编辑" : "只读";
    badge.className = `badge ${isAdmin ? "accent" : "muted"}`;
  }
  if (hint) {
    hint.textContent = isAdmin
      ? "电源域、PVT、Scenario 与扩展字段由所有项目共享；你以管理员身份编辑，修改会立即对所有项目生效。"
      : "电源域、PVT、Scenario 与扩展字段由所有项目共享；只有管理员可以修改，普通成员仅可查看和引用。";
  }
  $("#newPropertyKeyBtn").disabled = !isAdmin;
  $$("[data-config-add]").forEach((button) => { button.disabled = !isAdmin; });
  renderBaseConfig();
  renderPropertyKeys();
  if (!ACCOUNT_UI_ENABLED) {
    $("#adminCard").hidden = true;
    return;
  }
  renderAccountCard();
  if (state.user?.role === "admin" && state.authMode === "local") {
    $("#adminCard").hidden = false;
    refreshAdminUsers();
  } else {
    $("#adminCard").hidden = true;
  }
}

function baseConfigValues(kind) {
  if (kind === "domain") return state.baseConfig.domains || [];
  if (kind === "pvt") return state.baseConfig.pvts || [];
  return state.baseConfig.scenarios || [];
}

function renderBaseConfig() {
  const isAdmin = state.user?.role === "admin";
  for (const [kind, meta] of Object.entries(CONFIG_KIND_META)) {
    const container = $(`#${meta.listId}`);
    if (!container) continue;
    const values = baseConfigValues(kind);
    if (!values.length) {
      container.innerHTML = `<div class="empty-state" style="padding:22px 12px"><h4>暂无${escapeHtml(meta.label)}</h4><p>点击右上角新增。</p></div>`;
      continue;
    }
    container.innerHTML = values.map((option) => `
      <div class="config-option-row">
        <span class="module-color" style="background:${meta.color};min-height:32px"></span>
        <div class="config-option-copy">
          <strong>${escapeHtml(option.name)}</strong>
          <small>${escapeHtml(kind === "domain" ? `${fmtVoltage(option.voltage)} · ${option.description || "未填写说明"}` : (option.description || "未填写说明"))}</small>
        </div>
        ${isAdmin ? `<div class="key-actions">
          <button class="btn btn-small" data-config-edit="${escapeHtml(option.id)}" type="button">编辑</button>
          <button class="icon-delete" data-config-delete="${escapeHtml(option.id)}" type="button" title="删除">×</button>
        </div>` : '<span class="badge muted">全局只读</span>'}
      </div>`).join("");
    $$("[data-config-edit]", container).forEach((button) => {
      button.addEventListener("click", () => {
        const option = values.find((entry) => entry.id === button.dataset.configEdit);
        if (option) configOptionDialog(kind, option);
      });
    });
    $$("[data-config-delete]", container).forEach((button) => {
      button.addEventListener("click", () => deleteConfigOption(kind, button.dataset.configDelete));
    });
  }
}

function configOptionDialog(kind, existing = null) {
  if (state.user?.role !== "admin") return toast("全局配置仅管理员可编辑。", "error");
  const meta = CONFIG_KIND_META[kind];
  if (!meta) return;
  openFormDialog({
    eyebrow: existing ? `EDIT ${kind.toUpperCase()}` : `NEW ${kind.toUpperCase()}`,
    title: existing ? `编辑${meta.label}` : `新增${meta.label}`,
    fields: [
      { id: "configName", label: `${meta.label} 名称`, value: existing?.name || "", maxlength: 120, span: 2 },
      ...(kind === "domain" ? [{ id: "configVoltage", label: "电压 (V)", type: "number", value: existing?.voltage ?? 0.8, min: 0.001, step: 0.001 }] : []),
      { id: "configSort", label: "排序", type: "number", value: existing?.sortOrder || 0, step: 1 },
      { id: "configDescription", label: "说明", type: "textarea", value: existing?.description || "", span: 2, maxlength: 500 },
    ],
    submitLabel: existing ? "保存" : "新增",
    onSubmit: async (values) => {
      const name = values.configName.trim();
      if (!name) throw new Error(`请填写${meta.label}名称`);
      const voltage = kind === "domain" ? numberValue(values.configVoltage, 0) : 0;
      if (kind === "domain" && voltage <= 0) throw new Error("电源域电压必须大于 0");
      const body = {
        name,
        description: values.configDescription.trim(),
        voltage,
        sortOrder: Math.trunc(numberValue(values.configSort, 0)),
      };
      if (existing) {
        await api(`/api/config/base/${kind}/${existing.id}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        await api(`/api/config/base/${kind}`, { method: "POST", body: JSON.stringify(body) });
      }
      await refreshBaseConfig();
      renderBaseConfig();
      if (state.editingModule) renderModuleEditor();
      toast(existing ? `${meta.label}已更新。` : `${meta.label}已新增。`, "success");
    },
  });
}

async function deleteConfigOption(kind, id) {
  if (state.user?.role !== "admin") return toast("全局配置仅管理员可编辑。", "error");
  const meta = CONFIG_KIND_META[kind];
  const option = baseConfigValues(kind).find((entry) => entry.id === id);
  if (!meta || !option) return;
  if (!confirm(`删除${meta.label}“${option.name}”？已有模块中的同名配置会作为历史值保留。`)) return;
  try {
    await api(`/api/config/base/${kind}/${id}`, { method: "DELETE" });
    await refreshBaseConfig();
    renderBaseConfig();
    if (state.editingModule) renderModuleEditor();
    toast(`${meta.label}已删除。`, "success");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function renderPropertyKeys() {
  const container = $("#propertyKeyList");
  const isAdmin = state.user?.role === "admin";
  if (!state.keys.length) {
    container.innerHTML = `<div class="empty-state" style="padding:28px 10px"><h4>还没有扩展字段</h4><p>扩展字段是功耗条目的 KEY-VALUE。KEY 只能在这里维护，模块编辑器只负责填 VALUE。</p></div>`;
    return;
  }
  container.innerHTML = state.keys.map((key) => `
    <div class="key-row">
      <div>
        <div class="key-title"><strong>${escapeHtml(key.key)}</strong><span class="badge muted">${escapeHtml(key.type)}</span></div>
        <div class="key-desc">${escapeHtml(key.label || key.key)}${key.description ? ` · ${escapeHtml(key.description)}` : ""}</div>
      </div>
      ${isAdmin ? `<div class="key-actions">
        <button class="btn btn-small" data-edit-key="${escapeHtml(key.id)}" type="button">编辑</button>
        <button class="icon-delete" data-delete-key="${escapeHtml(key.id)}" type="button" title="删除字段">×</button>
      </div>` : '<span class="badge muted">全局只读</span>'}
    </div>`).join("");
  $$("[data-edit-key]", container).forEach((button) => {
    button.addEventListener("click", () => {
      const key = state.keys.find((entry) => entry.id === button.dataset.editKey);
      if (key) propertyKeyDialog(key);
    });
  });
  $$("[data-delete-key]", container).forEach((button) => {
    button.addEventListener("click", () => deletePropertyKey(button.dataset.deleteKey));
  });
}

function propertyKeyDialog(existing = null) {
  if (state.user?.role !== "admin") return toast("扩展字段 KEY 仅管理员可在配置页面维护。", "error");
  openFormDialog({
    eyebrow: existing ? "EDIT KEY" : "NEW KEY",
    title: existing ? "编辑扩展字段" : "新增扩展字段",
    fields: [
      { id: "keyName", label: "KEY", value: existing?.key || "", maxlength: 80, help: "字母或下划线开头，可包含数字、点、空格与 -" },
      { id: "keyLabel", label: "显示名称", value: existing?.label || "", maxlength: 120 },
      {
        id: "keyType",
        label: "值类型",
        type: "select",
        value: existing?.type || "text",
        options: [
          { value: "text", label: "文本" },
          { value: "number", label: "数字" },
          { value: "date", label: "日期" },
        ],
      },
      { id: "keySort", label: "排序", type: "number", value: existing?.sortOrder || 0, step: 1 },
      { id: "keyDescription", label: "说明", type: "textarea", value: existing?.description || "", span: 2, maxlength: 500 },
    ],
    submitLabel: existing ? "保存" : "新增",
    onSubmit: async (values) => {
      const key = values.keyName.trim();
      if (!key) throw new Error("请填写 KEY");
      const body = {
        key,
        label: values.keyLabel.trim() || key,
        type: values.keyType,
        description: values.keyDescription.trim(),
        sortOrder: Math.trunc(numberValue(values.keySort, 0)),
      };
      if (existing) await api(`/api/config/keys/${existing.id}`, { method: "PUT", body: JSON.stringify(body) });
      else await api("/api/config/keys", { method: "POST", body: JSON.stringify(body) });
      state.keys = await api("/api/config/keys");
      renderPropertyKeys();
      toast(existing ? "扩展字段已更新。" : "扩展字段已新增。", "success");
    },
  });
}

async function deletePropertyKey(id) {
  if (state.user?.role !== "admin") return toast("扩展字段 KEY 仅管理员可编辑。", "error");
  const key = state.keys.find((entry) => entry.id === id);
  if (!key) return;
  if (!confirm(`删除扩展字段“${key.key}”？已有模块中的该 VALUE 会作为历史字段保留，但不再显示在新建条目中。`)) return;
  try {
    await api(`/api/config/keys/${id}`, { method: "DELETE" });
    state.keys = await api("/api/config/keys");
    renderPropertyKeys();
    toast("扩展字段已删除。", "success");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function renderAccountCard() {
  const container = $("#accountCard");
  const user = state.user;
  if (!user) return;
  const local = state.authMode === "local";
  const modeLabel = state.authMode === "fp3d" ? "FP-3D 统一认证" : "FP-3D 代理认证";
  container.innerHTML = `
    <div class="account-summary">
      <span class="avatar">${escapeHtml((user.username || "U").slice(0, 1).toUpperCase())}</span>
      <div><strong>${escapeHtml(user.username)}</strong><span>${user.role === "admin" ? "管理员" : "成员"} · ${local ? "本地账号" : modeLabel}</span></div>
    </div>
    ${local ? `
      <div class="field"><span>当前密码</span><input id="pwdCurrent" type="password" autocomplete="current-password" /></div>
      <div class="field"><span>新密码（至少 6 位）</span><input id="pwdNew" type="password" autocomplete="new-password" /></div>
      <div class="field"><span>确认新密码</span><input id="pwdConfirm" type="password" autocomplete="new-password" /></div>
      <div class="form-error" id="pwdError"></div>
      <button class="btn btn-primary" id="changePasswordBtn" type="button">修改密码</button>` : `
      <div class="readonly-note">当前账号由 FP-3D 统一认证管理，密码和身份信息请在 FP-3D 中修改。</div>`}`;
  $("#changePasswordBtn")?.addEventListener("click", changeMyPassword);
}

async function changeMyPassword() {
  const errorNode = $("#pwdError");
  errorNode.textContent = "";
  const current = $("#pwdCurrent").value;
  const next = $("#pwdNew").value;
  const confirmValue = $("#pwdConfirm").value;
  if (next.length < 6) {
    errorNode.textContent = "新密码至少 6 位。";
    return;
  }
  if (next !== confirmValue) {
    errorNode.textContent = "两次输入的新密码不一致。";
    return;
  }
  try {
    const updated = await api("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    });
    state.user = { ...state.user, ...updated, authMode: state.authMode };
    toast("密码已修改。", "success");
    renderAccountCard();
  } catch (error) {
    errorNode.textContent = errorText(error);
  }
}

async function refreshAdminUsers() {
  try {
    const result = await api("/api/admin/users");
    state.adminUsers = result.users || [];
    renderAdminUsers();
  } catch (error) {
    $("#adminUserList").innerHTML = `<div class="empty-state"><p>${escapeHtml(errorText(error))}</p></div>`;
  }
}

function renderAdminUsers() {
  const container = $("#adminUserList");
  if (!state.adminUsers.length) {
    container.innerHTML = '<div class="empty-state" style="padding:20px"><p>暂无账号</p></div>';
    return;
  }
  container.innerHTML = state.adminUsers.map((user) => `
    <div class="user-row">
      <div><strong>${escapeHtml(user.username)}</strong><small>${user.role === "admin" ? "管理员" : "成员"}${user.mustChangePassword ? " · 默认密码未修改" : ""}${user.username === state.user?.username ? " · 当前账号" : ""}</small></div>
      <div class="user-row-actions">
        ${user.username === state.user?.username ? "" : `<button class="btn btn-small" data-reset-user="${escapeHtml(user.username)}" type="button">重置密码</button>`}
        <button class="icon-delete" data-delete-user="${escapeHtml(user.username)}" type="button" title="删除账号" ${user.username === state.user?.username ? "disabled" : ""}>×</button>
      </div>
    </div>`).join("");
  $$("[data-reset-user]", container).forEach((button) => {
    button.addEventListener("click", () => resetUserPassword(button.dataset.resetUser));
  });
  $$("[data-delete-user]", container).forEach((button) => {
    button.addEventListener("click", () => removeUser(button.dataset.deleteUser));
  });
}

function createUserDialog() {
  openFormDialog({
    eyebrow: "NEW ACCOUNT",
    title: "创建本地账号",
    fields: [
      { id: "newUsername", label: "账号", value: "", span: 2, placeholder: "A12345678", help: "1 位字母 + 8 位数字" },
      {
        id: "newRole",
        label: "角色",
        type: "select",
        value: "user",
        options: [
          { value: "user", label: "成员" },
          { value: "admin", label: "管理员" },
        ],
      },
    ],
    submitLabel: "创建账号",
    onSubmit: async (values) => {
      const result = await api("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({ username: values.newUsername.trim(), role: values.newRole }),
      });
      await refreshAdminUsers();
      showSecretDialog(result.username, result.defaultPassword, "账号已创建");
    },
  });
}

async function resetUserPassword(username) {
  if (!confirm(`把 ${username} 的密码重置为默认密码？`)) return;
  try {
    const result = await api(`/api/admin/users/${encodeURIComponent(username)}/reset-password`, { method: "POST" });
    await refreshAdminUsers();
    showSecretDialog(result.username, result.defaultPassword, "密码已重置");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

async function removeUser(username) {
  if (!confirm(`删除账号 ${username}？该账号的私有模块和 Chip 会一并删除。`)) return;
  try {
    await api(`/api/admin/users/${encodeURIComponent(username)}`, { method: "DELETE" });
    await refreshAdminUsers();
    toast("账号已删除。", "success");
  } catch (error) {
    toast(errorText(error), "error");
  }
}

function showSecretDialog(username, password, title) {
  openDialog({
    eyebrow: "ACCOUNT SECRET",
    title,
    body: `<div class="readonly-note" style="margin-bottom:14px">请把以下默认密码交给用户，并提醒首次登录后修改。</div>
      <div class="dialog-grid">
        <label class="field"><span>账号</span><input value="${escapeHtml(username)}" readonly /></label>
        <label class="field"><span>默认密码</span><input value="${escapeHtml(password)}" readonly /></label>
      </div>`,
    actions: [{ label: "知道了", kind: "primary", onClick: (close) => close() }],
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
