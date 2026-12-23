import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { LANGUAGES, setLanguage } from '@/i18n'

/** One entry per language, each in its own words. */
export function LanguageItems(): JSX.Element {
  const { i18n } = useTranslation()
  return (
    <>
      {LANGUAGES.map(({ code, label }) => {
        const chosen = code === i18n.language
        return (
          <DropdownMenuItem
            key={code}
            role="menuitemradio"
            aria-checked={chosen}
            onSelect={() => setLanguage(code)}
            className={chosen ? 'font-medium text-primary focus:text-primary' : ''}
          >
            <span className="w-7 text-xs font-semibold uppercase text-muted-foreground">{code}</span>
            <span className="flex-1">{label}</span>
            {chosen && <Check className="h-4 w-4" />}
          </DropdownMenuItem>
        )
      })}
    </>
  )
}

export function LanguageSwitcher(): JSX.Element {
  const { i18n, t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* The code instead of a flag: Windows has no flag emoji, and a language
            is not a country. */}
        <Button variant="ghost" size="tool" title={t('nav.language')} aria-label={t('nav.language')}>
          {i18n.language.slice(0, 2).toUpperCase()}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[11rem]">
        <LanguageItems />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
