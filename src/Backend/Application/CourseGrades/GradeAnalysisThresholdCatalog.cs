using Domain;

namespace Application.CourseGrades;

/// <summary>
/// Một ngưỡng của bộ luật D, E với giá trị mặc định. Giá trị đang dùng nằm ở bảng
/// GradeAnalysisThresholds; danh mục này chỉ để khởi tạo dòng mới và khôi phục mặc định.
/// </summary>
public sealed record GradeAnalysisThresholdDefinition(
    string Code,
    string GroupCode,
    short SortOrder,
    string DisplayName,
    string Description,
    string RuleReference,
    string ValueType,
    GradeAnalysisThresholdValue DefaultValue,
    decimal? MinValue,
    decimal? MaxValue,
    string? Unit);

public sealed record GradeAnalysisThresholdValue(decimal? Numeric, bool? Boolean, IReadOnlyList<string>? TextList);

/// <summary>
/// 33 ngưỡng của tham_so_chi_so.json trong module audit (không gồm nhóm màu sắc, vì màu là quy
/// tắc giao diện M1–M5). Mã giữ đúng tên JSON để worker Python đọc ts["..."] như cũ. Mặc định
/// bằng đúng giá trị đang chạy của bản audit ngày 01/11/2026.
/// </summary>
public static class GradeAnalysisThresholdCatalog
{
    public static readonly IReadOnlyDictionary<string, string> GroupNames = new Dictionary<string, string>
    {
        ["pham_vi"] = "Phạm vi học phần",
        ["co_mau"] = "Cỡ mẫu tối thiểu",
        ["nang_luc_nen"] = "Năng lực nền của sinh viên",
        ["kiem_dinh"] = "Kiểm định thống kê",
        ["dau_hieu_lop"] = "Ngưỡng đặc điểm cấp lớp",
        ["co_hoc_phan"] = "Ngưỡng điểm lưu ý của học phần",
        ["co_giang_vien"] = "Lặp lại qua nhiều học kỳ",
        ["goi_y_ho_so"] = "Gợi ý đọc hồ sơ lớp (bộ luật E)",
    };

    public static readonly IReadOnlyList<GradeAnalysisThresholdDefinition> All =
    [
        new GradeAnalysisThresholdDefinition("tu_khoa_loai_hp", "pham_vi", 1, "Từ khóa tên học phần bị loại khỏi phân tích",
            "Loại học phần có tên chứa từ khóa trong danh sách (để trống nếu phân tích mọi học phần thi đề chung).",
            "D-L2", GradeAnalysisThresholdValueTypes.TextList, List(), null, null, null),
        new GradeAnalysisThresholdDefinition("ds_ma_hp_loai_tru", "pham_vi", 2, "Mã học phần bị loại khỏi phân tích",
            "Danh sách mã học phần loại trừ bổ sung khỏi phạm vi phân tích.",
            "D-L2", GradeAnalysisThresholdValueTypes.TextList, List(), null, null, null),
        new GradeAnalysisThresholdDefinition("gop_ma_hp_hau_to", "pham_vi", 3, "Gộp mã đuôi H/E với mã gốc thành một học phần",
            "Gộp các lớp mã đuôi H/E với học phần cùng mã số gốc khi thi chung bộ đề.",
            "D-L3", GradeAnalysisThresholdValueTypes.Boolean, Bool(true), null, null, null),
        new GradeAnalysisThresholdDefinition("so_sv_toi_thieu_lop", "co_mau", 1, "Số sinh viên tối thiểu để một lớp được đưa vào thống kê",
            "Chỉ đếm sinh viên đủ tư cách dự thi (điểm quá trình từ 4 trở lên). Lớp dưới mức này được ghi là \"không đưa vào thống kê\".",
            "D-Đ1", GradeAnalysisThresholdValueTypes.Integer, Number(15m), 3m, null, "sinh viên"),
        new GradeAnalysisThresholdDefinition("so_sv_tin_cay_thap", "co_mau", 2, "Ngưỡng gắn nhãn \"ít sinh viên (đọc thận trọng)\"",
            "Lớp có số sinh viên dưới ngưỡng này vẫn được thống kê nhưng gắn nhãn lưu ý do cỡ mẫu nhỏ.",
            "D-Đ2", GradeAnalysisThresholdValueTypes.Integer, Number(30m), 4m, null, "sinh viên"),
        new GradeAnalysisThresholdDefinition("so_lop_toi_thieu_hp", "co_mau", 3, "Số lớp tối thiểu để so sánh trong một học phần",
            "Học phần có ít lớp hơn ngưỡng này sẽ không so sánh chênh lệch giữa các lớp.",
            "D-Đ3", GradeAnalysisThresholdValueTypes.Integer, Number(2m), 2m, null, "lớp"),
        new GradeAnalysisThresholdDefinition("so_lop_hp_nang_luc_nen", "nang_luc_nen", 1, "Số học phần tối thiểu sinh viên học trong kỳ",
            "Số học phần tối thiểu sinh viên đăng ký trong kỳ (tính cả học phần đang xét) để ước lượng năng lực chung.",
            "D-N1", GradeAnalysisThresholdValueTypes.Integer, Number(3m), 2m, null, "học phần"),
        new GradeAnalysisThresholdDefinition("nang_luc_nen_thang", "nang_luc_nen", 2, "Thang điểm dùng tính năng lực nền",
            "Thang điểm tính năng lực nền của sinh viên (chỉ nhận 10 hoặc 4).",
            "D-N2", GradeAnalysisThresholdValueTypes.Integer, Number(10m), 4m, 10m, "thang điểm"),
        new GradeAnalysisThresholdDefinition("muc_tin_cay", "kiem_dinh", 1, "Mức tin cậy của khoảng tin cậy",
            "Mức tin cậy thống kê của các khoảng ước lượng (ví dụ 0,95 tương ứng 95%).",
            "D mục 5", GradeAnalysisThresholdValueTypes.Decimal, Number(0.95m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("fdr_q", "kiem_dinh", 2, "Ngưỡng ý nghĩa sau hiệu chỉnh nhiều phép thử",
            "Ngưỡng FDR Benjamini-Hochberg theo từng loại chỉ số trong mỗi kỳ (ví dụ 0,05). Giá trị càng nhỏ thì số đặc điểm và điểm lưu ý được ghi nhận càng ít.",
            "D mục 6", GradeAnalysisThresholdValueTypes.Decimal, Number(0.05m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("d1_d2_lech_x", "dau_hieu_lop", 1, "Đặc điểm \"điểm quá trình cao/thấp hơn kỳ vọng\": mức chênh tối thiểu",
            "Độ lệch tối thiểu của chỉ số I7 so với 0 (đơn vị điểm).",
            "D1, D2", GradeAnalysisThresholdValueTypes.Decimal, Number(1.0m), 0m, 10m, "điểm"),
        new GradeAnalysisThresholdDefinition("d3_r_lop", "dau_hieu_lop", 2, "Đặc điểm \"điểm quá trình ít phản ánh điểm thi\": tương quan của lớp dưới mức",
            "Hệ số tương quan r của lớp dưới ngưỡng này, đồng thời cận trên khoảng tin cậy thấp hơn r toàn học phần (giá trị từ 0 đến 1).",
            "D3", GradeAnalysisThresholdValueTypes.Decimal, Number(0.2m), 0m, 1m, "hệ số"),
        new GradeAnalysisThresholdDefinition("d3_r_hp", "dau_hieu_lop", 3, "Đặc điểm \"điểm quá trình ít phản ánh điểm thi\": tương quan học phần tối thiểu",
            "Ngưỡng tương quan r tối thiểu của học phần (từ 0 đến 1), đồng thời là ngưỡng trạng thái \"Điểm quá trình khớp tốt với điểm thi\" khi cận dưới khoảng tin cậy không thấp hơn mức H3.",
            "D3, O3", GradeAnalysisThresholdValueTypes.Decimal, Number(0.4m), 0m, 1m, "hệ số"),
        new GradeAnalysisThresholdDefinition("d4_wasserstein", "dau_hieu_lop", 4, "Đặc điểm \"phân bố điểm quá trình khác các lớp còn lại\": khoảng cách tối thiểu",
            "Khoảng cách Wasserstein tối thiểu của phân bố điểm quá trình (đơn vị điểm).",
            "D4", GradeAnalysisThresholdValueTypes.Decimal, Number(1.0m), 0m, 10m, "điểm"),
        new GradeAnalysisThresholdDefinition("d5_chenh_mat_tu_cach", "dau_hieu_lop", 5, "Đặc điểm \"mất tư cách cao hơn hẳn các lớp khác\": mức chênh tối thiểu",
            "Mức chênh tối thiểu tỷ lệ mất tư cách I1 của lớp so với các lớp còn lại cùng học phần (tỷ lệ, ví dụ 0,15 là 15 điểm phần trăm).",
            "D5", GradeAnalysisThresholdValueTypes.Decimal, Number(0.15m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("d6_d7_lech_y", "dau_hieu_lop", 6, "Đặc điểm \"điểm thi cao/thấp hơn kỳ vọng\": mức chênh tối thiểu",
            "Độ lệch tối thiểu của chỉ số I8 so với 0 (đơn vị điểm).",
            "D6, D7", GradeAnalysisThresholdValueTypes.Decimal, Number(0.75m), 0m, 10m, "điểm"),
        new GradeAnalysisThresholdDefinition("h1_icc_x", "co_hoc_phan", 1, "\"Điểm quá trình chênh lệch giữa các lớp\": tỷ lệ phương sai tối thiểu",
            "Ngưỡng tối thiểu của ICC điểm quá trình (từ 0 đến 1). Trạng thái \"Đồng đều\" (O1) yêu cầu cận trên ICC nằm dưới ngưỡng này.",
            "H1, O1", GradeAnalysisThresholdValueTypes.Decimal, Number(0.1m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("h1_khoang_tan_x", "co_hoc_phan", 2, "\"Điểm quá trình chênh lệch giữa các lớp\": mức chênh tối thiểu",
            "Chênh lệch tối thiểu (theo thang điểm) giữa lớp cao nhất và lớp thấp nhất.",
            "H1, O1", GradeAnalysisThresholdValueTypes.Decimal, Number(1.5m), 0m, 10m, "điểm"),
        new GradeAnalysisThresholdDefinition("h2_icc_y", "co_hoc_phan", 3, "\"Điểm thi chênh lệch giữa các lớp\": tỷ lệ phương sai tối thiểu",
            "Ngưỡng tối thiểu của ICC điểm thi (từ 0 đến 1). Trạng thái \"Đồng đều\" (O2) yêu cầu cận trên ICC nằm dưới ngưỡng này.",
            "H2, O2", GradeAnalysisThresholdValueTypes.Decimal, Number(0.1m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("h2_khoang_tan_y", "co_hoc_phan", 4, "\"Điểm thi chênh lệch giữa các lớp\": mức chênh tối thiểu",
            "Chênh lệch tối thiểu (theo thang điểm) giữa lớp cao nhất và lớp thấp nhất.",
            "H2, O2", GradeAnalysisThresholdValueTypes.Decimal, Number(1.0m), 0m, 10m, "điểm"),
        new GradeAnalysisThresholdDefinition("h3_r_hp", "co_hoc_phan", 5, "\"Điểm quá trình ít phản ánh điểm thi\": cận trên tương quan tối đa",
            "Cận trên khoảng tin cậy của tương quan r toàn học phần dưới ngưỡng này (từ 0 đến 1). Trạng thái O3 yêu cầu cận dưới từ ngưỡng này trở lên.",
            "H3, O3", GradeAnalysisThresholdValueTypes.Decimal, Number(0.3m), 0m, 1m, "hệ số"),
        new GradeAnalysisThresholdDefinition("h4_chenh_mat_tu_cach", "co_hoc_phan", 6, "\"Tỷ lệ mất tư cách không đồng đều\": mức chênh tối thiểu",
            "Mức chênh tối thiểu tỷ lệ mất tư cách I1 giữa lớp cao nhất và thấp nhất (ví dụ 0,15 là 15 điểm phần trăm). Trạng thái O4 yêu cầu cận trên nằm dưới mức này.",
            "H4, O4", GradeAnalysisThresholdValueTypes.Decimal, Number(0.15m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("h5_ty_le_f", "co_hoc_phan", 7, "\"Tỷ lệ trượt do điểm thi cao\": mức lưu ý",
            "Cận dưới khoảng tin cậy của tỷ lệ trượt do điểm thi đạt từ ngưỡng này trở lên (ví dụ 0,30 là 30%).",
            "H5, O5", GradeAnalysisThresholdValueTypes.Decimal, Number(0.3m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("h5_chenh_lich_su", "co_hoc_phan", 8, "\"Tỷ lệ trượt do điểm thi cao\": mức tăng so với các kỳ trước",
            "Tỷ lệ trượt do điểm thi tăng ít nhất bằng ngưỡng này so với các kỳ trước của chính học phần (ví dụ 0,10 là 10 điểm phần trăm) và có ý nghĩa thống kê sau FDR.",
            "H5", GradeAnalysisThresholdValueTypes.Decimal, Number(0.1m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("h6_lech_y_giua_ky", "co_hoc_phan", 9, "\"Điểm thi thay đổi so với lần mở gần nhất\": mức chênh điểm thi trung bình",
            "Chênh lệch điểm thi trung bình (theo thang điểm) so với học kỳ gần nhất trước đó có mở học phần.",
            "H6, O6", GradeAnalysisThresholdValueTypes.Decimal, Number(1.0m), 0m, 10m, "điểm"),
        new GradeAnalysisThresholdDefinition("g1_so_ky_lap", "co_giang_vien", 1, "Số học kỳ tối thiểu có cùng một đặc điểm",
            "Số học kỳ tối thiểu một giảng viên có cùng đặc điểm ở cùng một học phần.",
            "G1", GradeAnalysisThresholdValueTypes.Integer, Number(2m), 2m, null, "học kỳ"),
        new GradeAnalysisThresholdDefinition("g1_ty_le_ky", "co_giang_vien", 2, "Tỷ lệ tối thiểu của số kỳ có đặc điểm",
            "Tỷ lệ tối thiểu số kỳ xuất hiện đặc điểm trên tổng số kỳ giảng viên dạy học phần đó (ví dụ 0,5 là một nửa số kỳ).",
            "G1", GradeAnalysisThresholdValueTypes.Decimal, Number(0.5m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("g1_cua_so_ky", "co_giang_vien", 3, "Số học kỳ gần nhất được xét khi tìm đặc điểm lặp lại",
            "Khoảng thời gian xét đặc điểm lặp lại tính theo lịch đến kỳ đang xem (ví dụ 4 kỳ là 2 năm học, kỳ cũ hơn không tính).",
            "G1", GradeAnalysisThresholdValueTypes.Integer, Number(4m), 2m, null, "học kỳ"),
        new GradeAnalysisThresholdDefinition("vung_gan_0", "goi_y_ho_so", 1, "Hồ sơ lớp: vùng \"gần 0\" của mức chênh so với kỳ vọng",
            "Mức lệch trong khoảng ± giá trị này (đơn vị điểm) được xem là gần 0, không tính là dương hay âm khi tóm tắt xu hướng giảng viên.",
            "E bước 3", GradeAnalysisThresholdValueTypes.Decimal, Number(0.05m), 0m, 1m, "điểm"),
        new GradeAnalysisThresholdDefinition("so_ky_cung_chieu", "goi_y_ho_so", 2, "Hồ sơ lớp: số học kỳ tối thiểu để nêu xu hướng",
            "Số học kỳ tối thiểu cùng chiều kèm điều kiện khoảng tin cậy của trung bình các kỳ không chứa 0.",
            "E X3, X4, Q8", GradeAnalysisThresholdValueTypes.Integer, Number(3m), 2m, null, "học kỳ"),
        new GradeAnalysisThresholdDefinition("he_so_ty_le_f", "goi_y_ho_so", 3, "Hồ sơ lớp: hệ số tỷ lệ trượt do điểm thi",
            "Gợi ý câu hỏi trao đổi khi tỷ lệ F do điểm thi của lớp cao hơn hệ số này nhân tỷ lệ của cả học phần.",
            "E Q7", GradeAnalysisThresholdValueTypes.Decimal, Number(1.3m), 1m, null, "hệ số"),
        new GradeAnalysisThresholdDefinition("ty_le_f_toi_thieu", "goi_y_ho_so", 4, "Hồ sơ lớp: tỷ lệ trượt do điểm thi tối thiểu",
            "Ngưỡng tối thiểu của tỷ lệ F do điểm thi của lớp để kích hoạt câu hỏi gợi ý Q7 (ví dụ 0,05 là 5%).",
            "E Q7", GradeAnalysisThresholdValueTypes.Decimal, Number(0.05m), 0m, 1m, "tỷ lệ"),
        new GradeAnalysisThresholdDefinition("ty_le_nguong_d5", "goi_y_ho_so", 5, "Hồ sơ lớp: tỷ lệ của ngưỡng mất tư cách",
            "Gợi ý câu hỏi Q6 khi tỷ lệ mất tư cách của lớp cao hơn các lớp khác ít nhất bằng giá trị này nhân ngưỡng D5.",
            "E Q6", GradeAnalysisThresholdValueTypes.Decimal, Number(0.5m), 0m, 1m, "tỷ lệ"),
    ];

    private static GradeAnalysisThresholdValue Number(decimal value) => new(value, null, null);
    private static GradeAnalysisThresholdValue Bool(bool value) => new(null, value, null);
    private static GradeAnalysisThresholdValue List(params string[] values) => new(null, null, values);
}
