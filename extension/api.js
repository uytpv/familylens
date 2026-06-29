// api.js - Wrapper kết nối Content Script với Background API
(() => {
  const LOG_PREFIX = "[FamilyLens-API]";

  const FamilyLensAPI = {
    /**
     * Tìm kiếm phim trên TMDB bằng tiêu đề và năm thông qua Background Service Worker
     */
    searchMovie: (title, year) => {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action: "searchMovie", title, year }, (response) => {
          if (chrome.runtime.lastError) {
            return reject(new Error(chrome.runtime.lastError.message));
          }
          if (response && response.success) {
            resolve(response.data);
          } else {
            reject(new Error(response ? response.error : "Không nhận được phản hồi"));
          }
        });
      });
    },

    /**
     * Phân tích và lấy điểm số phim dựa trên IMDB ID
     */
    analyzeMovie: (imdbId, title, year) => {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action: "analyzeMovie", imdbId, title, year }, (response) => {
          if (chrome.runtime.lastError) {
            return reject(new Error(chrome.runtime.lastError.message));
          }
          if (response && response.success) {
            resolve(response.data);
          } else {
            reject(new Error(response ? response.error : "Không thể phân tích phim"));
          }
        });
      });
    },

    /**
     * Gửi đánh giá cá nhân (0-100) của người dùng lên Firebase RTDB
     */
    submitRating: (imdbId, ratingValue) => {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action: "submitRating", imdbId, rating: ratingValue }, (response) => {
          if (chrome.runtime.lastError) {
            return reject(new Error(chrome.runtime.lastError.message));
          }
          if (response && response.success) {
            resolve(true);
          } else {
            reject(new Error(response ? response.error : "Không thể gửi đánh giá"));
          }
        });
      });
    }
  };

  // Đăng ký toàn cục
  window.FamilyLensAPI = FamilyLensAPI;
})();
