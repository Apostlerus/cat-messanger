import { type CallProgress } from '@/entities/call'

// Куда идёт звук: к уху, в динамик телефона, в наушники на проводе или без него
export type Route = 'ear' | 'speaker' | 'wired' | 'bluetooth'

// Звонок, как его ведёт ядро телефона (phone/calls.js). Картинку рисует система (CallVideo), здесь — только есть ли она
export interface PhoneCall extends CallProgress {
  // front — камера, что смотрит на человека: такую картинку показывают зеркально
  camera: { on: boolean; opening: boolean; front: boolean }
  picture: boolean
  // Микрофон включён, а Android отдаёт из него тишину: его взяла другая программа или он выключен в шторке
  silent: boolean
  route: Route | null
  routes: Route[]
}
