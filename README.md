# Recomo

Recomo is a movie poster grid builder inspired by Letterboxd. Users can search for films, select preferred posters from multiple available variants, curate personalized collections, and export high-quality shareable poster grids.

![Card Example](./public/cinephile-grid.png)

---

## Features

* Movie search powered by TMDB
* Multiple poster selection per movie
* Curated 4, 8, and 12-film grid layouts
* Drag-and-drop reordering
* High-resolution PNG export
* Optional title overlays (fix needed)
* Fully client-side architecture

---

## Exporting Grids

Recomo uses `html2canvas` to generate downloadable PNG exports of curated poster grids.

Exports are rendered using a fixed-size container to ensure consistent image dimensions regardless of viewport size.

---

## TODO

* Improve mobile responsiveness and adaptive layouts
* Add custom grid aspect ratios
* Add import/export presets
* Improve accessibility support
* Add keyboard navigation for poster selection
* Add custom poster feature

---

## License

This project is provided for personal use.

Movie metadata and poster assets are provided by TMDB and remain subject to their respective terms and licensing.
