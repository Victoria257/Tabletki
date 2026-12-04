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
    "revision": "62d79c87bd1238843d87e9db658941ff"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "4ebaba5caeb3ec59d68218af1f90151b"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ca5eded019ed9c3e5e9191613b25ccd4"
  }, {
    "url": "pwa-192x192.png",
    "revision": "b5f785d5cb8221d703d15885492e9709"
  }, {
    "url": "index.html",
    "revision": "b07c47d690111c35af5e524e82ce2f7d"
  }, {
    "url": "icon.svg",
    "revision": "a8cdd845c8f711046eb7f6c2c8da4854"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "05344ffc6d324825f9e4ce7c05d2864d"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-B8OOegCM.js",
    "revision": null
  }, {
    "url": "assets/index-CyzDA7TR.js",
    "revision": null
  }, {
    "url": "assets/index-Ct-Afpty.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "05344ffc6d324825f9e4ce7c05d2864d"
  }, {
    "url": "icon.svg",
    "revision": "a8cdd845c8f711046eb7f6c2c8da4854"
  }, {
    "url": "pwa-192x192.png",
    "revision": "b5f785d5cb8221d703d15885492e9709"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ca5eded019ed9c3e5e9191613b25ccd4"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "4ebaba5caeb3ec59d68218af1f90151b"
  }, {
    "url": "sw-notifications.js",
    "revision": "62d79c87bd1238843d87e9db658941ff"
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
