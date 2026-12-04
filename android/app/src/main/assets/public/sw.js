/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  importScripts("/sw-notifications.js");
  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "sw-notifications.js",
    "revision": "b3eaddf1d9da692ae25201cdd4d2459b"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "f297ca219282bea5275b7ecb5dd2d3b7"
  }, {
    "url": "pwa-512x512.png",
    "revision": "170bf4e8f1721d94989af57b929e5e9f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "dc05207db3e7d317c168557f0479342c"
  }, {
    "url": "index.html",
    "revision": "ed13346e11162a48eca57b7eb72ec30b"
  }, {
    "url": "icon.svg",
    "revision": "10428ab78455564335a28bb555312c40"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "429649708279874ef22f2595e76fedcc"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-C9VyvcFH.js",
    "revision": null
  }, {
    "url": "assets/index-CsuTphVQ.js",
    "revision": null
  }, {
    "url": "assets/index-Cn0jIRWI.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "429649708279874ef22f2595e76fedcc"
  }, {
    "url": "icon.svg",
    "revision": "10428ab78455564335a28bb555312c40"
  }, {
    "url": "pwa-192x192.png",
    "revision": "dc05207db3e7d317c168557f0479342c"
  }, {
    "url": "pwa-512x512.png",
    "revision": "170bf4e8f1721d94989af57b929e5e9f"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "f297ca219282bea5275b7ecb5dd2d3b7"
  }, {
    "url": "sw-notifications.js",
    "revision": "b3eaddf1d9da692ae25201cdd4d2459b"
  }, {
    "url": "manifest.webmanifest",
    "revision": "3809d95e63cc7018fc4292acf8af1873"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
