// В конце имени браузер дописывает номер устройства USB, человеку он ни к чему: «(17a0:0303)»
export const cleanName = (label: string) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')
