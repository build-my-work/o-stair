// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { epubHasUnsupportedProtection } from './epub-document'

it('allows unencrypted text with protected font declarations while refusing protected chapter content', () => {
  const xml = (algorithm: string, path: string) =>
    `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="${algorithm}"/><CipherData><CipherReference URI="${path}"/></CipherData></EncryptedData></encryption>`
  expect(
    epubHasUnsupportedProtection(xml('http://www.idpf.org/2008/embedding', 'fonts/book.otf'))
  ).toBe(false)
  expect(
    epubHasUnsupportedProtection(xml('http://ns.adobe.com/pdf/enc#RC', 'fonts/book.ttf'))
  ).toBe(false)
  expect(
    epubHasUnsupportedProtection(xml('http://www.idpf.org/2008/embedding', 'chapter.xhtml'))
  ).toBe(true)
  expect(epubHasUnsupportedProtection(xml('https://example.com/protection', 'chapter.xhtml'))).toBe(
    true
  )
})
