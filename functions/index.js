const { onRequest } = require("firebase-functions/v2/https");
const { onValueWritten } = require("firebase-functions/v2/database");
const admin = require("firebase-admin");
const axios = require("axios");
const { GoogleGenAI } = require("@google/genai");

admin.initializeApp();

// Trích xuất cấu hình từ biến môi trường
const getApiKey = (name) => {
  return process.env[name] || null;
};

/**
 * Helper: Chuẩn hóa nhãn từ điểm số
 */
const getLabelFromScore = (score) => {
  if (score >= 90) return "SAFE";
  if (score >= 70) return "OK";
  if (score >= 40) return "CAUTION";
  return "NOT SAFE";
};

/**
 * Helper: Tạo lý do bằng tiếng Việt từ breakdown và positive themes
 */
const generateReasons = (breakdown, positiveThemes) => {
  const reasons = [];
  
  // Phân tích bạo lực
  if (breakdown.violence >= 4) {
    reasons.push("Bạo lực mạnh, nhiều cảnh máu me");
  } else if (breakdown.violence >= 2) {
    reasons.push("Có bạo lực hoặc đánh nhau nhẹ");
  }

  // Phân tích tình dục
  if (breakdown.sexual >= 4) {
    reasons.push("Nội dung người lớn, cảnh nhạy cảm mạnh");
  } else if (breakdown.sexual >= 2) {
    reasons.push("Có gợi ý tình dục hoặc cảnh hôn nhẹ");
  }

  // Phân tích chất kích thích
  if (breakdown.drugs >= 3) {
    reasons.push("Có sử dụng rượu bia, thuốc lá hoặc chất kích thích");
  }

  // Phân tích ngôn từ
  if (breakdown.language >= 3) {
    reasons.push("Ngôn từ thô tục, chửi thề thường xuyên");
  }

  // Phân tích độ ghê rợn
  if (breakdown.disturbing >= 3) {
    reasons.push("Có cảnh giật gân, ám ảnh hoặc đáng sợ");
  }

  // Thêm chủ đề tích cực
  if (positiveThemes && positiveThemes.length > 0) {
    reasons.push(...positiveThemes.slice(0, 2));
  }

  // Fallback nếu không có lý do nào nổi bật
  if (reasons.length === 0) {
    reasons.push("Nội dung nhẹ nhàng, an toàn cho cả gia đình");
  }

  return reasons.slice(0, 3);
};

/**
 * Helper: Sử dụng Gemini AI để tách tiêu đề phim sạch từ tiêu đề trang/video lộn xộn (YouTube...)
 */
async function smartCleanTitle(title, geminiApiKey) {
  try {
    const ai = new GoogleGenAI({ apiKey: geminiApiKey });
    const prompt = `You are a movie and TV show title parsing assistant.
Analyze the following messy webpage or video title (often from YouTube or movie streaming sites) and extract:
1. The actual movie, TV show, or series name (keep original language or English).
2. The release year if mentioned or clearly implied (otherwise return null).

Messy Title: "${title}"

Return the result as a structured JSON object.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            extractedTitle: { type: "STRING", description: "The clean name of the movie or TV show only" },
            year: { type: "INTEGER", description: "The release year or null if not found" }
          },
          required: ["extractedTitle"]
        }
      }
    });

    const result = JSON.parse(response.text.trim());
    return {
      title: result.extractedTitle,
      year: result.year || null
    };
  } catch (error) {
    console.error("smartCleanTitle error:", error.message);
    return null;
  }
}

/**
 * Function 1: searchMovie
 * Tìm kiếm phim trên TMDB theo tiêu đề và năm -> trả về ID TMDB/IMDB. Tích hợp AI làm sạch tiêu đề thông minh.
 */
exports.searchMovie = onRequest({ cors: true }, async (req, res) => {
  try {
    const title = req.query.title || (req.body && req.body.title);
    const year = req.query.year || (req.body && req.body.year);

    if (!title) {
      return res.status(400).json({ error: "MISSING_TITLE" });
    }

    const tmdbApiKey = getApiKey("TMDB_API_KEY");
    const geminiApiKey = getApiKey("GEMINI_API_KEY");

    // Chế độ Mock nếu không có API Key TMDB
    if (!tmdbApiKey || tmdbApiKey === "mock") {
      console.log(`[Mock Mode] Searching for title: ${title}`);
      // Tạo mock IMDB ID duy nhất dựa trên tiêu đề sạch để tránh va chạm cache DB cục bộ giữa các phim khác nhau
      const cleanSlug = title.toLowerCase().replace(/[^a-z0-9]/g, "").substring(0, 15);
      let imdbId = `mock_${cleanSlug || "unknown"}`;
      let normalizedTitle = title;
      
      const lowerTitle = title.toLowerCase();
      if (lowerTitle.includes("avenger")) {
        imdbId = "tt0848228";
        normalizedTitle = "The Avengers";
      } else if (lowerTitle.includes("joker")) {
        imdbId = "tt7286456";
        normalizedTitle = "Joker";
      } else if (lowerTitle.includes("deadpool")) {
        imdbId = "tt1438188";
        normalizedTitle = "Deadpool";
      } else if (lowerTitle.includes("inception")) {
        imdbId = "mock_inception";
        normalizedTitle = "Inception";
      } else if (lowerTitle.includes("odyssey")) {
        imdbId = "mock_odyssey";
        normalizedTitle = "The Odyssey";
      }

      return res.json({
        imdbId,
        title: normalizedTitle,
        year: year ? parseInt(year) : 2013,
        genres: [16, 10751, 12] // Animation, Family, Adventure
      });
    }

    const searchUrl = `https://api.themoviedb.org/3/search/movie`;
    let searchResults = [];
    let finalTitle = title;
    let finalYear = year;

    // 1. Thử gọi TMDB Search API trực tiếp bằng tiêu đề thô trước (nhanh và tiết kiệm chi phí)
    try {
      const response = await axios.get(searchUrl, {
        params: {
          api_key: tmdbApiKey,
          query: title,
          year: year ? parseInt(year) : undefined,
          language: "vi-VN"
        }
      });
      searchResults = response.data.results || [];
    } catch (err) {
      console.warn("First search attempt failed, trying smart clean...");
    }

    // Fallback không cần year cho lượt tìm kiếm thô đầu tiên nếu nó trả về rỗng
    if (searchResults.length === 0 && year) {
      try {
        const response = await axios.get(searchUrl, {
          params: {
            api_key: tmdbApiKey,
            query: title,
            language: "vi-VN"
          }
        });
        searchResults = response.data.results || [];
      } catch (err) {
        console.warn("Fallback raw search failed.");
      }
    }

    // 2. Nếu tìm kiếm trực tiếp bằng tiêu đề thô thất bại -> Dùng Gemini AI làm sạch tiêu đề thông minh
    if (searchResults.length === 0 && geminiApiKey && geminiApiKey !== "mock") {
      console.log(`[Smart Search] TMDB found nothing for "${title}". Running Gemini smart cleaning...`);
      const cleanResult = await smartCleanTitle(title, geminiApiKey);
      
      if (cleanResult && cleanResult.title) {
        console.log(`[Smart Search] Gemini cleaned "${title}" -> "${cleanResult.title}" (Year: ${cleanResult.year})`);
        finalTitle = cleanResult.title;
        finalYear = cleanResult.year || year;

        // Thử tìm kiếm lại trên TMDB với tiêu đề sạch
        try {
          let response = await axios.get(searchUrl, {
            params: {
              api_key: tmdbApiKey,
              query: finalTitle,
              year: finalYear ? parseInt(finalYear) : undefined,
              language: "vi-VN"
            }
          });
          searchResults = response.data.results || [];

          // Tiếp tục thử lại không cần năm nếu vẫn không tìm thấy
          if (searchResults.length === 0 && finalYear) {
            response = await axios.get(searchUrl, {
              params: {
                api_key: tmdbApiKey,
                query: finalTitle,
                language: "vi-VN"
              }
            });
            searchResults = response.data.results || [];
          }
        } catch (retryErr) {
          console.error("[Smart Search] Retry search failed:", retryErr.message);
        }
      }
    }

    if (searchResults.length === 0) {
      return res.status(404).json({ error: "MOVIE_NOT_FOUND" });
    }

    const movie = searchResults[0];
    const tmdbId = movie.id;

    // 3. Tìm IMDB ID từ TMDB External IDs
    const externalIdsUrl = `https://api.themoviedb.org/3/movie/${tmdbId}/external_ids`;
    const extResponse = await axios.get(externalIdsUrl, {
      params: { api_key: tmdbApiKey }
    });

    const imdbId = extResponse.data.imdb_id || `tmdb_${tmdbId}`;

    return res.json({
      imdbId,
      title: movie.title || movie.original_title,
      year: movie.release_date ? parseInt(movie.release_date.split("-")[0]) : null,
      genres: movie.genre_ids || []
    });

  } catch (error) {
    console.error("Error in searchMovie:", error.message);
    return res.status(500).json({ error: "INTERNAL_SERVER_ERROR", message: error.message });
  }
});

/**
 * Function 2: analyzeMovie
 * Phân tích độ an toàn phim dựa trên IMDB ID. Tích hợp Cache, TMDB và Gemini.
 */
exports.analyzeMovie = onRequest({ cors: true }, async (req, res) => {
  try {
    const imdbId = req.query.imdbId || (req.body && req.body.imdbId);
    const title = req.query.title || (req.body && req.body.title);
    const year = req.query.year || (req.body && req.body.year);

    if (!imdbId) {
      return res.status(400).json({ error: "MISSING_IMDB_ID" });
    }

    // 1. Kiểm tra cache trong Realtime Database
    const db = admin.database();
    const movieRef = db.ref(`movies/${imdbId}`);
    const snapshot = await movieRef.once("value");

    if (snapshot.exists()) {
      const cachedMovie = snapshot.val();
      return res.json({
        ...cachedMovie,
        cached: true
      });
    }

    // 2. Cache Miss - Lấy API Keys
    const tmdbApiKey = getApiKey("TMDB_API_KEY");
    const geminiApiKey = getApiKey("GEMINI_API_KEY");

    // Chế độ Mock nếu thiếu API Keys
    if (!tmdbApiKey || tmdbApiKey === "mock" || !geminiApiKey || geminiApiKey === "mock") {
      console.log(`[Mock Mode] Generating analysis for ID: ${imdbId}, title: ${title}`);
      
      let mockData = {
        movieId: imdbId,
        title: title || "Movie Title",
        year: year ? parseInt(year) : 2024,
        score: 95,
        label: "SAFE",
        ageRating: "6+",
        confidence: 0.9,
        reasons: ["Nội dung nhẹ nhàng, an toàn cho trẻ em", "Tình thương gia đình"],
        breakdown: { sexual: 0, violence: 1, drugs: 0, language: 0, disturbing: 0 },
        cached: false,
        updatedAt: Date.now()
      };

      // Tùy biến dữ liệu mock theo tên phim kiểm thử
      const lowerTitle = (title || "").toLowerCase();
      if (lowerTitle.includes("avenger")) {
        mockData = {
          movieId: imdbId,
          title: "The Avengers",
          year: 2012,
          score: 72,
          label: "OK",
          ageRating: "12+",
          confidence: 0.85,
          reasons: ["Bạo lực giả tưởng mạnh", "Lòng dũng cảm", "Tinh thần đồng đội"],
          breakdown: { sexual: 0, violence: 3, drugs: 0, language: 1, disturbing: 1 },
          cached: false,
          updatedAt: Date.now()
        };
      } else if (lowerTitle.includes("joker")) {
        mockData = {
          movieId: imdbId,
          title: "Joker",
          year: 2019,
          score: 35,
          label: "NOT SAFE",
          ageRating: "18+",
          confidence: 0.95,
          reasons: ["Hành vi bạo lực tàn bạo", "Yếu tố tâm lý ám ảnh nặng", "Ngôn từ thô tục"],
          breakdown: { sexual: 1, violence: 4, drugs: 2, language: 4, disturbing: 5 },
          cached: false,
          updatedAt: Date.now()
        };
      } else if (lowerTitle.includes("deadpool")) {
        mockData = {
          movieId: imdbId,
          title: "Deadpool",
          year: 2016,
          score: 25,
          label: "NOT SAFE",
          ageRating: "18+",
          confidence: 0.95,
          reasons: ["Hành vi bạo lực máu me nặng", "Ngôn từ thô tục thường xuyên", "Cảnh nhạy cảm người lớn"],
          breakdown: { sexual: 4, violence: 5, drugs: 1, language: 5, disturbing: 3 },
          cached: false,
          updatedAt: Date.now()
        };
      }

      // Lưu vào Realtime Database
      await movieRef.set(mockData);
      return res.json(mockData);
    }

    // 3. Thực tế: Gọi TMDB để lấy metadata
    let tmdbMovie = null;
    let ageRating = "All";

    // Tìm kiếm thông qua IMDB ID sử dụng TMDB Find API
    const findUrl = `https://api.themoviedb.org/3/find/${imdbId}`;
    const findResponse = await axios.get(findUrl, {
      params: {
        api_key: tmdbApiKey,
        external_source: "imdb_id",
        language: "vi-VN"
      }
    });

    const results = findResponse.data.movie_results || [];
    if (results.length > 0) {
      const basicMovie = results[0];
      const tmdbId = basicMovie.id;

      // Lấy chi tiết phim để có đầy đủ thể loại
      const detailUrl = `https://api.themoviedb.org/3/movie/${tmdbId}`;
      const detailResponse = await axios.get(detailUrl, {
        params: {
          api_key: tmdbApiKey,
          language: "vi-VN"
        }
      });
      tmdbMovie = detailResponse.data;

      // Lấy chứng nhận độ tuổi (Release Dates) từ TMDB
      try {
        const releaseDatesUrl = `https://api.themoviedb.org/3/movie/${tmdbId}/release_dates`;
        const releasesResponse = await axios.get(releaseDatesUrl, {
          params: { api_key: tmdbApiKey }
        });
        
        const usRelease = (releasesResponse.data.results || []).find(r => r.iso_3166_1 === "US");
        if (usRelease && usRelease.release_dates && usRelease.release_dates.length > 0) {
          const certification = usRelease.release_dates[0].certification;
          if (certification) {
            ageRating = certification; // ví dụ: PG, PG-13, R
          }
        }
      } catch (e) {
        console.warn("Failed to fetch release rating:", e.message);
      }
    }

    const movieTitle = tmdbMovie ? tmdbMovie.title : (title || "Unknown Movie");
    const movieYear = tmdbMovie && tmdbMovie.release_date ? parseInt(tmdbMovie.release_date.split("-")[0]) : (year ? parseInt(year) : null);
    const overview = tmdbMovie ? tmdbMovie.overview : "";
    const genres = tmdbMovie && tmdbMovie.genres ? tmdbMovie.genres.map(g => g.name) : [];

    // 4. Gọi Gemini AI phân tích nội dung nhạy cảm
    const ai = new GoogleGenAI({ apiKey: geminiApiKey });
    const prompt = `Bạn là một hệ thống phân tích nội dung phim phục vụ cho các bậc phụ huynh để đánh giá mức độ phù hợp với trẻ em.
Hãy phân tích bộ phim sau:
- Tiêu đề: "${movieTitle}"
- Năm phát hành: ${movieYear || "Không rõ"}
- Tóm tắt phim: "${overview}"
- Thể loại: ${genres.join(", ")}

Yêu cầu đánh giá khách quan các yếu tố nội dung trên thang điểm từ 0 (không có) đến 5 (rất nặng).
Trả về kết quả dưới dạng JSON có cấu trúc chính xác theo schema đã định nghĩa.`;

    const aiResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            sexual_content: { type: "INTEGER", description: "Điểm từ 0 đến 5 về cảnh nóng, tình dục, khỏa thân" },
            violence: { type: "INTEGER", description: "Điểm từ 0 đến 5 về bạo lực, máu me, đánh nhau" },
            drugs: { type: "INTEGER", description: "Điểm từ 0 đến 5 về việc sử dụng chất kích thích, ma túy, rượu bia" },
            language: { type: "INTEGER", description: "Điểm từ 0 đến 5 về chửi thề, ngôn từ tục tĩu, nhạy cảm" },
            disturbing: { type: "INTEGER", description: "Điểm từ 0 đến 5 về yếu tố kinh dị, ám ảnh, giật gân" },
            positive_themes: {
              type: "ARRAY",
              items: { type: "STRING" },
              description: "Các chủ đề mang ý nghĩa giáo dục hoặc tích cực như: Tình cảm gia đình, Tình bạn, Lòng dũng cảm..."
            },
            confidence: { type: "NUMBER", description: "Độ tin cậy của mô hình về bộ phim này (0.0 đến 1.0)" }
          },
          required: ["sexual_content", "violence", "drugs", "language", "disturbing", "positive_themes", "confidence"]
        }
      }
    });

    const aiJson = JSON.parse(aiResponse.text);

    // Cập nhật cấu trúc breakdown
    const breakdown = {
      sexual: Math.max(0, Math.min(5, aiJson.sexual_content)),
      violence: Math.max(0, Math.min(5, aiJson.violence)),
      drugs: Math.max(0, Math.min(5, aiJson.drugs)),
      language: Math.max(0, Math.min(5, aiJson.language)),
      disturbing: Math.max(0, Math.min(5, aiJson.disturbing))
    };

    // 5. Chạy Rule Engine để chấm điểm (Scoring)
    // score = 100 - sexual * 10 - violence * 8 - drugs * 6 - language * 4 + positive * 5
    const positiveCount = aiJson.positive_themes ? aiJson.positive_themes.length : 0;
    let baseScore = 100 
      - (breakdown.sexual * 10)
      - (breakdown.violence * 8)
      - (breakdown.drugs * 6)
      - (breakdown.language * 4)
      + (positiveCount * 5);

    // Khóa điểm trong khoảng [0, 100]
    const finalScore = Math.max(0, Math.min(100, baseScore));
    const label = getLabelFromScore(finalScore);

    // Chuẩn hóa nhãn độ tuổi (ageRating) nếu chưa lấy được từ TMDB US certification
    if (ageRating === "All" || !ageRating) {
      if (finalScore >= 90) ageRating = "6+";
      else if (finalScore >= 70) ageRating = "12+";
      else if (finalScore >= 40) ageRating = "16+";
      else ageRating = "18+";
    } else {
      // Ánh xạ các nhãn US sang kiểu hiển thị Việt Nam dễ hiểu
      if (ageRating === "G") ageRating = "All";
      else if (ageRating === "PG") ageRating = "6+";
      else if (ageRating === "PG-13") ageRating = "13+";
      else if (ageRating === "R" || ageRating === "NC-17") ageRating = "18+";
    }

    const reasons = generateReasons(breakdown, aiJson.positive_themes);

    const movieAnalysisResult = {
      movieId: imdbId,
      title: movieTitle,
      year: movieYear,
      score: finalScore,
      label: label,
      ageRating: ageRating,
      confidence: aiJson.confidence || 0.8,
      reasons: reasons,
      breakdown: breakdown,
      updatedAt: Date.now()
    };

    // 6. Lưu kết quả vào Cache database
    await movieRef.set(movieAnalysisResult);

    return res.json({
      ...movieAnalysisResult,
      cached: false
    });

  } catch (error) {
    console.error("Error in analyzeMovie:", error.message);
    return res.status(500).json({ error: "INTERNAL_SERVER_ERROR", message: error.message });
  }
});

/**
 * Function 3: updateCommunityScore (Realtime DB Trigger)
 * Tự động tính toán lại Community Score khi có user đánh giá phim.
 */
exports.updateCommunityScore = onValueWritten("/ratings/{imdbId}/{userId}", async (event) => {
  const imdbId = event.params.imdbId;
  const db = admin.database();

  try {
    const ratingsRef = db.ref(`ratings/${imdbId}`);
    const snapshot = await ratingsRef.once("value");

    if (!snapshot.exists()) {
      // Nếu không còn đánh giá nào, xóa communityScore ở phim
      await db.ref(`movies/${imdbId}/communityScore`).remove();
      return;
    }

    let totalScore = 0;
    let count = 0;

    snapshot.forEach((childSnapshot) => {
      const userRating = childSnapshot.val();
      if (typeof userRating === "number") {
        totalScore += userRating;
        count++;
      } else if (userRating && typeof userRating.rating === "number") {
        totalScore += userRating.rating;
        count++;
      }
    });

    const averageScore = count > 0 ? Math.round(totalScore / count) : null;

    if (averageScore !== null) {
      await db.ref(`movies/${imdbId}/communityScore`).set(averageScore);
      console.log(`Updated communityScore for ${imdbId} to: ${averageScore} based on ${count} ratings.`);
    }
  } catch (error) {
    console.error(`Error updating community score for movie ${imdbId}:`, error.message);
  }
});
