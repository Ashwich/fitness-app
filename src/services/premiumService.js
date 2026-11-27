import { Platform } from 'react-native';
import { apiClient } from '../api/client';

/**
 * Fitsera Premium in the app: what the member can use (from the server, which also knows
 * about super-admin grants and premium included in the gym's plan) and buying / restoring
 * the subscription through the App Store or Google Play (verified on the server).
 */

let IAP = null;
try {
  IAP = require('expo-iap');
} catch {
  IAP = null;
}

const unwrap = (res) => {
  const d = res?.data;
  return d && typeof d === 'object' && 'data' in d ? d.data : d;
};

let cached = null;
const listeners = new Set();

export function onPremiumChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const set = (s) => {
  cached = s;
  listeners.forEach((fn) => fn(s));
  return s;
};

/** { premium, sources, features: { food_scan: { premium, freePerDay, usedToday, allowed } }, products } */
export async function getPremiumStatus({ fresh = false } = {}) {
  if (cached && !fresh) return cached;
  try {
    return set(unwrap(await apiClient.get('/premium/status')));
  } catch {
    return cached || { premium: false, sources: [], features: {}, products: {} };
  }
}

export const featureAllowed = (status, key) => status?.premium || status?.features?.[key]?.allowed !== false;

export function premiumSourceLabel(status) {
  const s = status?.sources?.[0];
  if (!s) return null;
  if (s.type === 'GYM') return 'Included with your gym membership';
  if (s.type === 'PROMO') return 'Free for everyone right now';
  if (s.type === 'GRANT') return s.until ? `Gift from Fitsera until ${new Date(s.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'Gift from Fitsera';
  return s.until ? `Renews ${new Date(s.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'Active';
}

/* ------------------------------------------------------------------ store */

let connected = false;
async function connect() {
  if (!IAP) throw new Error('In-app purchases need the latest Fitsera app from the store.');
  if (!connected) {
    await IAP.initConnection();
    connected = true;
  }
  return IAP;
}

const skus = (status) => (Platform.OS === 'ios' ? status?.products?.apple : status?.products?.google) || [];

/** Subscription options with store prices: [{ id, title, price, period, offerToken }]. */
export async function getPlans(status) {
  const api = await connect();
  const list = await api.fetchProducts({ skus: skus(status), type: 'subs' });
  return (list || [])
    .map((p) => {
      const offer = (p.subscriptionOffers || [])[0];
      const yearly = /year|annual/i.test(p.id);
      return {
        id: p.id,
        title: p.title || (yearly ? 'Yearly' : 'Monthly'),
        price: offer?.displayPrice || p.displayPrice,
        yearly,
        offerToken: offer?.offerTokenAndroid || null,
      };
    })
    .sort((a, b) => Number(b.yearly) - Number(a.yearly));
}

/** Send a store purchase to the server; finish it only once the server has verified it. */
async function confirm(purchase) {
  const status = unwrap(
    await apiClient.post('/premium/purchase', {
      platform: Platform.OS,
      productId: purchase.productId,
      transactionId: purchase.transactionId || purchase.id,
      purchaseToken: purchase.purchaseToken || purchase.purchaseTokenAndroid || null,
    }),
  );
  try {
    await IAP.finishTransaction({ purchase, isConsumable: false });
  } catch {
    // Already finished.
  }
  return set(status);
}

function waitForPurchase(api) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error('The purchase timed out. If you were charged, tap Restore.')), 180000);
    const ok = api.purchaseUpdatedListener((p) => done(null, p));
    const bad = api.purchaseErrorListener((e) => {
      const cancelled = /cancel/i.test(`${e?.code} ${e?.message}`);
      done(new Error(cancelled ? 'cancelled' : e?.message || 'The purchase did not go through.'));
    });
    function done(err, p) {
      clearTimeout(timer);
      ok?.remove?.();
      bad?.remove?.();
      if (err) reject(err);
      else resolve(p);
    }
  });
}

export async function buyPremium(plan) {
  const api = await connect();
  const result = waitForPurchase(api);
  await api.requestPurchase({
    type: 'subs',
    request: {
      apple: { sku: plan.id },
      google: {
        skus: [plan.id],
        ...(plan.offerToken ? { subscriptionOffers: [{ sku: plan.id, offerToken: plan.offerToken }] } : {}),
      },
    },
  });
  return confirm(await result);
}

/** Re-send store subscriptions to the server (new phone, reinstall, or a missed confirm). */
export async function restorePremium() {
  const api = await connect();
  const purchases = await api.getAvailablePurchases();
  let last = null;
  for (const p of purchases || []) {
    try {
      last = await confirm(p);
    } catch {
      // Not ours or expired.
    }
  }
  return last || getPremiumStatus({ fresh: true });
}

export async function manageSubscription() {
  try {
    const api = await connect();
    await api.deepLinkToSubscriptions({});
  } catch {
    // Store page unavailable.
  }
}
