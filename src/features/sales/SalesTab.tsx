import { motion } from 'framer-motion'
import {
  Building2,
  Eye,
  Link2,
  Mail,
  MapPinned,
  Phone,
  Share2,
  Store,
} from 'lucide-react'
import {
  AJNHAWK_CONTACT_EMAIL,
  AJNHAWK_CONTACT_PHONES,
  AJNHAWK_PRODUCT_NAME,
} from '@/shared/lib/branding'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/shared/lib/utils'

type InventoryStatus = 'available' | 'held' | 'sold' | 'handed_over'

type PreviewUnit = {
  id: string
  name: string
  type: string
  block: string
  status: InventoryStatus
  progress: number
}

const STATUS_LABEL: Record<InventoryStatus, string> = {
  available: 'Available',
  held: 'Held',
  sold: 'Sold',
  handed_over: 'Handed over',
}

const PREVIEW_UNITS: PreviewUnit[] = [
  { id: 'u1', name: 'Plot 12', type: 'Villa plot', block: 'South Greenway', status: 'sold', progress: 82 },
  { id: 'u2', name: 'Plot 18', type: 'Villa plot', block: 'South Greenway', status: 'available', progress: 64 },
  { id: 'u3', name: 'Unit B-204', type: 'Flat', block: 'Club precinct', status: 'held', progress: 41 },
  { id: 'u4', name: 'Plot 27', type: 'Villa plot', block: 'North Greenway', status: 'available', progress: 28 },
  { id: 'u5', name: 'Unit A-101', type: 'Flat', block: 'Gate cluster', status: 'handed_over', progress: 100 },
  { id: 'u6', name: 'Plot 09', type: 'Villa plot', block: 'South Greenway', status: 'sold', progress: 91 },
]

const CAPABILITIES = [
  {
    icon: Store,
    title: 'Live inventory board',
    body: 'Mark every plot, villa, or flat as available, held, sold, or handed over — tied to the same construction status your site already tracks.',
  },
  {
    icon: MapPinned,
    title: 'Survey-backed property views',
    body: 'Publish ortho, layout, and progress context so buyers see the real plot — not only brochure CGIs.',
  },
  {
    icon: Share2,
    title: 'Builder publish → buyer link',
    body: 'Share a clean walkthrough link per unit. Sales teams stay aligned; buyers inspect readiness before they book.',
  },
  {
    icon: Eye,
    title: 'Handover confidence',
    body: 'Connect booking decisions to site readiness so soft-opens and possession dates stay honest and visible.',
  },
]

const FLOW = [
  {
    step: '01',
    title: 'Builder publishes',
    body: 'Select units from this project workspace and release them to the sales surface.',
  },
  {
    step: '02',
    title: 'Inventory stays current',
    body: 'Sold / held / available updates flow with construction progress on the same site package.',
  },
  {
    step: '03',
    title: 'Buyers inspect properly',
    body: 'Prospects open a unit view with map context, layout, and how far the property has actually come.',
  },
]

export function SalesTab() {
  const project = useAppStore((s) => s.project)
  const siteName = project?.name ?? 'this site'

  const counts = PREVIEW_UNITS.reduce(
    (acc, u) => {
      acc[u.status] += 1
      return acc
    },
    { available: 0, held: 0, sold: 0, handed_over: 0 } as Record<InventoryStatus, number>,
  )

  return (
    <div className="sales-workspace">
      <motion.header
        className="sales-hero"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <div className="sales-hero__copy">
          <p className="sales-hero__eyebrow">Coming soon · {AJNHAWK_PRODUCT_NAME}</p>
          <h2 className="sales-hero__title">Sales for {siteName}</h2>
          <p className="sales-hero__lead">
            Turn surveyed construction into a selling surface. Builders publish plots and flats from
            this workspace; sales teams track what is sold; buyers open a proper view of the
            property with live site context.
          </p>
        </div>
        <div className="sales-hero__aside" aria-hidden>
          <Store className="sales-hero__mark" strokeWidth={1.5} />
          <p>Inventory · publish · buyer walkthrough</p>
        </div>
      </motion.header>

      <section className="sales-preview" aria-label="Illustrative inventory preview">
        <div className="sales-preview__head">
          <div>
            <h3 className="sales-preview__title">Inventory preview</h3>
            <p className="sales-preview__sub">
              Illustrative board for {siteName} — not live sales data yet.
            </p>
          </div>
          <div className="sales-preview__stats">
            {(
              [
                ['available', counts.available],
                ['held', counts.held],
                ['sold', counts.sold],
                ['handed_over', counts.handed_over],
              ] as const
            ).map(([status, n]) => (
              <span key={status} className={cn('sales-stat', `sales-stat--${status}`)}>
                <strong>{n}</strong>
                {STATUS_LABEL[status]}
              </span>
            ))}
          </div>
        </div>

        <div className="sales-preview__grid">
          {PREVIEW_UNITS.map((unit, i) => (
            <motion.article
              key={unit.id}
              className={cn('sales-unit', `sales-unit--${unit.status}`)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 + i * 0.03, duration: 0.28 }}
            >
              <div className="sales-unit__top">
                <span className="sales-unit__type">{unit.type}</span>
                <span className={cn('sales-unit__status', `sales-unit__status--${unit.status}`)}>
                  {STATUS_LABEL[unit.status]}
                </span>
              </div>
              <h4 className="sales-unit__name">{unit.name}</h4>
              <p className="sales-unit__block">{unit.block}</p>
              <div className="sales-unit__meter" aria-hidden>
                <span style={{ width: `${unit.progress}%` }} />
              </div>
              <p className="sales-unit__progress">{unit.progress}% construction ready</p>
            </motion.article>
          ))}
        </div>
      </section>

      <section className="sales-capabilities" aria-labelledby="sales-cap-title">
        <h3 id="sales-cap-title" className="sales-section-title">
          What sales will unlock
        </h3>
        <div className="sales-capabilities__grid">
          {CAPABILITIES.map((item) => {
            const Icon = item.icon
            return (
              <article key={item.title} className="sales-capability">
                <span className="sales-capability__icon" aria-hidden>
                  <Icon className="size-4" strokeWidth={1.9} />
                </span>
                <div>
                  <h4>{item.title}</h4>
                  <p>{item.body}</p>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className="sales-flow" aria-labelledby="sales-flow-title">
        <h3 id="sales-flow-title" className="sales-section-title">
          How the sales loop works
        </h3>
        <ol className="sales-flow__steps">
          {FLOW.map((step) => (
            <li key={step.step} className="sales-flow__step">
              <span className="sales-flow__num">{step.step}</span>
              <div>
                <h4>{step.title}</h4>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="sales-cta" aria-labelledby="sales-cta-title">
        <div className="sales-cta__copy">
          <p className="sales-cta__eyebrow">Pilot with Ajnhawk</p>
          <h3 id="sales-cta-title">Publish {siteName} for sales walkthroughs</h3>
          <p>
            We are onboarding builders who want buyers to inspect real surveyed plots and flats —
            with sold inventory tracked beside construction progress.
          </p>
        </div>
        <div className="sales-cta__actions">
          <a href={`mailto:${AJNHAWK_CONTACT_EMAIL}`} className="sales-cta__link">
            <Mail className="size-3.5 shrink-0" aria-hidden />
            {AJNHAWK_CONTACT_EMAIL}
          </a>
          {AJNHAWK_CONTACT_PHONES.map((phone) => (
            <a
              key={phone}
              href={`tel:${phone.replace(/\s+/g, '')}`}
              className="sales-cta__link"
            >
              <Phone className="size-3.5 shrink-0" aria-hidden />
              {phone}
            </a>
          ))}
          <p className="sales-cta__note">
            <Building2 className="size-3.5 shrink-0" aria-hidden />
            Mention sales publishing for {siteName}
          </p>
          <p className="sales-cta__note sales-cta__note--muted">
            <Link2 className="size-3.5 shrink-0" aria-hidden />
            Unit links and live inventory sync ship with this module
          </p>
        </div>
      </section>
    </div>
  )
}
