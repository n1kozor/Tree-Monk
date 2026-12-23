/** True in the browser version, where every change stays in the browser itself. */
export function isWeb(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window as unknown as { __TREEMONK_WEB__?: boolean }).__TREEMONK_WEB__ === true
  )
}
