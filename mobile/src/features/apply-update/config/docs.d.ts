// Документы проекта приходят в сборку телефона текстом: mobile/documents.js
declare module '@docs/*' {
  const text: string
  export default text
}
