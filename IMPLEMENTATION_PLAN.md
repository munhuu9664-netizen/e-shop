# Maison — Хэрэгжүүлэлтийн төлөвлөгөө (Implementation Plan)

Огноо: 2026-12-18 · Эх сурвалж: «eshop — БҮРЭН PROMPT» + ярилцлагын шийдвэрүүд (A1–F6)
Төлөв: **ТАНЫ БАТЛАХЫГ ХҮЛЭЭЖ БАЙНА**. Батлагдахаас өмнө код бичихгүй.

---

## 0. Төлөвлөгөөний өмнө шалгасан баримтууд (2026-12-18)

### 0.1 Package-ийн хувилбарууд (npm registry, `npm view`)

| Package | Prompt-д | Одоогийн хамгийн сүүлийн | Шийдвэр |
|---|---|---|---|
| next | 16.5.1 | **16.5.3** | 16.5.3 (patch, ижил 16.5 мөр) |
| react / react-dom | 19.3.1 | 19.3.1 | хэвээр |
| tailwindcss | 4.3.3 | **4.3.5** | 4.3.5 (patch) |
| drizzle-orm / drizzle-kit | 0.45 / 0.31 | 0.45.4 / 0.31.11 | хэвээр |
| @neondatabase/serverless | — | 1.2.2 | 1.2.2 |
| @neon/auth | ^0.8.2 | **0.9.0** | ⚠ **Таны шийдвэр хэрэгтэй** (доор) |
| zod | 4 | 4.6.7 | хэвээр |
| recharts | 3.8 | 3.11.3 | 3.x хамгийн сүүлийн (minor) |
| openai | — | 7.77.0 | 7.x |
| @imagekit/next | — | 2.1.6 | 2.x |
| @fingerprint/react / node-sdk | — | 3.3.0 / 7.11.1 | хэвээр |
| resend / @react-email/components | — | 6.48.0 / 1.0.12 | хэвээр |
| vitest / @playwright/test | — | 5.1.2 / 1.66.1 | тест |

`@neon/auth`: `^0.8.2` нь 0.x дээр 0.9.0-г **хамруулахгүй** (0.x-д minor = breaking байж болно).
Санал: **0.8.x-ийн хамгийн сүүлийнхийг** түгжиж эхэлнэ; 0.9.0-ийн changelog-ийг 2-р үе шатанд уншаад, ашигтай бол таны зөвшөөрлөөр шилжинэ.

Орон нутгийн орчин: Node v26.15.0, npm 11.21.3. Vercel-ийн дэмждэг Node хувилбарыг 0-р үе шатанд тулгаж, `engines`-д тогтооно.

### 0.2 Vercel (docs, 2026-11 сарын шинэчлэл)
- Cron: **Hobby — өдөрт 1 удаа** (илүү давтамжтай бол deploy алдаа), **Pro — минут тутам**. Төсөлд 100 хүртэл cron. → F1 (Pro, 5 минут тутам) батлагдсан шийдэл зөв.
- ✏ **Залруулга:** Өмнө нь «Hobby-г арилжаанд ашиглахыг хориглодог» гэж хэлсэн. Шалгасан docs хуудсуудад (Hobby, Fair use) энэ тухай бичээгүй; Terms of Service-ийг шалгаагүй. Cron-ы хязгаараас болж Pro шийдвэр хэвээр.
- Pro: $20 / хөгжүүлэгчийн суудал / сар.

### 0.3 Verify.MN (llms.txt + openapi.json, info.version **1.42.0** — prompt-той ижил)
- QPay: `POST /qpay/invoices`, `GET /qpay/invoices/{id}`; төлөв OPEN | PAID | EXPIRED; алдааны кодууд prompt-той таарч байна.
- **Үлдэгдэл шалгах API байхгүй** (Console-д л харагдана) → R3 хэвээр.
- **IP allowlist тохиргоо байгаа** (403 `IP_NOT_ALLOWED`) → Vercel-ийн гарах IP тогтворгүй тул **асаахгүй** (R5).
- eBarimt: `POST /ebarimt/receipts`, `DELETE /ebarimt/receipts/{ddtd}` (→ `RETURNED`, 409 `ALREADY_RETURNED`). `lottery`, `qrData` зөвхөн нэг удаа ирнэ.
- **2026-12-18 (5-р үе шат) баталгаажсан:** callback = GET, `x-verify-signature: t=<сек>,s=<64 hex>`, HMAC-SHA256(`<t>.<path>?<query>` түүхий), ±5 мин, 3 сек дотор 2xx, 1/5/30 мин/2 цагт дахин (5 удаа), хуучин+шинэ secret зэрэг хүлээн авна; заавал GET-ээр PAID+дүн шалгана.
- **QPay нэхэмжлэх цуцлах endpoint байхгүй** → цуцалсан захиалгын нэхэмжлэхийг 24 цаг cron-оор хянаж, хожуу төлбөрийг дахин нөөцлөх эсвэл `paid_needs_refund`.
- **`lottery`, `qrData`-г "өөрийн системд хадгалж болохгүй"** (docs) → B5-ын "хадгална" шийдвэрийг өөрчилнө: зөвхөн нэг удаа харуулах/имэйлээр илгээх; `ebarimt_receipts`-ийн эдгээр баганыг 6-р үе шатанд хасна.
- ⚠ Шалгах үлдсэн: `req.url` Vercel дээр түүхий query хадгалах эсэх — 100₮ бодит гүйлгээгээр шалгана; НӨАТ төлөгч бус борлуулагч eBarimt олгож чадах эсэх — docs-д байхгүй, Verify.MN-ээс асуух (R1).

---

## 1. Архитектур

### 1.1 Хавтасны бүтэц
```
src/
  app/                      # App Router (prompt §6 routes)
    (shop)/ … /checkout/pay/[orderId] …
    admin/ …
    api/{auth/[...path],chat,imagekit/auth,verify/qpay/callback,
         payments/[orderId]/status,cron/reconcile}/route.ts
  server/                   # бизнес логик, бүгд "server-only"
    catalog.ts cart.ts checkout.ts payments.ts orders.ts
    admin.ts reviews.ts account.ts ebarimt.ts finance.ts
  lib/
    env.ts                  # zod-оор шалгана; production + mock → throw
    auth/{session,guards}.ts# requireUser / requireAdmin, safeNext()
    verifymn/{client,live,mock,signature,errors}.ts
    email.ts catalog.ts money.ts shipping.ts utils.ts
  db/{schema.ts,index.ts,migrations/}
  components/{ui,shop,account,admin}/
  emails/                   # React Email: нэг layout
scripts/seed.ts
tests/{unit,integration,e2e}/
proxy.ts
```

### 1.2 Verify.MN client (SDK байхгүй, өөрөө бичнэ)
```ts
interface VerifyClient {
  createInvoice(input, idempotencyKey): Promise<Invoice>
  getInvoice(invoiceId): Promise<InvoiceStatus>
  issueReceipt(input, idempotencyKey): Promise<Receipt>
  cancelReceipt(ddtd): Promise<void>
}
```
- `live`: `fetch`, Bearer key, timeout (үүсгэх 8 сек; callback доторх GET 1.5 сек), алдааг `code` талбараар ангилна (`VerifyError{code,status,retryable}`).
- `mock`: DB дээрх хуурамч нэхэмжлэх + `/api/dev/verify/pay?invoice=` (зөвхөн mock горимд бүртгэгдэнэ) — тест, хөгжүүлэлтэд.
- `env.ts`: `VERCEL_ENV === 'production' && VERIFY_MN_MODE === 'mock'` бол апп асахгүй.

### 1.3 Захиалгын state machine (`server/orders.ts`, нэг газар)
| Хаанаас | Хаашаа | Хэн / яаж |
|---|---|---|
| pending | paid | **зөвхөн** `markPaid` (callback/poll/cron) |
| pending | cancelled | hold дуусах (cron), хэрэглэгч «Цуцлах», create_failed, админ → нөөц сэргэнэ |
| cancelled | paid | **зөвхөн** `markPaid` хожуу төлбөр + нөөц атомаар дахин авсан үед (C2) |
| paid | processing → shipped → delivered | админ (shipped: тээвэрлэгч + tracking заавал) |
| paid / processing / shipped / delivered | partially_refunded / refunded | зөвхөн refund бүртгэлээр |
| partially_refunded | refunded | refund бүртгэлээр |
Бусад бүх шилжилт → алдаа. Шилжилт бүр `order_events`-д (actor-той) бичигдэнэ.

### 1.4 Төлбөрийн state machine (`payments.status`)
`creating → open | create_failed` · `open → paid | expired | amount_mismatch` · `open → paid_needs_refund` (захиалга cancelled + нөөц хүрэлцэхгүй).
Partial unique index: `UNIQUE(order_id) WHERE status IN ('creating','open')`.

### 1.5 `markPaid(invoiceId, source)` — гурван зам нэг функц
1. Verify-ээс GET → `status=PAID` ба `amount = payments.amountMnt` биш бол: дүн зөрвөл `amount_mismatch` + админд анхааруулга, дуусна.
2. Transaction: `SELECT … FOR UPDATE` order + payment.
   - order `pending` → `paid`.
   - order `cancelled` → мөр бүрд `stock = stock - qty WHERE stock >= qty`; бүгд бүтвэл `paid`, үгүй бол rollback → payment `paid_needs_refund`, захиалга cancelled хэвээр.
   - аль хэдийн `paid`+ → юу ч хийхгүй (idempotent).
3. Шилжилт болсон үед л: event, сагсны мөр цэвэрлэх, `payment_events`.
4. Хариуны дараа (`after()`): confirmation email, eBarimt. Бүтэлгүйтвэл cron дахин оролдоно (outbox талбарууд: `confirmationEmailSentAt`, `ebarimt_receipts.status`).

### 1.6 Checkout давхардлаас хамгаалах
- `pg_advisory_xact_lock(hashtext(userId))` — нэг хэрэглэгчийн checkout дараалалтай.
- `cartHash = sha256(эрэмбэлсэн variantId:qty + хүргэлтийн төрөл + бүс)`; ижил hash-тай, hold дуусаагүй pending захиалга байвал түүний pay хуудас руу.
- Hash өөр бол хуучин pending-ийг cancel (нөөц сэргээж), шинийг үүсгэнэ.
- Rate limit (Redis байхгүй тул Postgres): `rate_limits(key, window, count)` атом upsert — төлбөр үүсгэх 5/мин/хэрэглэгч, статус 30/мин/захиалга.
- Статус endpoint: `payments.lastCheckedAt` 3 секундээс шинэ бол Verify-г дуудахгүй, DB-ийн утгыг буцаана.

### 1.7 Cron `/api/cron/reconcile` (5 минут тутам, `Authorization: Bearer CRON_SECRET`)
1. `open` төлбөрүүд (сүүлд шалгаснаас нь эхлэн, багцаар ≤50) → GET → `markPaid` эсвэл `expiresAt` өнгөрсөн бол эцсийн GET дараа `expired`.
2. `holdExpiresAt < now()` бүхий pending → cancelled + нөөц сэргээх (cancelled ч нэхэмжлэхийг 24 цаг хянана).
3. Илгээгдээгүй email, олгогдоогүй eBarimt-ийг дахин оролдох (`RESULT_UNKNOWN` → ижил key, 24 цаг хүртэл).
4. Алдаа бүрийг `payment_events.error`-д → админ dashboard-ын «Төлбөрийн алдаа» жагсаалт.
Cron 5 минутын давтамжтай тул hold бодитоор 30–35 минут; pay хуудас, статус endpoint ч хугацааг шалгаж «lazy» байдлаар cancel хийнэ.

---

## 2. Өгөгдлийн загвар (prompt §8 + нэмэлт)

Prompt §8-ийн бүх хүснэгт. Нэмэлт/тодруулга:
- `products.deliveryZone`: `all | ulaanbaatar_only` (D4).
- `orders`: `shippingMethod (standard|express|rural)`, `ebarimtType (consumer|business)`, `ebarimtRegNo?`, `ebarimtConsumerNo?`, `confirmationEmailSentAt?`, `cancelReason?`.
- `rate_limits(key, windowStart, count)` (1.6).
- `refunds.bankReference` UNIQUE, `amountMnt > 0`; захиалгын нийт буцаалт ≤ total (lock + CHECK).
- `ebarimt_receipts.status`: `pending | issued | failed | returned`.
- Гар SQL migration: `searchTsv` generated (`simple` config: name A, description B, brand C) + GIN, `pg_trgm` + trigram index (name), CHECK (`stock >= 0`, `qty > 0`, rating 1–5), partial unique index (payments), `orders` identity 1001-ээс.
- `neon_auth.*` schema-г drizzle зөвхөн **уншина** (`schemaFilter`-ээс хасна).
- Нийлбэр: `sum(...)::bigint`.

---

## 3. Үе шатууд

Тэмдэглэгээ: **[Та]** = таны хийх ажил (данс, түлхүүр). Нууц утгыг чатад бичихгүй, `.env.local`-д өөрөө хийнэ.
Үе бүрийн төгсгөлд тайлан: юу ажиллаж байна, юу шалгагдсан, юу шалгагдаагүй.

### Үе 0 — Scaffold, shadcn, theme, env  · хэмжээ: S
- [Та] GitHub repo, Vercel Pro төсөл, Neon төсөл (main + test branch).
- `create-next-app` (TS, App Router, `src/`, npm); `next.config.ts`: `cacheComponents`, `partialPrefetching` — **`node_modules/next/dist/docs/`-оос нэр, хэлбэрийг шалгаж байж**.
- Tailwind 4 + `@tailwindcss/turbopack`, shadcn (base-nova, @base-ui/react), sonner, tw-animate-css, next-themes (зөвхөн light).
- Design token (§7 oklch), footer `.dark`, фонт: Geist + Geist Mono (cyrillic, cyrillic-ext) + **Literata** (cyrillic italic, opsz-г шалгана — R8).
- `STORE_NAME`, `STORE_TAGLINE`, `GIFT_THRESHOLD_MNT`, `FREE_SHIPPING_MNT`, хүргэлтийн үнэ — `lib/constants.ts`.
- `lib/env.ts` (zod), `.env.example` (утгагүй), `.gitignore`.
- Favicon / лого (espresso дэвсгэр, цөцгий нуман бариултай цүнх, SVG).
- **Шалгуур:** `npm run build`, `lint`, `tsc --noEmit` цэвэр; mock + production хослол апп-ыг зогсооно.

### Үе 1 — Schema, migration, seed · M
- `db/schema.ts`, drizzle-kit migration + гар SQL (2-р хэсэг).
- `scripts/seed.ts`: тогтмол random seed; 6 ангилал, 12 бараа (§12 slug-ууд, D2 үнэ ₮), merino XL = 0, бараа бүрд 3–6 review, ~90 хоногийн захиалга (`@example.com`), placeholder зураг (E4).
- `--reset` нь зөвхөн апп-ын хүснэгтийг цэвэрлэнэ, `neon_auth`-д хүрэхгүй; `NODE_ENV=production` / production DB дээр захиалга seed хийхээс татгалзана.
- **Шалгуур:** seed-ийг 2 удаа ажиллуулахад ижил үр дүн (хүснэгт бүрийн мөрийн тоо + checksum тест).

### Үе 2 — Auth, proxy.ts, эрх · M
- [Та] Neon Auth асаах, Google OAuth client, trusted domain (preview URL).
- `@neon/auth` (0.1-ийн шийдвэрээр), `/api/auth/[...path]`, sign-in / sign-up / forgot-password (OTP), 2 баганатай layout.
- `proxy.ts`: зөвхөн redirect (`/account/*`, `/wishlist`, `/checkout/*`, `/admin/*`, `neon_auth_session_verifier`).
- `requireUser()`, `requireAdmin()` — хуудас, action, route бүрд; `safeNext()` зөвхөн сайт доторх path.
- Admin role-ыг гараар тавих заавар (README).
- **Шалгуур (тест):** нэвтрээгүй → redirect; user → `/admin` 404/403; A хэрэглэгч B-ийн захиалга, төлбөрийн статус руу хандахад 404; `?next=https://evil` → `/`.

### Үе 3 — Catalog, хайлт, бараа, нүүр · L
- `server/catalog.ts`: `'use cache'` + `cacheTag('products')` + `cacheLife('hours')`, зөвхөн active.
- Хайлт: `simple` FTS + `pg_trgm` + ангилал/өнгө таарц; combobox suggestion (бараа, ангилал, түгээмэл, зураг, stylist).
- Жагсаалт: filter (ангилал, үнэ, өнгө, хэмжээ, үнэлгээ, нөөцтэй), sort, chip, 9/хуудас, бүх төлөв URL-д; mobile sheet.
- Барааны хуудас: gallery + видео (HLS → mp4 fallback), өнгө → зураг, хэмжээ шалгалт, «Сагсанд нэмэх · ₮», accordion, үнэлгээ, review summary (E2: production-д нуух), 4 төстэй бараа; «зөвхөн УБ» тэмдэг.
- Нүүр: hero (E5: CSS өдөр→шөнө, sticky 200svh, reduced-motion), 4 давуу тал, 6 ангилал, онцлох 4, Gift Edit (150,000₮), stylist teaser, сэтгэгдэл (E2).
- Header, footer («Төлбөрийг QPay (Verify.MN)-ээр аюулгүй»), 404 «Энэ өрөө хоосон байна».
- `generateMetadata` + OG (бараа, ангилал).
- **Шалгуур:** filter-тэй URL-ийг шинэ tab-д нээхэд ижил үр дүн (Playwright); монгол үгээр хайлт ажиллана.

### Үе 4 — Сагс, wishlist, compare · M
- Зочны `cart_id` cookie (httpOnly, 30 хоног, lax); нэвтэрсний дараа нэг SQL-ээр нэгтгэх (мөр ≤99); cookie зөвхөн эзэнгүй сагсанд.
- Drawer + `/cart`, үнэгүй хүргэлтийн progress (300,000₮), optimistic + rollback, хоосон төлөв, «Complete the look».
- Wishlist (нэвтрэлт, optimistic). Compare tray (2–4, localStorage), хүснэгт, mock «AI summary» (E1).
- **Шалгуур:** зочин сагс дүүргээд нэвтрэхэд нэгтгэгдэнэ, давхардсан мөрийн тоо нэмэгдэж ≤99 (интеграцийн тест).

### Үе 5 — Checkout, Verify.MN, callback, cron · **L (хамгийн эрсдэлтэй)**
- Эхлэхийн өмнө: Verify `openapi.json`, `docs/callback`-ийг дахин шалгана (R11).
- `/checkout`: хаяг (аймаг/хот, дүүрэг/сум, хороо/баг, дэлгэрэнгүй), утас, хүргэлтийн төрөл (D3/D4 дүрэм; том тавилга + орон нутаг → хориг), eBarimt сонголт (B4).
- `server/checkout.ts`: дахин үнэлэх, 100–100,000,000₮ шалгах, lock, cartHash, нөөц атомаар хасах, order + items snapshot + event + payment(creating), transaction-ы гадна нэхэмжлэх, retry бодлого (timeout/5xx → ижил key ижил body; IN_PROGRESS → хүлээх; CONFLICT → бүртгэх; эцэст нь create_failed + нөөц сэргээх + ойлгомжтой алдаа; INSUFFICIENT_BALANCE / SETTINGS_INCOMPLETE → админд яаралтай email).
- `description`: «Maison ORD-1042» (≤100).
- `/checkout/pay/[orderId]`: QR, банкны апп deeplink (mobile), дүн, ORD дугаар, «БАТУ МАЙНД» тайлбар, countdown, «Төлбөр шалгах», «Цуцлах»; 3 сек polling, tab нуугдвал зогсоно.
- `/api/payments/[orderId]/status`: эзэмшил, rate limit, 3 сек cache.
- `/api/verify/qpay/callback`: raw path+query, HMAC-SHA256 (timing-safe, одоогийн + өмнөх нууц), t ±5 мин → 401; invoiceId DB-тэй тулгах; GET; `markPaid`; 200. Шалгаж чадахгүй бол 503. Log-д нууц, бүтэн signature бичихгүй.
- `/api/cron/reconcile` + `vercel.json` cron. ✏ Hobby багц дээр: Vercel өдөрт 1 (`0 20 * * *`), 5 минут тутмыг `.github/workflows/cron-reconcile.yml` (secrets `CRON_URL`, `CRON_SECRET`).
- `/checkout/success` (DB/Verify-ээс шалгана, URL-д итгэхгүй), `/checkout/cancel`.
- `/account/orders`-д нээлттэй төлбөр → «Төлбөр үргэлжлүүлэх».
- **Шалгуур — заавал тестүүд (Vitest + Neon test branch, Verify mock):**
  1. Сүүлийн 1 ширхэгийг 2 хэрэглэгч зэрэг → яг нэг нь амжилттай.
  2. Ижил callback ×2, callback + polling зэрэг → нэг event, нэг email.
  3. Буруу / 6 минутын өмнөх signature → 401; дүн зөрвөл paid биш (`amount_mismatch`).
  4. Callback ирэхгүй → polling, cron баталгаажуулна.
  5. Нэхэмжлэх үүсгэх timeout → ижил key-гээр дахин, нэг л нэхэмжлэх.
  6. Hold дуусах, цуцлах, хожуу төлбөр (нөөцтэй → paid; нөөцгүй → paid_needs_refund).
  7. Verify унтарсан (5xx/timeout) → create_failed, нөөц сэргэнэ, ойлгомжтой алдаа.
- [Та] Verify.MN төсөл, брэнд, QPay асаах, данс, 1% төлөвлөгөө, үлдэгдэл ≥20,000₮, callback secret → preview deploy дээр **100₮-ийн бодит гүйлгээ** (launch-аас өмнө, үе 5-ын төгсгөл эсвэл үе 10).

### Үе 6 — Admin, refund, eBarimt · L
- Dashboard: 30 хоногийн Revenue / Orders / AOV (өмнөх 30-тай %), low stock, 30/90 хоногийн area chart (recharts), top 5, сүүлийн 6 захиалга, **төлбөрийн алдааны жагсаалт** (`payment_events.error`, `amount_mismatch`, `paid_needs_refund`, `create_failed`).
- Products + editor (slug, AI mock, highlights, ImageKit signed upload ≤10MB зураг / ≤100MB видео, variant хүснэгт, attributes, deliveryZone, SEO preview, sticky save, Archive); нэг transaction; давхардсан slug/SKU/өнгө+хэмжээ → ойлгомжтой алдаа; `revalidateTag('products')`.
- Orders: tab, хайлт; дэлгэрэнгүй — state machine-ийн зөвшөөрсөн товч л харагдана, fulfillment, «email илгээх», Resend confirmation, activity log (бодит илгээлтийн дараа л бичигдэнэ).
- Refund dialog: «Энэ товч мөнгө шилжүүлэхгүй» анхааруулга, дүн ≤ үлдэгдэл, bankReference, шалтгаан, мөр сонгож restock, хэрэглэгчид email.
- eBarimt (`server/ebarimt.ts`): paid → олгох (items + хүргэлт, Σ = amount); бүтэн буцаалт → цуцлах; хэсэгчилсэн → цуцлаад үлдэгдлээр шинээр; `RESULT_UNKNOWN` → ижил key.
- Finance CSV (C5): огнооны муж, баганууд (захиалга, invoiceId, огноо, дүн, QPay хураамж 1%+50₮, данс руу орсон, буцаалт, ddtd, НӨАТ).
- Inventory: мөрөнд засах (blur хадгалах), «Low stock only».
- [Та] eBarimt борлуулагч (einvoice.ebarimt.mn) — R1-ийг шийдсэний дараа.
- **Шалгуур:** state machine-ийн бүх буруу шилжилт (pending→shipped, админ→paid г.м.) татгалзагдана; refund үлдэгдлээс хэтрэхгүй, давхардсан bankReference татгалзана; eBarimt RESULT_UNKNOWN ижил key-гээр давтана; цуцлахад нөөц сэргэнэ.

### Үе 7 — Review, account · M
- Review: зөвхөн delivered захиалгатай бараанд, нэг бараанд нэг (дахин бичвэл шинэчилнэ), «Батаа Б.» хэлбэрийн нэр, rating дахин тооцоолох, cache tag.
- Account: зүүн nav, профайл (нэр засна), сүүлийн хаяг, сүүлийн 2 захиалга, «AI яриа» хоосон блок, устгах dialog (signOut → `neon_auth.user` устгах; cascade; захиалга `userId=null`).
- Захиалгын дэлгэрэнгүй: timeline (Төлөгдсөн → Бэлтгэж буй → Хүргэлтэд гарсан [тээвэрлэгч/жолооч] → Хүргэгдсэн), хаяг, тусламж, eBarimt (сугалаа, QR), «Сэтгэгдэл бичих».
- **Шалгуур:** delivered биш захиалгын бараанд review → татгалзана (тест).

### Үе 8 — Stylist, mock AI дэлгэцүүд · M
- [Та] OpenAI key + $20/сар хязгаар; Fingerprint түлхүүр, Bot Detection.
- `/api/chat`: Responses API stream, модель нэг constant-д (`gpt-6.2-sol`-ийг docs-оос шалгана), reasoning low, max 2000; catalog + сүүлийн 10 захиалга; tools `show_products` (≤3), `show_order` (strict enum); ≤3 round; NDJSON; `x-credits-left`; ≤20 мессеж × ≤2000 тэмдэгт; монголоор хариулна.
- Эрх: Fingerprint eventId → сервер visitorId авна, bot/replay хаана; өдөрт 3, нэг атом upsert (`… WHERE count < 3 RETURNING`); OpenAI алдвал буцааж өгнө.
- UI: хөвөгч товч, mobile бүтэн дэлгэц, chip, typing, барааны / захиалгын карт.
- Visual search (mock, «Демо»).
- **Шалгуур:** 10 зэрэгцээ хүсэлт → яг 3 нь зөвшөөрөгдөнө (тест).

### Үе 9 — Email, legal, SEO, төлвүүд, mobile · M
- [Та] Resend domain (domain авсны дараа; түр хугацаанд Resend-ийн туршилтын хаяг).
- Emails (нэг layout, монгол): confirmation, shipped (tracking), delivered, refunded, low-stock (админ), төлбөрийн анхааруулга (админ). `@example.com` руу илгээхгүй.
- Legal: terms (AI хэсэг), privacy (бодит өгөгдлийн урсгал, гуравдагч үйлчилгээ), shipping-returns — Монгол хуульд нийцүүлсэн ноорог, `[хаалт]`, «хуульчаар хянуулах».
- `loading.tsx` (account, admin), хоосон төлөвүүд, `error.tsx`, admin `noindex`.
- **Шалгуур:** гол урсгалуудыг утас (375px) ба desktop дээр Playwright-оор + гараар шалгасан.

### Үе 10 — CI, production checklist · S
- GitHub Actions: lint, tsc, vitest (Neon test branch), playwright, build.
- Production checklist (prompt §13) — Verify.MN, QPay, данс, үлдэгдэл, callback secret, eBarimt, domain, Resend, Google OAuth, Neon Auth domain, OpenAI хязгаар, Fingerprint, cron, legal хянуулах, **100₮ бодит гүйлгээ**.
- **Шалгуур:** checklist-ийн бүх мөр ✓.

---

## 4. Эрсдэл → хаана шийдэгдэх вэ

| # | Эрсдэл | Үе |
|---|---|---|
| R1 | Хуулийн этгээд / НӨАТ / eBarimt эрх | 6-аас өмнө [Та] + нягтлан, Verify.MN-ээс асуух |
| R2 | Sandbox байхгүй | 0 (mock guard), 5 (100₮ туршилт) |
| R3 | Үлдэгдлийн API байхгүй | 5 (анхааруулга), 6 (dashboard) |
| R4 | Callback 3 сек | 5 (1.5 сек timeout, 503, after()) |
| R5 | IP allowlist + Vercel IP | 5 — асаахгүй |
| R6 | Нэхэмжлэх цуцлах API байхгүй | 5 (C2), 6 (жагсаалт) |
| R7 | Хувилбарууд | 0 — 0.1 хүснэгт; @neon/auth таны шийдвэр |
| R8 | Literata кирилл italic | 0 |
| R9 | Placeholder зураг | 6 (editor-оор солих) |
| R10 | Legal ноорог | 9 + хуульч |
| R11 | Verify docs өөрчлөгдөх | 5-ын эхэнд дахин шалгах |
