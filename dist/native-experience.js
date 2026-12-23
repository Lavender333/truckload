(() => {
  'use strict';
  const isIOS = window.Capacitor?.getPlatform?.() === 'ios';
  const native = () => isIOS && window.Capacitor?.Plugins?.TruckloadNative;
  const invoke = (method, args = {}) => {
    const bridge = native();
    if (!bridge || typeof bridge[method] !== 'function') return Promise.reject(new Error('Available in the iPhone app only.'));
    return Promise.resolve().then(() => bridge[method](args));
  };
  window.TruckloadNative = Object.freeze({
    isIOS,
    capabilities: () => invoke('capabilities').catch(() => ({appleSignIn:false, subscriptions:false, haptics:false})),
    haptic: kind => { if (native()) void invoke('haptic', {kind}).catch(() => {}); },
    signIn: () => invoke('signIn'),
    storage: {
      getItem: key => invoke('sessionGet', {key}).then(result => result.value ?? null),
      setItem: (key, value) => invoke('sessionSet', {key, value}),
      removeItem: key => invoke('sessionRemove', {key})
    },
    environment: () => invoke('environment'),
    products: () => invoke('products'),
    purchase: (productId, accountId) => invoke('purchase', {productId, accountId}),
    restore: (accountId, sync = false) => invoke('restore', {accountId, sync}),
    finish: (transactionId, accountId) => invoke('finish', {transactionId, accountId}),
    manage: () => invoke('manage'),
    onSubscriptionUpdated: callback => {
      const bridge=native();
      if (typeof bridge?.addListener !== 'function') return Promise.resolve(null);
      return Promise.resolve(bridge.addListener('subscriptionUpdated', callback));
    }
  });
})();
