// Desk organization is local to this browser; it never changes a case's legal playbook.
export const CATEGORIES = [
  { id: 'criminal', label: 'Criminal law', ar: 'القانون الجزائي' },
  { id: 'civil', label: 'Civil law', ar: 'القانون المدني' },
  { id: 'property', label: 'Property', ar: 'العقارات' },
  { id: 'family', label: 'Family & inheritance', ar: 'العائلة والميراث' },
  { id: 'commercial', label: 'Business & commercial', ar: 'الأعمال والتجارة' },
  { id: 'general', label: 'General matters', ar: 'ملفات عامة' },
] as const;
export type CategoryId = typeof CATEGORIES[number]['id'];
export type CaseLabel = { category: CategoryId; title: string };
const KEY = 'barry:case-desk:v1';
export const CATEGORY_EVENT = 'barry:case-labels';
export function readCaseLabels(): Record<string, CaseLabel> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => value && typeof value.title === 'string' && CATEGORIES.some((c) => c.id === value.category)));
  } catch { return {}; }
}
export function saveCaseLabel(id: string, label: CaseLabel): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readCaseLabels(), [id]: label })); window.dispatchEvent(new Event(CATEGORY_EVENT)); return true; }
  catch { return false; }
}
