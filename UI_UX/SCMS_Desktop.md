# SCMS V1 — Desktop Screens & Business State Specimens

> Chuẩn hóa từ `UI_UX/SCMS_Desktop.pdf` (72 trang) — Breakpoint Desktop `1440 px`.

---

## 1. Public & Auth Screens (Trang 1–3)

| Trang | Màn hình | Thành phần chính |
|---|---|---|
| **1** | **Trang chủ / Khám phá công khai** | Top nav: `SCMS`, `Khám phá CLB`, `Sự kiện`, CTA `Đăng nhập`; Hero: `"Tìm cộng đồng của bạn"`, `"Học cùng nhau. Tổ chức cùng nhau. Trưởng thành cùng cộng đồng."`; thanh tìm kiếm `"Nhập tên hoặc lĩnh vực"` + lưới card CLB (`Xem CLB`). |
| **2** | **Đăng nhập** | Form `Email`, `Mật khẩu`, nút `Đăng nhập`, link `"Chưa có tài khoản? Tạo tài khoản"`, mẫu lỗi `"Email hoặc mật khẩu không đúng."`. |
| **3** | **Tạo tài khoản** | Form tối giản: `Họ và tên`, `Email`, `Mật khẩu`, nút `Tạo tài khoản`. |

---

## 2. Không gian Cá nhân — Student Workspace (Trang 4–10, 17–18, 41, 70–72)

Sidebar cố định bên trái: `KHÔNG GIAN Cá nhân` · `Vai trò: Sinh viên` · `Chuyển CLB / không gian`, gồm các mục: `Tổng quan`, `Khám phá CLB`, `Khám phá sự kiện`, `Hoạt động của tôi`, `Đơn đã gửi`, `Công việc của tôi`, `Trợ lý AI`.

| Trang | Màn hình | Nội dung & Quy tắc UI |
|---|---|---|
| **4** | **Tổng quan** | 3 khối tóm tắt: `CLB của tôi` (vai trò từng CLB), `Sự kiện đã đăng ký`, `Công việc của tôi`, cùng khối `Việc tiếp theo` và các nút nhanh (`Xem sự kiện`, `Thành lập CLB`, `Hỏi trợ lý AI`). |
| **5, 41** | **Chi tiết CLB** | Giới thiệu CLB, trạng thái tham gia (`Gửi đơn gia nhập` nếu chưa tham gia; `Đã là thành viên` ở Trang 41 nếu đã active), danh sách `Sự kiện của CLB`. |
| **6** | **Đề xuất thành lập CLB** | Form `Tên câu lạc bộ`, `Lĩnh vực`, `Mục tiêu hoạt động`, `Kế hoạch ban đầu`, nút `Gửi yêu cầu`. Ghi chú: CLB chỉ tạo sau khi Admin duyệt; người sáng lập nhận quyền Manager. |
| **7** | **Đơn của tôi** | Bảng theo dõi 2 loại đơn (`Thành lập CLB`, `Gia nhập`) với cột `Loại đơn`, `Câu lạc bộ`, `Trạng thái` (`Chờ xét duyệt`, `Đã duyệt`, `Từ chối`), phân trang `Trang 1 Trước Sau`, xem lý do từ chối tại chi tiết đơn. |
| **8** | **Sự kiện dành cho bạn** | Ô tìm kiếm, bộ lọc `Tất cả`, `Công khai`, `Nội bộ CLB của tôi`, `Sắp diễn ra`; danh sách card sự kiện kèm badge `Còn chỗ` / `Hết chỗ`. Chỉ hiển thị sự kiện công khai hoặc nội bộ CLB mà user có quyền xem. |
| **9** | **Chi tiết sự kiện** | Thông tin ngày giờ `(giờ Việt Nam)`, địa điểm, mô tả, tỷ lệ chỗ (`22 / 30 chỗ`), CTA `Đăng ký sự kiện` (không có waitlist). |
| **10** | **Hoạt động của tôi** | Tabs `CLB của tôi` / `Sự kiện của tôi`, bảng thống nhất hiển thị vai trò (`Manager` / `Member`) hoặc trạng thái (`Đã đăng ký`) và nút `Mở quản lý` / `Xem CLB` / `Hủy đăng ký`. |
| **17, 72** | **Trợ lý SCMS (AI)** | Giao diện 2 vùng: danh sách `Hội thoại của tôi` (chỉ chủ sở hữu được tải; quyền dữ liệu được kiểm tra lại theo thời điểm hiện tại) và khung chat có trích dẫn `Nguồn` + timestamp `(GMT+7)` + link mở trực tiếp nguồn; Trang 72 là trạng thái hội thoại mới. |
| **18, 70, 71** | **Công việc của tôi** | Danh sách task thuộc phạm vi tài khoản, hạn hoàn thành (`Quá hạn` nếu quá deadline), nút chuyển trạng thái theo luồng: `Bắt đầu công việc` (`TODO`, Trang 18) → `Đánh dấu xong` (`IN_PROGRESS`, Trang 70) → `Hoàn thành` kèm thời gian hoàn thành (Trang 71). |

---

## 3. Không gian CLB — Club Manager Workspace (Trang 11–15, 19)

Sidebar: `KHÔNG GIAN <Tên CLB>` · `Vai trò: Manager` · `Chuyển CLB / không gian`, gồm: `Tổng quan CLB`, `Thông tin và thành viên`, `Đơn gia nhập`, `Tạo sự kiện`, `Người tham dự`, `Công việc tổ chức`, `Về không gian cá nhân`.

| Trang | Màn hình | Nội dung & Quy tắc UI |
|---|---|---|
| **11** | **Tổng quan CLB** | Chỉ báo phạm vi quyền (`"Quyền chỉ có hiệu lực trong CLB đang chọn"`), 3 card tóm tắt (`Đơn cần xét duyệt`, `Sự kiện sắp tới`, `Chuẩn bị sự kiện`) và CTA điều hướng nhanh. |
| **12** | **Đơn gia nhập** | Bảng danh sách sinh viên ứng tuyển, panel chi tiết lý do tham gia bên cạnh, 2 nút `Phê duyệt` / `Từ chối`. Có xử lý xung đột khi Manager khác đã duyệt/từ chối trước đó. |
| **13** | **Tạo hoặc chỉnh sửa sự kiện** | Form `Tên sự kiện`, `Đối tượng tham dự` (`Công khai` / `Nội bộ`), `Mô tả và địa điểm`, `Bắt đầu và kết thúc (giờ Việt Nam)`, `Cửa sổ đăng ký`, `Số người tối đa` (không giảm thấp hơn số đã đăng ký), nút `Lưu nháp` / `Công bố sự kiện`. |
| **14** | **Người tham dự** | Tìm theo tên trong phạm vi sự kiện, bảng họ tên / ngày đăng ký / trạng thái (`Đã đăng ký`, `Đã hủy`), nút `Xem công việc`, `Hủy sự kiện`. Không mặc định xuất toàn bộ hồ sơ/email nhạy cảm. |
| **15** | **Công việc tổ chức** | Bảng 3 cột trạng thái (`Cần làm`, `Đang làm`, `Hoàn thành`) dùng nút chuyển trạng thái (không bắt buộc kéo thả), kèm form `Phân công công việc` chỉ cho phép chọn thành viên đang `ACTIVE` trong CLB tổ chức và hạn hoàn thành tùy chọn. |
| **19** | **Thông tin và thành viên** | Chỉnh sửa tên/mô tả CLB, bảng thành viên (`Thành viên`, `Vai trò`, `Trạng thái`) có phân trang và nút `Lưu thông tin`. |

---

## 4. Không gian Quản trị hệ thống — System Admin Workspace (Trang 16, 20)

Sidebar: `KHÔNG GIAN Hệ thống` · `Vai trò: Admin`, gồm: `Duyệt thành lập CLB`, `Tài khoản và CLB`.

| Trang | Màn hình | Nội dung & Quy tắc UI |
|---|---|---|
| **16** | **Duyệt thành lập CLB** | Danh sách yêu cầu `Chờ xét duyệt`, panel `Chi tiết đề xuất` (mục tiêu, lĩnh vực, kế hoạch), nút `Duyệt thành lập` và `Từ chối`. |
| **20** | **Tài khoản và trạng thái CLB** | Bảng tài nguyên (`Tài khoản`, `CLB`) và trạng thái (`Đang hoạt động` / `Tạm khóa`), ô `Lý do thay đổi trạng thái`, thao tác `Vô hiệu hóa` / `Đổi trạng thái` có ghi audit log. |

---

## 5. Dialogs, Modals & Switchers (Trang 21–40)

- **Trang 21–36:** Tương ứng đồng bộ với các trạng thái Feedback, Empty, Error, Conflict, Confirm Dialog và Loading của `SCMS_Mobile_and_State.md` (Trang 7–22).
- **Trang 37 (`Xác nhận hủy sự kiện`) & Trang 38 (`Đã hủy sự kiện`):** Xác nhận ngừng nhận đăng ký sự kiện và thông báo giữ lịch sử.
- **Trang 39 (`Chọn không gian`) & Trang 40 (`Quản trị hệ thống`):** Switcher chuyển giữa `Cá nhân · Sinh viên`, các CLB đang làm `Manager` / `Member`, và không gian `Quản trị hệ thống`.

---

## 6. SCMS V1.1 — Bộ trạng thái nghiệp vụ chuẩn (Trang 42–69)

### 6.1. Sự kiện (`EV01–EV11`, Trang 43–53)
- `EV01`: Chưa đăng ký (`22 / 30 chỗ`, CTA `Đăng ký tham dự`)
- `EV02`: Đang đăng ký (khóa nút `Đang đăng ký…`, tránh double-submit)
- `EV03`: Đã đăng ký (xác nhận thành công, CTA `Xem sự kiện của tôi`)
- `EV04`: Sự kiện đã hết chỗ (không có danh sách chờ)
- `EV05`: Đã đóng đăng ký (qua thời hạn nhận đăng ký)
- `EV06`: Yêu cầu thành viên CLB (sự kiện nội bộ)
- `EV07`: Sự kiện đã bị hủy
- `EV08`: Chưa xác định kết quả (mất kết nối → nhắc kiểm tra `Sự kiện của tôi` trước khi thử lại)
- `EV09`: Đang hủy đăng ký (trả chỗ sau khi xác nhận)
- `EV10`: Đã hủy đăng ký (giữ lịch sử, có thể đăng ký lại nếu đủ điều kiện và còn chỗ)
- `EV11`: Không còn trong hạn hủy

### 6.2. CLB & Đơn gia nhập (`CL01–CL08`, Trang 54–61)
- `CL01`: Đề xuất lập CLB đang chờ duyệt
- `CL02`: Đề xuất đã được duyệt (tạo CLB + cấp Manager cho người sáng lập)
- `CL03`: Đề xuất bị từ chối (kèm lý do)
- `CL04`: Không thể xử lý yêu cầu (xung đột dữ liệu → tải lại)
- `CL05`: Đơn gia nhập CLB đang chờ (chặn nộp trùng)
- `CL06`: Đã trở thành thành viên (`ACTIVE`)
- `CL07`: Đơn gia nhập bị từ chối (kèm lý do)
- `CL08`: Đơn đã được người quản lý khác xử lý (xung đột đồng thời → tải lại danh sách)

### 6.3. Công việc (`TK01–TK02`, Trang 62–63)
- `TK01`: Không thể giao cho người không còn là thành viên `ACTIVE` của CLB tổ chức
- `TK02`: Tư cách thành viên của người nhận đã thay đổi

### 6.4. Trợ lý AI (`AI01–AI05`, Trang 64–68) & Validation (`FORM01`, Trang 69)
- `AI01`: Đang truy xuất dữ liệu (non-blocking, vẫn điều hướng sang trang khác được)
- `AI02`: Chưa kết nối được nhà cung cấp (fallback sang tra cứu trực tiếp)
- `AI03`: Không có quyền truy cập dữ liệu (không leak tồn tại tài nguyên nội bộ)
- `AI04`: Chưa có dữ liệu phù hợp (empty state hợp lệ, không phải lỗi hệ thống)
- `AI05`: Nội dung lịch sử bị giới hạn khi quyền cũ đã thu hồi
- `FORM01`: Kiểm tra hợp lệ form sự kiện (thời gian kết thúc sau bắt đầu, sức chứa ≥ số đã đăng ký, focus error summary + inline field error)
