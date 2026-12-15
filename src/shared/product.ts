/**
 * The product's user-facing identity.
 *
 * ONE place, because the two editions differ only here: the free build is
 * "TreeMonk 2027 Essentials", the paid one "TreeMonk 2027 Pro". Anything shown
 * to the user — splash, window title, About — reads it from here, so
 * an edition never leaks the other one's name.
 *
 * `PRODUCT_BRAND` stays the bare wordmark. It is the logo, and a compact print
 * footer or a graphic mark wants the brand, not the full edition string.
 *
 * NOTE: none of this may reach the app's own name (`productName` in
 * electron-builder.yml, `name` in package.json). Electron derives the user data
 * directory from it, so renaming the product must never move people's data.
 */
export const PRODUCT_BRAND = 'TreeMonk'
export const PRODUCT_EDITION = '2027 Essentials'
export const PRODUCT_NAME = `${PRODUCT_BRAND} ${PRODUCT_EDITION}`
