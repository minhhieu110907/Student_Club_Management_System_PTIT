# SCMS V1 — Kịch bản Demo (Demo Script)

Tài liệu này dùng để trình diễn toàn bộ luồng nghiệp vụ và cơ chế kỹ thuật của **Student Club Management System (SCMS V1)** trên môi trường Docker Compose local (`http://localhost:8080`).

---

## Chuẩn bị trước buổi demo

1. Kiểm tra `.env` (tạo từ `.env.example`) đã điền đầy đủ:
   - `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `DATABASE_URL`
   - `SCMS_JWT_SECRET` (32 bytes random base64url unpadded)
   - `SCMS_ENV=demo`, `SCMS_ALLOW_DEMO_SEED=1`, `SCMS_DEMO_PASSWORD`
   - `AI_PROVIDER=mock` (hoặc `AI_PROVIDER=gemini` kèm `GEMINI_API_KEY` hợp lệ nếu trình diễn Gemini thật)
2. Khởi chạy stack sạch:
   ```powershell
   docker compose up -d --build --wait
   ```
3. Kiểm tra nhanh `GET http://localhost:8080/api/v1/health/ready` trả `{"status":"ready"}`.
4. Tài khoản demo (mật khẩu là giá trị `SCMS_DEMO_PASSWORD` trong `.env`):
   - **Từ `bootstrap_demo.py`:** `admin@scms.example.com` (`ADMIN`), `alex@scms.example.com` (`MANAGER` *Robotics Collective*), `student@scms.example.com` (`STUDENT` *Robotics Collective*).
   - **Từ `scripts.seed` (dữ liệu tiếng Việt phong phú):** `hoangquocbao@scms.example.com` (`MANAGER` *Câu lạc bộ Robotics* & *Hội Xanh Học đường*), `nguyenhoangquan@scms.example.com` (`STUDENT`), `minhhieu19692016@gmail.com` (`STUDENT`).
5. **Tính năng bổ sung sau V1:** Chuông thông báo (Notification Bell), Hồ sơ cá nhân & Đổi mật khẩu, Bảng Nhật ký hệ thống (Audit Logs tiếng Việt), Quản lý vai trò/xóa thành viên & Tạm ngưng/Kích hoạt CLB, Giữ nguyên route khi F5 (không nháy), 10 luồng gửi email nền khi bật `SCMS_EMAIL_ENABLED=true`.

---

## Kịch bản trình diễn (9 bước)

### Bước 1: Giới thiệu hệ thống
- **Vai trò:** Người trình diễn.
- **Thao tác:** Mở `http://localhost:8080` và trình bày kiến trúc Modular Monolith (Nginx static + `/api/` reverse proxy → FastAPI → MySQL 8.4.4 với Alembic migration + bootstrap idempotent).
- **Kết quả mong đợi:** Trang đăng nhập hiển thị sạch, không lỗi console/network.
- **Dự phòng:** Nếu cổng `8080` chưa phản hồi, chạy `docker compose ps` và `docker compose logs api bootstrap`.

### Bước 2: Đăng nhập System Admin
- **Tài khoản / Role:** `admin@scms.example.com` (`ADMIN`).
- **Thao tác:** Đăng nhập tại màn hình chính.
- **Kết quả mong đợi:** Giao diện chuyển sang chế độ System Admin, hiển thị danh sách yêu cầu thành lập CLB đang chờ duyệt.
- **Dữ liệu chuẩn bị:** `Language Exchange Circle` (trạng thái `PENDING` được tạo sẵn bởi `seed.py`).
- **Dự phòng:** Nếu báo `403 ORIGIN_NOT_ALLOWED`, kiểm tra `SCMS_AUTH_ALLOWED_ORIGINS=http://localhost:8080` trong `.env`.

### Bước 3: Quản lý và phê duyệt câu lạc bộ (Admin)
- **Tài khoản / Role:** `admin@scms.example.com` (`ADMIN`).
- **Thao tác:** Chọn yêu cầu `Language Exchange Circle` và bấm **Approve** (hoặc thử tạo 1 yêu cầu mới từ Student ở bước sau để duyệt).
- **Kết quả mong đợi:** Yêu cầu chuyển `APPROVED`, CLB mới được tạo cùng founder membership (`MANAGER`) trong **cùng một DB transaction**; yêu cầu biến mất khỏi hàng đợi `PENDING`. Sau đó bấm **Logout**.
- **Dự phòng:** Nếu `Language Exchange Circle` đã được duyệt ở lần demo trước, đăng nhập Student tạo yêu cầu mới rồi quay lại Admin duyệt.

### Bước 4: Đăng nhập Club Manager
- **Tài khoản / Role:** `alex@scms.example.com` (`STUDENT` + `MANAGER` của *Robotics Collective*).
- **Thao tác:** Đăng nhập bằng tài khoản Manager.
- **Kết quả mong đợi:** Hiển thị dashboard CLB *Robotics Collective*, đơn gia nhập chờ duyệt, danh sách sự kiện, bảng công việc và panel AI Assistant.
- **Dự phòng:** Đảm bảo đã bấm Logout khỏi phiên Admin trước khi đăng nhập để kiểm chứng `resetAiUiState()` và tách biệt phiên.

### Bước 5: Quản lý thành viên và sự kiện (Club Manager)
- **Tài khoản / Role:** `alex@scms.example.com` (`MANAGER`).
- **Thao tác:**
  1. Xem danh sách thành viên *Robotics Collective* (có `student@scms.example.com` ở trạng thái `ACTIVE`).
  2. Xem sự kiện *Robotics Collective Live Demo Showcase* (`PUBLISHED`, `PUBLIC_STUDENTS`, `1/20` chỗ).
  3. Mở **Task Board / Progress** của sự kiện để xem task *Prepare demo check-in desk* (`TODO`) và thống kê tiến độ (`total=1, todo=1`).
  4. Có thể tạo nhanh 1 sự kiện nháp mới → xuất bản (`PUBLISHED`) để minh họa vòng đời sự kiện.
- **Kết quả mong đợi:** Mọi thao tác cập nhật đúng trạng thái và số liệu. Kết thúc bằng **Logout**.
- **Dự phòng:** Nếu sự kiện *Robotics Collective Live Demo Showcase* đã quá hạn 14 ngày từ lần bootstrap đầu, reset volume local bằng `docker compose down -v` rồi `docker compose up -d --build` trước buổi demo.

### Bước 6: Đăng nhập Student
- **Tài khoản / Role:** `student@scms.example.com` (`STUDENT` + `MEMBER` của *Robotics Collective*).
- **Thao tác:** Đăng nhập bằng tài khoản Student.
- **Kết quả mong đợi:** Hiển thị danh sách CLB, danh sách sự kiện công khai/nội bộ, mục **My Tasks** (có task *Prepare demo check-in desk*), và panel **AI Assistant**.
- **Dự phòng:** Nếu chưa thấy sự kiện sắp diễn ra, kiểm tra bộ lọc `upcoming_only` hoặc reset demo volume nếu dữ liệu quá 14 ngày.

### Bước 7: Đăng ký sự kiện và cập nhật công việc (Student)
- **Tài khoản / Role:** `student@scms.example.com` (`STUDENT`).
- **Thao tác:**
  1. Ở tab Events: xem chi tiết *Robotics Collective Live Demo Showcase* (đã đăng ký) hoặc đăng ký một sự kiện `PUBLISHED` còn chỗ khác và thử hủy đăng ký.
  2. Ở mục **My Tasks**: cập nhật trạng thái task *Prepare demo check-in desk* từ `TODO` → `IN_PROGRESS` (rồi có thể chuyển lại `TODO` nếu muốn giữ nguyên mẫu).
- **Kết quả mong đợi:** Registration count tăng/giảm nhất quán; cập nhật task thành công và phản ánh ngay trên tiến độ sự kiện phía Manager.
- **Dự phòng:** Nếu đăng ký trùng sự kiện đã đăng ký, hệ thống trả lỗi `409` rõ ràng thay vì tạo bản ghi trùng.

### Bước 8: Trình diễn AI Chat (Read-only Tools)
- **Tài khoản / Role:** `student@scms.example.com` (và chuyển sang `alex@scms.example.com` cho tool Manager).
- **Thao tác:**
  - Với Student, gửi lần lượt các câu hỏi:
    1. `"List upcoming events"` → kích hoạt `list_upcoming_events`
    2. `"Show my registrations"` → kích hoạt `get_my_registrations`
    3. `"What are my tasks?"` → kích hoạt `get_my_tasks`
  - Với Manager (`alex@scms.example.com`), gửi:
    4. `"Check event progress for event <id>"` → kích hoạt `get_event_progress`
- **Kết quả mong đợi:** Hiển thị trạng thái loading rõ ràng, sau đó trả lời tiếng Việt/Anh kèm danh sách tool đã gọi, dữ liệu thật từ MySQL (qua business services), nội dung được escape an toàn.
- **Dự phòng:** Nếu dùng `AI_PROVIDER=gemini` mà gặp lỗi quota/mạng, chuyển `.env` về `AI_PROVIDER=mock` và `docker compose up -d api` để tiếp tục demo offline ổn định.

### Bước 9: Giải thích các cơ chế kỹ thuật trọng tâm
- **Transaction & Concurrency (MySQL 8.4.4):** Service layer làm chủ transaction boundary; chống đăng ký vượt capacity và duyệt trùng bằng `SELECT ... FOR UPDATE`, generated-column unique guards (`active_guard`, `pending_guard`), và composite FK (`fk_memberships_source_application`, `event_tasks`).
- **Security & RBAC:** JWT access token ngắn hạn + refresh token rotation có phát hiện reuse và thu hồi family; club-scoped authorization ở backend; AI tool executor lấy danh tính từ JWT (không nhận `user_id` từ prompt/client).
- **AI Reliability & Idempotency:** 3-phase transaction (không giữ DB connection khi chờ provider), `ToolBudget` giới hạn `15s` / `3` calls / `32 KiB`, `client_request_key` chống double-submit và recovery stale turn.
