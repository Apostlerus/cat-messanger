// То же на телефоне (mobile): React Native показывает картинку прямо из текста, а собрать её из байтов не умеет
export const pictureUrl = (mime: string, data: string): string => 'data:' + mime + ';base64,' + data
