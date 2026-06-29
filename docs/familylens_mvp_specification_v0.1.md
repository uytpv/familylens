Dưới đây là **MVP SPECIFICATION DOCUMENT (FULL – ZERO → PRODUCTION READY)** dưới dạng **Markdown chuẩn kỹ thuật**, đủ để đưa thẳng cho team Dev/Design/QA triển khai.

---

# 📘 FAMILYLENS — MVP SPECIFICATION (v0.1 FULL)

> From Zero → Production-ready MVP (2-week build scope)

---

# 0. DOCUMENT PURPOSE

Tài liệu này mô tả:

* Kiến trúc hệ thống MVP
* Logic business
* UI/UX spec
* Data model
* API contract
* Extension behavior
* Deployment plan
* Production considerations

Mục tiêu:

> Xây được bản chạy thật trên Netflix web trong 1–2 tuần, có thể deploy public.

---

# 1. PRODUCT DEFINITION

## 1.1 Core Problem

Phụ huynh không có cách nhanh để biết:

* phim có phù hợp với trẻ em không
* mức độ nội dung nhạy cảm ra sao
* quyết định xem chung gia đình trong vài giây

---

## 1.2 MVP Solution

Một Chrome Extension hiển thị:

> **Family Score + Explanation overlay ngay trên Netflix**

---

## 1.3 MVP Value Proposition

* Decision in < 3 seconds
* No login required (optional later)
* Explainable score
* Family-friendly classification

---

# 2. SYSTEM OVERVIEW

## 2.1 High-level architecture

```text
[ Chrome Extension ]
        ↓
[ Firebase Function API ]
        ↓
 ┌───────────────┐
 │   Cache DB    │
 └───────────────┘
        ↓ miss
 ┌─────────────────────────────┐
 │ TMDB API (metadata only)    │
 │ Rule Engine                 │
 │ Gemini AI (fallback only)   │
 └─────────────────────────────┘
        ↓
[ Scoring Engine ]
        ↓
[ Response JSON ]
        ↓
[ Cache + Return UI ]
```

---

# 3. TECHNOLOGY STACK

## 3.1 Frontend (Extension)

* Manifest V3
* Vanilla JS (MVP speed > framework)
* HTML/CSS overlay
* Chrome APIs (tabs, content scripts)

---

## 3.2 Backend

* Firebase Cloud Functions (Gen2)
* Node.js 20+
* Express-like handler

---

## 3.3 Database

* Firebase Realtime Database (primary cache)
* Firestore (optional analytics later)

---

## 3.4 External APIs

* TMDB API (metadata)
* Gemini API (content analysis fallback)

---

# 4. CORE USER FLOW (DETAILED)

## 4.1 Normal flow

```text
User opens Netflix
→ Browse movie list
→ Hover/select movie
→ Extension detects title
→ Sends API request
→ Backend returns score
→ Overlay appears instantly
```

---

## 4.2 First-time movie flow (cold start)

```text
Extension → API

Backend:
  1. Check cache
  2. If not exists:
       → Fetch TMDB
       → Run Rule Engine
       → Call Gemini (if needed)
       → Compute score
       → Save cache

Return response
```

---

## 4.3 Cached flow

```text
Extension → API → Cache hit → return <200ms
```

---

# 5. EXTENSION SPECIFICATION

## 5.1 File structure

```text
extension/
 ├── manifest.json
 ├── contentScript.js
 ├── background.js
 ├── overlay.js
 ├── api.js
 ├── utils.js
 └── styles.css
```

---

## 5.2 Responsibilities

### contentScript.js

* Detect Netflix DOM changes
* Extract movie title + year
* Trigger API call

---

### background.js

* Handle API requests
* Manage caching in local storage
* Retry logic

---

### overlay.js

* Render UI
* Inject DOM component into Netflix page

---

### api.js

* Call Firebase endpoint
* Normalize response

---

## 5.3 Movie detection logic

```js
- observe DOM changes (MutationObserver)
- detect:
  .title-text
  .previewModal
  .video-title
```

Fallback:

* use page URL metadata if available

---

## 5.4 Overlay injection point

Netflix UI:

* top-right corner of movie modal
* or below title section

---

## 5.5 Overlay UI spec

```text
┌──────────────────────────────┐
│ FamilyLens                    │
│                              │
│ Score: 92 🟢 SAFE            │
│ Age: 6+                      │
│                              │
│ Reasons:                     │
│ • Mild fantasy violence      │
│ • Strong family themes       │
│                              │
│ Confidence: 0.87            │
└──────────────────────────────┘
```

---

# 6. BACKEND API SPEC

## 6.1 Endpoint

```http
POST /api/v1/analyzeMovie
```

---

## 6.2 Request

```json
{
  "title": "Frozen",
  "year": 2013,
  "source": "netflix"
}
```

---

## 6.3 Response

```json
{
  "movieId": "tmdb_109445",
  "score": 92,
  "label": "SAFE",
  "ageRating": "6+",
  "confidence": 0.85,
  "reasons": [
    "Mild fantasy danger",
    "Positive family themes"
  ],
  "breakdown": {
    "sexual": 0,
    "violence": 2,
    "drugs": 0,
    "language": 1
  },
  "cached": true
}
```

---

## 6.4 Error response

```json
{
  "error": "MOVIE_NOT_FOUND",
  "fallback": "NETFLIX_RATING_ONLY"
}
```

---

# 7. BACKEND LOGIC PIPELINE

## Step 1 — Normalize input

* Clean title
* Normalize year
* Resolve TMDB ID

---

## Step 2 — Cache check

```ts
if (db.movies[id]) return cached
```

---

## Step 3 — Fetch metadata

TMDB:

* genres
* overview
* runtime
* rating

---

## Step 4 — Rule Engine (primary scoring)

### Rule categories:

| Genre     | Impact               |
| --------- | -------------------- |
| Animation | +safe baseline       |
| Family    | +safe                |
| Horror    | +violence            |
| Crime     | +violence + language |
| Romance   | +soft sexual risk    |
| Thriller  | +moderate risk       |

---

## Step 5 — AI fallback (ONLY if needed)

Trigger conditions:

* ambiguous genre
* missing metadata
* unclear classification

---

## Step 6 — Scoring engine

```text
score = 100
- sexual * 10
- violence * 8
- drugs * 6
- language * 4
+ positive * 5
```

---

## Step 7 — Label mapping

| Score  | Label       |
| ------ | ----------- |
| 90–100 | SAFE 🟢     |
| 70–89  | OK 🟡       |
| 40–69  | CAUTION 🟠  |
| 0–39   | NOT SAFE 🔴 |

---

## Step 8 — Cache result

Store:

* full response
* timestamp
* version

---

# 8. AI SPECIFICATION

## 8.1 Prompt (strict)

```text
You are a content analysis system for parents.

Return ONLY JSON.

Identify observable content only:

- sexual_content (0–5)
- violence (0–5)
- drugs (0–5)
- language (0–5)
- disturbing (0–5)
- positive_themes (array)
- confidence (0–1)

Do NOT give opinions.
Do NOT include explanations.
```

---

## 8.2 AI output validation

* must be JSON parseable
* must contain all keys
* clamp values 0–5

---

# 9. DATABASE DESIGN

## 9.1 Realtime DB structure

```json
movies: {
  tmdb_12345: {
    title: "",
    year: 2013,
    genres: [],
    score: 92,
    label: "SAFE",
    confidence: 0.85,
    breakdown: {},
    reasons: [],
    updatedAt: 123456
  }
}
```

---

## 9.2 Versioning

```text
scoreVersion: 1
ruleEngineVersion: 1
aiModelVersion: gemini-1.5
```

---

# 10. PERFORMANCE REQUIREMENTS

## 10.1 Response time targets

| Scenario    | Target |
| ----------- | ------ |
| Cached      | <200ms |
| Cold start  | <2s    |
| AI fallback | <4s    |

---

## 10.2 Extension performance

* DOM detection: <50ms
* overlay render: <100ms

---

# 11. FAILURE HANDLING

| Case          | Behavior                |
| ------------- | ----------------------- |
| API down      | fallback Netflix rating |
| TMDB fail     | AI only                 |
| AI fail       | rule engine only        |
| unknown movie | show “unknown risk”     |

---

# 12. SECURITY CONSIDERATIONS

* API key hidden in Firebase
* No direct TMDB access from extension
* Rate limiting per IP
* Basic abuse protection

---

# 13. DEPLOYMENT PLAN

## 13.1 Backend

```bash
firebase deploy --only functions
```

---

## 13.2 Database

* Enable Realtime DB
* Set public read disabled
* Allow write via functions only

---

## 13.3 Extension

* load unpacked (dev)
* publish to Chrome Web Store later

---

# 14. QA TEST CASES

## Functional

* detect movie title correctly
* return correct score
* cache works

---

## Edge cases

* same movie different region
* missing year
* duplicate titles

---

## Performance

* cold start latency
* overlay render speed

---

# 15. MVP SUCCESS CRITERIA

## Must achieve:

* working on Netflix web
* correct score display
* <3s decision time
* stable cache system

---

# 16. NON-GOALS (CRITICAL)

❌ No mobile app
❌ No TV support
❌ No community system
❌ No personalization
❌ No advanced AI reasoning
❌ No monetization logic complexity

---

# 17. MVP CORE PRINCIPLE

> “A parent should understand in 3 seconds whether a movie is appropriate for their family.”

---

# 18. POST-MVP EVOLUTION PATH

After MVP success:

### Phase 2

* Community voting
* Family profiles

### Phase 3

* Mobile companion app

### Phase 4

* TV ecosystem

### Phase 5

* full content decision platform

---
