/*
  Khung "Biểu đồ / Bảng này cho biết gì?" của các trang báo cáo, chép từ tập câu mẫu của bản audit
  (Data/Bo luat/van_ban_giao_dien.json). **x** là chữ đậm; {tên} là chỗ trống điền lúc hiển thị.
*/

/** Điền {tên} trong câu mẫu; chỗ trống không có giá trị thì giữ nguyên. */
export function fillText(text: string, values: Record<string, string | number | null | undefined> = {}): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === null || value === undefined ? match : String(value);
  });
}

export interface Explanation {
  /** Ý nghĩa */
  meaning?: string;
  /** Dùng để */
  use?: string;
  /** Cách đọc */
  read?: string;
}

export const EXPLAIN = {
  twoWay: {
    meaning: 'Bên trái là số học phần có điểm lưu ý, bên phải là số học phần đạt trạng thái ổn định, đồng đều (chỉ ghi nhận khi khoảng tin cậy nằm hoàn toàn về phía ổn định của ngưỡng).',
    use: 'Theo dõi cả hai chiều: những học phần cần rà soát và những học phần đang ổn định để chia sẻ kinh nghiệm.',
    read: '"Chưa đủ căn cứ" là học phần so sánh được, chưa có điểm lưu ý, nhưng khoảng tin cậy chưa đủ hẹp để kết luận ổn định hoặc chỉ số nằm giữa hai ngưỡng (ví dụ mức khớp giữa {r_thap} và {r_cao}). "Không thể so sánh" là học phần không áp dụng được tiêu chí của dòng (như có dưới 2 lớp đủ điều kiện hoặc chưa có kỳ trước) và không tính vào tỷ lệ. Khi nhóm chưa đủ căn cứ còn lớn, không nên suy ra tỷ lệ chung toàn trường từ bảng này.',
  },
  schoolTrend: {
    meaning: 'Bốn biểu đồ thể hiện diễn biến các chỉ số chính của toàn trường qua các học kỳ đã nạp. Riêng mức độ khớp tính bằng trung vị của các lớp.',
    use: 'Theo dõi thay đổi sau khi áp dụng quy chế mới về đánh giá quá trình hoặc chương trình hỗ trợ học tập.',
    read: 'Độ dốc của đường thể hiện xu hướng tăng hoặc giảm. Di chuột vào từng điểm để xem giá trị của học kỳ đó.',
  },
  schoolMap: {
    meaning: 'Mỗi học phần được đặt theo hai trục: trục ngang là mức chênh **điểm quá trình** giữa các lớp, trục dọc là mức chênh **điểm thi** giữa các lớp (đã tính đến năng lực chung của sinh viên).',
    use: 'Định hướng rà soát: nhiều học phần lệch sang phải cần xem lại chuẩn chấm điểm quá trình (như dùng rubric chung), nhiều học phần lệch lên trên cần xem lại phương pháp giảng dạy.',
  },
  flaggedRate: {
    meaning: 'Phần trăm học phần của mỗi khoa / viện có điểm lưu ý trong học kỳ.',
    use: 'Xác định đơn vị cần ưu tiên tập huấn hoặc kiểm tra chuyên đề.',
    read: 'Nhãn bên phải thanh tách hai nhóm: **đủ ĐK** là học phần có từ 2 lớp được thống kê (so sánh được giữa các lớp), **chưa đủ** là học phần chỉ có 0–1 lớp. Nhóm chưa đủ điều kiện **không thể** có điểm lưu ý về chênh lệch giữa các lớp, nên khoa có nhiều học phần nhỏ thường có tỷ lệ thấp hơn. Để so sánh công bằng giữa các khoa, chọn phạm vi "Chỉ học phần đủ điều kiện so sánh". Khoa có ít học phần (dưới 10) thường có tỷ lệ dao động mạnh.',
  },
  spreadX: {
    meaning: 'Hệ thống ước lượng mức chênh điểm quá trình giữa các lớp trong từng học phần sau khi đã tính đến điểm thi. Khi gộp lên khoa / viện hay toàn trường, hệ thống dùng **trung vị** (vì nhiều học phần có độ tản bằng 0 và một số ít rất tản) kèm **tỷ lệ học phần có điểm lưu ý**. **Ví dụ:** tỷ lệ phương sai 0,10 nghĩa là khoảng 10% dao động điểm quá trình đến từ khác biệt giữa các lớp.',
    use: 'Theo dõi độ thống nhất của chuẩn chấm điểm giữa các lớp để xem xét áp dụng rubric chung. Lưu ý rằng đồng đều không đồng nghĩa chất lượng cao, vì các lớp có thể cùng chấm rộng hoặc cùng chấm chặt.',
    read: 'Thanh càng ngắn, các lớp càng đồng đều. Chữ bên phải thanh ghi trung vị và tỷ lệ học phần có điểm lưu ý. Di chuột vào thanh để xem số học phần.',
  },
  spreadY: {
    meaning: 'Hệ thống ước lượng mức chênh điểm thi giữa các lớp trong từng học phần sau khi đã tính đến năng lực chung của sinh viên. Khi gộp lên khoa / viện hay toàn trường, hệ thống dùng **trung vị** (vì nhiều học phần có độ tản bằng 0 và một số ít rất tản) kèm **tỷ lệ học phần có điểm lưu ý**. **Ví dụ:** tỷ lệ phương sai 0,10 nghĩa là khoảng 10% dao động điểm thi đến từ khác biệt giữa các lớp.',
    use: 'Theo dõi độ đồng đều kết quả thi giữa các lớp cùng học phần. Đồng đều không đồng nghĩa chất lượng cao, vì các lớp có thể có kết quả tương đương ở mức thấp hoặc cao.',
    read: 'Thanh càng ngắn, các lớp càng đồng đều. Chữ bên phải thanh ghi trung vị và tỷ lệ học phần có điểm lưu ý. Di chuột vào thanh để xem số học phần.',
  },
  schoolRepeat: {
    use: 'Đánh giá mức độ phổ biến của từng loại đặc điểm lặp lại trong toàn trường để định hướng bồi dưỡng hoặc chia sẻ kinh nghiệm.',
    read: 'Mỗi thanh là một loại đặc điểm, con số là số cặp giảng viên – học phần có đặc điểm lặp lại. Màu xanh mòng két và tím chỉ chiều lệch lên hoặc xuống.',
  },
  facultyDepartments: {
    meaning: 'Các chỉ số chính của từng bộ môn trong học kỳ đang xem. Tỷ lệ mất tư cách và tỷ lệ trượt tính gộp trên các lớp được thống kê, mức độ khớp là trung vị các lớp, mức chênh giữa các lớp là trung vị trên các học phần đủ điều kiện so sánh kèm tỷ lệ có điểm lưu ý.',
    use: 'Xác định bộ môn cần tổ chức sinh hoạt chuyên môn và trao đổi biện pháp điều chỉnh.',
  },
  facultyMap: {
    meaning: 'Vị trí từng học phần theo mức chênh điểm quá trình (trục ngang) và điểm thi (trục dọc) giữa các lớp.',
    use: 'Chọn học phần cần ưu tiên dự giờ, rà soát đề cương và bộ đề thi.',
    read: 'Học phần càng xa góc dưới bên trái thì các lớp càng chênh lệch nhiều.',
  },
  facultyFlagged: {
    meaning: 'Các học phần có điểm lưu ý trong học kỳ, kèm số học kỳ đã từng xuất hiện điểm lưu ý.',
    use: 'Lập kế hoạch kiểm tra chuyên đề, ưu tiên học phần có điểm lưu ý lặp lại qua nhiều kỳ.',
  },
  facultyRepeat: {
    meaning: 'Trong {cua_so} học kỳ gần nhất tính đến kỳ đang xem, một giảng viên có cùng đặc điểm ở cùng học phần từ 2 học kỳ trở lên và chiếm ít nhất một nửa số kỳ dạy học phần đó.',
    use: 'Phối hợp với bộ môn khi phân công giảng dạy và lập kế hoạch bồi dưỡng giảng viên.',
    read: '"Đang tiếp diễn" là đặc điểm có xuất hiện ở kỳ đang xem. Một phần trường hợp có thể do ngẫu nhiên, nhất là khi mới lặp lại ở 2 học kỳ.',
  },
  departmentClasses: {
    meaning: 'Số liệu từng lớp gồm sĩ số, tỷ lệ mất tư cách dự thi, tỷ lệ trượt do điểm thi, điểm trung bình và mức chênh so với kỳ vọng.',
    use: 'Hỗ trợ bộ môn trao đổi chuyên môn về cách chấm điểm quá trình giữa các giảng viên cùng dạy học phần.',
    read: 'Lớp ghi "Không đưa vào thống kê" là lớp có dưới {n} sinh viên đủ tư cách dự thi (không phải lớp bị hủy). Thanh nhỏ ở cột I7, I8 là khoảng tin cậy 95%. Chấm được tô đặc khi khác biệt có ý nghĩa thống kê sau hiệu chỉnh nhiều phép thử.',
  },
  departmentDumbbell: {
    meaning: 'Mỗi dòng là một lớp. Hình tròn là điểm quá trình trung bình (do giảng viên chấm), hình vuông là điểm thi trung bình (đề chung, chấm tập trung). Đoạn nối thể hiện khoảng chênh giữa hai loại điểm.',
    use: 'Nhận diện lớp có điểm quá trình cao hoặc thấp hẳn so với các lớp có điểm thi tương đương để bộ môn tìm hiểu nguyên nhân (cách đánh giá, đặc thù lớp hoặc yếu tố khác).',
    read: 'Đoạn nối càng dài thì điểm quá trình và điểm thi của lớp càng chênh nhau. Cần so sánh độ dài đoạn nối giữa các lớp với nhau.',
  },
  trendsCourses: {
    meaning: 'Mỗi dòng là một học phần, mỗi cột là một học kỳ, ô ghi các điểm lưu ý của học phần trong kỳ đó.',
    use: 'Nhận diện học phần có điểm lưu ý kéo dài để rà soát và theo dõi kết quả sau khi điều chỉnh ở các học kỳ tiếp theo.',
    read: 'Cột "Số học kỳ có điểm lưu ý" đếm kỳ có **bất kỳ** điểm lưu ý nào, cột cuối thống kê số kỳ theo **từng loại**. Bộ lọc "Mức độ lặp lại" tính theo loại điểm lưu ý đang chọn. Lưu ý: "đặc điểm lặp lại" (G1) chỉ áp dụng cho đặc điểm cấp lớp của giảng viên.',
  },
  trendsLecturers: {
    meaning: 'Mức chênh điểm quá trình so với kỳ vọng của các lớp do từng giảng viên dạy ở mỗi học phần qua các học kỳ (lấy trung bình nếu dạy nhiều lớp).',
    use: 'Phân biệt đặc điểm chỉ xuất hiện một kỳ với đặc điểm lặp lại qua nhiều học kỳ.',
    read: 'Màu thể hiện chiều chênh (cao hơn hoặc thấp hơn kỳ vọng), màu càng đậm chênh càng lớn, ô xám là gần 0. Cột "Xu hướng" hiển thị nhận xét tự động theo bộ luật E. Ô trống là học kỳ giảng viên không dạy học phần đó.',
  },
  trendsExam: {
    use: 'Theo dõi độ ổn định của bộ đề thi để hiệu chỉnh ngân hàng câu hỏi khi cần.',
    read: 'Số trong ngoặc là mức thay đổi điểm thi trung bình so với lần mở liền trước (có thể cách 6 tháng, 12 tháng hoặc hơn). Điểm lưu ý "Điểm thi thay đổi so với lần mở gần nhất" gắn vào **học kỳ sau** khi mức chênh từ {ng} điểm trở lên và có ý nghĩa thống kê. Thay đổi ở một kỳ chưa khẳng định bộ đề thiếu ổn định kéo dài.',
  },
} satisfies Record<string, Explanation>;

/** Hai câu dùng cho phần "Cách đọc" của bản đồ học phần, theo thang đang chọn. */
export const MAP_READING = {
  icc: 'Hai đường đứt là ngưỡng lưu ý về tỷ lệ phương sai lấy từ cấu hình, số học phần ở từng vùng ghi bên dưới biểu đồ. Vượt ngưỡng chưa đủ gắn điểm lưu ý nếu khác biệt giữa các lớp chưa có ý nghĩa thống kê. Chấm rỗng là học phần không phát hiện chênh lệch giữa các lớp.',
  tau: 'Hai đường đứt là trung vị của các học phần (không tính nhóm có độ tản bằng 0), chia biểu đồ thành 4 vùng với số lượng ghi bên dưới. Chấm rỗng là học phần không phát hiện chênh lệch giữa các lớp.',
};

/** "Điểm lưu ý của học phần và đặc điểm của lớp khác nhau thế nào?" (trang Cấp bộ môn). */
export const FLAG_VS_MARKER: [string, string][] = [
  ['Điểm lưu ý của học phần', 'Xét **tất cả các lớp gộp lại**. Ví dụ "điểm quá trình chênh lệch giữa các lớp" được ghi nhận khi cả học phần tản mát rõ, dù từng lớp chỉ chênh nhẹ.'],
  ['Đặc điểm lớp', 'Xét **từng lớp riêng** theo ngưỡng riêng. Ví dụ lớp phải chênh so với kỳ vọng từ {d1} điểm trở lên và có ý nghĩa thống kê mới ghi nhận "điểm quá trình cao/thấp hơn mức kỳ vọng".'],
  ['Vì sao có điểm lưu ý mà không có đặc điểm?', 'Thường gặp ba trường hợp: (1) nhiều lớp chênh nhẹ cộng dồn thành độ tản rõ ở cấp học phần, (2) cả học phần có mức khớp X–Y thấp nên không lớp nào tách biệt khỏi nhóm, (3) tỷ lệ trượt do điểm thi Y cao vốn không có đặc điểm cấp lớp tương ứng.'],
  ['Lưu ý', '"Liên quan" chỉ gợi ý thứ tự xem xét, **không phải** đặc điểm chính thức và không dùng đánh giá giảng viên.'],
];
