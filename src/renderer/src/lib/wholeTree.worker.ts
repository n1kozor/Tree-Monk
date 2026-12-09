import { layoutWholeTree } from './wholeTree'
self.onmessage = event => {
  try { self.postMessage({ layout: layoutWholeTree(event.data.people, event.data.families, event.data.direction, event.data.columns) }) }
  catch (error) { self.postMessage({ error: String(error) }) }
}
