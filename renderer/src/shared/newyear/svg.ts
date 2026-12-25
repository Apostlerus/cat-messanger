// Число для рисунка: сотых долей точки хватает
export const at = (value: number) => Number(value.toFixed(2))

// Рисунок строкой data: — адрес картинки для окна. Лишнего в адресе не кодируем: так он вдвое короче
const PLAIN: Record<string, string> = { '%20': ' ', '%22': "'", '%2C': ',', '%2F': '/', '%3A': ':', '%3B': ';', '%3D': '=' }
export const svgAddress = (svg: string) => 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/%(?:20|22|2C|2F|3A|3B|3D)/g, (code) => PLAIN[code])
