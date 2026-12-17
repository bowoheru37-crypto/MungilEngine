import { useSyncExternalStore } from 'react';
import { userProviderKeyVault, type UserProviderVaultSnapshot } from './userProviderKeys.ts';

const subscribe = (listener: () => void) => userProviderKeyVault.subscribe(listener);
const getSnapshot = () => userProviderKeyVault.getSnapshot();

export function useUserProviderKeys(): UserProviderVaultSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
