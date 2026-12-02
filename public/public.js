const page = document.body.dataset.page;
const $ = (selector, root = document) => root.querySelector(selector);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
};

async function getJson(path) {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('No se pudo cargar la información. Probá de nuevo en unos minutos.');
  return response.json();
}

function safeTheme(value) {
  if (!/^#[\da-f]{6}$/i.test(value || '')) return;
  document.documentElement.style.setProperty('--accent', value);
  const rgb = [1, 3, 5].map(offset => parseInt(value.slice(offset, offset + 2), 16) / 255);
  const linear = rgb.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  document.documentElement.style.setProperty('--accent-contrast', luminance > 0.18 ? '#15231b' : '#ffffff');
}

function applySite(site) {
  document.querySelectorAll('[data-site-name]').forEach(node => { node.textContent = site.name || 'Cabañas'; });
  if ($('[data-site-location]')) $('[data-site-location]').textContent = site.location || '';
  if ($('[data-site-title]')) $('[data-site-title]').textContent = site.tagline || 'Encontrá tu próxima estadía';
  if ($('[data-site-description]')) $('[data-site-description]').textContent = site.description || 'Explorá las cabañas y consultá fechas por WhatsApp.';
  safeTheme(site.theme);
  document.title = `${page === 'cabin' ? 'Cabaña' : page === 'contact' ? 'Contacto' : 'Cabañas'} · ${site.name || 'Cabañas'}`;
}

function photoUrl(photo) {
  const url = photo?.url || '';
  return url.startsWith('/uploads/') ? url : '';
}

function imageOrPlaceholder(photo, label, className = '') {
  const url = photoUrl(photo);
  if (!url) return el('div', `image-placeholder ${className}`, 'Foto pendiente');
  const img = el('img', className);
  img.src = url;
  img.alt = photo.alt || `Foto de ${label}`;
  img.loading = 'lazy';
  img.onerror = () => img.replaceWith(el('div', `image-placeholder ${className}`, 'Foto no disponible'));
  return img;
}

function cover(cabin) {
  return cabin.photos?.find(photo => photo.is_cover) || cabin.photos?.[0];
}

function cabinCard(cabin) {
  const card = el('article', 'cabin-card');
  card.append(imageOrPlaceholder(cover(cabin), cabin.name));
  const body = el('div', 'cabin-card-body');
  body.append(el('p', 'eyebrow', cabin.address || 'Alojamiento'), el('h3', '', cabin.name), el('p', 'meta', `${cabin.capacity || '—'} huéspedes${cabin.bedrooms ? ` · ${cabin.bedrooms} dormitorios` : ''}`));
  if (cabin.summary) body.append(el('p', '', cabin.summary));
  const link = el('a', 'button', 'Ver cabaña');
  link.href = `/cabin.html?slug=${encodeURIComponent(cabin.slug)}`;
  body.append(link);
  card.append(body);
  return card;
}

function whatsappUrl(site, cabin, dates = {}) {
  const phone = String(site.whatsapp || '').replace(/\D/g, '');
  if (phone.length < 8) return '';
  const parts = [`Hola, quiero consultar por ${cabin?.name || 'una estadía'}.`];
  if (dates.start && dates.end) parts.push(`Fechas: ${dates.start} al ${dates.end}.`);
  return `https://wa.me/${phone}?text=${encodeURIComponent(parts.join(' '))}`;
}

function addWhatsApp(container, site, cabin, getDates) {
  const link = el('a', 'button', 'Consultar por WhatsApp');
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const update = () => {
    const dates = getDates ? getDates() : {};
    if (dates === null) { link.hidden = true; link.removeAttribute('href'); return; }
    const url = whatsappUrl(site, cabin, dates);
    link.hidden = !url;
    if (url) link.href = url;
    else link.removeAttribute('href');
  };
  update();
  container.append(link);
  if (!site.whatsapp) container.append(el('p', 'notice', 'El contacto estará disponible cuando se configure un número real.'));
  return update;
}

async function renderHome(site) {
  const container = $('#cabin-list');
  try {
    const cabins = await getJson('/api/cabins');
    container.replaceChildren();
    if (!cabins.length) container.append(el('p', 'empty', 'Todavía no hay cabañas publicadas.'));
    cabins.forEach(cabin => container.append(cabinCard(cabin)));
  } catch (error) { container.replaceChildren(el('p', 'empty', error.message)); }
}

function displayPrice(cabin, site) {
  if (!site.show_prices || cabin.price_amount == null || cabin.price_amount === '') return null;
  const value = Number(cabin.price_amount);
  if (!Number.isFinite(value)) return null;
  const currency = /^[A-Z]{3}$/.test(site.currency || '') ? site.currency : 'ARS';
  let formatted;
  try { formatted = new Intl.NumberFormat('es-AR', { style: 'currency', currency }).format(value); }
  catch { formatted = `${new Intl.NumberFormat('es-AR').format(value)} ${currency}`; }
  const p = el('p', 'price', `${formatted} ${cabin.price_unit || ''}`.trim());
  return p;
}

const iso = date => new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())).toISOString().slice(0, 10);
const monthStart = date => new Date(date.getFullYear(), date.getMonth(), 1);
const nextMonth = date => new Date(date.getFullYear(), date.getMonth() + 1, 1);
const dayISO = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

function makeCalendar(cabin, site) {
  const box = el('section', 'calendar');
  box.setAttribute('aria-label', 'Disponibilidad');
  box.append(el('h2', '', 'Disponibilidad'));
  const head = el('div', 'calendar-head');
  const previous = el('button', '', '←'); previous.type = 'button'; previous.setAttribute('aria-label', 'Mes anterior');
  const monthLabel = el('strong');
  const next = el('button', '', '→'); next.type = 'button'; next.setAttribute('aria-label', 'Mes siguiente');
  head.append(previous, monthLabel, next);
  const grid = el('div', 'calendar-grid');
  const legend = el('p', 'legend');
  legend.append('Fechas: ', el('span'), ' disponible ', el('span', 'taken'), ' ocupada');
  const form = el('div', 'date-pick');
  const startLabel = el('label', '', 'Entrada'); const startInput = el('input'); startInput.type = 'date'; startLabel.append(startInput);
  const endLabel = el('label', '', 'Salida'); const endInput = el('input'); endInput.type = 'date'; endLabel.append(endInput);
  form.append(startLabel, endLabel);
  const feedback = el('p', 'notice', 'Elegí fechas para incluirlas en la consulta. La estadía se confirma con el vendedor.');
  const actions = el('div');
  box.append(head, grid, legend, form, feedback, actions);
  let visible = monthStart(new Date());
  let occupied = [];
  let loading = false;
  let known = false;
  let selectionStatus = 'idle';
  let selectionRequest = 0;
  let updateLink = () => {};
  function dateBlocked(date) { return occupied.some(item => item.start_date <= date && date < item.end_date); }
  function selectedDates() {
    const start = startInput.value, end = endInput.value;
    if (!start && !end) return {};
    if (!start || !end || end <= start) { feedback.textContent = 'Elegí una entrada y una salida posterior.'; return null; }
    if (selectionStatus === 'checking') { feedback.textContent = 'Verificando las fechas…'; return null; }
    if (selectionStatus === 'blocked') { feedback.textContent = 'Las fechas elegidas incluyen días ocupados. Elegí otras fechas.'; return null; }
    feedback.textContent = selectionStatus === 'error' ? 'No se pudo verificar el rango. Consultá estas fechas por WhatsApp.' : 'La disponibilidad y el precio final se confirman por WhatsApp.';
    return { start, end };
  }
  async function onDateChange() {
    const start = startInput.value, end = endInput.value;
    const request = ++selectionRequest;
    selectionStatus = start && end && end > start ? 'checking' : 'idle';
    updateLink();
    if (selectionStatus !== 'checking') return;
    try {
      const dates = await getJson(`/api/cabins/${cabin.id}/occupancy?from=${start}&to=${end}`);
      if (request !== selectionRequest) return;
      selectionStatus = dates.some(item => item.start_date < end && start < item.end_date) ? 'blocked' : 'clear';
    } catch {
      if (request !== selectionRequest) return;
      selectionStatus = 'error';
    }
    updateLink();
  }
  startInput.addEventListener('change', onDateChange);
  endInput.addEventListener('change', onDateChange);
  function paint() {
    grid.replaceChildren();
    monthLabel.textContent = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(visible);
    const weekdays = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
    weekdays.forEach(day => grid.append(el('span', 'weekday', day)));
    const firstWeekday = (visible.getDay() + 6) % 7;
    for (let i = 0; i < firstWeekday; i++) grid.append(el('span'));
    const count = new Date(visible.getFullYear(), visible.getMonth() + 1, 0).getDate();
    for (let day = 1; day <= count; day++) {
      const date = dayISO(visible.getFullYear(), visible.getMonth(), day);
      const taken = known && dateBlocked(date);
      const button = el('button', taken ? 'occupied' : '', String(day));
      button.type = 'button';
      button.disabled = loading || taken;
      button.title = `${date}: ${taken ? 'ocupada' : known ? 'disponible para consultar' : 'sin información confirmada'}`;
      button.setAttribute('aria-label', button.title);
      button.addEventListener('click', () => {
        if (!startInput.value || endInput.value) { startInput.value = date; endInput.value = ''; }
        else if (date > startInput.value) endInput.value = date;
        else startInput.value = date;
        onDateChange();
      });
      grid.append(button);
    }
  }
  async function loadMonth() {
    loading = true; paint(); feedback.textContent = 'Cargando disponibilidad…';
    try {
      const from = iso(visible), to = iso(nextMonth(visible));
      occupied = await getJson(`/api/cabins/${cabin.id}/occupancy?from=${from}&to=${to}`);
      known = true;
      feedback.textContent = 'Elegí fechas para incluirlas en la consulta. La estadía se confirma con el vendedor.';
    } catch { occupied = []; known = false; feedback.textContent = 'No se pudo consultar el calendario. Confirmá las fechas por WhatsApp.'; }
    loading = false; paint(); updateLink();
  }
  previous.addEventListener('click', () => { visible = monthStart(new Date(visible.getFullYear(), visible.getMonth() - 1, 1)); loadMonth(); });
  next.addEventListener('click', () => { visible = nextMonth(visible); loadMonth(); });
  updateLink = addWhatsApp(actions, site, cabin, selectedDates);
  loadMonth();
  return box;
}

async function renderCabin(site) {
  const container = $('#cabin-detail');
  const slug = new URLSearchParams(location.search).get('slug');
  if (!slug) { container.replaceChildren(el('p', 'empty', 'Falta elegir una cabaña.')); return; }
  try {
    const cabin = await getJson(`/api/cabins/${encodeURIComponent(slug)}`);
    container.replaceChildren();
    const header = el('header', 'detail-header');
    header.append(el('p', 'eyebrow', cabin.address || site.location || ''), el('h1', '', cabin.name), el('p', 'lead', cabin.summary || ''));
    const meta = el('p', 'meta', `${cabin.capacity || '—'} huéspedes${cabin.bedrooms ? ` · ${cabin.bedrooms} dormitorios` : ''}${cabin.bathrooms ? ` · ${cabin.bathrooms} baños` : ''}`);
    header.append(meta);
    const gallery = el('div', 'gallery');
    if (cabin.photos?.length) cabin.photos.forEach(photo => gallery.append(imageOrPlaceholder(photo, cabin.name)));
    else gallery.append(imageOrPlaceholder(null, cabin.name));
    const columns = el('div', 'detail-columns');
    const info = el('div');
    if (cabin.description) info.append(el('h2', '', 'La cabaña'), el('p', '', cabin.description));
    if (cabin.amenities?.length) {
      info.append(el('h2', '', 'Servicios'));
      const list = el('ul'); cabin.amenities.forEach(amenity => list.append(el('li', '', amenity))); info.append(list);
    }
    if (cabin.rules) info.append(el('h2', '', 'Reglas de estadía'), el('p', '', cabin.rules));
    const price = displayPrice(cabin, site);
    if (price) { info.append(el('h2', '', 'Precio orientativo'), price); if (cabin.price_note) info.append(el('p', 'notice', cabin.price_note)); }
    info.append(el('p', 'notice', 'La disponibilidad, el precio final y las condiciones se acuerdan con el vendedor.'));
    const aside = el('aside'); aside.append(makeCalendar(cabin, site));
    columns.append(info, aside);
    container.append(header, gallery, columns);
    document.title = `${cabin.name} · ${site.name || 'Cabañas'}`;
  } catch (error) { container.replaceChildren(el('p', 'empty', error.message)); }
}

function renderContact(site) {
  $('#contact-location').textContent = site.address || site.location || '';
  $('#contact-description').textContent = site.description || '';
  const extra = [site.phone ? `Teléfono: ${site.phone}` : '', site.email ? `Correo: ${site.email}` : ''].filter(Boolean);
  $('#contact-extra').textContent = extra.join(' · ');
  const url = whatsappUrl(site);
  if (url) { $('#contact-whatsapp').href = url; $('#contact-whatsapp').hidden = false; }
  else $('#contact-demo').hidden = false;
}

try {
  const site = await getJson('/api/site');
  applySite(site);
  if (page === 'home') await renderHome(site);
  if (page === 'cabin') await renderCabin(site);
  if (page === 'contact') renderContact(site);
} catch (error) {
  const target = $('#cabin-list') || $('#cabin-detail') || $('#main');
  target.append(el('p', 'empty', error.message));
}
