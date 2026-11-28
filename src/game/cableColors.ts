/**
 * Look of each cable type in the lab, after the cable art: red straight, blue
 * crossover, light blue console adapter. The same colours are used by the plug
 * sprites and icons (docs/art generators) and the inventory swatches.
 */
import type { CableType } from '@core/types';

export const CABLE_COLORS: Record<CableType, string> = {
  straight: '#f26b5b',
  crossover: '#3f8fd6',
  usbEthernet: '#8ccff0',
};

/** Suffix of the art file for each cable type. */
export const CABLE_ART: Record<CableType, 'straight' | 'crossover' | 'usb'> = {
  straight: 'straight',
  crossover: 'crossover',
  usbEthernet: 'usb',
};
