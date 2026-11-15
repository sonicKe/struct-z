const API = '/api';
const SHARED_OWNER_KEY_STORAGE = 'structz-owner-key';
const SHARED_OWNER_NAME_STORAGE = 'structz-owner-name';


function ensureSharedOwnerKey() {
  let key = localStorage.getItem(SHARED_OWNER_KEY_STORAGE);
  if (!key) {
    key = (globalThis.crypto && globalThis.crypto.randomUUID)
      ? globalThis.crypto.randomUUID()
      : 'owner-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    localStorage.setItem(SHARED_OWNER_KEY_STORAGE, key);
  }
  return key;
}


export function getSharedIdentity() {
  return {
    key: ensureSharedOwnerKey(),
    name: localStorage.getItem(SHARED_OWNER_NAME_STORAGE) || '\u672c\u5730\u7528\u6237',
  };
}


export function setSharedOwnerName(name) {
  const value = String(name || '').trim().slice(0, 80);
  if (!value) return getSharedIdentity();
  localStorage.setItem(SHARED_OWNER_NAME_STORAGE, value);
  return getSharedIdentity();
}


function sharedHeaders() {
  return { 'X-Structz-Owner-Key': ensureSharedOwnerKey() };
}

let statusHandler = () => {};
let pendingSnapshot = null;
let saveTimer = null;
let saving = false;


async function responseErrorMessage(response, fallback) {
  try {
    const payload = await response.json();
    if (typeof payload.detail === 'string') return payload.detail;
    if (Array.isArray(payload.detail)) {
      const details = payload.detail
        .map((item) => {
          const location = Array.isArray(item.loc)
            ? item.loc.filter((part) => part !== 'body').join('.')
            : '';
          return item.msg ? `${location ? `${location}: ` : ''}${item.msg}` : '';
        })
        .filter(Boolean);
      if (details.length) return details.join('；');
    }
  } catch {
    // Keep the fallback message.
  }
  return fallback;
}


async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });

  if (!response.ok) {
    const message = await responseErrorMessage(response, `请求失败 (${response.status})`);
    throw new Error(message);
  }
  return response.json();
}


export function setSaveStatusHandler(handler) {
  statusHandler = handler;
}


export async function fetchProject() {
  return request('/project');
}


export async function fetchProjects() {
  return request('/projects');
}


export async function activateProject(projectId) {
  return request(`/projects/${encodeURIComponent(projectId)}/activate`, {
    method: 'POST',
    body: '{}',
  });
}


export async function deleteSharedComponent(componentId) {
  return request('/shared-components/' + encodeURIComponent(componentId), {
    method: 'DELETE',
    headers: sharedHeaders(),
  });
}


export async function createProject(name) {
  return request('/projects', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}


export async function duplicateProject(name) {
  return request('/projects/duplicate', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}


export async function fetchSharedComponents() {
  return request('/shared-components', { headers: sharedHeaders() });
}


export async function saveSharedComponent(component) {
  const identity = getSharedIdentity();
  return request('/shared-components', {
    method: 'POST',
    headers: sharedHeaders(),
    body: JSON.stringify({ ...component, ownerName: identity.name }),
  });
}


export async function saveProject(snapshot) {
  return request('/project', {
    method: 'PUT',
    body: JSON.stringify(snapshot),
  });
}


export async function importProject(snapshot) {
  return request('/project/import', {
    method: 'POST',
    body: JSON.stringify(snapshot),
  });
}


export async function loadSampleProject() {
  return request('/project/sample', { method: 'POST', body: '{}' });
}


export async function resetProject() {
  return request('/project/reset', { method: 'POST', body: '{}' });
}


export async function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (saving) {
    await new Promise((resolve) => setTimeout(resolve, 120));
    return flushSave();
  }
  if (!pendingSnapshot) return;
  await performSave();
}


async function performSave() {
  if (!pendingSnapshot || saving) return;
  saving = true;
  const snapshot = pendingSnapshot;
  pendingSnapshot = null;
  statusHandler('saving');

  try {
    const saved = await saveProject(snapshot);
    if (pendingSnapshot) {
      statusHandler('saving');
    } else {
      statusHandler('saved', saved?.project?.updatedAt || null);
    }
  } catch (error) {
    pendingSnapshot = pendingSnapshot || snapshot;
    statusHandler('error', error.message);
    if (!saveTimer) {
      saveTimer = setTimeout(() => {
        saveTimer = null;
        performSave();
      }, 1800);
    }
  } finally {
    saving = false;
    if (pendingSnapshot && !saveTimer) {
      performSave();
    }
  }
}


export function queueSave(snapshot) {
  pendingSnapshot = structuredClone(snapshot);
  statusHandler('saving');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    performSave();
  }, 380);
}


export function downloadProjectExport() {
  window.location.href = `${API}/project/export`;
}


export async function downloadStructureNamesPptx() {
  const response = await fetch(`${API}/project/export/names.pptx`);
  if (!response.ok) {
    const message = await responseErrorMessage(response, `生成 PPTX 失败 (${response.status})`);
    throw new Error(message);
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || 'struct-z-structure-names.pptx';
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}


export async function downloadStackViewsPptx(payload) {
  const response = await fetch(`${API}/project/export/views.pptx`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const message = await responseErrorMessage(
      response,
      `生成视图 PPTX 失败 (${response.status})`,
    );
    throw new Error(message);
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || 'struct-z-stack-views.pptx';
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}


export function downloadDatabase() {
  window.location.href = `${API}/database`;
}
