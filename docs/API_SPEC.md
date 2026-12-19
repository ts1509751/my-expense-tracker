# 我的記帳本 REST API 規格與部署指南

本 API 部署於 **Vercel Serverless Functions**，直接連線既有的 Firebase Firestore（專案 `my-expense-tracker-90de8`），寫入資料與網頁版（`https://ts1509751.github.io/my-expense-tracker/`）共用同一份資料表與欄位格式，新增後網頁會即時同步顯示。

---

## 一、API 基礎網址與驗證規則

- **API 基礎網址（部署到 Vercel 後取得）**：
  ```
  https://<你的-vercel-專案名稱>.vercel.app/api/v1
  ```
- **驗證方式**：所有資料端點均需於 HTTP Header 帶入個人 Token：
  ```http
  Authorization: Bearer exp_live_<你的個人Token>
  ```
- **安全規範**：
  - 未帶 Token、Token 錯誤或已撤銷 → 回傳 **`401 Unauthorized`**。
  - **禁止**把 Token 放在網址查詢參數（例如 `?token=...`），伺服器會直接拒絕並回傳 **`400 Bad Request`**。
  - 資料庫僅儲存 Token 的 **SHA-256 雜湊值**（`api_tokens/{tokenHash}`），不存明文；明文只在「設定 → API 存取」產生當下顯示一次。
- **時區**：預設日期與月份一律以 **`Asia/Taipei`（UTC+8）** 計算。

---

## 二、端點規格（可直接交給 AI 助理建連接器）

### 1. 取得可用分類（含子分類）與帳戶清單

```http
GET /api/v1/meta
Authorization: Bearer <TOKEN>
```

**回應範例（`200 OK`）**：
```json
{
  "ok": true,
  "timezone": "Asia/Taipei",
  "today": "2026-12-19",
  "categories": [
    {
      "name": "生活",
      "type": "expense",
      "icon": "🏠",
      "subCategories": [
        { "name": "生活用品", "fullName": "生活 > 生活用品" },
        { "name": "電信費", "fullName": "生活 > 電信費" }
      ]
    },
    {
      "name": "餐飲",
      "type": "expense",
      "icon": "🍜",
      "subCategories": []
    },
    {
      "name": "薪水",
      "type": "income",
      "icon": "💰",
      "subCategories": []
    }
  ],
  "flatCategories": ["生活", "生活 > 生活用品", "生活 > 電信費", "餐飲", "薪水"],
  "accounts": {
    "cash": { "id": "cash", "name": "現金", "type": "cash" },
    "bank": [
      { "id": "acc_123", "name": "玉山銀行", "type": "bank", "institution": "玉山" }
    ],
    "ewallet": [
      { "id": "acc_456", "name": "LINE Pay", "type": "ewallet", "institution": "" }
    ],
    "credit": [
      { "id": "card_789", "name": "聯邦賴點卡", "type": "credit", "bank": "聯邦", "limit": 100000 }
    ]
  },
  "investmentAccounts": [
    { "id": "default", "name": "預設主帳戶", "broker": "證券戶", "isDefault": true }
  ]
}
```

---

### 2. 查詢某月明細與收入／支出／結餘總額

```http
GET /api/v1/transactions?month=2026-12
Authorization: Bearer <TOKEN>
```

- `month` 選填，格式 `YYYY-MM`；未填時預設為 `Asia/Taipei` 當月。
- `summary.income`、`summary.expense`、`summary.balance` 均**排除轉帳**，與網頁首頁／分析頁數字完全一致。

**回應範例（`200 OK`）**：
```json
{
  "ok": true,
  "month": "2026-12",
  "timezone": "Asia/Taipei",
  "summary": {
    "income": 65000,
    "expense": 12450.5,
    "balance": 52549.5,
    "transferTotal": 10000,
    "count": 24
  },
  "transactions": [
    {
      "id": "abc123xyz",
      "date": "2026-12-19",
      "type": "expense",
      "amount": 587,
      "category": "生活 > 生活用品",
      "parentCategory": "生活",
      "subCategory": "生活用品",
      "description": "全聯買生活用品",
      "paymentMethod": "credit",
      "account": "聯邦賴點卡",
      "createdAt": 1797685200000
    }
  ]
}
```

---

### 3. 新增一筆收支／轉帳

```http
POST /api/v1/transactions
Authorization: Bearer <TOKEN>
Content-Type: application/json
Idempotency-Key: req-20261219-001
```

#### (A) 支出／收入請求範例
```json
{
  "date": "2026-12-19",
  "type": "expense",
  "amount": 587,
  "category": "生活 > 生活用品",
  "account": "聯邦賴點卡",
  "description": "全聯買生活用品"
}
```
> 欄位說明：
> - `date`：選填，格式 `YYYY-MM-DD`，未填預設為 `Asia/Taipei` 今日。
> - `type`：必填，`expense`（支出）、`income`（收入）或 `transfer`（轉帳）。
> - `amount`：必填，大於 0 的數字（保留至小數點後兩位）。
> - `category`：支出／收入必填，可直接填主分類（`"餐飲"`）或子分類（`"生活 > 生活用品"`），也可分開傳 `"category": "生活", "subCategory": "生活用品"`。
> - `account`：選填（未填預設 `"現金"`），填入 `GET /api/v1/meta` 回傳的帳戶或信用卡名稱（如 `"現金"`、`"玉山銀行"`、`"LINE Pay"`、`"聯邦賴點卡"`）。
> - `description`（或別名 `note`）：選填備註。
> - `Idempotency-Key` Header（或 body 的 `client_request_id`）：強烈建議每筆交易帶唯一值，重試時不會重複建帳。
> - `force`：選填布林（預設 `false`），僅在確認要略過疑似重複警告強制寫入時傳 `true`。

#### (B) 轉帳／繳卡費請求範例
```json
{
  "date": "2026-12-19",
  "type": "transfer",
  "amount": 10000,
  "fromAccount": "玉山銀行",
  "toAccount": "聯邦賴點卡",
  "description": "繳 12 月卡費"
}
```

#### 成功回應（首次建立 `201 Created`）
```json
{
  "ok": true,
  "created": true,
  "idempotentReplay": false,
  "transaction": {
    "id": "tx_doc_id_001",
    "type": "expense",
    "amount": 587,
    "category": "生活 > 生活用品",
    "parentCategory": "生活",
    "subCategory": "生活用品",
    "description": "全聯買生活用品",
    "date": "2026-12-19",
    "paymentMethod": "credit",
    "cardId": "card_789",
    "cardName": "聯邦賴點卡",
    "accountId": null,
    "accountName": null,
    "account": "聯邦賴點卡",
    "createdAt": 1797685200000
  }
}
```

#### 相同 `Idempotency-Key` 重送回應（`200 OK`，不會多出一筆）
```json
{
  "ok": true,
  "created": false,
  "idempotentReplay": true,
  "transaction": { "id": "tx_doc_id_001", "..." : "..." }
}
```

#### 疑似重複警告回應（`409 Conflict`，不會默默寫入第二筆）
```json
{
  "ok": false,
  "created": false,
  "idempotentReplay": false,
  "duplicateWarning": {
    "reason": "同日期、同金額、同帳戶且備註相似",
    "message": "偵測到同日疑似重複紀錄",
    "existing": {
      "id": "tx_doc_id_001",
      "date": "2026-12-19",
      "type": "expense",
      "amount": 587,
      "category": "生活 > 生活用品",
      "account": "聯邦賴點卡",
      "description": "全聯買生活用品"
    }
  },
  "hint": "未寫入重複紀錄。如確認要強制建立，請帶入 \"force\": true 並使用新的 Idempotency-Key 重送。"
}
```

---

### 4. 新增一筆投資紀錄（記到投資分頁）

```http
POST /api/v1/investments
Authorization: Bearer <TOKEN>
Content-Type: application/json
Idempotency-Key: inv-20261219-001
```

#### (A) 金額模式範例（美股 VOO，直接填投入金額、幣別與匯率）
```json
{
  "date": "2026-12-19",
  "action": "buy",
  "assetType": "etf",
  "inputMode": "amount",
  "symbol": "VOO",
  "currency": "USD",
  "investedAmount": 4951,
  "fee": 3,
  "exchangeRate": 32.5,
  "account": "預設主帳戶",
  "isDCA": false,
  "notes": "美股定期買進"
}
```

#### (B) 股數模式範例（台股 0050，填單價、股數、手續費）
```json
{
  "date": "2026-12-19",
  "action": "buy",
  "assetType": "etf",
  "inputMode": "shares",
  "symbol": "0050 元大台灣50",
  "currency": "TWD",
  "price": 92.67,
  "shares": 53,
  "fee": 1,
  "account": "預設主帳戶",
  "notes": "零股加碼"
}
```

#### 成功回應（`201 Created`）
```json
{
  "ok": true,
  "created": true,
  "idempotentReplay": false,
  "investment": {
    "id": "inv_doc_id_001",
    "action": "buy",
    "assetType": "etf",
    "symbol": "0050 元大台灣50",
    "accountId": "default",
    "accountName": "預設主帳戶",
    "isDCA": false,
    "inputMode": "shares",
    "currency": "TWD",
    "exchangeRate": null,
    "date": "2026-12-19",
    "price": 92.67,
    "shares": 53,
    "fee": 1,
    "tax": 0,
    "turnover": 4911.51,
    "totalAmount": 4912.51,
    "twdTurnover": 4911.51,
    "twdTotalAmount": 4912.51,
    "notes": "零股加碼",
    "createdAt": 1797685200000
  }
}
```

> 同樣支援 `GET /api/v1/investments?month=2026-12` 查詢投資明細、支援 `Idempotency-Key` 冪等防重送，以及同日同標的同金額的 `409 duplicateWarning`。

---

## 三、部署步驟（Vercel 免綁信用卡）

### 步驟 1：取得既有 Firebase 專案的服務帳號金鑰（不需新建專案）
1. 打開 [Firebase Console](https://console.firebase.google.com/)，選擇你現有的專案 **`my-expense-tracker-90de8`**。
2. 點左上角齒輪 → **「專案設定」** → 切到 **「服務帳戶」** 分頁。
3. 點擊 **「產生新的私密金鑰」**，會下載一份 `.json` 檔案（請妥善保存在本機，**切勿提交到 GitHub**）。
4. 打開該 JSON，準備以下三個欄位值：
   - `project_id`（即 `my-expense-tracker-90de8`）
   - `client_email`（例如 `firebase-adminsdk-xxxxx@my-expense-tracker-90de8.iam.gserviceaccount.com`）
   - `private_key`（完整包含 `-----BEGIN PRIVATE KEY-----...-----END PRIVATE KEY-----\n`）

### 步驟 2：更新 Firestore 安全性規則（保護 `api_tokens` 與 `api_idempotency`）
1. 在 Firebase Console 左側選 **Firestore Database → 規則**。
2. 將專案根目錄的 `firestore.rules` 內容貼上並按 **「發布」**（既有 `transactions`、`investments`、`user_budgets` 規則完全不變，僅新增禁止前端讀寫 `api_tokens` 與 `api_idempotency`）。

### 步驟 3：建立 Vercel 專案並填入環境變數
1. 前往 [vercel.com](https://vercel.com/) 用 GitHub 帳號登入（Hobby 方案完全免費、免綁信用卡）。
2. 點 **Add New → Project**，選擇你的記帳本 GitHub 儲存庫並點 **Import**。
3. 展開 **Environment Variables**，依序新增以下三個環境變數（全環境 Production / Preview 皆勾選）：
   - `FIREBASE_PROJECT_ID`：填入 JSON 的 `project_id`
   - `FIREBASE_CLIENT_EMAIL`：填入 JSON 的 `client_email`
   - `FIREBASE_PRIVATE_KEY`：填入 JSON 的 `private_key`（直接貼上即可，後端會自動處理 `\n`）
   > （替代方式：也可以只填一個 `FIREBASE_SERVICE_ACCOUNT_JSON`，把整份 JSON 貼進去。）
4. 按 **Deploy**，等待約 1 分鐘完成部署。
5. 部署完成後你會得到一個固定網址，例如：`https://my-expense-tracker-xxxx.vercel.app`。
   - 你的 **API 基礎網址** 就是：`https://my-expense-tracker-xxxx.vercel.app/api/v1`

### 步驟 4：在記帳本網頁產生個人 Token
1. 打開你的記帳本網頁（`https://ts1509751.github.io/my-expense-tracker/`）並用 Google 登入。
2. 點右上角 **設定（齒輪） → 「API 存取（個人 Token）」**。
3. 填入剛才的 Vercel 網址（例如 `https://my-expense-tracker-xxxx.vercel.app`）→ 按 **「儲存連線」**。
4. 按 **「產生個人 Token」**，**立刻複製保存**（關閉視窗後無法再看到明文）。

---

## 四、驗收測試指令（curl 範例）

請先將下列變數換成你的實際 Vercel 網址與剛產生的 Token：

```bash
API_BASE="https://<你的-vercel-專案>.vercel.app/api/v1"
TOKEN="exp_live_<你的個人Token>"
```

### 測試 1：錯誤 Token 被拒絕（預期回傳 HTTP `401`）
```bash
curl -i "$API_BASE/meta" \
  -H "Authorization: Bearer exp_live_wrong_token_123456789012345678901234567890"
```

### 測試 2：取得可用分類與帳戶清單（預期回傳 `200`）
```bash
curl -s "$API_BASE/meta" \
  -H "Authorization: Bearer $TOKEN"
```

### 測試 3：新增一筆測試支出（預期回傳 `201`，網頁 12 月明細即時出現）
```bash
curl -i -X POST "$API_BASE/transactions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: test-expense-20261219-01" \
  -d '{
    "date": "2026-12-19",
    "type": "expense",
    "amount": 120,
    "category": "餐飲",
    "account": "現金",
    "description": "API 測試午餐"
  }'
```

### 測試 4：用同一個 `Idempotency-Key` 重送（預期回傳 `200` 且 `"idempotentReplay": true`，不會多出一筆）
```bash
curl -i -X POST "$API_BASE/transactions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: test-expense-20261219-01" \
  -d '{
    "date": "2026-12-19",
    "type": "expense",
    "amount": 120,
    "category": "餐飲",
    "account": "現金",
    "description": "API 測試午餐"
  }'
```

### 測試 5：換新 key 但送同日、同金額、同備註（預期回傳 `409` 與 `duplicateWarning`，不默默建第二筆）
```bash
curl -i -X POST "$API_BASE/transactions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: test-expense-20261219-02" \
  -d '{
    "date": "2026-12-19",
    "type": "expense",
    "amount": 120,
    "category": "餐飲",
    "account": "現金",
    "description": "API 測試午餐"
  }'
```

### 測試 6：查詢 12 月明細與收入／支出／結餘總額（預期與網頁一致）
```bash
curl -s "$API_BASE/transactions?month=2026-12" \
  -H "Authorization: Bearer $TOKEN"
```

### 測試 7：新增投資紀錄（金額模式 & 股數模式）
```bash
# 金額模式（美股 VOO）
curl -i -X POST "$API_BASE/investments" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: test-inv-voo-01" \
  -d '{
    "date": "2026-12-19",
    "action": "buy",
    "assetType": "etf",
    "inputMode": "amount",
    "symbol": "VOO",
    "currency": "USD",
    "investedAmount": 4951,
    "fee": 3,
    "exchangeRate": 32.5,
    "notes": "API 測試美股"
  }'

# 股數模式（0050）
curl -i -X POST "$API_BASE/investments" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: test-inv-0050-01" \
  -d '{
    "date": "2026-12-19",
    "action": "buy",
    "assetType": "etf",
    "inputMode": "shares",
    "symbol": "0050",
    "currency": "TWD",
    "price": 92.67,
    "shares": 53,
    "fee": 1,
    "notes": "API 測試0050"
  }'
```

### 測試 8：撤銷 Token 後驗證立即失效
在網頁「設定 → API 存取」點擊 **「撤銷 Token」** 後，重跑測試 2：
```bash
curl -i "$API_BASE/meta" \
  -H "Authorization: Bearer $TOKEN"
```
預期立刻收到 **`HTTP 401 Unauthorized`**。
