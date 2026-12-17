# Bản tin pháp lý

Trang bản tin cá nhân gồm 4 chuyên mục: Luật và nghị định (hằng ngày), Án lệ tuần, Thương vụ M&A, LS Group và E1.

- Nội dung nằm trong thư mục `data/` (mỗi bản một file JSON), được cập nhật tự động theo lịch.
- Trạng thái đã đọc đồng bộ qua Supabase bằng tài khoản của trang Nhật ký (lưu trong thông tin tài khoản, không cần bảng riêng).
- Mở trên điện thoại và chọn "Thêm vào Màn hình chính" để dùng như một ứng dụng.
- Chuyên mục riêng (LS Group và E1) được mã hóa AES-256-GCM trong `data/ls/*.enc`; chỉ mở được khi đăng nhập tài khoản đã lưu mã khóa. Công cụ: `tools/lscrypt.mjs` (khóa lấy từ biến môi trường `LS_KEY`, không lưu trong kho).
