const $ = (selector, root = document) => root.querySelector(selector);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
};
const field = (form, name) => form.elements.namedItem(name);
const value = (form, name) => field(form, name)?.value?.trim() || '';
const set = (form, name, data) => { const input = field(form, name); if (input) input.value = data ?? ''; };
const numberOrNull = string => string === '' ? null : Number(string);
const state = { csrfToken: '', user: null, cabins: [], occupancy: [], notes: [], users: [], site: {}, selectedCabinId: null };

function notice(message, error = false) {
  const node = $('#notice');
  node.textContent = message;
  node.classList.toggle('error', error);
  if (message) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

async function api(path, options = {}) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  const isForm = options.body instanceof FormData;
  if (options.body && !isForm) headers['Content-Type'] = 'application/json';
  if (state.csrfToken && options.method && options.method !== 'GET') headers['X-CSRF-Token'] = state.csrfToken;
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) showLogin();
    throw new Error(data?.error || data?.message || `Error ${response.status}. Intentá de nuevo.`);
  }
  return data;
}

function showLogin() {
  state.csrfToken = '';
  $('#login-view').hidden = false;
  $('#admin-view').hidden = true;
  $('#logout').hidden = true;
}

function showAdmin(session) {
  state.user = session.user;
  state.csrfToken = session.csrfToken || '';
  $('#login-view').hidden = true;
  $('#admin-view').hidden = false;
  $('#logout').hidden = false;
  $('#signed-in-as').textContent = session.user?.email || '';
}

function handleError(error) { notice(error.message || 'Ocurrió un error.', true); }

function button(text, action, variant = '') {
  const node = el('button', `button ${variant}`, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function row(title, subtitle, controls = []) {
  const node = el('div', 'row');
  const info = el('div'); info.append(el('strong', '', title), el('p', 'meta', subtitle));
  const actions = el('div', 'actions'); controls.forEach(control => actions.append(control));
  node.append(info, actions);
  return node;
}

function noItems(container, message) { container.replaceChildren(el('p', 'empty', message)); }

function chooseTab(name) {
  document.querySelectorAll('[data-tab]').forEach(tab => {
    if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  document.querySelectorAll('.tab-panel').forEach(panel => { panel.hidden = panel.id !== `tab-${name}`; });
  notice('');
}

async function loadAll() {
  const [cabins, occupancy, notes, site, users] = await Promise.all([
    api('/api/admin/cabins'), api('/api/admin/occupancy'), api('/api/admin/notes'), api('/api/admin/site'), api('/api/admin/users')
  ]);
  state.cabins = cabins;
  state.occupancy = occupancy;
  state.notes = notes;
  state.site = site;
  state.users = users;
  renderAll();
}

function cabinName(id) { return state.cabins.find(cabin => String(cabin.id) === String(id))?.name || `Cabaña ${id}`; }

function renderCabinOptions() {
  for (const form of [$('#occupancy-form'), $('#note-form')]) {
    const select = field(form, 'cabin_id');
    const selected = select.value;
    select.replaceChildren();
    state.cabins.filter(cabin => !cabin.archived_at).forEach(cabin => {
      const option = el('option', '', cabin.name); option.value = cabin.id; select.append(option);
    });
    if (selected) select.value = selected;
  }
  const calendarCabin = $('#calendar-cabin');
  const selected = calendarCabin.value;
  calendarCabin.replaceChildren();
  state.cabins.filter(cabin => !cabin.archived_at).forEach(cabin => {
    const option = el('option', '', cabin.name); option.value = cabin.id; calendarCabin.append(option);
  });
  if (selected) calendarCabin.value = selected;
}

function renderCabins() {
  const list = $('#admin-cabin-list');
  const query = $('#cabin-search').value.trim().toLocaleLowerCase('es-AR');
  const status = $('#cabin-status-filter').value;
  const minCapacity = Number($('#cabin-capacity-filter').value || 0);
  const pendingTasks = $('#cabin-task-filter').value === 'open';
  const cabins = state.cabins.filter(cabin => {
    const notes = state.notes.filter(note => note.cabin_id === cabin.id);
    if (query && !cabin.name.toLocaleLowerCase('es-AR').includes(query) && !notes.some(note => note.text.toLocaleLowerCase('es-AR').includes(query))) return false;
    if (status === 'published' && (!cabin.published || cabin.archived_at)) return false;
    if (status === 'draft' && (cabin.published || cabin.archived_at)) return false;
    if (status === 'archived' && !cabin.archived_at) return false;
    if (minCapacity && cabin.capacity < minCapacity) return false;
    if (pendingTasks && !notes.some(note => note.status === 'open')) return false;
    return true;
  });
  list.replaceChildren();
  if (!cabins.length) { noItems(list, 'No hay cabañas para mostrar.'); return; }
  cabins.forEach(cabin => {
    const statusText = cabin.archived_at ? 'Archivada' : cabin.published ? 'Publicada' : 'Borrador';
    const controls = [button('Editar', () => editCabin(cabin), 'secondary')];
    if (!cabin.archived_at) controls.push(button('Archivar', () => archiveCabin(cabin), 'secondary'));
    list.append(row(cabin.name, `${statusText} · ${cabin.capacity || 0} huéspedes · ${cabin.photos?.length || 0} fotos`, controls));
  });
}

function clearCabin() {
  $('#cabin-form').reset();
  set($('#cabin-form'), 'id', '');
  $('#cabin-form-title').textContent = 'Nueva cabaña';
  $('#cabin-form').hidden = false;
  $('#photo-section').hidden = true;
  state.selectedCabinId = null;
  $('#cabin-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function editCabin(cabin) {
  const form = $('#cabin-form');
  form.reset();
  for (const name of ['id','name','slug','capacity','bedrooms','beds','bathrooms','address','price_amount','price_unit','sort_order','summary','description','rules','price_note']) set(form, name, cabin[name]);
  set(form, 'amenities', Array.isArray(cabin.amenities) ? cabin.amenities.join(', ') : cabin.amenities || '');
  field(form, 'published').checked = Boolean(cabin.published);
  $('#cabin-form-title').textContent = `Editar ${cabin.name}`;
  form.hidden = false;
  state.selectedCabinId = cabin.id;
  $('#photo-section').hidden = false;
  renderPhotos();
  form.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function cabinPayload(form) {
  return {
    name: value(form, 'name'), slug: value(form, 'slug'), summary: value(form, 'summary'),
    description: value(form, 'description'), capacity: numberOrNull(value(form, 'capacity')),
    bedrooms: numberOrNull(value(form, 'bedrooms')), beds: numberOrNull(value(form, 'beds')),
    bathrooms: numberOrNull(value(form, 'bathrooms')), address: value(form, 'address'),
    amenities: value(form, 'amenities').split(',').map(part => part.trim()).filter(Boolean),
    rules: value(form, 'rules'), price_amount: numberOrNull(value(form, 'price_amount')),
    price_unit: value(form, 'price_unit'), price_note: value(form, 'price_note'),
    published: field(form, 'published').checked, sort_order: Number(value(form, 'sort_order') || 0)
  };
}

async function saveCabin(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const id = value(form, 'id');
  try {
    const cabin = await api(id ? `/api/admin/cabins/${id}` : '/api/admin/cabins', { method: id ? 'PUT' : 'POST', body: JSON.stringify(cabinPayload(form)) });
    await reloadCabins();
    editCabin(state.cabins.find(item => item.id === cabin.id) || cabin);
    notice('Cabaña guardada.');
  } catch (error) { handleError(error); }
}

async function archiveCabin(cabin) {
  if (!confirm(`¿Archivar ${cabin.name}? Dejará de mostrarse en el sitio público.`)) return;
  try { await api(`/api/admin/cabins/${cabin.id}`, { method: 'DELETE' }); await reloadCabins(); notice('Cabaña archivada.'); }
  catch (error) { handleError(error); }
}

async function reloadCabins() {
  state.cabins = await api('/api/admin/cabins');
  renderCabins(); renderCabinOptions(); renderPhotos();
}

function renderPhotos() {
  const container = $('#photo-list');
  container.replaceChildren();
  const cabin = state.cabins.find(item => item.id === state.selectedCabinId);
  if (!cabin) return;
  const photos = [...(cabin.photos || [])].sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0));
  if (!photos.length) { noItems(container, 'Esta cabaña todavía no tiene fotos.'); return; }
  photos.forEach((photo, index) => {
    const item = el('div', 'row photo-row');
    const img = el('img'); img.src = photo.url; img.alt = photo.alt || `Foto ${index + 1}`;
    const info = el('div', 'info'); info.append(el('strong', '', `${photo.is_cover ? 'Portada · ' : ''}Foto ${index + 1}`), el('p', 'meta', photo.alt || 'Sin texto alternativo'));
    const actions = el('div', 'actions');
    actions.append(button('Editar texto', () => {
      const alt = prompt('Texto alternativo de la foto:', photo.alt || '');
      if (alt !== null) updatePhoto(photo.id, { alt });
    }, 'secondary'));
    if (!photo.is_cover) actions.append(button('Portada', () => updatePhoto(photo.id, { is_cover: true }), 'secondary'));
    if (index > 0) actions.append(button('↑', () => movePhoto(photos, index, -1), 'secondary'));
    if (index < photos.length - 1) actions.append(button('↓', () => movePhoto(photos, index, 1), 'secondary'));
    actions.append(button('Eliminar', () => deletePhoto(photo), 'secondary'));
    item.append(img, info, actions); container.append(item);
  });
}

async function updatePhoto(id, payload) {
  try { await api(`/api/admin/photos/${id}`, { method: 'PUT', body: JSON.stringify(payload) }); await reloadCabins(); notice('Foto actualizada.'); }
  catch (error) { handleError(error); }
}

async function movePhoto(photos, index, direction) {
  const reordered = [...photos];
  [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
  try {
    for (let position = 0; position < reordered.length; position++) {
      await api(`/api/admin/photos/${reordered[position].id}`, { method: 'PUT', body: JSON.stringify({ sort_order: position * 10 }) });
    }
    await reloadCabins();
    notice('Orden de fotos actualizado.');
  } catch (error) { handleError(error); }
}

async function deletePhoto(photo) {
  if (!confirm('¿Eliminar esta foto?')) return;
  try { await api(`/api/admin/photos/${photo.id}`, { method: 'DELETE' }); await reloadCabins(); notice('Foto eliminada.'); }
  catch (error) { handleError(error); }
}

async function uploadPhoto(event) {
  event.preventDefault();
  if (!state.selectedCabinId) return;
  const form = event.currentTarget;
  const data = new FormData(form);
  try { await api(`/api/admin/cabins/${state.selectedCabinId}/photos`, { method: 'POST', body: data }); form.reset(); await reloadCabins(); notice('Foto cargada.'); }
  catch (error) { handleError(error); }
}

function renderOccupancy() {
  const list = $('#occupancy-list'); list.replaceChildren();
  renderAdminCalendar();
  if (!state.occupancy.length) { noItems(list, 'Todavía no hay reservas ni bloqueos.'); return; }
  [...state.occupancy].sort((a,b) => a.start_date.localeCompare(b.start_date)).forEach(item => {
    const label = item.kind === 'reservation' ? 'Reserva' : item.kind === 'maintenance' ? 'Mantenimiento' : 'Uso propio';
    const controls = [button('Editar', () => editSimple($('#occupancy-form'), item), 'secondary')];
    if (item.status !== 'cancelled') controls.push(button('Cancelar', () => deleteItem('occupancy', item.id), 'secondary'));
    list.append(row(`${cabinName(item.cabin_id)} · ${label}`, `${item.start_date} al ${item.end_date} · ${item.status}${item.reference ? ` · ${item.reference}` : ''}`, controls));
  });
}

function renderAdminCalendar() {
  const container = $('#admin-calendar');
  container.replaceChildren();
  const cabinId = Number($('#calendar-cabin').value);
  const month = $('#calendar-month').value;
  if (!cabinId || !/^\d{4}-\d{2}$/.test(month)) return;
  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(year, monthNumber - 1, 1);
  const days = new Date(year, monthNumber, 0).getDate();
  const grid = el('div', 'calendar-grid');
  ['Lu','Ma','Mi','Ju','Vi','Sá','Do'].forEach(day => grid.append(el('span', 'weekday', day)));
  for (let offset = 0; offset < (first.getDay() + 6) % 7; offset++) grid.append(el('span'));
  for (let day = 1; day <= days; day++) {
    const date = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const confirmed = state.occupancy.find(item => item.cabin_id === cabinId && item.status === 'confirmed' && item.start_date <= date && date < item.end_date);
    const pending = state.occupancy.find(item => item.cabin_id === cabinId && item.status === 'pending' && item.start_date <= date && date < item.end_date);
    const cell = el('span', confirmed ? 'occupied' : pending ? 'pending' : 'available', String(day));
    const status = confirmed ? `ocupado (${confirmed.kind})` : pending ? 'consulta pendiente' : 'sin ocupación';
    cell.title = `${date}: ${status}`;
    cell.setAttribute('aria-label', cell.title);
    grid.append(cell);
  }
  container.append(grid, el('p', 'legend', 'Verde: sin ocupación · Gris: ocupada · Amarillo: pendiente. La salida es el primer día libre.'));
}

function renderNotes() {
  const list = $('#note-list'); list.replaceChildren();
  if (!state.notes.length) { noItems(list, 'Todavía no hay notas privadas.'); return; }
  [...state.notes].sort((a,b) => Number(a.status === 'done') - Number(b.status === 'done')).forEach(item => {
    list.append(row(`${cabinName(item.cabin_id)} · ${item.text}`, `${item.category} · ${item.priority} · ${item.status}${item.due_date ? ` · ${item.due_date}` : ''}`,
      [button('Editar', () => editSimple($('#note-form'), item), 'secondary'), button('Eliminar', () => deleteItem('notes', item.id), 'secondary')]));
  });
}

function editSimple(form, item) {
  for (const [key, data] of Object.entries(item)) set(form, key, data);
  form.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

async function saveSimple(event, type) {
  event.preventDefault();
  const form = event.currentTarget, id = value(form, 'id');
  const names = type === 'occupancy' ? ['cabin_id','kind','status','start_date','end_date','reference','private_note'] : ['cabin_id','category','priority','status','due_date','text'];
  const payload = Object.fromEntries(names.map(name => [name, value(form, name)]));
  payload.cabin_id = Number(payload.cabin_id);
  if (type === 'occupancy' && payload.end_date <= payload.start_date) { notice('La salida debe ser posterior a la entrada.', true); return; }
  try {
    await api(id ? `/api/admin/${type}/${id}` : `/api/admin/${type}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    form.reset(); set(form, 'id', '');
    state[type] = await api(`/api/admin/${type}`);
    type === 'occupancy' ? renderOccupancy() : renderNotes();
    notice(type === 'occupancy' ? 'Ocupación guardada.' : 'Nota guardada.');
  } catch (error) { handleError(error); }
}

async function deleteItem(type, id) {
  if (!confirm(type === 'occupancy' ? '¿Cancelar esta ocupación? Dejará de bloquear el calendario.' : '¿Eliminar esta nota?')) return;
  try {
    await api(`/api/admin/${type}/${id}`, { method: 'DELETE' });
    state[type] = await api(`/api/admin/${type}`);
    type === 'occupancy' ? renderOccupancy() : renderNotes();
    notice(type === 'occupancy' ? 'Ocupación cancelada.' : 'Nota eliminada.');
  } catch (error) { handleError(error); }
}

function renderSite() {
  const form = $('#site-form');
  for (const name of ['name','location','tagline','whatsapp','phone','email','address','description','theme','currency']) set(form, name, state.site[name]);
  set(form, 'show_prices', state.site.show_prices ? '1' : '0');
  if (!/^#[\da-f]{6}$/i.test(state.site.theme || '')) set(form, 'theme', '#285f4b');
  if (!state.site.currency) set(form, 'currency', 'ARS');
}

async function saveSite(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = Object.fromEntries(['name','location','tagline','whatsapp','phone','email','address','description','theme','currency'].map(name => [name, value(form, name)]));
  payload.currency = payload.currency.toUpperCase();
  payload.show_prices = value(form, 'show_prices') === '1';
  try { state.site = await api('/api/admin/site', { method: 'PUT', body: JSON.stringify(payload) }); notice('Datos del sitio guardados.'); }
  catch (error) { handleError(error); }
}

function renderUsers() {
  const list = $('#user-list'); list.replaceChildren();
  if (!state.users.length) { noItems(list, 'No hay usuarios para mostrar.'); return; }
  state.users.forEach(user => list.append(row(user.name || user.email, user.email)));
}

async function addUser(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = { name: value(form, 'name'), email: value(form, 'email'), password: field(form, 'password').value };
  try { await api('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }); form.reset(); state.users = await api('/api/admin/users'); renderUsers(); notice('Administrador agregado.'); }
  catch (error) { handleError(error); }
}

async function changePassword(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const newPassword = field(form, 'new_password').value;
  if (newPassword !== field(form, 'confirm_password').value) {
    notice('Las contraseñas nuevas no coinciden.', true);
    return;
  }
  try {
    await api('/api/admin/password', {
      method: 'PUT',
      body: JSON.stringify({ current_password: field(form, 'current_password').value, new_password: newPassword }),
    });
    form.reset();
    showLogin();
    notice('Contraseña cambiada. Iniciá sesión de nuevo.');
  } catch (error) { handleError(error); }
}

function renderAll() { renderCabins(); renderCabinOptions(); renderOccupancy(); renderNotes(); renderSite(); renderUsers(); }

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const session = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: value(form, 'email'), password: field(form, 'password').value }) });
    form.reset(); showAdmin(session); await loadAll(); notice('Sesión iniciada.');
  } catch (error) { handleError(error); }
});
$('#logout').addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST' }); showLogin(); notice('Sesión cerrada.'); }
  catch (error) { handleError(error); }
});
document.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', () => chooseTab(tab.dataset.tab)));
$('#cabin-search').addEventListener('input', renderCabins);
$('#cabin-status-filter').addEventListener('change', renderCabins);
$('#cabin-capacity-filter').addEventListener('input', renderCabins);
$('#cabin-task-filter').addEventListener('change', renderCabins);
$('#calendar-cabin').addEventListener('change', renderAdminCalendar);
$('#calendar-month').addEventListener('change', renderAdminCalendar);
$('#new-cabin').addEventListener('click', clearCabin);
$('#cancel-cabin').addEventListener('click', () => { $('#cabin-form').hidden = true; $('#photo-section').hidden = true; });
$('#cabin-form').addEventListener('submit', saveCabin);
$('#photo-form').addEventListener('submit', uploadPhoto);
$('#occupancy-form').addEventListener('submit', event => saveSimple(event, 'occupancy'));
$('#note-form').addEventListener('submit', event => saveSimple(event, 'notes'));
$('#site-form').addEventListener('submit', saveSite);
$('#user-form').addEventListener('submit', addUser);
$('#password-form').addEventListener('submit', changePassword);
for (const form of [$('#occupancy-form'), $('#note-form')]) form.addEventListener('reset', () => queueMicrotask(() => set(form, 'id', '')));

try {
  const today = new Date();
  $('#calendar-month').value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const session = await api('/api/admin/session');
  if (session.authenticated) { showAdmin(session); await loadAll(); }
  else showLogin();
} catch (error) { showLogin(); if (!/401/.test(error.message)) handleError(error); }
