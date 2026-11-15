import type { Metadata } from "next"
import type { ReactNode } from "react"
import { ArrowRight, Check, FileUp, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, CardAction } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AppShell } from "@/components/mo3amala/app-shell"
import { BarryAvatar } from "@/components/mo3amala/barry-avatar"
import { BarryStatusLine } from "@/components/mo3amala/barry-status-line"
import { CitationChip } from "@/components/mo3amala/citation-chip"
import { EmptyState } from "@/components/mo3amala/empty-state"
import { IssueCard } from "@/components/mo3amala/issue-card"
import { PageHeader } from "@/components/mo3amala/page-header"
import { StatusPill } from "@/components/mo3amala/status-pill"
import { CitationSheetDemo } from "./citation-sheet-demo"

export const metadata: Metadata = { title: "Design system" }

const SECTIONS = [
  ["tokens", "Colour tokens"],
  ["type", "Typography"],
  ["buttons", "Buttons"],
  ["inputs", "Inputs"],
  ["badges", "Badges"],
  ["status", "Status pills"],
  ["issues", "Issue cards"],
  ["citations", "Citations & sheet"],
  ["barry", "Barry"],
  ["tabs", "Tabs"],
  ["cards", "Cards"],
  ["headers", "Page header"],
  ["empty", "Empty state"],
] as const

const NEUTRALS = [
  ["paper", "#FAF8F4", "Page background"],
  ["paper-deep", "#F1EDE4", "Recessed fills"],
  ["surface", "#FFFFFF", "Cards, inputs, sheets"],
  ["ink", "#17171C", "Text · 16.8:1, top bar"],
  ["ink-muted", "#57575F", "Secondary text · 6.8:1"],
  ["line", "#E2DCD0", "Hairline borders"],
  ["line-strong", "#8F8A80", "Input borders · 3.4:1"],
  ["crimson", "#D4204A", "Primary action, BLOCKED"],
  ["barry", "#0B7A3E", "Barry text · 5.4:1"],
  ["barry-tint", "#E7F4EC", "Barry tint"],
  ["barry-fill", "#00A651", "Barry graphic only"],
] as const

const SEMANTIC = [
  ["danger", "Blocked / failed check", "#A3173A", "#FCE1E7"],
  ["warn", "Warning", "#7A4A00", "#FCEBC5"],
  ["ok", "Passed / resolved", "#17603A", "#DDF1E4"],
  ["lawyer", "Lawyer actions", "#2A5399", "#E0EAFA"],
  ["barry", "Barry only", "#0B7A3E", "#E7F4EC"],
] as const

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <h2 id={`${id}-title`} className="text-xl font-semibold tracking-[-0.01em] text-ink">
        {title}
      </h2>
      {description && <p className="mt-1 max-w-[65ch] text-[15px] text-ink-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

function Panel({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-line bg-surface p-5 ${className ?? ""}`}>
      {label && <p className="mb-3 text-[13px] font-medium text-ink-muted">{label}</p>}
      {children}
    </div>
  )
}

export default function DesignPage() {
  return (
    <AppShell breadcrumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Design system" }]}>
      <PageHeader
        title="Design system"
        description="Calm legal minimal, light mode only. Every Mo3amala component and variant, in English and Arabic. Names, documents and law citations on this page are fictional samples."
      />

      <nav aria-label="Sections" className="mt-6">
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="rounded-sm font-medium text-ink-muted underline decoration-ink/20 transition-colors hover:text-ink hover:decoration-ink">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-12 flex flex-col gap-16 pb-20">
        <Section id="tokens" title="Colour tokens" description="Tailwind utilities use the token name: bg-paper, text-ink, border-line, bg-danger-tint, text-danger, and so on. Ratios are WCAG contrast against the background the colour is used on.">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {NEUTRALS.map(([name, hex, use]) => (
              <div key={name} className="overflow-hidden rounded-lg border border-line bg-surface">
                <div className="h-14 border-b border-line" style={{ background: `var(--${name})` }} />
                <div className="p-3">
                  <p className="font-mono text-[13px] text-ink">{name}</p>
                  <p className="text-[13px] text-ink-muted">{hex} · {use}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {SEMANTIC.map(([name, use, strong, tint]) => (
              <div key={name} className="rounded-lg p-4" style={{ background: `var(--${name}-tint)`, color: `var(--${name})` }}>
                <p className="font-mono text-[13px] font-semibold">{name}</p>
                <p className="text-sm">{use}</p>
                <p className="mt-2 font-mono text-[13px]">{strong} on {tint}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
            <span aria-hidden className="inline-block size-4 rounded-sm bg-barry-fill" />
            <span className="font-mono text-[13px]">barry-fill</span> #00A651: the cedar tree on Barry only (graphic, never text).
          </p>
        </Section>

        <Section id="type" title="Typography" description="Inter for Latin, IBM Plex Sans Arabic for Arabic. Body text is 15px; nothing below 13px.">
          <Panel className="flex flex-col gap-4">
            <p className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em]">Page title 32 · Georges El Khoury</p>
            <p dir="auto" className="text-[32px] leading-[1.3] font-bold">عنوان الصفحة ٣٢ · جورج الخوري</p>
            <p className="text-xl font-semibold tracking-[-0.01em]">Section title 20 · Property sale file</p>
            <p className="text-[15px]">Body 15 · Barry read six documents and found one blocking problem.</p>
            <p dir="auto" className="text-[15px]">نص ١٥ · قرأ باري ستة مستندات ووجد مشكلة واحدة تمنع المتابعة.</p>
            <p className="text-sm text-ink-muted">Secondary 14 · Last updated 9:41</p>
            <p className="text-[13px] text-ink-muted">Meta 13 · pills, chips, labels</p>
          </Panel>
        </Section>

        <Section id="buttons" title="Buttons" description="One crimson primary per view, then ink, outline and ghost. Focus shows a 2px blue outline.">
          <Panel className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Approve draft</Button>
              <Button variant="secondary">Save note</Button>
              <Button variant="outline">Request changes</Button>
              <Button variant="ghost">Cancel</Button>
              <Button variant="destructive">Remove document</Button>
              <Button variant="link">View audit trail</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm"><Plus aria-hidden />Small</Button>
              <Button><FileUp aria-hidden />Upload files</Button>
              <Button size="lg">Large<ArrowRight aria-hidden className="rtl:rotate-180" /></Button>
              <Button size="icon" variant="outline" aria-label="Mark as done"><Check aria-hidden /></Button>
              <Button disabled>Disabled</Button>
              <Button variant="outline" disabled>Disabled</Button>
            </div>
          </Panel>
        </Section>

        <Section id="inputs" title="Inputs" description="Inputs default to dir=auto so Arabic is typed right-to-left.">
          <Panel className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-name">Client name</Label>
              <Input id="d-name" defaultValue="Georges El Khoury" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-name-ar">Client name (Arabic)</Label>
              <Input id="d-name-ar" defaultValue="جورج الخوري" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-ref">Case reference</Label>
              <Input id="d-ref" placeholder="e.g. SALE-2026-014" aria-describedby="d-ref-hint" />
              <p id="d-ref-hint" className="text-sm text-ink-muted">Shown on every document Barry drafts.</p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-id">National ID number</Label>
              <Input id="d-id" defaultValue="12345" aria-invalid aria-describedby="d-id-err" />
              <p id="d-id-err" className="text-sm text-danger">ID numbers have 12 digits. This one has 5.</p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-dis">Notary</Label>
              <Input id="d-dis" defaultValue="Assigned by the office" disabled />
            </div>
          </Panel>
        </Section>

        <Section id="badges" title="Badges" description="Soft tint with strong text. Blue marks lawyer actions; cedar green is reserved for Barry; amber is only for warnings.">
          <Panel className="flex flex-wrap items-center gap-2">
            <Badge>Draft</Badge>
            <Badge variant="outline">6 documents</Badge>
            <Badge variant="danger">Check failed</Badge>
            <Badge variant="warn">Needs review</Badge>
            <Badge variant="ok">Check passed</Badge>
            <Badge variant="lawyer">Approved by you</Badge>
            <Badge variant="barry">Drafted by Barry</Badge>
            <Badge variant="lawyer" dir="auto">وافقتَ عليه</Badge>
            <Badge variant="barry" dir="auto">صاغه باري</Badge>
          </Panel>
        </Section>

        <Section id="status" title="Status pills" description="Case readiness. BLOCKED is the only crimson status.">
          <Panel className="flex flex-wrap items-center gap-3">
            <StatusPill status="READY" />
            <StatusPill status="BLOCKED" />
            <StatusPill status="NO_PLAYBOOK" />
            <StatusPill status="IN_PROGRESS" />
          </Panel>
        </Section>

        <Section id="issues" title="Issue cards" description="What Barry flagged, with chips citing the evidence. Blocking stops the case and takes the tint; warning sits on white; resolved recedes into the paper.">
          <div className="grid gap-4 lg:grid-cols-2">
            <IssueCard
              variant="blocking"
              meta="Found by Barry"
              title="ID card expired before the signing date"
              chips={
                <>
                  <CitationChip kind="document" source="ID card.pdf" locator="p. 1" href="#citations" />
                  <CitationChip kind="article" source="Sample Code" locator="Art. 12" href="#citations" />
                </>
              }
              actions={
                <>
                  <Button size="sm">Ask client for new ID</Button>
                  <Button size="sm" variant="ghost">Dismiss</Button>
                </>
              }
            >
              Georges El Khoury&apos;s ID card expired on 3 March 2026, before the sale agreement was signed.
            </IssueCard>
            <IssueCard
              variant="blocking"
              meta="وجده باري"
              title="انتهت صلاحية بطاقة الهوية قبل تاريخ التوقيع"
              chips={
                <>
                  <CitationChip kind="document" source="بطاقة الهوية.pdf" locator="ص ١" href="#citations" />
                  <CitationChip kind="article" source="قانون نموذجي" locator="المادة ١٢" href="#citations" />
                </>
              }
            >
              انتهت صلاحية بطاقة هوية جورج الخوري في ٣ آذار ٢٠٢٦، أي قبل توقيع عقد البيع.
            </IssueCard>
            <IssueCard
              variant="warning"
              meta="Found by Barry"
              title="Name spelled differently across documents"
              chips={<CitationChip kind="document" source="Sale agreement.pdf" locator="p. 4" href="#citations" />}
            >
              &ldquo;Georges El Khoury&rdquo; on the ID card, &ldquo;George Khoury&rdquo; in the sale agreement.
            </IssueCard>
            <IssueCard
              variant="warning"
              title="اختلاف في كتابة الاسم بين المستندات"
              chips={<CitationChip kind="document" source="عقد البيع.pdf" locator="ص ٤" href="#citations" />}
            >
              «جورج الخوري» في بطاقة الهوية و«جورج خوري» في عقد البيع.
            </IssueCard>
            <IssueCard variant="resolved" meta="Resolved by you" title="Missing fiscal stamp added">
              The client brought the stamped copy on 10 March 2026.
            </IssueCard>
            <IssueCard variant="resolved" title="تمت إضافة الطابع المالي الناقص">
              أحضر الموكّل النسخة المختومة في ١٠ آذار ٢٠٢٦.
            </IssueCard>
          </div>
        </Section>

        <Section id="citations" title="Citations & sheet" description="CitationChip variants: document page and law article. Chips are buttons or links; click one to open the Sheet.">
          <Panel>
            <CitationSheetDemo />
          </Panel>
        </Section>

        <Section id="barry" title="Barry" description="A friendly paper character. Blinks and waves when idle, scans when reading. Motion stops under prefers-reduced-motion.">
          <Panel className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end gap-8">
              {(["sm", "md", "lg", "xl"] as const).map((s) => (
                <div key={s} className="flex flex-col items-center gap-2">
                  <BarryAvatar size={s} />
                  <span className="text-[13px] text-ink-muted">{s} · idle</span>
                </div>
              ))}
              <div className="flex flex-col items-center gap-2">
                <BarryAvatar size="xl" state="reading" />
                <span className="text-[13px] text-ink-muted">xl · reading</span>
              </div>
            </div>
            <div className="flex flex-col items-start gap-3">
              <BarryStatusLine>Reading document 3 of 6...</BarryStatusLine>
              <BarryStatusLine>يقرأ المستند ٣ من ٦...</BarryStatusLine>
              <BarryStatusLine active={false}>All 6 documents read. 1 blocking issue found.</BarryStatusLine>
            </div>
          </Panel>
        </Section>

        <Section id="tabs" title="Tabs" description="Segmented (default) and underline variants.">
          <Panel className="flex flex-col gap-8">
            <Tabs defaultValue="issues">
              <TabsList aria-label="Case sections">
                <TabsTrigger value="issues">Issues</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                <TabsTrigger value="drafts">Drafts</TabsTrigger>
              </TabsList>
              <TabsContent value="issues" className="text-ink-muted">2 open issues, 1 resolved.</TabsContent>
              <TabsContent value="documents" className="text-ink-muted">6 documents uploaded.</TabsContent>
              <TabsContent value="drafts" className="text-ink-muted">1 draft waiting for your approval.</TabsContent>
            </Tabs>
            <Tabs defaultValue="en">
              <TabsList variant="line" aria-label="Sample language">
                <TabsTrigger value="en">English</TabsTrigger>
                <TabsTrigger value="ar">Arabic</TabsTrigger>
              </TabsList>
              <TabsContent value="en" dir="auto" className="text-[15px]">Georges El Khoury is selling an apartment in Achrafieh.</TabsContent>
              <TabsContent value="ar" dir="auto" className="text-[15px]">يبيع جورج الخوري شقة في الأشرفية.</TabsContent>
            </Tabs>
          </Panel>
        </Section>

        <Section id="cards" title="Cards" description="Flat surfaces with hairline borders. No shadow.">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle dir="auto">Georges El Khoury</CardTitle>
                <CardDescription>Apartment sale · 6 documents</CardDescription>
                <CardAction><StatusPill status="BLOCKED" /></CardAction>
              </CardHeader>
              <CardContent>
                <BarryStatusLine active={false}>1 blocking issue, 1 warning.</BarryStatusLine>
              </CardContent>
              <CardFooter>
                <Button size="sm">Open case</Button>
                <Button size="sm" variant="ghost">Assign</Button>
              </CardFooter>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle dir="auto">جورج الخوري</CardTitle>
                <CardDescription dir="auto">بيع شقة · ٦ مستندات</CardDescription>
                <CardAction><StatusPill status="READY" /></CardAction>
              </CardHeader>
              <CardContent>
                <BarryStatusLine active={false}>كل المستندات مقروءة. لا مشاكل.</BarryStatusLine>
              </CardContent>
              <CardFooter>
                <Button size="sm">Open case</Button>
              </CardFooter>
            </Card>
          </div>
        </Section>

        <Section id="headers" title="Page header" description="Title, description and actions. Title and description are dir=auto; a case reference goes in the description line.">
          <div className="flex flex-col gap-4">
            <Panel>
              <PageHeader
                className="border-b-0 pb-0"
                title="Georges El Khoury"
                description="SALE-2026-014 · Apartment sale in Achrafieh. Barry finished reading 6 documents."
                actions={
                  <>
                    <StatusPill status="BLOCKED" />
                    <Button>Approve draft</Button>
                  </>
                }
              />
            </Panel>
            <Panel>
              <PageHeader
                className="border-b-0 pb-0"
                title="جورج الخوري"
                description="بيع شقة في الأشرفية. أنهى باري قراءة ٦ مستندات."
                actions={<StatusPill status="IN_PROGRESS" />}
              />
            </Panel>
          </div>
        </Section>

        <Section id="empty" title="Empty state">
          <div className="grid gap-4 md:grid-cols-2">
            <EmptyState
              tone="barry"
              icon={<BarryAvatar size="xl" />}
              title="No cases yet"
              description="When a client file is added to the morning queue, it appears here."
            />
            <EmptyState
              icon={<FileUp aria-hidden className="size-10" strokeWidth={1.5} />}
              title="No documents"
              description="لم يتم تحميل أي مستند لهذا الملف بعد."
              action={<Button variant="outline"><FileUp aria-hidden />Upload files</Button>}
            />
          </div>
        </Section>
      </div>
    </AppShell>
  )
}
