const nativePrefix = 'ostair://source/'
const legacyPrefix = 'https://app.t3.codes/stair/source#'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseStairSourceId(value: string): string | null {
  const prefix = [nativePrefix, legacyPrefix].find((candidate) => value.startsWith(candidate))
  const id = prefix && value.slice(prefix.length)
  return id && uuid.test(id) ? id.toLowerCase() : null
}

export function stairSourceUrl(id: string): string {
  return nativePrefix + id
}
