export function cleanText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeText(value: string): string {
  return cleanText(value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
}
