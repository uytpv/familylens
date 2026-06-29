// tests/test_scoring.js - Bộ kiểm thử tự động thuật toán chấm điểm của FamilyLens

const assert = require("assert");

/**
 * Thuật toán tính điểm được sao chép trực tiếp từ Cloud Function
 */
function calculateScore(breakdown, positiveThemes) {
  const positiveCount = positiveThemes ? positiveThemes.length : 0;
  
  let baseScore = 100 
    - (breakdown.sexual * 10)
    - (breakdown.violence * 8)
    - (breakdown.drugs * 6)
    - (breakdown.language * 4)
    + (positiveCount * 5);

  // Khóa điểm trong khoảng [0, 100]
  return Math.max(0, Math.min(100, baseScore));
}

function getLabelFromScore(score) {
  if (score >= 90) return "SAFE";
  if (score >= 70) return "OK";
  if (score >= 40) return "CAUTION";
  return "NOT SAFE";
}

// BỘ DỮ LIỆU THỬ NGHIỆM CHUẨN (GOLDEN DATASET)
const goldenDataset = [
  {
    name: "Frozen (2013)",
    breakdown: { sexual: 0, violence: 1, drugs: 0, language: 0, disturbing: 0 },
    positiveThemes: ["Tình cảm gia đình", "Lòng dũng cảm", "Chấp nhận bản thân"],
    expectedLabel: "SAFE",
    minExpectedScore: 90
  },
  {
    name: "The Avengers (2012)",
    breakdown: { sexual: 0, violence: 3, drugs: 0, language: 1, disturbing: 1 },
    positiveThemes: ["Lòng dũng cảm", "Tinh thần đồng đội", "Bảo vệ thế giới"],
    expectedLabel: "OK",
    minExpectedScore: 70
  },
  {
    name: "Joker (2019)",
    breakdown: { sexual: 1, violence: 4, drugs: 2, language: 4, disturbing: 5 },
    positiveThemes: [],
    expectedLabel: "NOT SAFE",
    maxExpectedScore: 39
  },
  {
    name: "Deadpool (2016)",
    breakdown: { sexual: 4, violence: 5, drugs: 1, language: 5, disturbing: 3 },
    positiveThemes: ["Tình yêu đôi lứa"],
    expectedLabel: "NOT SAFE",
    maxExpectedScore: 39
  },
  {
    name: "Harry Potter and the Sorcerer's Stone (2001)",
    breakdown: { sexual: 0, violence: 1, drugs: 0, language: 0, disturbing: 2 },
    positiveThemes: ["Tình bạn chân thành", "Lòng trung thành", "Khám phá bản thân"],
    expectedLabel: "SAFE",
    minExpectedScore: 90
  }
];

function runTests() {
  console.log("=== BẮT ĐẦU CHẠY KIỂM THỬ SCORING ENGINE ===");
  let passed = 0;

  goldenDataset.forEach((testCase) => {
    const score = calculateScore(testCase.breakdown, testCase.positiveThemes);
    const label = getLabelFromScore(score);

    console.log(`\nPhim: ${testCase.name}`);
    console.log(`- Điểm tính toán: ${score}`);
    console.log(`- Nhãn nhận diện: ${label} (Mong muốn: ${testCase.expectedLabel})`);

    try {
      // 1. Kiểm tra khớp nhãn
      assert.strictEqual(label, testCase.expectedLabel, `Nhãn không khớp! Nhận được: ${label}`);
      
      // 2. Kiểm tra biên độ điểm số mong muốn
      if (testCase.minExpectedScore !== undefined) {
        assert.ok(score >= testCase.minExpectedScore, `Điểm số thấp hơn mong muốn! Điểm: ${score} (Yêu cầu >= ${testCase.minExpectedScore})`);
      }
      if (testCase.maxExpectedScore !== undefined) {
        assert.ok(score <= testCase.maxExpectedScore, `Điểm số cao hơn mong muốn! Điểm: ${score} (Yêu cầu <= ${testCase.maxExpectedScore})`);
      }

      console.log("=> ✅ ĐẠT (PASSED)");
      passed++;
    } catch (error) {
      console.error(`=> ❌ THẤT BẠI (FAILED): ${error.message}`);
    }
  });

  console.log(`\n=== KẾT QUẢ KIỂM THỬ: ĐẠT ${passed}/${goldenDataset.length} TÁC VỤ ===`);
  if (passed === goldenDataset.length) {
    console.log("🎉 TẤT CẢ KIỂM THỬ ĐÃ THÀNH CÔNG RỰC RỠ!");
    process.exit(0);
  } else {
    process.exit(1);
  }
}

// Chạy test
runTests();
