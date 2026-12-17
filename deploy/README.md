# Phát hành lên VPS

Push hoặc mở PR vào `master` chạy kiểm tra build. Phát hành do người vận hành chạy thủ công từ
workflow **Deploy** trên `master`, với environment `production`. Workflow lấy đúng SHA đã qua
kiểm tra. VPS cần Bash, Git, Docker Compose hỗ trợ `up --wait`, Python 3 và `flock`. Cấu hình
`.env` và `docker-compose.override.yml` tại VPS được giữ lại.
Nếu dùng `FRONTEND_PROXY_SUBNET` ngoài subnet mặc định, đặt `FRONTEND_PROXY_API_IP` và
`FRONTEND_PROXY_IP` thành hai địa chỉ khác nhau trong subnet đó. IP frontend được API tin cậy để
đọc header chuyển tiếp. IP riêng của API tránh Docker cấp nhầm IP đó khi khởi động cùng lúc.

## Tra IP của một lượt nộp phiếu

Tra theo mã phiếu trong PostgreSQL (thay `123` bằng mã cần kiểm tra).

```sql
SELECT replace("RequestId"::text, '-', '') AS request_id
FROM "SurveyResponseOrigin" WHERE "ResponseId" = 123;
```

Trên VPS, đặt `request_id` bằng kết quả trên rồi tra log trong volume của frontend.

```bash
docker compose exec -T frontend sh -c 'cat /var/lib/survey-log/submissions-*.jsonl' |
  jq -c --arg id "$request_id" 'select(.request_id == $id)'
```

Trường `ip` là IP gốc mà proxy tin cậy xác định, `time` là giây Unix có phần mili giây.
Nếu VPS có proxy ngoài, đặt `FRONTEND_EDGE_PROXY_IP` bằng IP kết nối của proxy đó và cấu hình
proxy ngoài ghi IP kết nối vào cuối `X-Forwarded-For`. Giới hạn quyền đọc log cho người vận hành.
Volume `survey_origin_logs` giữ file theo ngày qua các lần thay container. Hạn mặc định là
90 ngày, chỉnh `SURVEY_ORIGIN_RETENTION_DAYS` trong .env rồi tạo lại API và frontend.
Nginx dọn file cũ hàng giờ theo ngày ghi cuối; API dọn dấu đối chiếu theo thời điểm nộp mỗi
6 giờ, kể cả phiếu đã xóa mềm. Bản sao lưu mới của release bỏ qua dữ liệu bảng đối chiếu.
Áp cùng hạn lưu cho bản sao log bên ngoài và bản dump cũ. Kiểm tra access log, error log
và thời hạn lưu ở proxy ngoài. Phiếu cũ hoặc lượt đi thẳng vào API có thể thiếu log tương ứng.

## Tài khoản cơ sở dữ liệu

Workflow Deploy tự tạo ba mật khẩu ngẫu nhiên riêng trong .env hiện tại. Với cài mới
hoặc nâng cấp thủ công, chạy `python3 deploy/init-runtime-passwords.py` trong thư mục
Compose trước khi khởi động. Giữ các mật khẩu đã cấp cho những lần cập nhật tiếp theo.
Đặt khóa `SurveyTicket__SigningKey` ngẫu nhiên riêng cho production (ít nhất 32 ký tự).
Tránh đổi khóa đang hợp lệ vì việc xoay khóa làm mất khả năng so khớp dấu giữa hai thời kỳ.

`db-migrate` áp migration, sau đó `db-roles` cấp quyền. Hai job dùng tài khoản quản trị
và thoát trước khi API phục vụ. API dùng `vmu_api`, worker cảm xúc dùng `vmu_sentiment`.
Worker điểm dùng `grade_worker` hoặc DSN riêng đã cấu hình trong `GRADE_WORKER_DATABASE`.
Nếu giữ DSN cũ, xác nhận tài khoản đó chỉ có quyền cần cho phân tích điểm.
Sau lần nâng cấp đầu tiên, tạo lại cả worker thường trực hoặc khởi động lại systemd unit
đang dùng để tiến trình cũ ngừng giữ thông tin đăng nhập quản trị.

## Kiểm tra trước khi phát hành

- Thử đăng nhập Google trên tên miền HTTPS của môi trường đích. Xác nhận callback về đúng tên
  miền và tài khoản có thể mở trang theo vai trò.
- Dùng đợt khảo sát thử trên staging để chạy [load test](../scripts/load_test_survey.py).
  Script nộp phiếu và tạo dữ liệu. Ghi số lượt gửi thành công, p95, 5xx, RAM và số kết nối
  PostgreSQL ở tải dự kiến. Kiểm tra cả lượt mở dồn và lượt gửi rải như lịch khảo sát.
- Xác nhận bản sao lưu PostgreSQL có thể nạp vào một PostgreSQL cách ly. Giữ bản sao riêng của
  hai volume `survey_form_assets`, `audit_grade_data` và khóa mã hóa điểm theo quy trình vận hành.
  Lịch phát hành nên tránh lúc worker đang tính một lượt.

## Cách workflow cập nhật

Script giữ lại image đang chạy của API, frontend và audit, cùng image của các worker nếu đã có.
Nó build lần lượt cả năm image, ghi dump PostgreSQL định dạng custom và kiểm tra mục lục dump
trước khi thay container. Hai job áp migration và cấp quyền. Compose chờ health check qua nginx và audit
trước khi chuyển tag mặc định sang bản mới. Thư mục được in trong log với nhãn `Release files`,
mặc định nằm dưới `~/.local/state/khaosatvmu/releases`, chỉ dành cho tài khoản triển khai.

Worker sentiment theo timer dùng image mới ở lượt kế tiếp. Nếu VPS đang chạy grade worker hoặc
sentiment daemon thường trực, đợi lượt hiện tại xong rồi khởi động lại unit đang dùng và kiểm tra
journal. Chỉ dùng unit đã được cấu hình trên VPS.

```bash
sudo systemctl try-restart khaosatvmu-grade-analysis.service
sudo systemctl try-restart khaosatvmu-sentiment-daemon.service
```

## C?p nh?t PostgreSQL v? pgAdmin

Sau khi workflow **Deploy** th?nh c?ng, ch?y c?c l?nh d??i ??y tr?n VPS trong c?a s? b?o tr? ??
th?ng nh?t. X?c nh?n b?n dump c?a l?n ph?t h?nh ??c ???c, ki?m tra image trong
`docker compose --profile tools config --images` v? l?u ID image PostgreSQL ?ang ch?y tr??c khi thay.
PostgreSQL s? ng?t k?t n?i trong l?c Compose t?o l?i container. C?c l?nh d?ng volume hi?n t?i.

```bash
docker compose build --pull db
docker compose up -d --no-deps --no-build --wait db
docker compose exec -T db postgres --version
```

N?u VPS ?ang d?ng profile `tools`, c?p nh?t pgAdmin sau khi PostgreSQL ?? s?n s?ng. L?u ID image c? v?
sao l?u volume `pgadmin_data` theo quy tr?nh v?n h?nh tr??c khi c?p nh?t.

```bash
docker compose --profile tools build --pull pgadmin
docker compose --profile tools up -d --no-deps --no-build pgadmin
```

Ki?m tra ??ng nh?p v? truy v?n tr?n m?y ch? sau c?p nh?t. N?u ph?i quay lui PostgreSQL ho?c pgAdmin,
d?ng image c? ?? ghi nh?n c?ng b?n sao l?u ph? h?p. L?nh `rollback-app` ? d??i ch? quay lui ?ng d?ng.

## Quay lui

Nếu health check thất bại, workflow dừng và giữ lại thư mục phát hành cùng các image cũ. Với
migration tương thích với phiên bản ứng dụng trước, có thể quay lui ứng dụng từ chính thư mục repo
trên VPS.

```bash
bash deploy/release.sh rollback-app /duong-dan/thu-muc-phat-hanh
```

Lệnh đưa API, frontend và audit về image cũ, đợi health check rồi khôi phục tag của worker và
checkout commit trước phát hành. PostgreSQL tiếp tục dùng dữ liệu hiện tại. Lặp lại bước khởi động
lại worker thường trực khi đã rảnh. Nếu schema cần khôi phục, trước hết nạp `postgres.dump` vào
CSDL cách ly và đối chiếu dữ liệu phát sinh kể từ thời điểm dump trước khi chọn phương án phục hồi.
