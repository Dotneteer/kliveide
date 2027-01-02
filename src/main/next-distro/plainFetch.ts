import http from "http";
import https from "https";

import type { FetchLike } from "@main/tool-install/download";

/** How long a silent server is waited for */
const IDLE_MS = 120_000;

/**
 * A `fetch` for plain file downloads, over Node's HTTPS client. GitLab refuses archives (HTTP 406) to
 * requests marked as made by a web page, and both Node's `fetch` and Electron's `net.fetch` mark every
 * request so (`Sec-Fetch-Mode`), with no way to say that an application is asking. (A copy of the
 * archive in GitLab's cache hides it: the same request then succeeds.) Redirects are never followed.
 *
 * It does not use the system's proxy; a user behind one has the "downloaded copy" route.
 */
export const plainFetch: FetchLike = (input, init = {}) =>
  new Promise((resolve, reject) => {
    const client = input.startsWith("http:") ? http : https;
    const request = client.get(input, { headers: init.headers, signal: init.signal }, (response) => {
      const status = response.statusCode ?? 0;
      const ok = status >= 200 && status < 300;
      if (!ok) response.destroy();
      resolve({
        ok,
        status,
        statusText: response.statusMessage ?? "",
        body: response,
        headers: {
          get: (key) => {
            const value = response.headers[key.toLowerCase()];
            return value === undefined ? null : String(value);
          }
        },
        json: () => Promise.reject(new Error("Not a JSON request."))
      });
    });
    request.setTimeout(IDLE_MS, () => request.destroy(new Error(`${input}: no data for ${IDLE_MS / 1000} seconds.`)));
    request.on("error", reject);
  });
