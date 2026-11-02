import { cleanText, normalizeText } from './text.util';

describe('text.util', () => {
  it('cleanText remove espaços nas pontas e colapsa os internos', () => {
    expect(cleanText('  maria   da \t silva ')).toBe('maria da silva');
  });

  it('normalizeText ignora acentos, maiúsculas e espaços repetidos', () => {
    expect(normalizeText('João  Silva')).toBe(normalizeText('JOAO SILVA'));
    expect(normalizeText(' Gravação ')).toBe('gravacao');
    expect(normalizeText('ÁGATA ÇÕÑ')).toBe('agata con');
  });
});
