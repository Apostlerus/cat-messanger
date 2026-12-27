// Эффекты надписей в React Native есть, а описания типов к ним пока нет
declare module 'react-native/Libraries/Text/requireNativeTextEffect' {
  import { type ComponentType, type ReactNode } from 'react'
  export default function requireNativeTextEffect<P extends object>(name: string): ComponentType<P & { children: ReactNode }>
}
