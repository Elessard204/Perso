// Formatage français des montants, taux et ratios. Une valeur absente s'affiche « n. d. ».
const ESPACE = ' ';
const ABSENT = 'n. d.';

function estAbsent(x) {
  return x === null || x === undefined || typeof x !== 'number' || !Number.isFinite(x);
}

function grouper(entier) {
  return String(entier).replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE);
}

function decimales(x, n) {
  const [ent, dec] = Math.abs(x).toFixed(n).split('.');
  return (x < 0 && Number(Math.abs(x).toFixed(n)) !== 0 ? '-' : '') + grouper(ent) + (dec ? `,${dec}` : '');
}

// 1 234 567 $ ; les montants négatifs entre parenthèses.
export function argent(x) {
  if (estAbsent(x)) return ABSENT;
  const arrondi = Math.round(Math.abs(x));
  const texte = `${grouper(arrondi)}${ESPACE}$`;
  return x < 0 && arrondi !== 0 ? `(${texte})` : texte;
}

// Montant abrégé : 2,10 M$ ou 455 k$.
export function argentCourt(x) {
  if (estAbsent(x)) return ABSENT;
  const abs = Math.abs(x);
  const signe = x < 0 ? '-' : '';
  if (abs >= 1e6) return `${signe}${decimales(abs / 1e6, 2)}${ESPACE}M$`;
  if (abs >= 1e3) return `${signe}${decimales(abs / 1e3, 0)}${ESPACE}k$`;
  return `${signe}${decimales(abs, 0)}${ESPACE}$`;
}

export function pourcent(x, n = 2) {
  return estAbsent(x) ? ABSENT : `${decimales(x * 100, n)}${ESPACE}%`;
}

export function ratio(x) {
  return estAbsent(x) ? ABSENT : decimales(x, 2);
}

export function fois(x) {
  return estAbsent(x) ? ABSENT : `${decimales(x, 2)}×`;
}

export function nombre(x, n = 0) {
  return estAbsent(x) ? ABSENT : decimales(x, n);
}
