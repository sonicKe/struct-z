const USERNAME_PATTERN = /^[A-Za-z][0-9]{8}$/;

const elements = {
  headerUser: document.querySelector('#header-user'),
  adminPanelBtn: document.querySelector('#admin-panel-btn'),
  changePasswordBtn: document.querySelector('#change-password-btn'),
  logoutBtn: document.querySelector('#logout-btn'),
  guestPanel: document.querySelector('#guest-panel'),
  memberPanel: document.querySelector('#member-panel'),
  memberAvatar: document.querySelector('#member-avatar'),
  memberName: document.querySelector('#member-name'),
  memberRole: document.querySelector('#member-role'),
  memberNote: document.querySelector('#member-note'),
  memberPasswordBtn: document.querySelector('#member-password-btn'),
  memberAdminBtn: document.querySelector('#member-admin-btn'),
  toolsSection: document.querySelector('#tools-section'),
  loginForm: document.querySelector('#login-form'),
  loginUsername: document.querySelector('#login-username'),
  loginPassword: document.querySelector('#login-password'),
  loginError: document.querySelector('#login-error'),
  passwordModal: document.querySelector('#password-modal'),
  changePasswordForm: document.querySelector('#change-password-form'),
  changeCurrent: document.querySelector('#change-current'),
  changeNew: document.querySelector('#change-new'),
  changeConfirm: document.querySelector('#change-confirm'),
  changePasswordError: document.querySelector('#change-password-error'),
  adminModal: document.querySelector('#admin-modal'),
  createUserForm: document.querySelector('#create-user-form'),
  createUsername: document.querySelector('#create-username'),
  createRole: document.querySelector('#create-role'),
  accountSecret: document.querySelector('#account-secret'),
  refreshUsersBtn: document.querySelector('#refresh-users-btn'),
  userList: document.querySelector('#user-list'),
  toastStack: document.querySelector('#toast-stack'),
};

const state = {
  user: null,
  users: [],
  latestSecret: '',
};


function normalizeUsername(value) {
  return String(value || '').trim();
}


function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}


function roleLabel(role) {
  return role === 'admin' ? '管理员' : '普通用户';
}


function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知时间';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}


function errorDetail(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail;
  if (Array.isArray(payload?.detail)) {
    const messages = payload.detail
      .map((item) => item?.msg)
      .filter(Boolean);
    if (messages.length) return messages.join('；');
  }
  return fallback;
}


async function api(path, options = {}) {
  const request = {
    method: options.method || 'GET',
    credentials: 'same-origin',
    headers: { ...(options.headers || {}) },
  };
  if (options.body !== undefined) {
    request.headers['Content-Type'] = 'application/json';
    request.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(path, request);
  } catch {
    throw new Error('无法连接本地服务，请确认程序仍在运行。');
  }

  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = new Error(errorDetail(payload, `请求失败 (${response.status})`));
    error.status = response.status;
    throw error;
  }
  return payload;
}


function setBusy(button, busy) {
  if (!button) return;
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
}


function showFormError(element, message) {
  element.textContent = message;
  element.hidden = !message;
}


function showToast(message, kind = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast is-${kind}`;
  toast.textContent = message;
  elements.toastStack.append(toast);

  window.setTimeout(() => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 220);
  }, kind === 'error' ? 5200 : 3600);
}


function safeNextPath() {
  const value = new URLSearchParams(window.location.search).get('next');
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/api/')) {
    return '';
  }
  return value;
}


function renderSignedOut() {
  state.user = null;
  elements.guestPanel.hidden = false;
  elements.memberPanel.hidden = true;
  elements.toolsSection.hidden = true;
  elements.headerUser.hidden = true;
  elements.adminPanelBtn.hidden = true;
  elements.changePasswordBtn.hidden = true;
  elements.logoutBtn.hidden = true;
  elements.memberAdminBtn.hidden = true;
}


function renderUser(user) {
  state.user = user;
  if (!user) {
    renderSignedOut();
    return;
  }

  const isAdmin = user.role === 'admin';
  elements.guestPanel.hidden = true;
  elements.memberPanel.hidden = false;
  elements.toolsSection.hidden = false;
  elements.headerUser.hidden = false;
  elements.headerUser.textContent = `${user.username} · ${roleLabel(user.role)}`;
  elements.adminPanelBtn.hidden = !isAdmin;
  elements.changePasswordBtn.hidden = false;
  elements.logoutBtn.hidden = false;
  elements.memberAdminBtn.hidden = !isAdmin;

  elements.memberAvatar.textContent = user.username.slice(0, 1);
  elements.memberName.textContent = user.username;
  elements.memberRole.textContent = roleLabel(user.role);
  elements.memberNote.textContent = user.mustChangePassword
    ? '当前仍在使用默认密码，建议立即修改。'
    : '账号已登录，可以进入已开放的工具。';
}


function openModal(modal) {
  document.querySelectorAll('.modal-overlay').forEach((item) => {
    item.hidden = true;
  });
  modal.hidden = false;
  document.body.classList.add('modal-open');
  const focusTarget = modal.querySelector('input, select, button:not(.modal-close)');
  window.setTimeout(() => focusTarget?.focus(), 40);
}


function closeModal(modal) {
  modal.hidden = true;
  if (![...document.querySelectorAll('.modal-overlay')].some((item) => !item.hidden)) {
    document.body.classList.remove('modal-open');
  }
}


function closeAllModals() {
  document.querySelectorAll('.modal-overlay').forEach((modal) => {
    modal.hidden = true;
  });
  document.body.classList.remove('modal-open');
}


function openPasswordModal() {
  elements.changePasswordForm.reset();
  showFormError(elements.changePasswordError, '');
  openModal(elements.passwordModal);
  window.setTimeout(() => elements.changeCurrent.focus(), 60);
}


function showAccountSecret(account) {
  state.latestSecret = account.defaultPassword;
  elements.accountSecret.hidden = false;
  elements.accountSecret.innerHTML = `
    <div>账号 <strong>${escapeHtml(account.username)}</strong> 的默认密码：</div>
    <div class="secret-row">
      <code>${escapeHtml(account.defaultPassword)}</code>
      <button class="mini-btn" type="button" data-copy-secret>复制密码</button>
    </div>
    <div>首次登录后建议立即修改。管理员重置密码后，此密码会重新生效。</div>
  `;
}


async function copyText(value) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = value;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    document.execCommand('copy');
    helper.remove();
  }
  showToast('已复制到剪贴板。');
}


function renderUsers() {
  if (!state.users.length) {
    elements.userList.innerHTML = '<div class="user-empty">还没有账号。</div>';
    return;
  }

  const currentUsername = state.user?.username;
  elements.userList.innerHTML = state.users.map((user) => {
    const isSelf = user.username === currentUsername;
    const stateBadge = user.mustChangePassword
      ? '<span class="state-badge is-warning">默认密码</span>'
      : '';
    const roleClass = user.role === 'admin' ? ' is-admin' : '';
    return `
      <div class="user-row${isSelf ? ' is-self' : ''}">
        <div class="user-primary">
          <div class="user-line">
            <span class="user-name">${escapeHtml(user.username)}</span>
            <span class="role-badge${roleClass}">${roleLabel(user.role)}</span>
            ${stateBadge}
            ${isSelf ? '<span class="role-badge">当前账号</span>' : ''}
          </div>
          <span class="user-meta">创建于 ${escapeHtml(formatDate(user.createdAt))}</span>
        </div>
        <div class="user-actions">
          ${
            isSelf
              ? ''
              : `<button class="mini-btn" type="button" data-reset-user="${escapeHtml(user.username)}">重置密码</button>
                 <button class="mini-btn is-danger" type="button" data-delete-user="${escapeHtml(user.username)}">删除</button>`
          }
        </div>
      </div>
    `;
  }).join('');
}


async function loadUsers() {
  if (state.user?.role !== 'admin') return;
  setBusy(elements.refreshUsersBtn, true);
  try {
    const payload = await api('/api/admin/users');
    state.users = Array.isArray(payload?.users) ? payload.users : [];
    renderUsers();
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      renderSignedOut();
      closeAllModals();
    }
    showToast(error.message, 'error');
  } finally {
    setBusy(elements.refreshUsersBtn, false);
  }
}


async function hydrateSession() {
  try {
    const status = await api('/api/auth/me');
    renderUser(status?.authenticated ? status.user : null);
    const next = safeNextPath();
    if (status?.authenticated && next) {
      window.location.replace(next);
      return;
    }
    if (!status?.authenticated && next) {
      showFormError(elements.loginError, '请先登录，再继续进入工作台。');
    }
  } catch (error) {
    renderSignedOut();
    showToast(error.message, 'error');
  }
}


async function handleLogin(event) {
  event.preventDefault();
  const username = normalizeUsername(elements.loginUsername.value);
  const password = elements.loginPassword.value;
  showFormError(elements.loginError, '');

  if (!USERNAME_PATTERN.test(username)) {
    showFormError(elements.loginError, '账号应为 1 位字母加 8 位数字，例如 A12345678。');
    elements.loginUsername.focus();
    return;
  }
  if (!password) {
    showFormError(elements.loginError, '请输入密码。');
    elements.loginPassword.focus();
    return;
  }

  const submit = elements.loginForm.querySelector('button[type="submit"]');
  setBusy(submit, true);
  try {
    const payload = await api('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    renderUser(payload.user);
    elements.loginForm.reset();
    showToast(`已登录，${payload.user.username}。`);

    const next = safeNextPath();
    if (next) {
      window.location.assign(next);
      return;
    }
    if (payload.user.mustChangePassword) {
      elements.memberNote.textContent = '登录成功。当前仍在使用默认密码，建议立即修改。';
    }
  } catch (error) {
    showFormError(elements.loginError, error.message);
  } finally {
    setBusy(submit, false);
  }
}


async function handleLogout() {
  setBusy(elements.logoutBtn, true);
  try {
    await api('/api/auth/logout', { method: 'POST' });
    renderSignedOut();
    closeAllModals();
    window.history.replaceState(null, '', '/');
    showToast('已退出登录。');
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setBusy(elements.logoutBtn, false);
  }
}


async function handleChangePassword(event) {
  event.preventDefault();
  const currentPassword = elements.changeCurrent.value;
  const newPassword = elements.changeNew.value;
  const confirmPassword = elements.changeConfirm.value;
  showFormError(elements.changePasswordError, '');

  if (!currentPassword) {
    showFormError(elements.changePasswordError, '请输入当前密码。');
    elements.changeCurrent.focus();
    return;
  }
  if (newPassword.length < 6) {
    showFormError(elements.changePasswordError, '新密码至少需要 6 位。');
    elements.changeNew.focus();
    return;
  }
  if (newPassword !== confirmPassword) {
    showFormError(elements.changePasswordError, '两次输入的新密码不一致。');
    elements.changeConfirm.focus();
    return;
  }

  const submit = elements.changePasswordForm.querySelector('button[type="submit"]');
  setBusy(submit, true);
  try {
    const user = await api('/api/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    renderUser(user);
    closeModal(elements.passwordModal);
    elements.changePasswordForm.reset();
    showToast('密码已更新。');
  } catch (error) {
    if (error.status === 401) {
      renderSignedOut();
      closeAllModals();
    }
    showFormError(elements.changePasswordError, error.message);
  } finally {
    setBusy(submit, false);
  }
}


async function handleCreateUser(event) {
  event.preventDefault();
  const username = normalizeUsername(elements.createUsername.value);
  const role = elements.createRole.value === 'admin' ? 'admin' : 'user';
  if (!USERNAME_PATTERN.test(username)) {
    showToast('账号应为 1 位字母加 8 位数字，例如 B12345678。', 'error');
    elements.createUsername.focus();
    return;
  }

  const submit = elements.createUserForm.querySelector('button[type="submit"]');
  setBusy(submit, true);
  try {
    const account = await api('/api/admin/users', {
      method: 'POST',
      body: { username, role },
    });
    showAccountSecret(account);
    elements.createUserForm.reset();
    showToast(`账号 ${account.username} 已创建。`);
    await loadUsers();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setBusy(submit, false);
  }
}


async function resetPassword(username, button) {
  if (!window.confirm(`确定将 ${username} 的密码重置为默认密码吗？`)) return;
  setBusy(button, true);
  try {
    const account = await api(`/api/admin/users/${encodeURIComponent(username)}/reset-password`, {
      method: 'POST',
    });
    showAccountSecret(account);
    showToast(`${account.username} 的密码已重置。`);
    await loadUsers();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setBusy(button, false);
  }
}


async function deleteUser(username, button) {
  if (!window.confirm(`确定删除账号 ${username} 吗？该操作不可撤销。`)) return;
  setBusy(button, true);
  try {
    await api(`/api/admin/users/${encodeURIComponent(username)}`, { method: 'DELETE' });
    showToast(`账号 ${username} 已删除。`);
    await loadUsers();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setBusy(button, false);
  }
}


function bindEvents() {
  elements.loginForm.addEventListener('submit', handleLogin);
  elements.changePasswordForm.addEventListener('submit', handleChangePassword);
  elements.createUserForm.addEventListener('submit', handleCreateUser);

  elements.changePasswordBtn.addEventListener('click', openPasswordModal);
  elements.memberPasswordBtn.addEventListener('click', openPasswordModal);
  elements.logoutBtn.addEventListener('click', handleLogout);

  const openAdmin = async () => {
    elements.accountSecret.hidden = true;
    state.latestSecret = '';
    openModal(elements.adminModal);
    await loadUsers();
  };
  elements.adminPanelBtn.addEventListener('click', openAdmin);
  elements.memberAdminBtn.addEventListener('click', openAdmin);
  elements.refreshUsersBtn.addEventListener('click', loadUsers);

  elements.accountSecret.addEventListener('click', (event) => {
    if (event.target.closest('[data-copy-secret]')) {
      copyText(state.latestSecret);
    }
  });

  elements.userList.addEventListener('click', (event) => {
    const resetButton = event.target.closest('[data-reset-user]');
    if (resetButton) {
      resetPassword(resetButton.dataset.resetUser, resetButton);
      return;
    }
    const deleteButton = event.target.closest('[data-delete-user]');
    if (deleteButton) {
      deleteUser(deleteButton.dataset.deleteUser, deleteButton);
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach((button) => {
    button.addEventListener('click', () => closeModal(button.closest('.modal-overlay')));
  });
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) closeModal(overlay);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const open = [...document.querySelectorAll('.modal-overlay')].find((item) => !item.hidden);
    if (open) closeModal(open);
  });
}


bindEvents();
renderSignedOut();
hydrateSession();
