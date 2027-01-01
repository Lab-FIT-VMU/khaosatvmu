# Quy chuẩn ngôn ngữ giao diện tiếng Việt (VMU)

Áp dụng cho mọi màn hình, hộp thoại, thông báo lỗi, toast, tooltip, trạng thái trống, ghi chú báo cáo và tệp xuất dữ liệu của hệ thống Khảo sát & Đảm bảo chất lượng VMU (không áp dụng cho phần Phân tích điểm học phần trừ khi có yêu cầu riêng).

## 1. Bảng tên đối tượng duy nhất (không gọi lệch giữa các màn hình)

| Đối tượng | Tên chuẩn bắt buộc | Cấm trộn / ghi chú ranh giới |
|---|---|---|
| Đơn vị cấp khoa | `Khoa / Viện` (trong câu viết `khoa / viện`) | Không viết `khoa` cộc lốc, `khoa viện`, hay `đơn vị` khi đang chỉ riêng khoa/viện. Chỉ dùng `đơn vị` khi gộp chung nhiều cấp (lớp học phần, khóa ngành và khoa / viện). Ngoại lệ duy nhất: giữ nguyên tên cột Excel đầu vào như `"Tên khoa viện"` để không vỡ tệp nhập. |
| Ngành, khóa ngành, CTĐT | Tách rõ 3 khái niệm: `Ngành đào tạo`, `Khóa ngành` (gắn với một khóa, VD: K64), `Chương trình đào tạo` (viết tắt `CTĐT` chỉ khi đứng trong bảng hẹp) | Không trộn `chuyên ngành` khi dữ liệu là `ngành đào tạo` (riêng Thống kê tốt nghiệp giữ `chuyên ngành` theo đúng nguồn dữ liệu gốc của trường). |
| Cuộc khảo sát | `Đợt khảo sát` | Cấm `bài khảo sát`, `chiến dịch`, `cuộc khảo sát`, `phiếu đánh giá`. |
| Mẫu câu hỏi | `Bộ câu hỏi` (gồm các `mục` và `câu hỏi`) | Cấm `mẫu phiếu`, `bộ tiêu chí`. Chỉ dùng `tiêu chí` khi nói về nội dung đánh giá trong báo cáo điểm, không trộn `tiêu chí` và `câu hỏi` trong cùng một bảng. |
| Tờ phiếu và kết quả thu | `Phiếu khảo sát` (khi làm bài) và `phiếu` / `phiếu đã thu` / `phiếu hợp lệ` / `phiếu không hợp lệ` (khi thống kê) | Cấm `lượt trả lời`, `phiếu trả lời`, `phiếu phản hồi`, `bài làm`. Chỉ dùng `phản hồi` trong cụm `tỷ lệ phản hồi`. |
| Lớp học phần | `Lớp học phần` (chỉ rút gọn `lớp` khi đã có `lớp học phần` ngay trước đó trong cùng câu/khối) | Cấm `lớp HP`, `nhóm lớp`. |
| Người điền phiếu | Nêu đúng đối tượng: `sinh viên` (khảo sát học phần, CTĐT) hoặc `giảng viên` (khảo sát giảng viên); chỉ dùng `người tham gia khảo sát` khi dùng chung cả 3 loại | Cấm `người học`, `người trả lời`, `người` cộc lốc. |
| Tài khoản và phân quyền | `Tài khoản` (email đăng nhập) và `Hồ sơ làm việc` (vai trò kèm phạm vi công tác) | Không gọi lẫn `người dùng`, không viết `hồ sơ` cộc lốc ở chỗ dễ nhầm với hồ sơ giảng viên. |
| Đường dẫn & thành phần UI | `Đường dẫn`, `chức năng`, `màn hình`, `thẻ` (hoặc `mục`) | Cấm `link`, `liên kết`, `module`, `tab` trên giao diện người dùng cuối. |

## 2. Quy chuẩn đơn vị đo

- Mọi con số, ngưỡng, kết quả đếm đều phải gắn đơn vị rõ ràng: `phiếu`, `lớp học phần`, `sinh viên`, `giảng viên`, `học phần`, `khóa ngành`, `bộ môn`, `khoa / viện`, `điểm` (hoặc `điểm / 5`), `%`, `MB`, `dòng`, `mục`, `câu hỏi`.
- Không ghi câu cụt thiếu chủ thể và đơn vị (ví dụ: không viết `"Dưới 3,500 điểm"`, `"Thuộc 3 người"`, `"12 chưa đủ"` mà phải viết rõ `"Lớp học phần có điểm trung bình dưới 3,500 điểm"`, `"Chưa gắn tài khoản của 3 giảng viên"`, `"12 lớp học phần chưa đủ điều kiện tính điểm"`).

## 3. Khung ngữ pháp theo từng loại vị trí giao diện

1. **Nhãn cột, nút bấm, mục chọn, bộ lọc**: dùng cụm danh từ hoặc bắt đầu bằng động từ cụ thể (`Lưu thay đổi`, `Công bố kết quả`, `Nhập từ Excel`), không đặt dấu chấm cuối câu, không dùng `OK` hay `Xác nhận` chung chung.
2. **Thông báo lỗi, toast kết quả, cảnh báo, hộp thoại xác nhận**: bắt buộc viết câu hoàn chỉnh có **chủ ngữ, vị ngữ, đối tượng cụ thể và đơn vị** (nếu có số). Nêu thẳng sự việc và bước xử lý tiếp theo; không dùng câu cụt thiếu chủ ngữ, không dùng mẫu dịch máy (`... thất bại`, `Vui lòng thử lại sau`, `Máy chủ gặp lỗi khi xử lý yêu cầu`, `thực hiện thao tác này`).
3. **Trạng thái trống (empty state)**: viết câu đầy đủ nêu rõ đối tượng đang trống theo ngữ cảnh hiện tại và hướng dẫn bước tiếp theo (tránh câu chung chung `"Chưa có dữ liệu"`).
4. **Chú thích nghiệp vụ, tooltip, giải thích công thức**: viết đủ chủ ngữ - vị ngữ bằng giọng cán bộ Phòng Đảm bảo chất lượng giải thích mạch lạc, tránh giọng AI thuyết giảng (`phản ánh`, `cho thấy`, `giúp nhận diện`, `cần theo dõi sát`, `mang tính`).
5. **Trang đăng nhập và phiếu khảo sát công khai**: lịch sự, tự nhiên, xưng `bạn` nhất quán, không trộn `Thầy/Cô`, `Anh/Chị`, `bạn` trong cùng một luồng.

## 4. Chính tả, dấu câu và kiểm tra tự động

- Thống nhất kiểu bỏ dấu thanh mới: `khóa`, `xóa`, `hủy`, `tùy`, `hòa` (không dùng `khoá`, `xoá`, `huỷ`, `tuỳ`, `hoà`).
- Không dùng ngoặc kép cong (`“...”`), không dùng dấu chấm phẩy (`;`) để nối câu trong giao diện, không dùng gạch ngang dài (`—`) để chèn giải thích, không đặt dấu phẩy trước `và` / `hoặc`.
- Không dùng Title Case kiểu tiếng Anh cho tiêu đề, nhãn cột hay nút tiếng Việt (chỉ viết hoa chữ cái đầu câu và danh từ riêng).
- Dùng skill `vietnamese` (`modes/ui.md`) và `ux-copy` khi soạn mới hoặc rà giao diện.
- Kiểm tra tự động trước khi hoàn tất:
  - `node "C:\Users\ADMIN\.gemini\config\skills\vietnamese\scripts\vi.mjs" check --domains education --glossary .agents/glossary/vmu-ui.tsv`
  - `node scripts/check-vi-copy.mjs`
