// Адрес картинки для <img> из байтов, которые ядро отдаёт текстом base64
export function pictureUrl(mime: string, data: string): string {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: mime }))
}
