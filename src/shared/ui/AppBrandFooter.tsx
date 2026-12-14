import {
  AJNHAWK_CONTACT_EMAIL,
  AJNHAWK_CONTACT_PHONES,
  AJNHAWK_COPYRIGHT,
  AJNHAWK_TAGLINE,
} from '@/shared/lib/branding'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { cn } from '@/shared/lib/utils'
import { Mail, Phone } from 'lucide-react'

type Props = {
  className?: string
  compact?: boolean
  onLogoClick?: () => void
}

export function AppBrandFooter({ className = '', compact = false, onLogoClick }: Props) {
  return (
    <footer
      className={cn('app-brand-footer', compact && 'app-brand-footer--compact', className)}
    >
      <AjnhawkLogo
        size={compact ? 'sm' : 'md'}
        onClick={onLogoClick}
        title={onLogoClick ? 'All project sites' : undefined}
      />
      <div className="app-brand-footer__text">
        <p className="app-brand-footer__copy">{AJNHAWK_COPYRIGHT}</p>
        {!compact ? <p className="app-brand-footer__tag">{AJNHAWK_TAGLINE}</p> : null}
        <div className="app-brand-footer__contact">
          <a href={`mailto:${AJNHAWK_CONTACT_EMAIL}`} className="app-brand-footer__link">
            <Mail className="size-3.5 shrink-0" aria-hidden />
            {AJNHAWK_CONTACT_EMAIL}
          </a>
          {AJNHAWK_CONTACT_PHONES.map((phone) => (
            <a
              key={phone}
              href={`tel:${phone.replace(/\s+/g, '')}`}
              className="app-brand-footer__link"
            >
              <Phone className="size-3.5 shrink-0" aria-hidden />
              {phone}
            </a>
          ))}
        </div>
      </div>
    </footer>
  )
}
