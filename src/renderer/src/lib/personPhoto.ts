import type { Person } from '@shared/types'
import i18n from '@/i18n'
import { frameToJson, frameToRegion, type PhotoFrame } from '@/lib/photoFrame'
import { toastUndo } from '@/lib/toastUndo'
import { useAppStore } from '@/store/useAppStore'

/*
 * Somebody's picture. Whatever part of an image stands for a person also marks them on
 * that image, as if their face had been tagged there.
 */

const shown = async (): Promise<void> => {
  const { refreshPeople, refreshDocuments } = useAppStore.getState()
  await Promise.all([refreshPeople(), refreshDocuments()])
}

/** Lets a file be chosen for it. */
export async function choosePhoto(personId: string): Promise<void> {
  if (await window.api.people.setAvatar(personId)) await shown()
}

/** Marks where on the image the person is, or, without a frame, that they are not there.
 *  The mark is an extra: that it did not work out must not keep the picture from being set. */
async function markOn(documentId: string, personId: string, frame: PhotoFrame | null): Promise<void> {
  try {
    const { regions } = window.api
    const mark = (await regions.forDocument(documentId)).find((r) => r.personId === personId)
    if (!frame) {
      if (mark) await regions.remove(mark.id)
      return
    }
    const place = frameToRegion(frame)
    await (mark ? regions.update(mark.id, place) : regions.create({ documentId, personId, ...place }))
  } catch (err) {
    console.warn('The person could not be marked on the picture', err)
  }
}

export async function framePhoto({ id, profilePhotoId }: Person, frame: PhotoFrame): Promise<void> {
  await window.api.people.update(id, { profilePhotoCrop: frameToJson(frame) })
  if (profilePhotoId) await markOn(profilePhotoId, id, frame)
  await shown()
}

/** The image itself stays among the documents. */
export async function removePhoto(
  { id, profilePhotoId, profilePhotoCrop }: Person,
  frame: PhotoFrame
): Promise<void> {
  if (!profilePhotoId) return
  await window.api.people.update(id, { profilePhotoId: null, profilePhotoCrop: null })
  await markOn(profilePhotoId, id, null)
  await shown()
  toastUndo(i18n.t('photo.removed'), async () => {
    await window.api.people.update(id, { profilePhotoId, profilePhotoCrop })
    await markOn(profilePhotoId, id, frame)
    await shown()
  })
}
