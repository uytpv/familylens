// overlay.js - Quản lý render giao diện Widget nổi (Shadow DOM) đa năng trên mọi website
(() => {
  const LOG_PREFIX = "[FamilyLens-Overlay]";
  const utils = window.FamilyLensUtils;

  class FamilyLensOverlay {
    constructor(parent, title, year) {
      this.parent = parent;
      this.title = title;
      this.year = year;
      this.imdbId = null;
      this.data = null;
      this.isSubmitted = false;

      // Tránh chèn trùng lặp Shadow Host trên cùng một trang
      const existing = parent.querySelector("#familylens-shadow-host");
      if (existing) {
        existing.remove();
      }

      // 1. Tạo shadow host với định vị cố định (nổi trên ad và các element khác)
      this.host = document.createElement("div");
      this.host.id = "familylens-shadow-host";
      this.host.style.setProperty("position", "fixed", "important");
      this.host.style.setProperty("bottom", "20px", "important");
      this.host.style.setProperty("right", "20px", "important");
      this.host.style.setProperty("z-index", "2147483647", "important"); // z-index tối đa
      this.host.style.setProperty("width", "auto", "important");
      this.host.style.setProperty("height", "auto", "important");
      this.host.style.setProperty("display", "block", "important");
      
      // 2. Tạo shadow root
      this.shadow = this.host.attachShadow({ mode: "open" });

      // 3. Inject CSS liên kết vào shadow DOM
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = chrome.runtime.getURL("styles.css");
      this.shadow.appendChild(link);

      // 4. Tạo wrapper chứa cả 2 trạng thái Badge và Card
      this.wrapper = document.createElement("div");
      this.wrapper.id = "fl-widget-wrapper";
      this.wrapper.className = "familylens-widget-wrapper collapsed";
      this.shadow.appendChild(this.wrapper);

      // Render HTML cơ bản (Badge & Card Shell)
      this.wrapper.innerHTML = `
        <!-- Bong bóng thu gọn (Collapsed Badge) -->
        <div class="familylens-badge-trigger score-neutral" id="fl-badge-trigger" title="Nhấp để xem FamilyLens">
          <span class="fl-badge-icon">🛡️</span>
          <span class="fl-badge-text" id="fl-badge-score-text">FL</span>
        </div>

        <!-- Thẻ chi tiết (Expanded Card) -->
        <div class="familylens-card" id="fl-card-panel">
          <div class="familylens-header">
            <div class="familylens-title-group">
              <span class="familylens-logo">FamilyLens</span>
              <span class="familylens-badge">v0.2</span>
            </div>
            <button class="familylens-close-btn" id="fl-btn-close-card" title="Thu gọn">×</button>
          </div>

          <!-- Thanh Tìm Kiếm Thủ Công -->
          <div class="familylens-search-bar">
            <input type="text" placeholder="Tìm hoặc sửa tên phim..." id="fl-search-input">
            <button id="fl-btn-search">Tìm</button>
          </div>

          <!-- Phần nội dung chính thay đổi linh hoạt -->
          <div class="familylens-content-body" id="fl-content-body"></div>
        </div>
      `;

      // Chèn vào document.body
      parent.appendChild(this.host);

      // Đăng ký sự kiện cơ bản
      const badge = this.shadow.querySelector("#fl-badge-trigger");
      const closeBtn = this.shadow.querySelector("#fl-btn-close-card");
      const searchBtn = this.shadow.querySelector("#fl-btn-search");
      const searchInput = this.shadow.querySelector("#fl-search-input");

      badge.addEventListener("click", () => this.expandCard());
      closeBtn.addEventListener("click", () => this.collapseCard());
      
      searchBtn.addEventListener("click", () => this.performManualSearch());
      searchInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
          this.performManualSearch();
        }
      });

      // Điền sẵn giá trị vào ô input nếu có phát hiện tự động
      if (this.title) {
        searchInput.value = this.title + (this.year ? ` (${this.year})` : "");
        this.renderSkeleton();
      } else {
        this.renderEmptyState();
      }
    }

    /**
     * Mở rộng Widget thành Card
     */
    expandCard() {
      this.wrapper.classList.remove("collapsed");
      this.wrapper.classList.add("expanded");
    }

    /**
     * Thu gọn Card thành Badge
     */
    collapseCard() {
      this.wrapper.classList.remove("expanded");
      this.wrapper.classList.add("collapsed");
    }

    /**
     * Cập nhật màu sắc và nội dung của Bong bóng nổi
     */
    updateBadge(label, scoreText) {
      const badge = this.shadow.querySelector("#fl-badge-trigger");
      const scoreSpan = this.shadow.querySelector("#fl-badge-score-text");
      
      badge.classList.remove("score-safe", "score-ok", "score-caution", "score-not-safe", "score-neutral");
      
      const labelLower = (label || "neutral").toLowerCase().replace(/[_\s]+/g, "-");
      const safetyClass = `score-${labelLower}`;
      badge.classList.add(safetyClass);
      
      scoreSpan.textContent = scoreText;
    }

    /**
     * Thực hiện tìm kiếm phim thủ công qua ô nhập liệu
     */
    async performManualSearch() {
      const searchInput = this.shadow.querySelector("#fl-search-input");
      const query = searchInput.value.trim();
      if (!query) return;

      utils.log(`User triggered manual search for: "${query}"`);
      this.renderSkeleton();
      
      try {
        // 1. Gọi API tìm kiếm
        const searchResult = await window.FamilyLensAPI.searchMovie(query);
        const imdbId = searchResult.imdbId;
        const finalTitle = searchResult.title || query;
        const finalYear = searchResult.year;

        utils.log(`Manual search result: IMDB ID ${imdbId}. Analyzing...`);

        // 2. Gọi API phân tích
        const analysisResult = await window.FamilyLensAPI.analyzeMovie(imdbId, finalTitle, finalYear);
        utils.log("Manual analysis success:", analysisResult);

        this.renderData(analysisResult);
      } catch (err) {
        utils.logError("Manual search error:", err.message);
        this.renderError(err.message || "Không tìm thấy thông tin hoặc lỗi kết nối.");
      }
    }

    /**
     * Render giao diện chờ (Skeleton Loader)
     */
    renderSkeleton() {
      const body = this.shadow.querySelector("#fl-content-body");
      body.innerHTML = `
        <div class="familylens-skeleton">
          <div style="display: flex; align-items: center; gap: 15px;">
            <div class="familylens-skeleton-circle"></div>
            <div style="flex: 1; display: flex; flex-direction: column; gap: 8px;">
              <div class="familylens-skeleton-line" style="width: 50px; height: 18px;"></div>
              <div class="familylens-skeleton-line" style="width: 140px;"></div>
            </div>
          </div>
          <div class="familylens-skeleton-line" style="width: 100%;"></div>
          <div class="familylens-skeleton-line" style="width: 90%;"></div>
          <div class="familylens-skeleton-line" style="width: 80%;"></div>
        </div>
      `;
      this.updateBadge("neutral", "...");
    }

    /**
     * Render lỗi khi phân tích thất bại
     */
    renderError(message) {
      const body = this.shadow.querySelector("#fl-content-body");
      body.innerHTML = `
        <div style="text-align: center; padding: 8px 0;">
          <p class="familylens-error-msg" style="font-weight: bold; font-size: 13px;">Không thể tải dữ liệu</p>
          <p style="font-size: 12px; color: rgba(255, 255, 255, 0.85); line-height: 1.4; margin-bottom: 12px;">
            ${message}
          </p>
          <div style="font-size: 11px; color: rgba(255, 255, 255, 0.5); line-height: 1.4; background: rgba(255,255,255,0.03); padding: 8px; border-radius: 6px;">
            Mẹo: Hãy thử gõ tên gốc tiếng Anh của phim (ví dụ: "Frozen", "Avengers") và nhấn Tìm kiếm để AI phân tích tốt hơn!
          </div>
        </div>
      `;
      this.updateBadge("neutral", "ERR");
    }

    /**
     * Render trạng thái trống khi không tự động phát hiện được phim
     */
    renderEmptyState() {
      const body = this.shadow.querySelector("#fl-content-body");
      body.innerHTML = `
        <div class="familylens-empty-state">
          <div class="familylens-empty-title">Sẵn sàng phân tích</div>
          <div class="familylens-empty-desc">
            Hệ thống chưa tìm thấy thông tin phim tự động trên trang này.<br><br>
            💡 Hãy nhập <b>tên phim</b> vào thanh tìm kiếm ở trên để phân tích và đánh giá độ an toàn gia đình!
          </div>
        </div>
      `;
      this.updateBadge("neutral", "FL");
    }

    /**
     * Render dữ liệu phân tích phim hoàn chỉnh
     */
    renderData(data) {
      this.data = data;
      this.imdbId = data.movieId;
      this.title = data.title;
      this.year = data.year;

      // Đồng bộ lại ô tìm kiếm
      const searchInput = this.shadow.querySelector("#fl-search-input");
      searchInput.value = data.title + (data.year ? ` (${data.year})` : "");

      const scoreClass = `score-${data.label.toLowerCase().replace(/[_\s]+/g, "-")}`;
      const percentConfidence = Math.round(data.confidence * 100);

      // Cập nhật trạng thái badge nổi
      this.updateBadge(data.label, data.score);

      // Tạo danh sách lý do
      let reasonsHtml = "";
      if (data.reasons && data.reasons.length > 0) {
        reasonsHtml = data.reasons.map(reason => `
          <div class="familylens-reason-item">
            <span class="familylens-reason-icon" style="background-color: ${this.getLabelColor(data.label)};"></span>
            <span>${reason}</span>
          </div>
        `).join("");
      }

      const body = this.shadow.querySelector("#fl-content-body");
      body.innerHTML = `
        <div class="familylens-confidence">Độ tin cậy: ${percentConfidence}%</div>
        <div class="familylens-movie-title">${data.title} ${data.year ? `(${data.year})` : ""}</div>

        <div class="familylens-summary">
          <div class="familylens-score-circle ${scoreClass}">
            <span class="familylens-score-num">${data.score}</span>
            <span class="familylens-score-label">${data.label}</span>
          </div>
          <div class="familylens-info-text">
            <div class="familylens-age-tag">Độ tuổi gợi ý: ${data.ageRating}</div>
            <div class="familylens-community">
              Đánh giá cộng đồng: 
              <span class="familylens-community-score">
                ${data.communityScore !== undefined ? `${data.communityScore}/100` : "Chưa có"}
              </span>
            </div>
          </div>
        </div>

        <div class="familylens-reasons">
          ${reasonsHtml}
        </div>

        <div class="familylens-actions">
          <button class="familylens-btn" id="fl-btn-toggle-breakdown">
            📊 Chi tiết yếu tố
          </button>
          <button class="familylens-btn fl-btn-secondary" id="fl-btn-toggle-rate">
            ⭐️ Đánh giá phim
          </button>
        </div>

        <!-- Biểu đồ chi tiết yếu tố nhạy cảm -->
        <div class="familylens-breakdown" id="fl-breakdown-panel">
          <div class="familylens-factor-row">
            <div class="familylens-factor-info">
              <span>Tình dục / Cảnh nóng</span>
              <span>${data.breakdown.sexual}/5</span>
            </div>
            <div class="familylens-factor-bar-bg">
              <div class="familylens-factor-bar-fill factor-sexual" data-width="${(data.breakdown.sexual/5)*100}%"></div>
            </div>
          </div>
          <div class="familylens-factor-row">
            <div class="familylens-factor-info">
              <span>Bạo lực / Máu me</span>
              <span>${data.breakdown.violence}/5</span>
            </div>
            <div class="familylens-factor-bar-bg">
              <div class="familylens-factor-bar-fill factor-violence" data-width="${(data.breakdown.violence/5)*100}%"></div>
            </div>
          </div>
          <div class="familylens-factor-row">
            <div class="familylens-factor-info">
              <span>Chất kích thích / Rượu bia</span>
              <span>${data.breakdown.drugs}/5</span>
            </div>
            <div class="familylens-factor-bar-bg">
              <div class="familylens-factor-bar-fill factor-drugs" data-width="${(data.breakdown.drugs/5)*100}%"></div>
            </div>
          </div>
          <div class="familylens-factor-row">
            <div class="familylens-factor-info">
              <span>Ngôn từ nhạy cảm</span>
              <span>${data.breakdown.language}/5</span>
            </div>
            <div class="familylens-factor-bar-bg">
              <div class="familylens-factor-bar-fill factor-language" data-width="${(data.breakdown.language/5)*100}%"></div>
            </div>
          </div>
          <div class="familylens-factor-row">
            <div class="familylens-factor-info">
              <span>Yếu tố kinh dị / Ám ảnh</span>
              <span>${data.breakdown.disturbing}/5</span>
            </div>
            <div class="familylens-factor-bar-bg">
              <div class="familylens-factor-bar-fill factor-disturbing" data-width="${(data.breakdown.disturbing/5)*100}%"></div>
            </div>
          </div>
        </div>

        <!-- Khung đánh giá cộng đồng -->
        <div class="familylens-rating-panel" id="fl-rating-panel">
          <div class="familylens-rating-title">Gửi đánh giá độ an toàn của bạn (0-100)</div>
          <div class="familylens-rating-control">
            <input type="range" min="0" max="100" value="80" class="familylens-slider" id="fl-rating-slider">
            <span class="familylens-slider-value" id="fl-rating-val">80</span>
          </div>
          <div id="fl-rating-status"></div>
          <button class="familylens-btn familylens-btn-primary" id="fl-btn-submit-rating">
            Gửi Đánh Giá
          </button>
        </div>
      `;

      // Đăng ký sự kiện cho các panel được render động
      const toggleBreakdownBtn = this.shadow.querySelector("#fl-btn-toggle-breakdown");
      const toggleRateBtn = this.shadow.querySelector("#fl-btn-toggle-rate");
      const submitRatingBtn = this.shadow.querySelector("#fl-btn-submit-rating");
      const slider = this.shadow.querySelector("#fl-rating-slider");
      const sliderVal = this.shadow.querySelector("#fl-rating-val");

      toggleBreakdownBtn.addEventListener("click", () => this.toggleBreakdown());
      toggleRateBtn.addEventListener("click", () => this.toggleRatingPanel());
      
      slider.addEventListener("input", (e) => {
        sliderVal.textContent = e.target.value;
      });

      submitRatingBtn.addEventListener("click", () => {
        const score = parseInt(slider.value);
        this.submitRating(score);
      });

      this.isSubmitted = false;
    }

    /**
     * Đóng mở panel xem chi tiết yếu tố
     */
    toggleBreakdown() {
      const panel = this.shadow.querySelector("#fl-breakdown-panel");
      const active = panel.classList.toggle("active");
      
      if (active) {
        // Kích hoạt animation chạy width của các progress bars
        const fills = this.shadow.querySelectorAll(".familylens-factor-bar-fill");
        setTimeout(() => {
          fills.forEach(fill => {
            fill.style.width = fill.getAttribute("data-width");
          });
        }, 50);
      }
    }

    /**
     * Đóng mở panel đánh giá phim
     */
    toggleRatingPanel() {
      const panel = this.shadow.querySelector("#fl-rating-panel");
      panel.classList.toggle("active");
    }

    /**
     * Gửi đánh giá cộng đồng lên DB qua REST API
     */
    async submitRating(score) {
      if (this.isSubmitted) return;
      
      const submitBtn = this.shadow.querySelector("#fl-btn-submit-rating");
      const statusDiv = this.shadow.querySelector("#fl-rating-status");
      
      submitBtn.disabled = true;
      submitBtn.textContent = "Đang gửi...";
      statusDiv.className = "";
      statusDiv.textContent = "";

      try {
        await window.FamilyLensAPI.submitRating(this.imdbId, score);
        
        statusDiv.className = "familylens-success-msg";
        statusDiv.textContent = "Cảm ơn bạn đã đóng góp đánh giá!";
        this.isSubmitted = true;
        submitBtn.textContent = "Đã gửi";
        
        setTimeout(() => {
          const panel = this.shadow.querySelector("#fl-rating-panel");
          panel.classList.remove("active");
        }, 2000);

      } catch (error) {
        console.error(LOG_PREFIX, "Submit rating failed:", error.message);
        statusDiv.className = "familylens-error-msg";
        statusDiv.textContent = "Gửi thất bại. Vui lòng thử lại!";
        submitBtn.disabled = false;
        submitBtn.textContent = "Gửi Đánh Giá";
      }
    }

    /**
     * Gỡ hoàn toàn widget khỏi trang
     */
    remove() {
      if (this.host) {
        this.host.remove();
      }
    }

    /**
     * Helper: Lấy màu tương ứng với Nhãn an toàn
     */
    getLabelColor(label) {
      switch (label) {
        case "SAFE": return "#10b981";
        case "OK": return "#f59e0b";
        case "CAUTION": return "#f97316";
        case "NOT SAFE": return "#ef4444";
        default: return "#9ca3af";
      }
    }
  }

  // Xuất toàn cục để Content Script có thể gọi
  window.FamilyLensOverlay = FamilyLensOverlay;
})();
