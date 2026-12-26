/** Offers a file as a download. */
export function saveFile(content: BlobPart, name: string, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  // An iPhone asks first, so the file has to stay available for a while.
  setTimeout(() => URL.revokeObjectURL(link.href), 300_000)
}
