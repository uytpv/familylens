// contentScript.js - Điều khiển việc phát hiện tiêu đề phim tự động và quản lý Widget nổi trên mọi trang web
(() => {
  const LOG_PREFIX = "[FamilyLens-Content]";
  const utils = window.FamilyLensUtils;
  const api = window.FamilyLensAPI;

  let activeOverlay = null;
  let currentMovieKey = null;

  // 1. THUẬT TOÁN CHUẨN HÓA TIÊU ĐỀ PHIM (Phiên bản tối giản, nhường xử lý thông minh cho Gemini AI)
  function cleanMovieTitle(title) {
    if (!title) return "";
    
    // Chỉ loại bỏ cụm ngoặc tròn hoặc vuông chứa thông tin phụ (như năm, chất lượng phim) - cực kỳ an toàn
    let clean = title.replace(/\[.*?\]|\(.*?\)/g, "");

    // Loại bỏ khoảng trắng thừa
    clean = clean.replace(/\s+/g, " ");

    // Dọn dẹp ký tự đặc biệt ở đầu/cuối còn sót lại (như dấu gạch ngang, gạch đứng dư thừa)
    clean = clean.trim()
      .replace(/^[^a-zA-Z0-9À-ỹ\s]+|[^a-zA-Z0-9À-ỹ\s]+$/g, "")
      .trim();

    return clean;
  }

  // 2. TRÍCH XUẤT NĂM PHÁT HÀNH
  function extractYear(title) {
    if (!title) return null;
    const match = title.match(/\b(19\d\d|20\d\d)\b/);
    return match ? parseInt(match[1]) : null;
  }

  // 3. NHẬN DIỆN THÔNG TIN PHIM TỪ TRANG WEB BẤT KỲ
  function extractMovieInfoGeneric() {
    let rawTitle = "";
    let year = null;

    // Hướng 1: Ưu tiên lấy từ tiêu đề h1 cụ thể của trang hoặc YouTube video title (để cập nhật động khi chuyển phim SPA)
    const h1 = document.querySelector("h1.ytd-watch-metadata, h1.title, yt-formatted-string.ytd-video-primary-info-renderer, h1");
    if (h1) {
      rawTitle = h1.textContent.trim();
    }

    // Hướng 2: Fallback lấy tiêu đề trang (document.title - luôn được cập nhật động bởi trình duyệt khi đổi phim)
    if (!rawTitle) {
      rawTitle = document.title;
    }

    // Hướng 3: Lấy từ OpenGraph (chỉ dùng khi các cách động trên không khả thi)
    if (!rawTitle) {
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) {
        rawTitle = ogTitle.getAttribute("content");
      }
    }

    // Trích xuất năm trước khi chuẩn hóa tiêu đề
    year = extractYear(rawTitle);
    if (!year) {
      // Thử quét trong mô tả mô tả (og:description)
      const ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) {
        year = extractYear(ogDesc.getAttribute("content"));
      }
    }

    const cleanedTitle = cleanMovieTitle(rawTitle);
    utils.log(`Raw Title detected: "${rawTitle}". Cleaned: "${cleanedTitle}". Year: ${year}`);

    return { title: cleanedTitle, year };
  }

  // 4. KIỂM TRA XEM TRANG CÓ PHẢI LÀ TRANG XEM PHIM KHÔNG
  function isMoviePage() {
    // Netflix luôn luôn là trang phim
    if (window.location.hostname.includes("netflix.com")) return true;

    // Có sự tồn tại của thẻ video (Trình phát phim)
    if (document.querySelector("video")) return true;

    // URL chứa các từ khóa liên quan đến phim
    const url = window.location.href.toLowerCase();
    if (/\b(phim|movie|xem-phim|series|watch|cinema|episode|tv-show|tvshow|anime)\b/i.test(url)) return true;

    // Domain thuộc các trang phim phổ biến (bổ sung hotp)
    const host = window.location.hostname.toLowerCase();
    if (/(phim|movie|cinema|tvhay|bilutv|motphim|phimmoichill|ssphim|vkool|phim14|vtvgo|youtube|fptplay|vieon|galaxyplay|hotp|hdonline)/i.test(host)) return true;

    // Tiêu đề trang chứa các từ khóa phim
    const title = document.title.toLowerCase();
    if (/\b(phim|movie|vietsub|thuyết minh|lồng tiếng|tập\s+\d+|season\s+\d+|tập\s+cuối)\b/i.test(title)) return true;

    // Quét các nút bấm hành động phim phổ biến (như "Xem phim", "Xem trailer")
    const movieButtons = Array.from(document.querySelectorAll("button, a, span")).some(el => {
      const text = el.textContent.trim().toLowerCase();
      return text === "xem phim" || text === "play" || text === "xem trailer" || text === "vietsub" || text.startsWith("tập ");
    });
    if (movieButtons) return true;

    // Quét văn bản trên trang để nhận diện các nhãn metadata đặc trưng của trang chi tiết phim
    const pageText = document.body.innerText || "";
    const metadataKeywords = ["diễn viên", "đạo diễn", "năm sản xuất", "thể loại", "quốc gia", "tác giả", "tên khác", "trạng thái"];
    const matchedKeywords = metadataKeywords.filter(keyword => pageText.toLowerCase().includes(keyword));
    if (matchedKeywords.length >= 2) return true;

    return false;
  }

  // 5. LUỒNG XỬ LÝ CHÍNH
  async function handleGenericMoviePage() {
    try {
      // Kiểm tra xem trang có liên quan đến phim không để tránh hiển thị phiền phức
      if (!isMoviePage()) {
        if (activeOverlay) {
          activeOverlay.remove();
          activeOverlay = null;
          currentMovieKey = null;
        }
        return;
      }

      const { title, year } = extractMovieInfoGeneric();
      
      // Nếu không trích xuất được tiêu đề sạch nào, ta vẫn hiển thị Widget ở trạng thái trống
      // để người dùng có thể tự gõ tìm kiếm phim bất kỳ.
      const movieKey = `${title || "unknown"}_${year || "unknown"}`;
      if (currentMovieKey === movieKey && activeOverlay) {
        return;
      }

      currentMovieKey = movieKey;
      utils.log(`Initializing widget for Movie: "${title || "Chưa phát hiện"}" (${year || "N/A"})`);

      if (activeOverlay) {
        activeOverlay.remove();
      }

      // Chèn widget nổi trực tiếp vào body
      activeOverlay = new window.FamilyLensOverlay(document.body, title, year);

      if (!title) {
        // Hiển thị giao diện chào đón + ô tìm kiếm thủ công khi không phát hiện tự động được
        activeOverlay.renderEmptyState();
        return;
      }

      // Tiến hành gọi API phân tích phim tự động
      try {
        utils.log("Fetching TMDB ID/IMDB ID for title...");
        const searchResult = await api.searchMovie(title, year);
        const imdbId = searchResult.imdbId;
        const finalTitle = searchResult.title || title;
        const finalYear = searchResult.year || year;
        
        utils.log(`Found IMDB ID: ${imdbId}. Running analysis...`);
        const analysisResult = await api.analyzeMovie(imdbId, finalTitle, finalYear);
        utils.log("Analysis success:", analysisResult);

        if (activeOverlay && currentMovieKey === movieKey) {
          activeOverlay.renderData(analysisResult);
        }
      } catch (apiError) {
        utils.logError("API Processing error:", apiError.message);
        if (activeOverlay && currentMovieKey === movieKey) {
          // Thay vì báo lỗi hoàn toàn, ta chỉ hiển thị lỗi trên card và cho phép người dùng tìm thủ công
          activeOverlay.renderError(apiError.message || "Lỗi tự động phân tích phim.");
        }
      }

    } catch (err) {
      utils.logError("Error in handleGenericMoviePage:", err);
    }
  }

  // 6. KHỞI CHẠY OBSERVER ĐỂ THEO DÕI DOM (Nhạy bén với sự thay đổi của trang và tiêu đề phim)
  utils.log("Starting Generic DOM MutationObserver...");
  let mutationTimeout = null;
  const domObserver = new MutationObserver(() => {
    clearTimeout(mutationTimeout);
    mutationTimeout = setTimeout(() => {
      // 1. Nếu không phải là trang phim, gỡ bỏ widget nếu đang tồn tại
      if (!isMoviePage()) {
        if (activeOverlay) {
          utils.log("Not a movie page anymore, removing widget.");
          activeOverlay.remove();
          activeOverlay = null;
          currentMovieKey = null;
        }
        return;
      }

      // 2. Nếu là trang phim, kiểm tra xem tiêu đề phim đã thay đổi chưa
      const { title } = extractMovieInfoGeneric();
      const currentOverlayTitle = activeOverlay ? activeOverlay.title : null;

      // 3. Nếu chưa có widget hoặc tiêu đề phim trên DOM mới khác biệt với tiêu đề hiện tại
      if (!activeOverlay || (title && title !== currentOverlayTitle)) {
        utils.log(`DOM updated. Reloading widget from "${currentOverlayTitle}" to "${title}"`);
        handleGenericMoviePage();
      }
    }, 1200);
  });

  domObserver.observe(document.body, {
    childList: true,
    subtree: true
  });

  // LẮNG NGHE SỰ KIỆN URL THAY ĐỔI (DÀNH CHO SPA)
  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === "urlChanged") {
      utils.log("URL Changed to:", message.url);
      setTimeout(() => {
        handleGenericMoviePage();
      }, 1000);
    }
  });

  // Chạy lần đầu tiên sau khi load trang
  setTimeout(() => {
    handleGenericMoviePage();
  }, 1500);
})();
