// No respondWith: every request (API and live events too) goes to the network as usual, nothing is cached.
self.addEventListener('fetch', () => {});
