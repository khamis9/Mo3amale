"use client"
import Link from 'next/link';
import { Plus, Search, ArrowUpRight, ChevronDown, Folder, FileText } from 'lucide-react';
import { useState } from 'react';
import { UserMenu } from '../user-menu';
import { useT } from '../i18n';
import { BarryAvatar } from '../barry-avatar';
import { CATEGORIES, type CategoryId, type CaseLabel } from './case-categories';
import type { CaseListItem } from '@/lib/queries/types.ts';

/** Legal categories contain cases, with explicit rather than inferred filing. */
export function ChatSidebar({ cases, labels, selected, category, onCategoryChange, onSelect, onNew }: {
  cases: CaseListItem[]; labels: Record<string, CaseLabel>; selected: string | null;
  category: CategoryId; onCategoryChange: (category: CategoryId) => void;
  onSelect: (id: string | null) => void; onNew: (category?: CategoryId) => void;
}) {
  const [filter, setFilter] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>(CATEGORIES.filter((c) => c.id !== 'general').map((c) => c.id));
  const { lang } = useT(); const ar = lang === 'ar';
  const filtered = cases.filter((c) => `${labels[c.id]?.title ?? ''} ${c.clientName} ${c.subjectLine}`.toLowerCase().includes(filter.toLowerCase()));
  return <>
    <div className="flex items-center justify-between px-5 pt-5 pb-7"><button onClick={() => onSelect(null)} className="flex items-center gap-2 text-start" aria-label="Barry home"><BarryAvatar size="md" decorative/><span className="text-[25px] font-semibold tracking-[-1px]">barry<span className="text-barry">.</span></span></button></div>
    <div className="px-4"><button onClick={() => onNew()} className="desk-new-case"><Plus size={16}/>{ar ? 'ملف جديد' : 'New case'}<ArrowUpRight className="ms-auto" size={16}/></button><div className="mt-3 flex items-center gap-2 px-2 py-2 text-ink-muted"><Search size={14}/><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={ar ? 'البحث في الملفات' : 'Find a case…'} aria-label="Search cases" className="w-full bg-transparent text-xs outline-none"/></div></div>
    <label className="sidebar-filing"><span>{ar ? 'تصنيف الملف الحالي' : 'File this case under'}</span><select aria-label="Case category" value={category} onChange={(e) => onCategoryChange(e.target.value as CategoryId)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{ar ? c.ar : c.label}</option>)}</select></label>
    <div className="mt-4 flex min-h-0 flex-1 flex-col"><div className="flex items-center justify-between px-6 pb-3"><h2 className="text-[11px] font-semibold text-ink-muted">{ar ? 'الفئات' : 'Categories'}</h2><span className="text-[10px] text-ink-muted">{cases.length} {ar ? 'ملفات' : 'cases'}</span></div><nav aria-label="Case categories" className="min-h-0 flex-1 overflow-y-auto px-3">
      {CATEGORIES.map((category) => {
        const items = filtered.filter((c) => (labels[c.id]?.category ?? 'general') === category.id);
        if (filter && items.length === 0) return null;
        const open = !collapsed.includes(category.id) || !!filter;
        return <div key={category.id} className="mb-1"><div className="category-heading"><button aria-expanded={open} aria-controls={`category-${category.id}`} onClick={() => setCollapsed((old) => open ? [...old, category.id] : old.filter((id) => id !== category.id))}><Folder size={15}/><span>{ar ? category.ar : category.label}</span><span className="category-count">{items.length}</span><ChevronDown size={12} className={open ? '' : '-rotate-90'}/></button><button className="category-add" aria-label={`New ${category.label} case`} onClick={() => onNew(category.id)}><Plus size={13}/></button></div>{open && <div id={`category-${category.id}`} className="category-cases">{items.map((c) => <button key={c.id} onClick={() => onSelect(c.id)} aria-current={selected === c.id ? 'page' : undefined} className={`category-case ${selected === c.id ? 'case-selected' : ''}`}><FileText size={13}/><span dir="auto">{labels[c.id]?.title || c.clientName.replace(/^FAKE\s*/i, '')}</span></button>)}{!items.length && <button className="category-empty" onClick={() => onNew(category.id)}>{filter ? (ar ? 'لا توجد نتائج' : 'No matching cases') : (ar ? '+ أضف أول ملف' : '+ Add your first case')}</button>}</div>}</div>;
      })}
    </nav></div>
    <div className="mx-4 mt-4 rounded-2xl border border-[#d6ded0] bg-[#e8eddf] p-4"><p className="text-[12px] font-medium text-[#405943]">{ar ? 'تفاصيل أقل على بالك.' : 'A little less on your mind.'}</p><p className="mt-2 text-[11px] leading-relaxed text-[#5b6c55]">{ar ? 'أرتب التفاصيل. أنت تتولى القرار.' : 'Every case in its place. Every next step a little clearer.'}</p></div><p className="px-5 pt-3 text-[10px] text-ink-muted">{ar ? 'التصنيف محفوظ في هذا المتصفح.' : 'Desk categories are saved in this browser.'}</p>
    <div className="mt-3 flex items-center justify-between border-t border-line px-5 py-4"><div className="flex items-center gap-2"><UserMenu/><span className="text-[11px] text-ink-muted">Mo3amala workspace</span></div><Link href="/approvals" aria-label="Review approvals" className="chat-icon-button"><ArrowUpRight size={16}/></Link></div>
  </>;
}
