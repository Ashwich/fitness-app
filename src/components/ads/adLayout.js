import { createContext } from 'react';

/**
 * True inside a screen that has the ad banner below it: the banner then keeps clear of the
 * phone's home indicator / nav buttons, so the screen doesn't add that space itself.
 */
export const AdBelowContext = createContext(false);
