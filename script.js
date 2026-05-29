const TMDB = {
  BASE:       'https://api.themoviedb.org/3',
  IMG_W500:   'https://image.tmdb.org/t/p/w500',
  IMG_ORIG:   'https://image.tmdb.org/t/p/original',
  IMG_W342:   'https://image.tmdb.org/t/p/w342',
  IMG_W185:   'https://image.tmdb.org/t/p/w185',
};

const state = {
  apiKey:          'cff4fcb077113886be4e2e88bb1a784c', // This key is intentionally hardcoded and not tied to any sensitive accounts or billing methods.
  selectedMovies:  [],   // [{ id, title, year, poster_path, selectedPoster }]
  gridSize:        4,
  showTitles:      false,
  searchDebounce:  null,
  dragSrcIndex:    null,
};

const $ = id => document.getElementById(id);
const searchInput    = $('search-input');
const searchSpinner  = $('search-spinner');
const searchError    = $('search-error');
const searchResults  = $('search-results');
const selectionTray  = $('selection-tray');
const trayEmpty      = $('tray-empty');
const trayCount      = $('tray-count');
const clearBtn       = $('clear-btn');
const posterGrid     = $('poster-grid');
const gridWrap     = $('grid-container-wrap');
const downloadBtn    = $('download-btn');
const showTitlesBox  = $('show-titles');
const posterModal    = $('poster-modal');
const modalHeading   = $('modal-heading');
const posterOptions  = $('poster-options');
const modalClose     = $('modal-close');
const modalBackdrop  = $('modal-backdrop');
const toastEl        = $('toast');
let toastTimer       = null;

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

async function tmdbFetch(path, params = {}) {
  if (!state.apiKey) throw new Error('NO_KEY');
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

function posterUrl(path, size = 'w500') {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

const doSearch = debounce(async (query) => {
  if (!query.trim()) {
    searchResults.innerHTML = '';
    searchSpinner.classList.add('hidden');
    searchError.classList.add('hidden');
    return;
  }

  if (!state.apiKey) {
    searchSpinner.classList.add('hidden');
    return;
  }

  searchSpinner.classList.remove('hidden');
  searchError.classList.add('hidden');

  try {
    const data = await tmdbFetch('/search/movie', { query, include_adult: 'false', page: 1 });
    renderSearchResults(data.results || []);
  } catch (err) {
    if (err.message === 'NO_KEY') {
    } else {
      searchError.textContent = `Search failed: ${err.message}`;
      searchError.classList.remove('hidden');
    }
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
    const card  = document.createElement('div');
    const year  = movie.release_date ? movie.release_date.slice(0, 4) : '';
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
    card.addEventListener('click', () => onMovieClick(movie));
    searchResults.appendChild(card);
  });
}

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

async function onMovieClick(movie) {
  const year = movie.release_date ? movie.release_date.slice(0, 4) : '';
  modalHeading.textContent = movie.title + (year ? ` (${year})` : '');
  posterOptions.innerHTML  = `<div class="modal-loading"><div class="modal-spinner"></div><span>Loading posters…</span></div>`;
  posterModal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  try {
    const data = await tmdbFetch(`/movie/${movie.id}/images`, { include_image_language: 'en,null' });
    const posters = data.posters || [];

    const allPosters = posters.length > 0 ? posters : [];
    if (movie.poster_path && !allPosters.find(p => p.file_path === movie.poster_path)) {
      allPosters.unshift({ file_path: movie.poster_path, vote_average: 0, iso_639_1: null });
    }

    if (!allPosters.length) {
      posterOptions.innerHTML = '<p style="color:var(--cream-muted);grid-column:1/-1;text-align:center;padding:40px;font-style:italic;">No posters found for this film.</p>';
      return;
    }

    renderPosterOptions(movie, allPosters.slice(0, 24));
  } catch (err) {
    posterOptions.innerHTML = `<p style="color:#d07060;grid-column:1/-1;text-align:center;padding:40px;">Could not load posters: ${err.message}</p>`;
  }
}

function renderPosterOptions(movie, posters) {
  const currentSelected = state.selectedMovies.find(m => m.id === movie.id);
  posterOptions.innerHTML = '';

  posters.forEach((poster) => {
    const opt = document.createElement('div');
    const isThis = currentSelected && currentSelected.selectedPoster === poster.file_path;
    opt.className    = `poster-option${isThis ? ' is-selected' : ''}`;
    opt.dataset.path = poster.file_path;
    opt.innerHTML    = `
      <img class="poster-option-img" src="${posterUrl(poster.file_path, 'w185')}" alt="Poster option" loading="lazy">
      <div class="poster-option-selected-mark">✓</div>
    `;
    opt.addEventListener('click', () => {
      selectPosterForMovie(movie, poster.file_path);

      posterOptions.querySelectorAll('.poster-option').forEach(el => el.classList.remove('is-selected'));
      opt.classList.add('is-selected');
    });
    posterOptions.appendChild(opt);
  });
}

function selectPosterForMovie(movie, posterPath) {
  const year = movie.release_date ? movie.release_date.slice(0, 4) : '';
  const idx  = state.selectedMovies.findIndex(m => m.id === movie.id);

  if (idx >= 0) {
    state.selectedMovies[idx].selectedPoster = posterPath;
  } else {
    state.selectedMovies.push({
      id:             movie.id,
      title:          movie.title,
      year,
      poster_path:    movie.poster_path || posterPath,
      selectedPoster: posterPath,
    });
  }

  renderTray();
  renderGrid();
  updateSearchResultsSelection();
  showToast(`"${movie.title}" added to your collection`);

  setTimeout(closeModal, 180);
}

function closeModal() {
  posterModal.classList.add('hidden');
  document.body.style.overflow = '';
}
modalClose.addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', closeModal);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function renderTray() {
  const count = state.selectedMovies.length;
  trayCount.textContent = `${count} film${count !== 1 ? 's' : ''} selected`;

  selectionTray.querySelectorAll('.tray-item').forEach(el => el.remove());

  if (count === 0) {
    trayEmpty.classList.remove('hidden');
    return;
  }
  trayEmpty.classList.add('hidden');

  state.selectedMovies.forEach((movie, idx) => {
    const item = document.createElement('div');
    item.className     = 'tray-item';
    item.draggable     = true;
    item.dataset.index = idx;
    item.setAttribute('title', `${movie.title}${movie.year ? ` (${movie.year})` : ''}`);

    const src = posterUrl(movie.selectedPoster, 'w185') || posterUrl(movie.poster_path, 'w185');
    item.innerHTML = src
      ? `<img class="tray-item-img" src="${src}" alt="${escHtml(movie.title)}" loading="lazy">`
      : `<div class="tray-item-no-poster">🎬</div>`;
    item.innerHTML += `<button class="tray-item-remove" aria-label="Remove ${escHtml(movie.title)}" data-index="${idx}">✕</button>`;

    item.addEventListener('dragstart', onDragStart);
    item.addEventListener('dragover',  onDragOver);
    item.addEventListener('drop',      onDrop);
    item.addEventListener('dragend',   onDragEnd);
    item.addEventListener('dragleave', onDragLeave);

    selectionTray.appendChild(item);
  });

  selectionTray.querySelectorAll('.tray-item-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const i = parseInt(btn.dataset.index, 10);
      state.selectedMovies.splice(i, 1);
      renderTray();
      renderGrid();
      updateSearchResultsSelection();
    });
  });
}

clearBtn.addEventListener('click', () => {
  if (!state.selectedMovies.length) return;
  state.selectedMovies = [];
  renderTray();
  renderGrid();
  updateSearchResultsSelection();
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
  const movies = state.selectedMovies;
  const [moved] = movies.splice(state.dragSrcIndex, 1);
  movies.splice(destIdx, 0, moved);
  renderTray();
  renderGrid();
}

function onDragEnd() {
  document.querySelectorAll('.tray-item').forEach(el => {
    el.classList.remove('is-dragging', 'drag-target');
  });
  state.dragSrcIndex = null;
}

document.querySelectorAll('.size-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.gridSize = parseInt(btn.dataset.size, 10);
    posterGrid.dataset.size = state.gridSize;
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
  titleEl.innerHTML = `<span class="grid-title-text">FAVORITES</span>`;
  posterGrid.appendChild(titleEl);

  for (let i = 0; i < state.gridSize; i++) {
    const slot  = document.createElement('div');
    const movie = state.selectedMovies[i];

    if (movie) {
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
    } else {
      slot.className = 'grid-slot';
      slot.innerHTML = `<div class="grid-slot-placeholder"><span style="font-size:24px;opacity:0.25">⬚</span><span style="font-size:10px;opacity:0.3">Empty</span></div>`;
    }
    posterGrid.appendChild(slot);
  }
}

downloadBtn.addEventListener('click', async () => {
  if (!window.html2canvas) {
    showToast('html2canvas is not loaded yet. Please wait a moment.', 'error');
    return;
  }

  const origText = downloadBtn.innerHTML;
  downloadBtn.innerHTML = '<span>⏳</span><span>Generating…</span>';
  downloadBtn.disabled  = true;

  try {
    const imgs = posterGrid.querySelectorAll('img');
    await Promise.allSettled(Array.from(imgs).map(img => {
      if (img.complete) return Promise.resolve();
      return new Promise(res => { img.onload = res; img.onerror = res; });
    }));

    gridWrap.classList.add('exporting');

    const canvas = await html2canvas(gridWrap, {
      useCORS:         true,
      allowTaint:      false,
      backgroundColor: '#0d0c0a',
      scale:           2,
      logging:         false,
    });

    gridWrap.classList.remove('exporting');

    const link    = document.createElement('a');
    link.download = `cinephile-grid-${state.gridSize}.png`;
    link.href     = canvas.toDataURL('image/png');
    link.click();
    showToast('Image downloaded!');
  } catch (err) {
    showToast(`Export failed: ${err.message}`, 'error');
    console.error('html2canvas error:', err);
  } finally {
    downloadBtn.innerHTML = origText;
    downloadBtn.disabled  = false;
  }
});

function updateSearchResultsSelection() {
  document.querySelectorAll('.movie-card').forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    const sel = state.selectedMovies.some(m => m.id === id);
    card.classList.toggle('is-selected', sel);
  });
}

renderGrid();
