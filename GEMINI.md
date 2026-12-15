# Project Rules & Context: Heo & Mèo Finance (Expense-Income-Tracker)

> ## CẤM GHI DỮ LIỆU GOOGLE SHEET PRODUCTION
> - Tuyệt đối không gửi request ghi (`add`, `update`, `delete`, `append`, `updateCheckTienWallets`, `doPost`) tới URL Google Apps Script/Google Sheet thật (`script.google.com/macros/s/...`) để test, smoke test hay kiểm tra thử — kể cả khi dự định xóa lại.
> - Unit test, E2E, Playwright, Node script và curl chỉ dùng mock/seed local; không được đụng Google Sheet production.
> - Khi cần xác minh đồng bộ thật, chỉ hướng dẫn chủ máy tự thao tác trên app; không tự tạo giao dịch test.

Dự án này là ứng dụng web quản lý thu chi cá nhân tích hợp Google Sheets API và Firebase Auth.

## Bắt buộc đọc khi bắt đầu phiên làm việc
1. Đọc `PROJECT.md` để nắm kiến trúc và các quy tắc tính tiền hiện hành.
2. Tuân thủ cẩm nang `UI_UX_AND_DEV_GUIDE.md` về tiêu chuẩn UI/UX Tailwind v4 và kỷ luật kiểm thử trước khi commit.

## Quy tắc tài chính hiện hành
- Chu kỳ BE Corp: ngày 26 tháng trước đến ngày 25 tháng này.
- Chu kỳ sao kê Credit: ngày 20 tháng trước đến ngày 19 tháng này.
- Check tiền: Tiền lý thuyết phải còn = Total Remain của ngân sách lũy kế đến tháng chọn + Credit chưa thanh toán trong chu kỳ 20–19.

## Quy tắc thiết kế UI/UX & Kỷ luật Code
- **Bảng màu:** Trung tính sạch (Slate/Gray), Xanh ngọc (Emerald) cho thu nhập/tài sản dương, Đỏ (Rose) cho chi tiêu/cảnh báo.
- **Tiện ích class:** Ghép class động bằng điều kiện rõ ràng; không tham chiếu `src/utils/cn.ts` vì file này không tồn tại.
- **Kỷ luật phát triển:** Lên kế hoạch rõ ràng trước khi sửa code; kiểm tra `tsc --noEmit`, unit, E2E, build và `git diff --check` trước khi commit.

## Quy tắc làm việc & Git
1. **Phối hợp song song với Agent Hermes:**
   - Dự án được phát triển song song giữa Antigravity (trên Windows local) và Hermes (trên Linux server).
   - Trước khi sửa bất kỳ file nào: kiểm tra `git rev-parse --short HEAD` và `git status --short`; chỉ pull khi working tree sạch và cần đồng bộ remote.
   - Sau khi hoàn thành và kiểm tra: chỉ commit/push khi nhiệm vụ cho phép.
2. **Ngôn ngữ giao tiếp:** User sử dụng tiếng Việt. Giải thích ngắn gọn, rõ ràng, dễ hiểu.
3. **Môi trường:**
   - Framework: React 19 + Vite 8 + TypeScript + Tailwind CSS 4.
   - Nếu cần chạy local build / dev server trên Windows: Sử dụng Node.js (cài qua `winget install OpenJS.NodeJS.LTS` nếu chưa có).
