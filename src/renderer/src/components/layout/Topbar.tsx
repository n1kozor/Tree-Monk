import { useState } from 'react'
import {
  ChevronDown,
  Database,
  Download,
  FileJson,
  FileText,
  Moon,
  MoreHorizontal,
  Sun,
  Upload
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ExportGedcomDialog } from '@/components/common/ExportGedcomDialog'
import { AccessibilityMenu } from '@/components/layout/AccessibilityMenu'
import { FamilySearchState } from '@/components/layout/FamilySearchState'
import { GlobalSearch } from '@/components/layout/GlobalSearch'
import { HelpButton } from '@/components/layout/HelpButton'
import { LanguageItems, LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ProOffer } from '@/components/layout/ProOffer'
import { RootSwitcher } from '@/components/layout/RootSwitcher'
import { WorkspaceSwitcher } from '@/components/layout/WorkspaceSwitcher'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { useFsMode } from '@/hooks/useFsMode'
import { importGedcom } from '@/lib/importGedcom'
import { useTheme } from '@/store/useTheme'

/** Which tree and whose, the search, and what can be done from every page. */
export function Topbar(): JSX.Element {
  const { t } = useTranslation()
  const theme = useTheme((s) => s.theme)
  const toggleTheme = useTheme((s) => s.toggle)
  // A FamilySearch tree is fed by FamilySearch only.
  const canImport = !useFsMode()
  const [exportOpen, setExportOpen] = useState(false)

  const save = async (run: () => Promise<{ path: string } | null>): Promise<void> => {
    const r = await run()
    if (r) toast.success(t('export.savedTo', { path: r.path }))
  }

  const exportItems = (
    <>
      <DropdownMenuItem onClick={() => setExportOpen(true)}>
        <FileText className="h-4 w-4 text-muted-foreground" />
        GEDCOM
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void save(window.api.data.exportJson)}>
        <FileJson className="h-4 w-4 text-muted-foreground" />
        JSON
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void save(window.api.data.exportDatabase)}>
        <Database className="h-4 w-4 text-muted-foreground" />
        {t('export.dbFile')}
      </DropdownMenuItem>
    </>
  )

  const ThemeIcon = theme === 'dark' ? Sun : Moon
  const themeLabel = t(theme === 'dark' ? 'theme.light' : 'theme.dark')

  return (
    <header className="glass-edge relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border/50 px-6">
      <WorkspaceSwitcher />
      <RootSwitcher />
      <div className="flex min-w-0 flex-1 justify-center px-1 xl:px-4">
        <GlobalSearch />
      </div>
      <FamilySearchState />

      <div className="-mr-2.5 flex shrink-0 items-center">
        <ProOffer />
        {/* With room to spare, everything is one click away… */}
        <div className="hidden items-center min-[1200px]:flex">
          {canImport && (
            <Button variant="ghost" size="tool" title={t('topbar.import')} onClick={() => void importGedcom(t)}>
              <Upload />
              <span className="hidden xl:inline">{t('topbar.import')}</span>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="tool" title={t('topbar.export')} className="gap-1.5">
                <Download />
                <span className="hidden xl:inline">{t('topbar.export')}</span>
                <ChevronDown className="!size-4 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">{exportItems}</DropdownMenuContent>
          </DropdownMenu>
          <Separator orientation="vertical" className="mx-1.5 h-6" />
          <Button variant="ghost" size="tool" onClick={toggleTheme} title={themeLabel} aria-label={themeLabel}>
            <ThemeIcon />
          </Button>
        </div>
        <AccessibilityMenu />
        <HelpButton />
        <div className="hidden min-[1200px]:block">
          <LanguageSwitcher />
        </div>

        {/* …on a narrow window the rest folds into one menu, so that the bar
            never pushes the search away. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="tool"
              className="min-[1200px]:hidden"
              title={t('person.moreActions')}
              aria-label={t('person.moreActions')}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto"
          >
            {canImport && (
              <>
                <DropdownMenuLabel>{t('topbar.import')}</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => void importGedcom(t)}>
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  GEDCOM
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuLabel>{t('topbar.export')}</DropdownMenuLabel>
            {exportItems}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={toggleTheme}>
              <ThemeIcon className="h-4 w-4 text-muted-foreground" />
              {themeLabel}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('nav.language')}</DropdownMenuLabel>
            <LanguageItems />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ExportGedcomDialog open={exportOpen} onOpenChange={setExportOpen} />
    </header>
  )
}
