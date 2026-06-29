Dưới đây là **“Hiến pháp Kỹ thuật (Engineering Constitution)”** cho FamilyLens — viết theo format Markdown chuẩn để đưa thẳng vào repo (`/docs/constitution.md`) và bắt buộc toàn bộ team tuân theo.

---

# 📜 FAMILYLENS ENGINEERING CONSTITUTION

## Version 1.0 — MVP → Scale Foundation

---

# 0. MỤC ĐÍCH

Tài liệu này định nghĩa:

> Các nguyên tắc kỹ thuật và sản phẩm bắt buộc phải tuân thủ trong toàn bộ vòng đời hệ thống FamilyLens.

Mọi:

* Code
* AI prompt
* UI/UX
* API
* Data model

👉 đều phải tuân theo hiến pháp này.

---

# 1. TRIẾT LÝ CỐT LÕI (CORE PHILOSOPHY)

## 1.1 Decision Support, not Judgment

System **KHÔNG đánh giá phim tốt hay xấu**

Chỉ trả lời:

> “Phim này phù hợp với gia đình bạn ở mức độ nào?”

---

## 1.2 Transparency over Intelligence

Ưu tiên:

* giải thích được
* dễ hiểu
* nhất quán

Hơn:

* AI thông minh nhưng không rõ lý do

---

## 1.3 Family-centric Truth

Không có “đúng tuyệt đối”

Chỉ có:

> “đúng với từng gia đình”

---

## 1.4 No Black Box Scoring

Tất cả điểm số phải:

* có breakdown
* có lý do
* có nguồn logic

---

# 2. NGUYÊN TẮC DỮ LIỆU (DATA PRINCIPLES)

## 2.1 Multi-source truth model

Mỗi phim có 3 lớp dữ liệu:

1. TMDB (metadata)
2. AI analysis (structured extraction)
3. Community signals

👉 Không lớp nào được coi là “absolute truth”

---

## 2.2 AI is NOT authority

AI chỉ được phép:

* trích xuất nội dung
* phân loại yếu tố

AI KHÔNG được:

* chấm điểm cuối cùng
* đưa ra lời khuyên đạo đức

---

## 2.3 Community is weighted, not democratic

* Không phải vote đa số là đúng
* Có trọng số theo độ tin cậy

---

## 2.4 Data versioning is mandatory

Mọi score phải có:

* `ruleEngineVersion`
* `aiModelVersion`
* `schemaVersion`

---

# 3. NGUYÊN TẮC SCORING (SCORING SYSTEM)

## 3.1 Explainable scoring required

Mọi score phải có breakdown:

```json
{
  "score": 82,
  "breakdown": {
    "violence": -10,
    "sexual": -20,
    "positive": +15
  }
}
```

---

## 3.2 Deterministic rule engine first

Thứ tự xử lý:

1. Rule Engine (primary)
2. AI fallback
3. Community adjustment

---

## 3.3 No hidden weighting

Không được:

* hardcode logic không giải thích
* hidden coefficients

---

## 3.4 Score must be reproducible

Cùng input → cùng output (trong cùng version)

---

# 4. NGUYÊN TẮC AI (AI PRINCIPLES)

## 4.1 AI is extractor only

AI chỉ trả:

* structured JSON
* factual content signals

---

## 4.2 No opinion generation

Cấm hoàn toàn:

* “This movie is good”
* “Parents should avoid this”

---

## 4.3 Strict schema enforcement

AI output phải:

* validate schema
* reject nếu thiếu field

---

## 4.4 Confidence is mandatory

Mọi AI output phải có:

```json
"confidence": 0.0 - 1.0
```

---

# 5. NGUYÊN TẮC UX/UI

## 5.1 3-second rule

Người dùng phải hiểu:

> “Có nên xem hay không”

trong **< 3 giây**

---

## 5.2 Minimal cognitive load

UI chỉ hiển thị:

* Score
* Age suggestion
* 3 lý do chính

Không hiển thị raw data.

---

## 5.3 Progressive disclosure

Chi tiết chỉ hiện khi user click:

* breakdown
* AI analysis
* community data

---

## 5.4 No disruption principle

Extension:

* không che nội dung Netflix
* không làm gián đoạn playback

---

# 6. NGUYÊN TẮC HỆ THỐNG (SYSTEM DESIGN)

## 6.1 Cache-first architecture

Mọi request:

```text
Cache → Return
Miss → Compute → Cache → Return
```

---

## 6.2 Backend is source of truth

Extension:

* không xử lý logic
* không chứa secrets
* chỉ render UI

---

## 6.3 Stateless backend

Cloud Functions:

* không giữ state runtime
* mọi state nằm ở DB

---

## 6.4 Idempotent API

Calling API nhiều lần:

→ kết quả không đổi

---

# 7. NGUYÊN TẮC PERFORMANCE

## 7.1 Response time budget

| Layer        | Max latency |
| ------------ | ----------- |
| Cache hit    | <200ms      |
| Cold compute | <2s         |
| AI fallback  | <4s         |

---

## 7.2 Lazy computation only

Không precompute toàn bộ database

---

## 7.3 Compute on demand

Chỉ xử lý khi user mở phim

---

# 8. NGUYÊN TẮC BẢO MẬT (SECURITY)

## 8.1 No client-side secrets

* TMDB key ❌
* AI key ❌

→ tất cả nằm backend

---

## 8.2 Rate limiting required

* per IP
* per user (future)

---

## 8.3 API abuse protection

* basic throttling
* request validation

---

# 9. NGUYÊN TẮC MỞ RỘNG (SCALABILITY)

## 9.1 Modular architecture

Tách 3 module:

* Rule Engine
* AI Engine
* Community Engine

---

## 9.2 Replaceable AI layer

AI provider có thể thay:

* Gemini
* OpenAI
* local model

Không ảnh hưởng hệ thống

---

## 9.3 Platform agnostic core

Core logic không phụ thuộc:

* Chrome
* Mobile
* TV

---

# 10. NGUYÊN TẮC CỘNG ĐỒNG (COMMUNITY)

## 10.1 Trust-weighted voting

User không có trọng số bằng nhau

---

## 10.2 Anti-spam required

* detect spam voting
* rate limiting
* anomaly detection (future)

---

## 10.3 Community ≠ authority

Community chỉ:

* refine
* adjust
* improve confidence

Không quyết định tuyệt đối

---

# 11. NGUYÊN TẮC PHI THƯƠNG MẠI (NON-PROFIT ETHICS)

## 11.1 No ads

Không quảng cáo trong UI

---

## 11.2 No data selling

Không bán:

* user behavior
* viewing habits
* family profiles

---

## 11.3 Donation transparency

* hiển thị chi phí hệ thống
* minh bạch usage

---

# 12. NGUYÊN TẮC SAI SÓT (FAILURE HANDLING)

## 12.1 Fail safe default

Nếu lỗi:

→ fallback Netflix rating (nếu có)

---

## 12.2 Degraded mode allowed

Nếu AI fail:

→ Rule Engine only

---

## 12.3 Never block user

System failure:

→ vẫn cho user xem phim bình thường

---

# 13. NGUYÊN TẮC VERSIONING

## 13.1 Everything is versioned

* score engine
* AI prompt
* schema
* rule engine

---

## 13.2 Backward compatibility required

Không phá dữ liệu cũ

---

# 14. NGUYÊN TẮC TESTING

## 14.1 Deterministic tests

* same input → same output

---

## 14.2 Golden dataset

Tập phim chuẩn để test:

* Frozen
* Avengers
* Joker
* Deadpool
* Harry Potter

---

## 14.3 UI regression test

* overlay rendering
* Netflix compatibility

---

# 15. FINAL RULE (MOST IMPORTANT)

> Nếu một feature không giúp phụ huynh ra quyết định nhanh hơn hoặc rõ ràng hơn → không được build.

---

# 🚀 CLOSING STATEMENT

Hiến pháp này đảm bảo:

* hệ thống không biến thành “AI review tool vô nghĩa”
* không bị lệch sang entertainment rating site
* giữ đúng core mission: **decision support for families**

---

