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
    "revision": "464c7cf1791fec30ec04d00a606bf7fa"
  }, {
    "url": "pwa-512x512.png",
    "revision": "173177e2454f76c8fbbc93309ccae615"
  }, {
    "url": "pwa-192x192.png",
    "revision": "a7eb6fa8b0a3605714964a94e4385a69"
  }, {
    "url": "index.html",
    "revision": "1f60785a7cabc8c3b89f1fe4abfe608e"
  }, {
    "url": "icon.svg",
    "revision": "1c083899f9baa2b5778925aa01b6acb4"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "36357e4933ad7c599284dd478e03f53b"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-CNGIpxBO.js",
    "revision": null
  }, {
    "url": "assets/purify.es-B_dfWLHp.js",
    "revision": null
  }, {
    "url": "assets/jspdf.es.min-DdleDiYz.js",
    "revision": null
  }, {
    "url": "assets/index.es-DIApIoG1.js",
    "revision": null
  }, {
    "url": "assets/index-DvpReroH.css",
    "revision": null
  }, {
    "url": "assets/index-CaADRiOn.js",
    "revision": null
  }, {
    "url": "assets/html2canvas-BsHpFZbc.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "36357e4933ad7c599284dd478e03f53b"
  }, {
    "url": "icon.svg",
    "revision": "1c083899f9baa2b5778925aa01b6acb4"
  }, {
    "url": "pwa-192x192.png",
    "revision": "a7eb6fa8b0a3605714964a94e4385a69"
  }, {
    "url": "pwa-512x512.png",
    "revision": "173177e2454f76c8fbbc93309ccae615"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "464c7cf1791fec30ec04d00a606bf7fa"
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
