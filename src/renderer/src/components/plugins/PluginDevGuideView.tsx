import { useRef, type ReactNode } from 'react'
import { Copy, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { resolveAppLanguage } from '@shared/languages'
import { Page, PageBody, PageHeader } from '@/components/layout/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Notice } from '@/components/ui/notice'
import { API_ROUTES, API_SHAPES, pluginGuide, type GuideSection } from '@/lib/pluginGuide'
import { API_EXAMPLES, PLUGIN_LLM_SPEC } from '@/lib/pluginLlmSpec'
import { cn } from '@/lib/utils'

const METHOD: Record<string, string> = {
  GET: 'text-emerald-700 dark:text-emerald-400',
  DELETE: 'text-destructive'
}

function Code({ children }: { children: string }): JSX.Element {
  return (
    <pre className="overflow-x-auto rounded-xl bg-foreground/[0.05] p-4 font-mono text-xs leading-5 text-foreground">
      {children}
    </pre>
  )
}

/** Lines of a small table, one under the other. */
function Rows({ head, children }: { head?: readonly string[]; children: ReactNode }): JSX.Element {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs leading-5 [&_td]:border-b [&_td]:border-border/60 [&_td]:py-1.5 [&_td]:pr-4 [&_td]:align-top [&_tr:last-child>td]:border-b-0">
        {head && (
          <thead>
            <tr className="text-left text-muted-foreground">
              {head.map((word) => (
                <th key={word} className="border-b border-border py-1.5 pr-4 font-semibold">
                  {word}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function ApiReference(): JSX.Element {
  const { t, i18n } = useTranslation()
  const language = resolveAppLanguage(i18n.language)
  const { examples } = pluginGuide(i18n.language)
  return (
    <>
      <Rows>
        {API_ROUTES.map(({ m, p, scope, d }) => (
          <tr key={`${m} ${p}`}>
            <td className={cn('font-mono font-semibold', METHOD[m] ?? 'text-amber-700 dark:text-amber-400')}>{m}</td>
            <td className="font-mono text-foreground">{p}</td>
            <td>
              <Badge title={t(`plugins.scope.${scope}`)}>{scope}</Badge>
            </td>
            <td className="min-w-48">{d[language] ?? d.en}</td>
          </tr>
        ))}
      </Rows>
      <Code>{API_SHAPES}</Code>
      <h3 className="pt-2 font-semibold text-foreground">{examples.title}</h3>
      <p>{examples.note}</p>
      <Code>{API_EXAMPLES}</Code>
    </>
  )
}

function Section({ of: { paras, table, code, apiRef, list } }: { of: GuideSection }): JSX.Element {
  return (
    <>
      {paras?.map((text) => <p key={text}>{text}</p>)}
      {table && (
        <Rows head={table.head}>
          {table.rows.map(([name, meaning]) => (
            <tr key={name}>
              <td className="whitespace-nowrap font-mono text-foreground">{name}</td>
              <td className="w-full">{meaning}</td>
            </tr>
          ))}
        </Rows>
      )}
      {code && <Code>{code}</Code>}
      {apiRef && <ApiReference />}
      {list && (
        <ul className="list-disc space-y-1 pl-5 marker:text-primary">
          {list.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </>
  )
}

/** How to write a plugin: everything on one page, with its contents beside it. */
export function PluginDevGuideView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { intro, sections } = pluginGuide(i18n.language)
  const cards = useRef<(HTMLElement | null)[]>([])
  return (
    <Page data-testid="plugin-guide-view">
      <PageHeader
        view="pluginGuide"
        subtitle={t('plugins.title')}
        actions={
          <Button
            data-testid="plugin-guide-copy"
            onClick={() => {
              void navigator.clipboard.writeText(PLUGIN_LLM_SPEC)
              toast.success(t('plugins.copiedForLlm'))
            }}
          >
            <Copy />
            {t('plugins.copyForLlm')}
          </Button>
        }
      />
      <PageBody className="flex items-start gap-6">
        <nav aria-label={t('plugins.menuGuide')} className="sticky top-5 w-52 shrink-0 space-y-0.5 xl:w-56">
          {sections.map(({ title }, i) => (
            <button
              key={title}
              type="button"
              onClick={() => cards.current[i]?.scrollIntoView()}
              className="flex w-full gap-2 rounded-lg px-3 py-1.5 text-left text-[13px] leading-5 text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="w-3 shrink-0 tabular-nums">{i + 1}</span>
              {title.split(' — ')[0]}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-4xl flex-1 space-y-4">
          <p className="text-sm leading-6">{intro}</p>
          <Notice kind="info" icon={Sparkles}>
            {t('plugins.copyForLlmDesc')}
          </Notice>
          {sections.map((section, i) => (
            <Card
              key={section.title}
              ref={(el) => {
                cards.current[i] = el
              }}
              className="scroll-mt-5 space-y-3 p-5 text-[13px] leading-6 text-muted-foreground"
            >
              <h2 className="text-sm font-semibold text-foreground">
                {i + 1}. {section.title}
              </h2>
              <Section of={section} />
            </Card>
          ))}
        </div>
      </PageBody>
    </Page>
  )
}
