import { memo } from 'react'
import type { NodeProps } from '@xyflow/react'
import { ExternalLink, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { BoardCard, CardInput, useEditing } from './BoardCard'

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** A page on the web: its title is the label of the card, its address the content. */
function LinkNodeImpl(node: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = node.data as BoardNodeData
  const save = useBoardStore((s) => s.saveNodeData)
  const url = data.content ?? ''
  // A new one is empty: it starts with typing the address.
  const [editing, setEditing] = useEditing(node.id, !url && !data.label)

  return (
    <BoardCard node={node} width={data.width ?? 240} onOpen={() => setEditing(true)}>
      {editing ? (
        <form
          className="nodrag space-y-1.5 p-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            setEditing(false)
          }}
        >
          <CardInput
            autoFocus
            className="py-1"
            defaultValue={data.label ?? ''}
            placeholder={t('board.linkTitle')}
            onBlur={(e) => save(node.id, { label: e.target.value.trim() })}
          />
          <CardInput
            className="py-1"
            defaultValue={url}
            placeholder="https://…"
            onBlur={(e) => save(node.id, { content: e.target.value.trim() })}
          />
          <Button type="submit" size="sm" className="ml-auto flex">
            {t('common.save')}
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-2.5 px-3 py-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-500">
            <Globe className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{data.label || hostOf(url) || t('board.addLink')}</p>
            {url && <p className="truncate text-[11px] text-muted-foreground">{url}</p>}
          </div>
          {url && (
            <button
              type="button"
              onClick={() => void window.api.app.openExternal(url)}
              title={t('board.openLink')}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-primary"
            >
              <ExternalLink className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </BoardCard>
  )
}

export const LinkNode = memo(LinkNodeImpl)
