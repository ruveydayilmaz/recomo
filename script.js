const TMDB = {
  BASE:     'https://api.themoviedb.org/3',
  IMG_W185: 'https://image.tmdb.org/t/p/w185',
  IMG_W500: 'https://image.tmdb.org/t/p/w500',
};

const state = {
  apiKey:         'cff4fcb077113886be4e2e88bb1a784c', // This key is intentionally hardcoded and not tied to any sensitive accounts or billing methods.
  selectedMovies: [],  // [{ id, title, year, poster_path, selectedPoster, rating?, rewatch? }]
  gridSize:       4,
  showTitles:     false,
  collectionType: 'favorite',
  dragSrcIndex:   null,
  isExporting:    false,

  pendingMovie:       null,
  pendingPosterPath:  null,
  pendingRating:      0,
  pendingRewatch:     false,
};

const $ = id => document.getElementById(id);

const searchInput     = $('search-input');
const searchSpinner   = $('search-spinner');
const searchError     = $('search-error');
const searchResults   = $('search-results');
const selectionTray   = $('selection-tray');
const trayEmpty       = $('tray-empty');
const trayCount       = $('tray-count');
const clearBtn        = $('clear-btn');
const posterGrid      = $('poster-grid');
const gridWrap        = $('grid-container-wrap');
const downloadBtn     = $('download-btn');
const showTitlesBox   = $('show-titles');
const posterModal     = $('poster-modal');
const modalHeading    = $('modal-heading');
const modalEyebrow    = $('modal-eyebrow');
const posterOptions   = $('poster-options');
const modalClose      = $('modal-close');
const modalBackdrop   = $('modal-backdrop');
const modalFooter     = $('modal-footer');
const modalSelectedImg   = $('modal-selected-img');
const modalSelectedLabel = $('modal-selected-label');
const modalMetadata   = $('modal-metadata');
const modalConfirmBtn = $('modal-confirm-btn');
const starRating      = $('star-rating');
const rewatchCheckbox = $('rewatch-checkbox');
const toastEl         = $('toast');
let toastTimer = null;

function showToast(msg, type = 'success') {
  if (toastTimer) clearTimeout(toastTimer);
  toastEl.textContent = msg;
  toastEl.className   = `toast toast--${type}`;
  toastTimer = setTimeout(() => { toastEl.className = 'toast hidden'; }, 3200);
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function posterUrl(path, size = 'w500') {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

function starsToString(rating) {
  if (!rating) return '';
  const full = Math.floor(rating);
  const half = rating % 1 >= 0.5;
  return '★'.repeat(full) + (half ? '½' : '');
}

async function tmdbFetch(path, params = {}) {
  const url = new URL(`${TMDB.BASE}${path}`);
  url.searchParams.set('api_key', state.apiKey);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url.toString());
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.status_message || `HTTP ${res.status}`);
  }
  return res.json();
}

const doSearch = debounce(async (query) => {
  if (!query.trim()) {
    searchResults.innerHTML = '';
    searchSpinner.classList.add('hidden');
    searchError.classList.add('hidden');
    return;
  }
  searchSpinner.classList.remove('hidden');
  searchError.classList.add('hidden');
  try {
    const data = await tmdbFetch('/search/movie', { query, include_adult: 'false', page: 1 });
    renderSearchResults(data.results || []);
  } catch (err) {
    searchError.textContent = `Search failed: ${err.message}`;
    searchError.classList.remove('hidden');
  } finally {
    searchSpinner.classList.add('hidden');
  }
}, 320);

searchInput.addEventListener('input', e => {
  searchSpinner.classList.remove('hidden');
  doSearch(e.target.value);
});

function renderSearchResults(movies) {
  if (!movies.length) {
    searchResults.innerHTML = '<div class="search-empty">No films found for that query.</div>';
    return;
  }
  searchResults.innerHTML = '';
  movies.slice(0, 20).forEach(movie => {
    const card = document.createElement('div');
    const year = movie.release_date ? movie.release_date.slice(0, 4) : '';
    const isSelected = state.selectedMovies.some(m => m.id === movie.id);
    card.className  = `movie-card${isSelected ? ' is-selected' : ''}`;
    card.dataset.id = movie.id;
    card.setAttribute('role', 'listitem');
    card.setAttribute('aria-label', `${movie.title}${year ? `, ${year}` : ''}`);
    card.innerHTML = `
      ${movie.poster_path
        ? `<img class="movie-card-img" src="${posterUrl(movie.poster_path, 'w185')}" alt="${movie.title}" loading="lazy">`
        : `<div class="movie-card-no-poster">🎬</div>`}
      <div class="movie-card-overlay"></div>
      <div class="movie-card-info">
        <div class="movie-card-title">${escHtml(movie.title)}</div>
        ${year ? `<div class="movie-card-year">${year}</div>` : ''}
      </div>
      <div class="movie-card-check" aria-hidden="true">✓</div>
    `;
    card.addEventListener('click', () => openModal(movie));
    searchResults.appendChild(card);
  });
}

function updateSearchResultsSelection() {
  document.querySelectorAll('.movie-card').forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    card.classList.toggle('is-selected', state.selectedMovies.some(m => m.id === id));
  });
}

document.querySelectorAll('.type-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.collectionType = btn.dataset.type;
    renderGrid();
  });
});

async function openModal(movie) {
  state.pendingMovie      = movie;
  state.pendingPosterPath = null;
  state.pendingRating     = 0;
  state.pendingRewatch    = false;

  const existing = state.selectedMovies.find(m => m.id === movie.id);
  if (existing) {
    state.pendingPosterPath = existing.selectedPoster;
    state.pendingRating     = existing.rating  ?? 0;
    state.pendingRewatch    = existing.rewatch ?? false;
  }

  const year = movie.release_date ? movie.release_date.slice(0, 4) : '';
  modalHeading.textContent = movie.title + (year ? ` (${year})` : '');
  modalEyebrow.textContent = state.collectionType === 'recent' ? 'LOG ACTIVITY' : 'SELECT POSTER';

  modalFooter.classList.add('hidden');
  modalConfirmBtn.disabled = true;

  if (state.collectionType === 'recent') {
    modalMetadata.classList.remove('hidden');
    rewatchCheckbox.checked = state.pendingRewatch;
    renderStars(state.pendingRating);
  } else {
    modalMetadata.classList.add('hidden');
  }

  posterOptions.innerHTML = `<div class="modal-loading"><div class="modal-spinner"></div><span>Loading posters…</span></div>`;
  posterModal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  try {
    const data = await tmdbFetch(`/movie/${movie.id}/images`, { include_image_language: 'en,null' });
    let posters = data.posters || [];
    if (movie.poster_path && !posters.find(p => p.file_path === movie.poster_path)) {
      posters.unshift({ file_path: movie.poster_path, vote_average: 0, iso_639_1: null });
    }
    if (!posters.length) {
      posterOptions.innerHTML = '<p style="color:var(--cream-muted);grid-column:1/-1;text-align:center;padding:40px;font-style:italic;">No posters found for this film.</p>';
      return;
    }
    renderPosterOptions(posters.slice(0, 24));

    if (state.pendingPosterPath) {
      revealFooter(state.pendingPosterPath);
    }
  } catch (err) {
    posterOptions.innerHTML = `<p style="color:#d07060;grid-column:1/-1;text-align:center;padding:40px;">Could not load posters: ${err.message}</p>`;
  }
}

function renderPosterOptions(posters) {
  posterOptions.innerHTML = '';
  posters.forEach(poster => {
    const opt = document.createElement('div');
    const isThis = state.pendingPosterPath === poster.file_path;
    opt.className    = `poster-option${isThis ? ' is-selected' : ''}`;
    opt.dataset.path = poster.file_path;
    opt.innerHTML = `
      <img class="poster-option-img" src="${posterUrl(poster.file_path, 'w185')}" alt="Poster option" loading="lazy">
      <div class="poster-option-selected-mark">✓</div>
    `;
    opt.addEventListener('click', () => onPosterClick(poster.file_path));
    posterOptions.appendChild(opt);
  });
}

function onPosterClick(posterPath) {
  state.pendingPosterPath = posterPath;

  posterOptions.querySelectorAll('.poster-option').forEach(el => {
    el.classList.toggle('is-selected', el.dataset.path === posterPath);
  });

  revealFooter(posterPath);
}

function revealFooter(posterPath) {
  const imgUrl = posterUrl(posterPath, 'w185');
  modalSelectedImg.src = imgUrl || '';
  modalSelectedImg.style.display = imgUrl ? 'block' : 'none';
  modalSelectedLabel.textContent = 'Poster selected';

  modalFooter.classList.remove('hidden');
  modalConfirmBtn.disabled = false;
}

function renderStars(value) {
  starRating.querySelectorAll('.star-btn').forEach(btn => {
    btn.classList.toggle('active', parseFloat(btn.dataset.value) === value);
  });
}

starRating.addEventListener('click', e => {
  const btn = e.target.closest('.star-btn');
  if (!btn) return;
  const val = parseFloat(btn.dataset.value);
  state.pendingRating = state.pendingRating === val ? 0 : val;
  renderStars(state.pendingRating);
});

rewatchCheckbox.addEventListener('change', () => {
  state.pendingRewatch = rewatchCheckbox.checked;
});

modalConfirmBtn.addEventListener('click', () => {
  if (!state.pendingPosterPath || !state.pendingMovie) return;
  commitSelection();
});

function commitSelection() {
  const movie     = state.pendingMovie;
  const posterPath = state.pendingPosterPath;
  const year       = movie.release_date ? movie.release_date.slice(0, 4) : '';
  const idx        = state.selectedMovies.findIndex(m => m.id === movie.id);

  const entry = {
    id:             movie.id,
    title:          movie.title,
    year,
    poster_path:    movie.poster_path || posterPath,
    selectedPoster: posterPath,
    rating:         state.collectionType === 'recent' ? state.pendingRating  : undefined,
    rewatch:        state.collectionType === 'recent' ? state.pendingRewatch : undefined,
  };

  if (idx >= 0) {
    state.selectedMovies[idx] = entry;
  } else {
    state.selectedMovies.push(entry);
  }

  renderTray();
  renderGrid();
  updateSearchResultsSelection();
  showToast(`"${movie.title}" added to your collection`);
  closeModal();
}

function closeModal() {
  posterModal.classList.add('hidden');
  document.body.style.overflow = '';
  state.pendingMovie      = null;
  state.pendingPosterPath = null;
}

modalClose.addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', closeModal);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function renderTray() {
  const count = state.selectedMovies.length;
  trayCount.textContent = `${count} film${count !== 1 ? 's' : ''} selected`;
  selectionTray.querySelectorAll('.tray-item').forEach(el => el.remove());

  if (count === 0) { trayEmpty.classList.remove('hidden'); return; }
  trayEmpty.classList.add('hidden');

  state.selectedMovies.forEach((movie, idx) => {
    const item = document.createElement('div');
    item.className     = 'tray-item';
    item.draggable     = true;
    item.dataset.index = idx;
    item.setAttribute('title', `${movie.title}${movie.year ? ` (${movie.year})` : ''}`);

    const src = posterUrl(movie.selectedPoster, 'w185') || posterUrl(movie.poster_path, 'w185');
    item.innerHTML = (src
      ? `<img class="tray-item-img" src="${src}" alt="${escHtml(movie.title)}" loading="lazy">`
      : `<div class="tray-item-no-poster">🎬</div>`)
      + `<button class="tray-item-remove" aria-label="Remove ${escHtml(movie.title)}" data-index="${idx}">✕</button>`;

    item.addEventListener('dragstart', onDragStart);
    item.addEventListener('dragover',  onDragOver);
    item.addEventListener('drop',      onDrop);
    item.addEventListener('dragend',   onDragEnd);
    item.addEventListener('dragleave', onDragLeave);
    selectionTray.appendChild(item);
  });

  selectionTray.querySelectorAll('.tray-item-remove').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const i = parseInt(btn.dataset.index, 10);
      state.selectedMovies.splice(i, 1);
      renderTray(); renderGrid(); updateSearchResultsSelection();
    });
  });
}

clearBtn.addEventListener('click', () => {
  if (!state.selectedMovies.length) return;
  state.selectedMovies = [];
  renderTray(); renderGrid(); updateSearchResultsSelection();
  showToast('Selection cleared.');
});

function onDragStart(e) {
  state.dragSrcIndex = parseInt(this.dataset.index, 10);
  this.classList.add('is-dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', state.dragSrcIndex);
}
function onDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  this.classList.add('drag-target');
}
function onDragLeave() { this.classList.remove('drag-target'); }
function onDrop(e) {
  e.preventDefault();
  this.classList.remove('drag-target');
  const destIdx = parseInt(this.dataset.index, 10);
  if (state.dragSrcIndex === null || state.dragSrcIndex === destIdx) return;
  const [moved] = state.selectedMovies.splice(state.dragSrcIndex, 1);
  state.selectedMovies.splice(destIdx, 0, moved);
  renderTray(); renderGrid();
}
function onDragEnd() {
  document.querySelectorAll('.tray-item').forEach(el =>
    el.classList.remove('is-dragging', 'drag-target'));
  state.dragSrcIndex = null;
}

document.querySelectorAll('.size-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.gridSize = parseInt(btn.dataset.size, 10);
    renderGrid();
  });
});

showTitlesBox.addEventListener('change', () => {
  state.showTitles = showTitlesBox.checked;
  renderGrid();
});

function renderGrid() {
  posterGrid.innerHTML = '';
  posterGrid.dataset.size = state.gridSize;

  const titleEl = document.createElement('div');
  titleEl.className = 'grid-title-banner';
  titleEl.innerHTML = `<span class="grid-title-text">${state.collectionType === 'recent' ? 'RECENT ACTIVITY' : 'FAVORITES'}</span>`;
  posterGrid.appendChild(titleEl);

  for (let i = 0; i < state.gridSize; i++) {
    const movie = state.selectedMovies[i];

    if (movie && state.collectionType === 'recent') {
      const wrap = document.createElement('div');
      wrap.className = 'grid-slot-wrap';

      const slot = document.createElement('div');
      const src = posterUrl(movie.selectedPoster, 'w500') || posterUrl(movie.poster_path, 'w500');
      slot.className = 'grid-slot is-filled';
      let inner = src
        ? `<img class="grid-slot-img" src="${src}" alt="${escHtml(movie.title)}" crossorigin="anonymous" loading="lazy">`
        : `<div class="grid-slot-placeholder">🎬</div>`;

      if (state.showTitles) {
        inner += `
          <div class="grid-slot-title-bar">
            <div class="grid-slot-title">${escHtml(movie.title)}</div>
            ${movie.year ? `<div class="grid-slot-year">${movie.year}</div>` : ''}
          </div>`;
      }
      slot.innerHTML = inner;
      wrap.appendChild(slot);

      const meta = document.createElement('div');
      meta.className = 'grid-slot-activity-meta';
      const stars = starsToString(movie.rating);
      meta.innerHTML = `
        <span class="grid-slot-activity-stars">${escHtml(stars)}</span>
        ${movie.rewatch ? `<span class="grid-slot-activity-rewatch" title="Rewatch">↺</span>` : ''}
      `;
      wrap.appendChild(meta);
      posterGrid.appendChild(wrap);

    } else if (movie) {
      // Favorites
      const slot = document.createElement('div');
      const src = posterUrl(movie.selectedPoster, 'w500') || posterUrl(movie.poster_path, 'w500');
      slot.className = 'grid-slot is-filled';
      let inner = src
        ? `<img class="grid-slot-img" src="${src}" alt="${escHtml(movie.title)}" crossorigin="anonymous" loading="lazy">`
        : `<div class="grid-slot-placeholder">🎬</div>`;
      if (state.showTitles) {
        inner += `
          <div class="grid-slot-title-bar">
            <div class="grid-slot-title">${escHtml(movie.title)}</div>
            ${movie.year ? `<div class="grid-slot-year">${movie.year}</div>` : ''}
          </div>`;
      }
      slot.innerHTML = inner;
      posterGrid.appendChild(slot);

    } else {
      // Empty
      const slot = document.createElement('div');
      slot.className = state.collectionType === 'recent' ? 'grid-slot-wrap' : '';

      if (state.collectionType === 'recent') {
        const inner = document.createElement('div');
        inner.className = 'grid-slot';
        inner.innerHTML = `<div class="grid-slot-placeholder"><span style="font-size:24px;opacity:0.25">⬚</span><span style="font-size:10px;opacity:0.3">Empty</span></div>`;
        slot.appendChild(inner);
        const meta = document.createElement('div');
        meta.className = 'grid-slot-activity-meta';
        slot.appendChild(meta);
        posterGrid.appendChild(slot);
      } else {
        slot.className = 'grid-slot';
        slot.innerHTML = `<div class="grid-slot-placeholder"><span style="font-size:24px;opacity:0.25">⬚</span><span style="font-size:10px;opacity:0.3">Empty</span></div>`;
        posterGrid.appendChild(slot);
      }
    }
  }
}

downloadBtn.addEventListener('click', async () => {
  if (state.isExporting) return;
  if (!window.html2canvas) {
    showToast('html2canvas is not loaded yet.', 'error');
    return;
  }

  state.isExporting = true;
  const origHTML = downloadBtn.innerHTML;
  downloadBtn.innerHTML = '<span>⏳</span><span>Generating…</span>';
  downloadBtn.disabled  = true;

  try {
    const imgs = posterGrid.querySelectorAll('img');
    await Promise.allSettled(Array.from(imgs).map(img =>
      img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; })
    ));

    gridWrap.classList.add('exporting');
    document.body.classList.add('is-exporting');
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));

    const canvas = await html2canvas(gridWrap, {
      useCORS:        true,
      allowTaint:     false,
      backgroundColor: '#14181c',
      scale:          2,
      logging:        false,
      ignoreElements: el => el.classList.contains('grain-overlay'),
    });

    gridWrap.classList.remove('exporting');
    document.body.classList.remove('is-exporting');

    canvas.toBlob(blob => {
      if (!blob) { showToast('Export failed: could not generate image.', 'error'); return; }
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `recomo-grid-${state.gridSize}.png`;
      link.href = blobUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      showToast('Image downloaded!');
    }, 'image/png');

  } catch (err) {
    gridWrap.classList.remove('exporting');
    document.body.classList.remove('is-exporting');
    showToast(`Export failed: ${err.message}`, 'error');
    console.error('html2canvas error:', err);
  } finally {
    downloadBtn.innerHTML = origHTML;
    downloadBtn.disabled  = false;
    state.isExporting     = false;
  }
});

renderGrid();