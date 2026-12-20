# Danh thiếp bạn bè – ứng dụng web (PWA)

Ứng dụng quản lý danh thiếp bạn bè, chia sẻ bằng **QR** hoặc **NFC**, dùng cho báo cáo môn Thiết kế giao diện người dùng.
Toàn bộ dữ liệu lưu trong trình duyệt (localStorage), không cần máy chủ hay cơ sở dữ liệu.

## Cấu trúc
| Tệp | Vai trò |
|---|---|
| `index.html` | Khung trang, thanh điều hướng (dưới cùng trên điện thoại, bên trái khi rộng ≥ 900 px) |
| `styles.css` | Bộ quy chuẩn giao diện: biến màu, kiểu chữ, khoảng cách, thành phần dùng chung, breakpoint |
| `app.js` | Toàn bộ màn hình và luồng: đăng nhập/đăng ký, tổng quan, danh bạ, danh thiếp, kết nối QR/NFC, xem trước, cài đặt |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA: cài lên màn hình chính, mở được khi ngoại tuyến |
| `vendor/qrcode.min.js` | Tạo mã QR (qrcode-generator 1.4.4, MIT) |
| `vendor/jsQR.min.js` | Đọc mã QR khi trình duyệt không có BarcodeDetector (jsQR 1.4.0, Apache-2.0); chỉ tải khi cần |

## Chạy thử trên máy
```
cd thu-muc-app
python -m http.server 8000
```
Mở http://localhost:8000. Camera dùng được trên `localhost`; NFC cần HTTPS và điện thoại Android.

## Đưa lên GitHub Pages (có HTTPS – cần cho camera, NFC, PWA, Lighthouse)
1. Tạo repository mới trên GitHub, tải toàn bộ các tệp trong thư mục này lên (giữ nguyên thư mục `vendor/` và `icons/`).
2. Vào **Settings → Pages**, mục *Source* chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, bấm Save.
3. Sau 1–2 phút, trang có địa chỉ dạng `https://<tên-tài-khoản>.github.io/<tên-repo>/`. Dùng địa chỉ này để thực nghiệm (Chương 4).

## Dùng nhanh
- Bấm **Dùng thử với tài khoản mẫu** (demo@danhthiep.vn / 123456) để có sẵn danh thiếp và 12 liên hệ.
- **Cài đặt → Công cụ thực nghiệm**: thêm 30 liên hệ mẫu; tạo mã QR hợp lệ / hết hạn / bị thu hồi / ngoài hệ thống (QR-01…QR-04 trong Bảng 4.4); xem và sao chép **nhật ký quét** kèm thời gian nhận mã (ms) cho Bảng 4.7, 4.8.
- Thử chia sẻ giữa hai máy: máy A mở **Kết nối → Mã của tôi**, máy B mở **Kết nối → Quét QR**.
- NFC: trên Android + Chrome, mở **Kết nối → NFC → Ghi danh thiếp vào thẻ** với thẻ NTAG213/215 trống, rồi dùng máy khác chọn **Đọc thẻ NFC**.

## Giới hạn của bản demo
- Không có máy chủ: tài khoản và danh bạ chỉ nằm trên trình duyệt đang dùng; việc thu hồi mã chỉ có hiệu lực trên trình duyệt đã thu hồi.
- Mã QR/NFC chứa liên kết kèm các trường người dùng cho phép chia sẻ (đã mã hóa base64), không chứa ảnh đại diện. Bản có máy chủ nên thay bằng mã định danh ngắn và tải dữ liệu từ máy chủ.
- Mật khẩu được băm SHA-256 kèm salt trên trình duyệt – chỉ phục vụ minh họa, không dùng cho hệ thống thật.
