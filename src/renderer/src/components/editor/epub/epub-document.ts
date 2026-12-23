import DOMPurify from 'dompurify'
import JSZip from 'jszip'
import ePub, { type Book } from 'epubjs'

export function normalizeEpubCfi(value: string | undefined): string | undefined {
  const cfi = value?.replace(/\[[^\]]*\]/g, '')
  return cfi && cfi.length <= 2_048 && /^epubcfi\(\/\d+[\d/,:!]+\)$/.test(cfi) ? cfi : undefined
}

export function sanitizeEpubDocument(doc: Document): void {
  const clean = DOMPurify.sanitize(doc.documentElement.outerHTML, {
    WHOLE_DOCUMENT: true,
    ADD_TAGS: ['html', 'head', 'body', 'link', 'meta', 'base'],
    ADD_ATTR: ['epub:type'],
    FORBID_TAGS: [
      'script',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'textarea',
      'select'
    ]
  })
  const parsed = new DOMParser().parseFromString(clean, 'text/html')
  for (const name of doc.documentElement.getAttributeNames()) {
    doc.documentElement.removeAttribute(name)
  }
  for (const attribute of parsed.documentElement.attributes) {
    doc.documentElement.setAttribute(attribute.name, attribute.value)
  }
  doc.documentElement.replaceChildren(
    doc.importNode(parsed.head, true),
    doc.importNode(parsed.body, true)
  )
  for (const meta of doc.querySelectorAll('meta[http-equiv]')) {
    meta.remove()
  }
  const policy = doc.createElement('meta')
  policy.setAttribute('http-equiv', 'Content-Security-Policy')
  policy.setAttribute(
    'content',
    "default-src 'none'; img-src blob: data:; font-src blob: data:; media-src blob:; style-src 'unsafe-inline' blob:; base-uri 'none'; form-action 'none'"
  )
  doc.head.prepend(policy)
}

export function epubHasUnsupportedProtection(encryption: string): boolean {
  const fontProtection = new Set([
    'http://www.idpf.org/2008/embedding',
    'http://ns.adobe.com/pdf/enc#RC'
  ])
  const encrypted = new DOMParser().parseFromString(encryption, 'application/xml')
  return Boolean(
    encrypted.querySelector('parsererror') ||
    [...encrypted.getElementsByTagName('*')]
      .filter((entry) => entry.localName === 'EncryptedData')
      .some((entry) => {
        const children = [...entry.getElementsByTagName('*')]
        const method = children
          .find((child) => child.localName === 'EncryptionMethod')
          ?.getAttribute('Algorithm')
        const path = children
          .find((child) => child.localName === 'CipherReference')
          ?.getAttribute('URI')
        return (
          !method || !fontProtection.has(method) || !path || !/\.(?:otf|ttf|woff2?)$/i.test(path)
        )
      })
  )
}

export async function openEpubDocument(bytes: Uint8Array): Promise<Book> {
  const archive = await JSZip.loadAsync(bytes)
  const encryption = await archive.file('META-INF/encryption.xml')?.async('string')
  if (
    archive.file('META-INF/license.lcpl') ||
    (encryption && epubHasUnsupportedProtection(encryption))
  ) {
    throw new Error('This EPUB contains protected resources and cannot be opened.')
  }
  if (!archive.file('META-INF/container.xml')) {
    throw new Error('This file does not contain an EPUB book.')
  }
  const book = ePub({ replacements: 'blobUrl' })
  book.spine.hooks.content.register(sanitizeEpubDocument)
  if (encryption) {
    book.spine.hooks.content.register((doc: Document) => {
      const fallback = doc.createElement('style')
      fallback.textContent = 'body,body *{font-family:serif!important}'
      doc.head.append(fallback)
    })
  }
  try {
    await book.open(new Uint8Array(bytes).buffer, 'binary')
    await book.ready
    if (book.packaging.spine.length === 0 || book.packaging.spine.length > 4_096) {
      throw new Error('The EPUB has an unsupported number of chapters.')
    }
    return book
  } catch (error) {
    book.destroy()
    throw error
  }
}
