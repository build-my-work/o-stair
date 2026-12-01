import { parseDrawnixDocument } from '@ttsworld/drawnix/editor'
import { DRAWNIX_MAX_BYTES } from './drawnix-format'
import { dequal } from 'dequal'

type JsonObject = { [key: string]: Json }
type Json = null | boolean | number | string | Json[] | JsonObject

const conflict = Symbol()
type Value = Json | undefined

function isObject(value: Value): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function elements(value: Value): Map<string, Json> | null {
  if (!Array.isArray(value)) {
    return null
  }
  const result = new Map<string, Json>()
  const entries: readonly Json[] = value
  for (const element of entries) {
    if (!isObject(element) || typeof element.id !== 'string' || result.has(element.id)) {
      return null
    }
    result.set(element.id, element)
  }
  return result
}

function insertions(order: readonly string[], base: ReadonlySet<string>) {
  const byNextSibling = new Map<string | null, string[]>()
  let pending: string[] = []
  for (const id of order) {
    if (base.has(id)) {
      byNextSibling.set(id, pending)
      pending = []
    } else {
      pending.push(id)
    }
  }
  byNextSibling.set(null, pending)
  return byNextSibling
}

function mergeOrder(base: readonly string[], local: readonly string[], disk: readonly string[]) {
  if (dequal(local, disk) || dequal(base, disk)) {
    return local
  }
  if (dequal(base, local)) {
    return disk
  }
  const existing = new Set(base)
  if (
    !dequal(
      base,
      local.filter((id) => existing.has(id))
    ) ||
    !dequal(
      base,
      disk.filter((id) => existing.has(id))
    )
  ) {
    return null
  }
  const diskIds = new Set(disk)
  if (local.some((id) => !existing.has(id) && diskIds.has(id))) {
    return null
  }
  const localInserts = insertions(local, existing)
  const diskInserts = insertions(disk, existing)
  return [...base, null].flatMap((next) => [
    ...(diskInserts.get(next) ?? []),
    ...(localInserts.get(next) ?? []),
    ...(next === null ? [] : [next])
  ])
}

function mergeElements(base: Map<string, Json>, local: Map<string, Json>, disk: Map<string, Json>) {
  const merged = new Map<string, Json>()
  for (const id of new Set([...base.keys(), ...local.keys(), ...disk.keys()])) {
    const value = mergeValue(base.get(id), local.get(id), disk.get(id))
    if (value === conflict) {
      return conflict
    }
    if (value !== undefined) {
      merged.set(id, value)
    }
  }
  const remaining = (version: Map<string, Json>) =>
    Array.from(version.keys()).filter((id) => merged.has(id))
  const order = mergeOrder(remaining(base), remaining(local), remaining(disk))
  return order ? order.flatMap((id) => merged.get(id) ?? []) : conflict
}

function mergeValue(base: Value, local: Value, disk: Value, key?: string): Value | typeof conflict {
  if (dequal(local, disk) || dequal(base, disk)) {
    return local
  }
  if (dequal(base, local)) {
    return disk
  }
  if (isObject(base) && isObject(local) && isObject(disk)) {
    const entries: (readonly [string, Json])[] = []
    const own = (value: JsonObject, field: string) =>
      Object.hasOwn(value, field) ? value[field] : undefined
    for (const field of new Set([
      ...Object.keys(base),
      ...Object.keys(local),
      ...Object.keys(disk)
    ])) {
      const before = own(base, field)
      const edited = own(local, field)
      const saved = own(disk, field)
      // Keep the saved view if both editors navigated while making independent canvas edits.
      const value =
        key === undefined && field === 'viewport' && !dequal(before, saved)
          ? saved
          : mergeValue(before, edited, saved, field)
      if (value === conflict) {
        return conflict
      }
      if (value !== undefined) {
        entries.push([field, value])
      }
    }
    return Object.fromEntries(entries)
  }
  if (key === 'elements' || key === 'children') {
    const baseElements = elements(base)
    const localElements = elements(local)
    const diskElements = elements(disk)
    if (baseElements && localElements && diskElements) {
      return mergeElements(baseElements, localElements, diskElements)
    }
  }
  return conflict
}

/** Merge independent element edits. Overlapping fields and ambiguous node moves keep both drafts. */
export function mergeDrawnix(base: string, local: string, disk: string): string | null {
  try {
    const merged = mergeValue(JSON.parse(base), JSON.parse(local), JSON.parse(disk))
    if (merged === conflict || merged === undefined) {
      return null
    }
    const contents = disk === base ? local : JSON.stringify(merged)
    if (new TextEncoder().encode(contents).length > DRAWNIX_MAX_BYTES) {
      return null
    }
    const document = parseDrawnixDocument(contents)
    const ids = new Set<string>()
    const pending = [...document.elements]
    while (pending.length > 0) {
      const element = pending.pop()!
      if (ids.has(element.id)) {
        return null
      }
      ids.add(element.id)
      if (element.children) {
        for (const child of element.children) {
          pending.push(child)
        }
      }
    }
    return contents
  } catch {
    return null
  }
}
