// background.js - Service Worker quản lý API và Auth cho FamilyLens
const LOG_PREFIX = "[FamilyLens-Background]";

// CẤU HÌNH HỆ THỐNG
const IS_EMULATOR = true; // Bật true để chạy thử qua Local Emulator
const EMULATOR_PROJECT_ID = "demo-familylens";
const EMULATOR_FUNCTIONS_URL = "http://127.0.0.1:5001/demo-familylens/us-central1";
const EMULATOR_RTDB_URL = "http://127.0.0.1:9000";
const EMULATOR_AUTH_URL = "http://127.0.0.1:9099";

const PROD_PROJECT_ID = "familylens-d5917";
const PROD_FUNCTIONS_URL = `https://us-central1-${PROD_PROJECT_ID}.cloudfunctions.net`;
const PROD_RTDB_URL = `https://${PROD_PROJECT_ID}-default-rtdb.firebaseio.com`;
const PROD_AUTH_URL = "https://identitytoolkit.googleapis.com";
const FIREBASE_API_KEY = "mock-api-key-for-mvp"; // Cần thay bằng API Key thực tế khi deploy prod

// Lấy URLs thích hợp theo chế độ
const getFunctionsUrl = () => IS_EMULATOR ? EMULATOR_FUNCTIONS_URL : PROD_FUNCTIONS_URL;
const getRtdbUrl = () => IS_EMULATOR ? EMULATOR_RTDB_URL : PROD_RTDB_URL;

/**
 * Đăng nhập vô danh qua REST API của Firebase Auth để lấy userId và idToken
 */
async function getOrCreateAnonymousUser() {
  try {
    const storage = await chrome.storage.local.get(["firebaseUser"]);
    if (storage.firebaseUser && storage.firebaseUser.expiresAt > Date.now()) {
      return storage.firebaseUser;
    }

    console.log(LOG_PREFIX, "Authenticating anonymous user...");
    const url = IS_EMULATOR 
      ? `${EMULATOR_AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`
      : `${PROD_AUTH_URL}/v1/accounts:signUp?key=${FIREBASE_API_KEY}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true })
    });

    if (!response.ok) {
      throw new Error(`Auth failed: ${response.statusText}`);
    }

    const data = await response.json();
    const firebaseUser = {
      userId: data.localId,
      idToken: data.idToken,
      expiresAt: Date.now() + parseInt(data.expiresIn) * 1000 - 60000 // Hết hạn sớm 1 phút
    };

    await chrome.storage.local.set({ firebaseUser });
    console.log(LOG_PREFIX, "Auth successful, user ID:", firebaseUser.userId);
    return firebaseUser;
  } catch (error) {
    console.error(LOG_PREFIX, "Error in anonymous auth:", error);
    // Trả về mock user trong trường hợp auth lỗi để tránh dừng app
    return {
      userId: "mock_user_12345",
      idToken: "mock_token",
      expiresAt: Date.now() + 3600000
    };
  }
}

// Lắng nghe tin nhắn gửi từ Content Script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "searchMovie") {
    const url = `${getFunctionsUrl()}/searchMovie?title=${encodeURIComponent(request.title)}&year=${request.year || ""}`;
    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => sendResponse({ success: true, data }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // Giữ kênh giao tiếp mở bất đồng bộ
  }

  if (request.action === "analyzeMovie") {
    const url = `${getFunctionsUrl()}/analyzeMovie`;
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imdbId: request.imdbId,
        title: request.title,
        year: request.year
      })
    })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => sendResponse({ success: true, data }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (request.action === "submitRating") {
    (async () => {
      try {
        const user = await getOrCreateAnonymousUser();
        // Gửi rating lên Firebase RTDB qua REST API
        const rtdbUrl = `${getRtdbUrl()}/ratings/${request.imdbId}/${user.userId}.json?auth=${user.idToken}`;
        const response = await fetch(rtdbUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request.rating)
        });

        if (!response.ok) {
          throw new Error(`DB Write failed: ${response.statusText}`);
        }

        sendResponse({ success: true });
      } catch (err) {
        console.error(LOG_PREFIX, "Error submitting rating:", err);
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }
});

// Lắng nghe sự kiện cập nhật tab để gửi thông báo chuyển trang (SPA) cho Content Script trên mọi website
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
      return;
    }
    chrome.tabs.sendMessage(tabId, { action: "urlChanged", url: tab.url }).catch(err => {
      // Bỏ qua lỗi nếu content script chưa được tiêm ở tab này
    });
  }
});

