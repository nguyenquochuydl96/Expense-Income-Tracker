# Google Apps Script Web App API

Mã nguồn `apps-script/Code.gs` dùng để triển khai Web App API trên Google Sheets cho ứng dụng Heo & Mèo Finance.

## Hướng dẫn cài đặt:
1. Mở Google Sheet -> **Tiện ích mở rộng (Extensions)** -> **Apps Script**.
2. Dán toàn bộ nội dung từ tệp `apps-script/Code.gs` vào.
3. Cấu hình khóa bí mật bắt buộc: mở **Cài đặt dự án (Project Settings)** -> **Thuộc tính tập lệnh (Script properties)** -> thêm khóa `API_SECRET_KEY` với giá trị chuỗi ngẫu nhiên tối thiểu **32 ký tự** (không dán khóa vào mã nguồn `Code.gs`).
4. Bấm **Triển khai (Deploy)** -> **Tùy chọn triển khai mới (New deployment)** (hoặc **Quản lý triển khai -> Phiên bản mới** khi cập nhật).
5. Chọn loại **Ứng dụng web (Web app)**:
   - Thực thi dưới dạng: **Tôi (Me)**
   - Ai có quyền truy cập: **Bất kỳ ai (Anyone)**
6. Sao chép URL ứng dụng web và nhập cùng `API_SECRET_KEY` vào tab **"Đồng bộ"** trên ứng dụng Heo & Mèo Finance.
