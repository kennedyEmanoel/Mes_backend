export function productLabel(commercialName: string, version: string | null) {
  return `${commercialName} ${version ?? ''}`.trim();
}

export function stepLabel(stepTemplate: string, variation?: string | null) {
  return variation ? `${stepTemplate} · ${variation}` : stepTemplate;
}

export function efficiency(produced: number, target: number): number | null {
  return target > 0 ? (produced / target) * 100 : null;
}
