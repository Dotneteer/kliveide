/*
 * Downloads a file for the developer scripts, trying again when the failure is likely to pass: a network error, a
 * timeout, or HTTP 408, 429 and 5xx. Any other status (a 404, say) fails at once. The caller checks the bytes' hash.
 */
const { setTimeout: sleep } = require("node:timers/promises");

const isTransient = (status) => status === 408 || status === 429 || status >= 500;

/**
 * @param {string} url
 * @param {{ attempts?: number, delayMs?: number, timeoutMs?: number }} [options] The wait doubles after each attempt
 * @returns {Promise<Buffer>}
 */
async function fetchWithRetry(url, { attempts = 5, delayMs = 2000, timeoutMs = 30_000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let problem;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      await response.body?.cancel();
      problem = new Error(`${url}: HTTP ${response.status}`);
      if (!isTransient(response.status)) attempt = attempts;
    } catch (error) {
      problem = new Error(`${url}: ${error.cause?.message || error.message}`, { cause: error });
    }
    if (attempt >= attempts) throw problem;
    const wait = delayMs * 2 ** (attempt - 1);
    console.log(`${problem.message}; attempt ${attempt} of ${attempts}, trying again in ${wait / 1000} s`);
    await sleep(wait);
  }
}

module.exports = { fetchWithRetry };
