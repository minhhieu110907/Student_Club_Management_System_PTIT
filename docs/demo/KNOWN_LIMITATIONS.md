# SCMS V1 — Trạng thái kiểm chứng & Hạn chế đã biết (Known Limitations)

Tài liệu này tổng hợp trung thực trạng thái kiểm thử tại mốc **Final Demo Readiness** (`feature/final-demo-readiness`), phân biệt rõ **PASS**, **FAIL**, **NOT RUN**, và **DEFERRED**.

---

## 1. Bảng trạng thái kiểm chứng

| Hạng mục | Trạng thái | Ghi chú bằng chứng |
|---|---|---|
| Backend ordinary tests (`pytest -m "not integration"`) | **PASS** | `266 passed, 81 deselected` |
| Disposable MySQL 8.4.4 integration suite | **PASS** | `81 passed, 266 deselected` (12 isolated schemas, Alembic `20261128_01`) |
| Ruff lint & format (`backend-ci.yml` scope) | **PASS** | `All checks passed!`, đã format chuẩn |
| Frontend JS syntax & unit/DOM tests (`node --check`, `node --test`) | **PASS** | `30 passed, 0 failed` (`frontend/js/app.test.js`) |
| Clean Docker Compose E2E (`AI_PROVIDER=mock`, không `GEMINI_API_KEY`) | **PASS** | `bootstrap` exit 0, `mysql`/`api`/`nginx` healthy, `/health/live`, `/health/ready`, restart persistence |
| Business flows & Auth/RBAC/IDOR qua Nginx (`http://localhost:8080/api/v1`) | **PASS** | Admin/Manager/Student login, 401/403/404/409 checks, Clubs, Events, Tasks, AI 4 read-only tools |
| Live Chrome Browser E2E (Desktop 1440×900 & Mobile 390×844) | **NOT RUN** | `chrome_devtools` MCP `list_pages` timed out 60s chờ người dùng bấm Allow remote debugging trong Chrome |
| Gemini Live Smoke Test (`AI_PROVIDER=gemini` với key thật) | **NOT RUN** | Missing Gemini credentials (`GEMINI_API_KEY` chưa cấu hình trong `.env` local) |
| Redis Cache / Worker Queue / Transactional Outbox Dispatcher | **DEFERRED** | Được hoãn theo chiến lược MVP-First (Mục 1A `SCMS_MASTER_CONTEXT.md`) |

---

## 2. Hạn chế kỹ thuật & Phạm vi demo (Known Limitations)

1. **Chưa kiểm thử Gemini Live API thật:**
   - Toàn bộ test tự động cho `GeminiAIProvider` dùng mocked `genai.Client`, và E2E Docker Compose dùng `AI_PROVIDER=mock`.
   - Khi bật `AI_PROVIDER=gemini` với `GEMINI_API_KEY` thật, cần chạy 1 lượt smoke test thủ công trước buổi demo để xác nhận quota và tương thích model `gemini-2.5-flash`.
2. **Chưa hoàn tất duyệt trực tiếp trên Chrome DevTools trong phiên kiểm chứng tự động:**
   - Giao diện đã được kiểm chứng logic DOM/escape/session isolation qua 30 tests trong `frontend/js/app.test.js`, nhưng chưa có lượt click trực tiếp trên Chrome Desktop/Mobile do kết nối remote debugging chưa được chấp thuận kịp thời. Nên mở `http://localhost:8080` kiểm tra nhanh trước khi trình diễn.
3. **Vòng đời dữ liệu demo 14 ngày:**
   - Kịch bản *Robotics Collective Live Demo Showcase* được tạo tương đối theo thời điểm bootstrap đầu tiên (`starts_at = now + 14 ngày`, đóng đăng ký trước 1 ngày). Nếu giữ volume `mysql_data` quá 13 ngày, sự kiện sẽ hết hạn đăng ký; khi đó cần làm mới volume local bằng `docker compose down -v` rồi `docker compose up -d --build` (chỉ dùng cho môi trường demo).
4. **Giới hạn của chế độ demo local (không dùng cho production công khai):**
   - `SCMS_COOKIE_SECURE=false` và `SCMS_ALLOW_DEMO_SEED=1` chỉ dành cho HTTP `localhost:8080`. Khi `SCMS_ENV=production`, hệ thống fail-closed chặn cả `SCMS_COOKIE_SECURE=false` lẫn demo seed.
   - Chưa có Redis rate-limiting trên auth endpoints, chưa có access-token denylist sau logout (access token hết hạn tự nhiên tối đa sau 10 phút), và chưa có worker gửi email/notification bất đồng bộ.
5. **Cảnh báo non-blocking:**
   - `StarletteDeprecationWarning` giữa phiên bản `fastapi`/`httpx` hiện tại trong bộ test vẫn tồn tại (không ảnh hưởng runtime).

---

## 3. Rủi ro cần tránh khi trình diễn

- **Không chạy `docker compose down -v` nếu đang cần giữ dữ liệu vừa tạo** (lệnh `-v` xóa toàn bộ volume `mysql_data`).
- **Không commit `.env` hoặc dán `GEMINI_API_KEY` / `SCMS_JWT_SECRET` vào chat, log, hay slide.**
- **Kiểm tra `SCMS_AUTH_ALLOWED_ORIGINS`:** Nếu mở trình duyệt qua `http://127.0.0.1:8080` thay vì `http://localhost:8080`, API sẽ trả `403 ORIGIN_NOT_ALLOWED` trừ khi origin đó được thêm vào `SCMS_AUTH_ALLOWED_ORIGINS`.
