export const cinemaPreferenceKey = 'poker.cinema.v1';
export const defaultCinema = Object.freeze({ quality: 'auto', motion: true, reflections: true, intro: true });

export function normalizeCinema(source = {}) {
  return {
    quality: ['detail', 'economy'].includes(source?.quality) ? source.quality : 'auto',
    motion: source?.motion !== false,
    reflections: source?.reflections !== false,
    intro: source?.intro !== false
  };
}

export function loadCinema(storage = globalThis.localStorage) {
  try { return normalizeCinema(JSON.parse(storage.getItem(cinemaPreferenceKey))); }
  catch { return defaultCinema; }
}
