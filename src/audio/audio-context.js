import { createContext, useContext, useSyncExternalStore } from 'react';

export const AudioContext = createContext(null);
export function usePokerAudio() { return useContext(AudioContext); }
export function useStation(station) {
  return useSyncExternalStore(station.subscribe, station.getSnapshot, station.getSnapshot);
}
