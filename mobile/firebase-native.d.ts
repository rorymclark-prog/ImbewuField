// The generic Firebase entrypoint exposes browser types even when Metro
// loads the native implementation. Use the SDK's own RN signature.
import 'firebase/auth';
import type { getReactNativePersistence as nativePersistence } from './node_modules/@firebase/auth/dist/rn/index.rn';
declare module 'firebase/auth' {
  export const getReactNativePersistence: typeof nativePersistence;
}
