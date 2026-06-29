// utils.js - Các hàm bổ trợ dùng chung cho FamilyLens Extension
(() => {
  const LOG_PREFIX = "[FamilyLens]";

  const log = console.log.bind(console, LOG_PREFIX);
  const logError = console.error.bind(console, LOG_PREFIX);

  /**
   * Đợi một selector xuất hiện trong DOM
   */
  function waitForElement(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);

      const observer = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) {
          resolve(el);
          observer.disconnect();
        }
      });

      observer.observe(document.body, { childList: true, subtree: true });

      setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Timeout waiting for element: ${selector}`));
      }, timeout);
    });
  }

  // Export các hàm bổ trợ ra window toàn cục
  window.FamilyLensUtils = {
    log,
    logError,
    waitForElement
  };
})();
