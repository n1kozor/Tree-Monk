import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Toaster as Sonner } from 'sonner'
import { isWeb } from '@/lib/demo'

const STYLE = {
  // Not the colour of a card: in the dark it would melt into the ones under it.
  '--normal-bg': 'hsl(var(--glass-bg))',
  '--normal-border': 'hsl(var(--border))',
  '--normal-text': 'hsl(var(--foreground))',
  '--border-radius': '0.75rem',
  fontFamily: 'inherit',
  zIndex: 300,
  // An open dialog takes the pointer from everything else.
  pointerEvents: 'auto'
} as CSSProperties

/** Short messages in the corner of the window, in the look of the cards. They lie above the
 *  dialogs: what is said while one is open has to be readable beside it. */
export function Toaster({ theme }: { theme: 'light' | 'dark' }): JSX.Element {
  return createPortal(
    // For an open dialog, a click on a message would be one beside it, and close it.
    <div onPointerDown={(e) => e.stopPropagation()}>
      <Sonner
        theme={theme}
        position="bottom-right"
        // Clear of the strip along the bottom of the browser version.
        offset={isWeb() ? 56 : undefined}
        style={STYLE}
        toastOptions={{
          classNames: {
            // A long button goes below the words instead of squeezing them.
            toast: '!flex-wrap !items-start !gap-2.5 !shadow-xl',
            content: '!min-w-[55%] !flex-1',
            title: '!text-[13px] !font-medium !leading-5',
            description: '!text-xs !leading-4 !text-muted-foreground',
            icon: '!mt-0.5 !h-4 !w-4',
            success: '[&_[data-icon]]:text-primary',
            error: '[&_[data-icon]]:text-destructive',
            warning: '[&_[data-icon]]:text-amber-500',
            info: '[&_[data-icon]]:text-sky-500',
            actionButton:
              '!ml-auto !h-7 !self-center !rounded-lg !bg-primary/10 !px-2.5 !text-xs !font-semibold !text-primary transition-colors hover:!bg-primary/20'
          }
        }}
      />
    </div>,
    document.body
  )
}
