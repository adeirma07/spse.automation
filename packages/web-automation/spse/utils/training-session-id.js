/** Named classroom IDs are distinct from legacy numeric sessions. */
export function isNamedTrainingSession(value) {
  return typeof value === 'string'
    && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)
    && /[A-Za-z_-]/.test(value);
}

export function requireNamedTrainingSession(value) {
  if (!isNamedTrainingSession(value)) {
    throw new Error('ID sesi pelatihan harus 1–64 karakter huruf, angka, - atau _, diawali huruf/angka.');
  }
  return value;
}
