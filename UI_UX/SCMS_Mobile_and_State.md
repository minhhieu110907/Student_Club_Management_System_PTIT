# SCMS V1 — Mobile Layout & Interaction States

> Chuẩn hóa từ `UI_UX/SCMS_Mobile_and_State.pdf` (26 trang) — Breakpoint Mobile `390 px`.

---

## 1. Màn hình Mobile chính (Trang 1–6, 23)

| Trang | Màn hình | Thành phần & Ghi chú thiết kế |
|---|---|---|
| **1** | **Khám phá sự kiện** | Header `SCMS` + `Menu`; ô tìm kiếm `"Tìm sự kiện hoặc CLB"`; card sự kiện (`Workshop Backend`, `CLB Công nghệ · Công khai`, `26/10/2026 · Còn chỗ`, nút `Xem chi tiết`); sự kiện nội bộ (`Sinh hoạt thành viên`, `Nội bộ CLB Nhiếp ảnh`, `"Chỉ dành cho thành viên đang hiệu lực."`); thanh điều hướng dưới: `Khám phá · Của tôi · Công việc · AI`. |
| **2** | **Chi tiết sự kiện** | Header `SCMS` + `Menu`; tiêu đề `Workshop Backend`, `CLB Công nghệ · Công khai`; khối `Thông tin sự kiện` (`26/10/2026 · 14:00–16:00`, `Giờ Việt Nam`, `Địa điểm: Cơ sở trường`); trạng thái `Còn chỗ` (`"Chỗ được xác nhận sau khi đăng ký thành công."`); CTA `Đăng ký tham dự`. |
| **3** | **Sự kiện của tôi** | Card `Workshop Backend`, badge `Đã đăng ký`, nhắc `"Xem thời hạn hủy tại chi tiết sự kiện."`, nút `Hủy đăng ký`. Ghi chú nghiệp vụ: đăng ký công khai vẫn giữ khi rời CLB. |
| **4** | **Công việc của tôi** | Card task `Soạn nội dung chương trình` (`Workshop Backend`), `Trạng thái: Cần làm`, nút `Bắt đầu công việc`. **Quy tắc mobile:** cập nhật bằng nút; không yêu cầu kéo thả trên màn hình nhỏ. |
| **5** | **Trợ lý SCMS** | Luồng chat hỏi đáp (`"Tôi đã đăng ký sự kiện nào?"` → `"Bạn đã đăng ký Workshop Backend."`), kèm trích dẫn `Nguồn hệ thống: Sự kiện của tôi`, thời điểm truy xuất `GMT+7`, nhãn `AI tổng hợp`, link `Mở sự kiện của tôi`, input `"Nhập câu hỏi…"` + nút `Gửi câu hỏi`. |
| **6** | **Đơn của tôi** | Danh sách đơn dọc: `Thành lập CLB mới` (`Chờ xét duyệt`), `Gia nhập CLB Công nghệ` (`Chờ xét duyệt`), `Gia nhập CLB Nhiếp ảnh` (`Đã duyệt`). |
| **23** | **Menu điều hướng Mobile** | Drawer/Sheet `Không gian cá nhân` (`Sinh viên · Vai trò trong CLB được kiểm tra riêng.`) với 5 mục: `Khám phá sự kiện`, `Sự kiện của tôi`, `Công việc của tôi`, `Đơn của tôi`, `Trợ lý AI`. |

---

## 2. Thư viện trạng thái Feedback, Empty, Error & Confirm Dialog (Trang 7–22, 24–26)

| Trang | Trạng thái / Modal | Tiêu đề | Thông điệp & Hành động |
|---|---|---|---|
| **7** | Thành công (Đăng ký) | `Đăng ký thành công` | `Workshop Backend đã được thêm vào sự kiện của bạn.` → `Xem sự kiện của tôi` |
| **8** | Lỗi hết chỗ | `Sự kiện đã hết chỗ` | `Chỗ cuối vừa được người khác đăng ký. Không có danh sách chờ.` → `Khám phá sự kiện khác` |
| **9** | Không thể đăng ký | `Không thể đăng ký` | `Sự kiện đã đóng đăng ký hoặc đã bị hủy. Tải lại thông tin để kiểm tra.` → `Tải lại sự kiện` |
| **10** | Lỗi phân quyền | `Bạn không có quyền` | `Quyền truy cập đã thay đổi. Không hiển thị thông tin nội bộ tại đây.` → `Về không gian cá nhân` |
| **11** | Trạng thái rỗng | `Chưa có hoạt động` | `Khám phá CLB hoặc sự kiện để bắt đầu.` → `Khám phá ngay` |
| **12** | Lỗi kết nối / tải | `Không tải được dữ liệu` | `Kiểm tra kết nối và thử lại. Các thay đổi chưa được xác nhận thành công.` → `Thử lại` |
| **13** | Lỗi AI | `AI chưa thể trả lời` | `Truy vấn chưa hoàn tất. Bạn có thể xem trực tiếp dữ liệu tại trang sự kiện hoặc công việc.` → `Xem công việc của tôi` |
| **14** | Xung đột xử lý đơn | `Đơn đã được xử lý` | `Một người quản lý khác đã xử lý đơn. Hệ thống sẽ tải trạng thái hiện tại.` → `Tải lại đơn` |
| **15** | Xác nhận hủy đăng ký | `Xác nhận hủy đăng ký` | `Chỉ tiếp tục nếu còn trong thời hạn. Chỗ sẽ được trả lại khi hủy thành công.` → `Xác nhận hủy` / `Quay lại` |
| **16** | Duyệt đơn thành công | `Duyệt đơn thành công` | `Membership đã được tạo. Sinh viên có thể truy cập nội dung được cấp quyền.` → `Quay lại danh sách` |
| **17** | Thành lập CLB thành công | `Thành lập CLB thành công` | `CLB đã được tạo. Đề xuất cấp Manager ban đầu cho người sáng lập.` → `Quay lại yêu cầu` |
| **18** | Giao task thành công | `Đã giao công việc` | `Thành viên có thể xem và cập nhật công việc được giao.` → `Xem danh sách công việc` |
| **19** | Hủy đăng ký thành công | `Hủy đăng ký thành công` | `Đăng ký chuyển sang đã hủy. Bạn có thể đăng ký lại nếu đủ điều kiện và còn chỗ.` → `Xem sự kiện của tôi` |
| **20** | Xác nhận công bố | `Xác nhận công bố` | `Sự kiện sau khi công bố có thể nhận đăng ký trong thời gian đã chọn.` → `Công bố` / `Quay lại` |
| **21** | Nhập lý do từ chối | `Lý do từ chối` | `Nhập lý do cụ thể để sinh viên biết cần điều chỉnh nội dung nào.` + textarea → `Xác nhận từ chối` / `Quay lại` |
| **22** | Đang tải | `Đang tải` | `Đang lấy dữ liệu. Nút gửi đang tạm khóa để tránh thao tác lặp.` → `Đang xử lý…` |
| **24** | Dialog hủy (Mobile) | `Hủy đăng ký?` | `Workshop Backend` — `Chỉ tiếp tục nếu hệ thống còn cho phép hủy.` → `Xác nhận hủy` / `Giữ đăng ký` |
| **25** | Đã hủy đăng ký (Mobile) | `Đã hủy đăng ký` | `Bạn có thể đăng ký lại nếu còn đủ điều kiện và sự kiện còn chỗ.` → `Về sự kiện của tôi` |
| **26** | Validation & A11y | `Kiểm tra thông tin` | `Email chưa đúng định dạng.` (`Nhập địa chỉ email hợp lệ.`). **Handoff:** focus vào error summary sau gửi; liên kết lỗi tới field; dialog giữ và khôi phục focus. |
