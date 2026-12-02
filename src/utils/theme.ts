// Tema da interface (claro, padrão, ou escuro). O index.html aplica o tema salvo antes da primeira pintura;
// aqui só trocamos o atributo do <html> e guardamos a preferência. Nenhum estado da build é tocado.
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'ragnaforge.theme';
const BG: Record<Theme, string> = { light: '#f5f7fc', dark: '#171b2d' };

export function currentTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
export function applyTheme(t: Theme) {
  const d = document.documentElement;
  d.setAttribute('data-theme', t);
  d.style.background = BG[t];
  d.style.colorScheme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch { /* sem armazenamento: vale só nesta sessão */ }
  window.dispatchEvent(new CustomEvent('rf-theme', { detail: t }));
}
