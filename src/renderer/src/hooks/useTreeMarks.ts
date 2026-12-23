import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store/useAppStore'
import { useIssues } from '@/store/useIssues'
import { displayName } from '@shared/personName'

/** What the tree marks on its cards: people with a data issue, and marriages out
 *  of the ordinary (between cousins or step-siblings) in words. */
export function useTreeMarks(): { issueIds: Set<string>; kinshipNotes: Map<string, string> } {
  const { t } = useTranslation()
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  const issues = useIssues((s) => s.issues)
  const importing = useAppStore((s) => !!s.fsImport?.running)
  const [kinshipNotes, setKinshipNotes] = useState<Map<string, string>>(new Map())

  const issueIds = useMemo(() => new Set(issues?.flatMap((i) => i.people.map((p) => p.id))), [issues])

  useEffect(() => {
    if (importing) return
    let current = true
    const nameOf = (id: string | null | undefined): string => {
      const person = id ? peopleById.get(id) : undefined
      return (person && displayName(person)) || '—'
    }
    window.api.tree
      .kinship()
      .then((flags) => {
        if (!current) return
        const notes = new Map<string, string>()
        for (const [id, list] of Object.entries(flags)) {
          const lines = list.map(({ kind, withId, relatedIds }) => {
            if (kind === 'stepSiblingMarriage') return `${t('tree.kinStepSibling')}: ${nameOf(withId)}`
            // Also WHERE the blood link is: relatedIds[0] is the nearest shared ancestor.
            const ancestor = relatedIds?.[0] && `\n${t('tree.kinCommonAncestor')}: ${nameOf(relatedIds[0])}`
            return `${t('tree.kinConsanguineous')}: ${nameOf(withId)}${ancestor || ''}`
          })
          if (lines.length) notes.set(id, [...new Set(lines)].join('\n'))
        }
        setKinshipNotes(notes)
      })
      .catch(() => current && setKinshipNotes(new Map()))
    return () => {
      current = false
    }
  }, [people, families, peopleById, importing, t])

  return { issueIds, kinshipNotes }
}
