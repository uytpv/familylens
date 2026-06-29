// tests/test_cleaning.js - Bộ kiểm thử thuật toán làm sạch tiêu đề phim và trích xuất năm
const assert = require("assert");

function cleanMovieTitle(title) {
  if (!title) return "";
  
  // 1. Loại bỏ cụm ngoặc tròn hoặc vuông chứa thông tin phụ (như năm, chất lượng phim)
  // Ví dụ: (2021), [HD Vietsub]
  let clean = title.replace(/\[.*?\]|\(.*?\)/g, "");

  // 2. Loại bỏ các từ khóa phim phổ biến của các website Việt Nam
  const keywordsToRemove = [
    /xem phim/gi,
    /phim bộ/gi,
    /phim lẻ/gi,
    /phim chiếu rạp/gi,
    /vietsub/gi,
    /thuyết minh/gi,
    /lồng tiếng/gi,
    /full\s*hd/gi,
    /full/gi,
    /hd/gi,
    /bluray/gi,
    /cam/gi,
    /mới nhất/gi,
    /trọn bộ/gi,
    /tập\s+\d+/gi,
    /tập\s+cuối/gi,
    /season\s+\d+/gi,
    /ss\d+/gi,
    /viet sub/gi,
    /thuyet minh/gi,
    /long tieng/gi,
    /online/gi,
    /nhanh/gi,
    /phim/gi
  ];

  for (const regex of keywordsToRemove) {
    clean = clean.replace(regex, "");
  }

  // 3. Loại bỏ năm phát hành nếu nó nằm trần trụi trong tiêu đề (ví dụ "Lật Mặt 7 2024")
  clean = clean.replace(/\b(19\d\d|20\d\d)\b/g, "");

  // 4. Tách theo các dấu phân cách phổ biến để loại bỏ tên trang web ở cuối (nếu có)
  const separators = [" - ", " | ", " / "];
  for (const sep of separators) {
    if (clean.includes(sep)) {
      const parts = clean.split(sep);
      const lastPart = parts[parts.length - 1].trim().toLowerCase();
      // Nhận diện website chính xác bằng danh sách cụ thể và hậu tố tên miền để tránh trùng tên phim (như "Despicable Me")
      const isWebsite = /\b(phimmoi|bilutv|motphim|phimmoichill|tvhay|ssphim|phimplus|hdonline|dongphym|phimnhanh|phimbathu|banhmitv|netflix|phim14|vkool|phimgi|fullphim|vtv)\b/i.test(lastPart) ||
                        lastPart.endsWith(".com") || 
                        lastPart.endsWith(".net") || 
                        lastPart.endsWith(".org") || 
                        lastPart.endsWith(".co") || 
                        lastPart.endsWith(".me") || 
                        lastPart.endsWith(".tv") ||
                        lastPart.length <= 3;
      if (isWebsite) {
        clean = parts.slice(0, -1).join(sep);
      }
    }
  }

  // 5. Loại bỏ khoảng trắng thừa (nhiều space liên tiếp thành 1)
  clean = clean.replace(/\s+/g, " ");

  // 6. Dọn dẹp ký tự đặc biệt ở đầu/cuối còn sót lại
  clean = clean.trim()
    .replace(/^[^a-zA-Z0-9À-ỹ\s]+|[^a-zA-Z0-9À-ỹ\s]+$/g, "")
    .trim();

  return clean;
}

function extractYear(title) {
  if (!title) return null;
  // Tìm năm có 4 chữ số trong khoảng từ 1900 đến 2030
  const match = title.match(/\b(19\d\d|20\d\d)\b/);
  return match ? parseInt(match[1]) : null;
}

// BỘ DỮ LIỆU KIỂM THỬ THỰC TẾ
const testCases = [
  {
    input: "Xem phim Harry Potter và Hòn Đá Phù Thủy HD Vietsub Thuyết Minh - PhimMoi",
    expectedTitle: "Harry Potter và Hòn Đá Phù Thủy",
    expectedYear: null
  },
  {
    input: "Spider-Man: No Way Home (2021) [HD Vietsub] - BiluTV",
    expectedTitle: "Spider-Man: No Way Home",
    expectedYear: 2021
  },
  {
    input: "Xem Phim Đấu Phá Thương Khung Tập 23 Vietsub",
    expectedTitle: "Đấu Phá Thương Khung",
    expectedYear: null
  },
  {
    input: "Lật Mặt 7: Một Điều Ước FULL HD Thuyết Minh Mới Nhất 2024",
    expectedTitle: "Lật Mặt 7: Một Điều Ước",
    expectedYear: 2024
  },
  {
    input: "Nhà Bà Nữ (2023) - Phim Chiếu Rạp Mới Nhất",
    expectedTitle: "Nhà Bà Nữ",
    expectedYear: 2023
  },
  {
    input: "Kẻ Trộm Mặt Trăng 4 | Despicable Me 4 (2024) Vietsub",
    expectedTitle: "Kẻ Trộm Mặt Trăng 4 | Despicable Me 4",
    expectedYear: 2024
  }
];

function runTests() {
  console.log("=== BẮT ĐẦU CHẠY KIỂM THỬ TITLE CLEANER & YEAR EXTRACTION ===");
  let passed = 0;

  testCases.forEach((tc, idx) => {
    const cleanedTitle = cleanMovieTitle(tc.input);
    const extractedYear = extractYear(tc.input);

    console.log(`\nCase #${idx + 1}: "${tc.input}"`);
    console.log(`- Tiêu đề sạch: "${cleanedTitle}" (Kỳ vọng: "${tc.expectedTitle}")`);
    console.log(`- Năm: ${extractedYear} (Kỳ vọng: ${tc.expectedYear})`);

    try {
      assert.strictEqual(cleanedTitle, tc.expectedTitle, "Tiêu đề sạch không đúng!");
      assert.strictEqual(extractedYear, tc.expectedYear, "Năm trích xuất không đúng!");
      console.log("=> ✅ ĐẠT (PASSED)");
      passed++;
    } catch (err) {
      console.error(`=> ❌ THẤT BẠI (FAILED): ${err.message}`);
    }
  });

  console.log(`\n=== KẾT QUẢ KIỂM THỬ: ĐẠT ${passed}/${testCases.length} TÁC VỤ ===`);
  if (passed === testCases.length) {
    console.log("🎉 TẤT CẢ KIỂM THỬ ĐÃ THÀNH CÔNG RỰC RỠ!");
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runTests();
