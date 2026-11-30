# SCMS V1 — Design Foundation & Component Tokens

> Chuẩn hóa từ `UI_UX/SCMS_Foundation.pdf` (6 trang) — Thiết kế V1 • Dữ liệu mẫu chỉ dùng minh họa.
> Nguyên tắc thiết kế: **Rõ ngữ cảnh CLB. Rõ hành động. Rõ trạng thái.**

---

## 1. Typography, Spacing & Breakpoints (Trang 1)

| Hạng mục | Giá trị chuẩn |
|---|---|
| **Font family** | `Be Vietnam Pro` |
| **Type scale (px)** | `12` · `14` · `16` · `20` · `30` · `44` |
| **Spacing scale (px)** | `4` · `8` · `12` · `16` · `24` · `32` · `48` |
| **Breakpoints** | Desktop: `1440 px` · Tablet: `768–1023 px` · Mobile: `390 px` |
| **Border radius (px)** | `8` · `12` · `16` |
| **Elevation / Shadow** | Chỉ dùng cho dialog/modal; **không** phủ bóng mọi card |

---

## 2. Color Tokens (Trang 1)

| Token | Hex | Vai trò |
|---|---|---|
| `brand` | `#0F766E` | Màu thương hiệu chính, CTA primary, active state |
| `ink` | `#172B36` | Văn bản chính, tiêu đề |
| `soft` | `#E6F4F1` | Nền nhấn nhẹ / highlight theo brand |
| `warningSoft` | `#FEF9C3` | Nền cảnh báo / trạng thái chờ |
| `dangerSoft` | `#FEF3F2` | Nền lỗi / hành động hủy hoặc từ chối |
| `surface` | `#FFFFFF` | Nền card, panel, dialog |

---

## 3. Component States (Trang 1–6)

### 3.1. Buttons (Trang 1–4)
Mỗi nhóm nút gồm 5 trạng thái chuẩn: `Default`, `Hover`, `Focus`, `Loading / Disabled`, `Active`:
- **Primary Button** (Trang 2): `"Tiếp tục"` — khi đang xử lý hiển thị `"Đang xử lý…"` và khóa thao tác lặp.
- **Secondary Button** (Trang 3): `"Xem chi tiết"` — khi đang xử lý hiển thị `"Đang xử lý…"`.
- **Danger / Destructive Button** (Trang 4): `"Xác nhận hủy"` — khi đang xử lý hiển thị `"Đang xử lý…"`.

### 3.2. Form Input States (Trang 5)
Ví dụ chuẩn với trường `"Email sinh viên"` (`sinhvien@example.edu.vn`):
1. **Default / Filled**: Nhãn `"Email sinh viên"`, giá trị `sinhvien@example.edu.vn`.
2. **Focus**: Viền focus rõ ràng quanh input.
3. **Error**: Thông báo lỗi inline ngay dưới trường: `"Email chưa đúng định dạng"`.
4. **Disabled / Read-only**: Giữ nhãn và giá trị rõ ràng, không cho chỉnh sửa.

### 3.3. Status Badges (Trang 6)
- `Chờ xét duyệt` (Pending)
- `Đã duyệt` (Approved)
- `Từ chối` (Rejected)
- `Công khai` (Public)
