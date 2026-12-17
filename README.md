# Bản tin pháp lý

Trang bản tin cá nhân gồm 4 chuyên mục: Văn Bản Pháp Lý (hằng ngày), Án lệ tuần, Thương vụ M&A, LS Group và E1.

- Nội dung nằm trong thư mục `data/` (mỗi bản một file JSON), được cập nhật tự động theo lịch.
- Trạng thái đã đọc đồng bộ qua Supabase bằng tài khoản của trang Nhật ký (lưu trong thông tin tài khoản, không cần bảng riêng).
- Mở trên điện thoại và chọn "Thêm vào Màn hình chính" để dùng như một ứng dụng.
- Chuyên mục riêng (LS Group và E1) được mã hóa AES-256-GCM trong `data/ls/*.enc`; chỉ mở được khi đăng nhập tài khoản đã lưu mã khóa. Công cụ: `tools/lscrypt.mjs` (khóa lấy từ biến môi trường `LS_KEY`, không lưu trong kho).

## Quy trình dự phòng miễn phí
- `.github/workflows/auto.yml` chạy lúc 10:00 giờ Việt Nam mỗi ngày trên GitHub Actions. Chuyên mục nào đến lịch mà chưa có bài trong ngày thì gọi Gemini 2.5 Flash (gói miễn phí, có tìm kiếm Google) để viết, kiểm tra từng link nguồn, loại ý có link hỏng, rồi lưu vào `data/`.
- Cần hai khóa bí mật trong Settings > Secrets and variables > Actions: `GEMINI_API_KEY` và `LS_KEY`. Thiếu `GEMINI_API_KEY` thì quy trình không làm gì.
- Hướng dẫn viết bài nằm trong `prompts/` (chuyên mục riêng được mã hóa).
