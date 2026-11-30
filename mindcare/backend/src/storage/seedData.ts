import type {
  AdminSettings,
  Article,
  Category,
  ConsentVersion,
  Specialist
} from '../../../shared/types.js';
import { DEFAULT_CONSENT_VERSION, MINDCARE_CATEGORIES } from '../../../shared/constants.js';

export const SEED_CATEGORIES: Category[] = MINDCARE_CATEGORIES;

export const SEED_CONSENT_VERSION: ConsentVersion = {
  version: DEFAULT_CONSENT_VERSION,
  title: 'Điều khoản sử dụng & Chính sách bảo vệ dữ liệu tâm lý YTS MindCare',
  summary:
    'MindCare là không gian hỗ trợ tâm lý học đường trực tuyến dành cho học sinh Trường THPT Võ Thị Sáu. Trước khi sử dụng tính năng trò chuyện AI, kết nối chuyên viên hoặc gửi phiếu hỗ trợ, bạn cần tự nguyện đồng ý với từng mục đích xử lý dữ liệu dưới đây.',
  aiDataFlowNotice:
    'Khi bạn sử dụng Trò chuyện AI, nội dung trao đổi trong phiên (sau khi máy chủ loại bỏ họ tên, lớp, email và mã học sinh) được gửi qua kết nối mã hóa HTTPS tới Google Gemini API thông qua máy chủ MindCare để tạo phản hồi tức thời. Nhà trường không sử dụng nội dung này để huấn luyện mô hình AI riêng.',
  retentionNotice:
    'Tin nhắn và tệp đính kèm trong phiên tư vấn hoặc phiếu hỗ trợ được mã hóa theo khóa riêng của từng phiên (AES-256-GCM) và chỉ lưu tạm trong thời gian hỗ trợ. Khi phiên hoặc phiếu kết thúc, máy chủ sẽ khóa phiên, xóa toàn bộ tin nhắn, xóa tệp đính kèm và hủy khóa giải mã của phiên đó; hệ thống chỉ giữ lại metadata tối thiểu (mã phiên, mốc thời gian, trạng thái cuối, mã chuyên viên xử lý và trạng thái xóa).',
  backupLimitationNotice:
    'Lưu ý trung thực: việc xóa và hủy khóa trên được thực hiện ngay tại tầng cơ sở dữ liệu ứng dụng. Tuy nhiên, các bản sao lưu hạ tầng tự động của nhà cung cấp dịch vụ đám mây (Cloud Firestore / lưu trữ đám mây) có thể tồn tại theo chu kỳ lưu giữ của nhà cung cấp (tối đa 7–30 ngày tùy cấu hình sao lưu) trước khi bị ghi đè hoàn toàn; dù vậy dữ liệu đã bị hủy khóa phiên sẽ không thể đọc lại qua ứng dụng.',
  emergencyExceptionNotice:
    'Ngoại lệ an toàn: nếu phát hiện dấu hiệu đe dọa tính mạng, tự gây thương tích nghiêm trọng, bạo lực hoặc xâm hại người chưa thành niên, hệ thống sẽ ưu tiên cung cấp hướng dẫn an toàn khẩn cấp và hỗ trợ kết nối người có trách nhiệm theo quy trình bảo vệ học sinh của nhà trường và quy định pháp luật.',
  effectiveFrom: '2026-11-01T00:00:00.000Z',
  updatedBy: 'system'
};

export const SEED_ADMIN_SETTINGS: AdminSettings = {
  pendingThreshold: 5,
  reminderCooldownMinutes: 60,
  maxReminderEmailsPerDay: 12,
  aiEnabled: true,
  aiSystemGuidance:
    'Luôn lắng nghe bình tĩnh, tôn trọng, dùng ngôn ngữ gần gũi với học sinh THPT. Không chẩn đoán rối loạn tâm thần, không kê đơn thuốc, không phán xét, không tự giữ học sinh khi học sinh muốn gặp chuyên viên hoặc có dấu hiệu cần con người hỗ trợ.',
  attachmentsEnabled: true,
  maxAttachmentSizeMb: 10,
  sessionInactivityHours: 24,
  operatingHoursText: 'Thứ 2 – Thứ 6: Sáng 7:00 – 11:00 | Chiều 13:30 – 16:30',
  afterHoursNotice:
    'Ngoài giờ làm việc của Phòng Tâm lý & Y tế học đường, chuyên viên có thể chưa phản hồi ngay lập tức. Nếu bạn cần hỗ trợ gấp, vui lòng liên hệ người thân đáng tin cậy hoặc các đường dây hỗ trợ khẩn cấp bên dưới.',
  emergencyContacts: [
    {
      name: 'Tổng đài Quốc gia Bảo vệ Trẻ em',
      phone: '111',
      description: 'Tư vấn và bảo vệ trẻ em, học sinh miễn phí toàn quốc',
      hours: '24/7'
    },
    {
      name: 'Cấp cứu Y tế',
      phone: '115',
      description: 'Hỗ trợ y tế khẩn cấp khi có nguy cơ tổn thương thể chất',
      hours: '24/7'
    },
    {
      name: 'Công an / Hỗ trợ khẩn cấp',
      phone: '113',
      description: 'Khi bị đe dọa bạo lực, xâm hại hoặc gặp nguy hiểm tức thời',
      hours: '24/7'
    },
    {
      name: 'Phòng Y tế & Tư vấn THPT Võ Thị Sáu',
      phone: 'Liên hệ trực tiếp tại Tầng trệt Tòa B3',
      description: 'Hỗ trợ trực tiếp tại trường trong giờ hành chính',
      hours: 'Thứ 2 – Thứ 6 (giờ hành chính)'
    }
  ],
  updatedAt: '2026-11-01T00:00:00.000Z',
  updatedBy: 'system'
};

export const SEED_ARTICLES: Article[] = [
  {
    id: 'art-exam-pressure',
    title: 'Khi kỳ thi đến gần: Làm sao để lo lắng không biến thành quá tải?',
    slug: 'khi-ky-thi-den-gan',
    categoryId: 'cat-study',
    categoryName: 'Áp lực học tập và thi cử',
    summary:
      'Một chút hồi hộp giúp bạn tập trung, nhưng lo âu kéo dài lại làm giảm khả năng ghi nhớ. Cùng thử 3 bước điều chỉnh nhịp học nhẹ nhàng hơn.',
    content: `Cảm giác tim đập nhanh hoặc sợ mình học chưa đủ trước kỳ kiểm tra là trải nghiệm rất phổ biến ở học sinh THPT. Điều đó không có nghĩa là bạn yếu kém — đó là phản ứng tự nhiên của cơ thể khi đối diện với một cột mốc quan trọng.

1. Chia nhỏ mục tiêu thay vì ôm cả đề cương
Khi nhìn một danh sách dài 10 chương cần ôn, não bộ dễ rơi vào trạng thái tê liệt và trì hoãn. Hãy chọn đúng 1 phần nhỏ có thể hoàn thành trong 25 phút, nghỉ 5 phút rồi mới tính tiếp.

2. Đổi câu hỏi tự trách sang câu hỏi hành động
Thay vì nghĩ "Mình học mãi không vào, chắc rớt mất", hãy thử hỏi: "Phần nào mình đang vướng nhất, và mình có thể hỏi thầy cô hoặc bạn nào trong 10 phút tới?"

3. Bảo vệ giấc ngủ trước ngày thi
Thức trắng đêm làm giảm khả năng xử lý thông tin và khiến cảm xúc dễ cáu gắt hoặc hoảng loạn hơn vào sáng hôm sau. Dừng ôn tập ít nhất 30 phút trước khi ngủ để đầu óc lắng lại.

Lưu ý: Bài viết mang tính chia sẻ kỹ năng chăm sóc tinh thần học đường, không thay thế đánh giá hoặc tư vấn từ chuyên gia tâm lý.`,
    readingTimeMinutes: 4,
    featured: true,
    status: 'published',
    coverVariant: 'calm-wave',
    references: [
      'Tổ chức Y tế Thế giới (WHO) – Doing What Matters in Times of Stress',
      'UNICEF Việt Nam – Tài liệu Sức khỏe tâm thần vị thành niên'
    ],
    disclaimer: 'Thông tin giáo dục tâm lý học đường, không phải chẩn đoán y khoa.',
    authorDisplay: 'Ban Biên tập YTS MindCare',
    createdAt: '2026-11-10T08:00:00.000Z',
    updatedAt: '2026-11-10T08:00:00.000Z'
  },
  {
    id: 'art-breathing-grounding',
    title: 'Kỹ thuật hít thở 4-7-8 và neo cảm xúc 5-4-3-2-1 khi bất chợt căng thẳng',
    slug: 'ky-thuat-hit-tho-va-neo-cam-xuc',
    categoryId: 'cat-mental-health',
    categoryName: 'Sức khỏe tinh thần',
    summary:
      'Hai bài tập ngắn mất chưa tới 3 phút giúp làm dịu nhịp tim và đưa tâm trí trở lại hiện tại ngay tại bàn học.',
    content: `Khi cảm xúc dâng lên đột ngột — ví dụ trước giờ trả bài, sau một tin nhắn buồn hoặc khi tranh cãi — cơ thể thường thở nông và nhanh. Bạn có thể dùng hai kỹ thuật đơn giản dưới đây để lấy lại sự bình tĩnh.

Kỹ thuật neo cảm xúc 5-4-3-2-1:
- Nhìn quanh và gọi thầm tên 5 vật bạn thấy lúc này.
- Chạm vào và cảm nhận 4 bề mặt khác nhau (mặt bàn, áo đồng phục, trang vở...).
- Lắng nghe 3 âm thanh đang có xung quanh.
- Nhận ra 2 mùi hương nhẹ trong không khí.
- Chú ý 1 vị đang có trong miệng hoặc uống một ngụm nước mát.

Nhịp thở nhẹ nhàng (không cần gồng):
Hít vào chậm qua mũi khoảng 4 giây, giữ nhẹ 2–4 giây tùy sức, rồi thở ra thật êm qua miệng dài hơn lúc hít vào (khoảng 6 giây). Lặp lại 4 lần và quan sát vai của bạn dần thả lỏng.`,
    readingTimeMinutes: 3,
    featured: true,
    status: 'published',
    coverVariant: 'breath-rings',
    references: [
      'WHO – Stress Management Guide for Adolescents',
      'HCDC – Chăm sóc sức khỏe tâm thần học sinh'
    ],
    disclaimer: 'Kỹ thuật thư giãn tự chăm sóc, không thay thế hỗ trợ chuyên môn khi có dấu hiệu kéo dài.',
    authorDisplay: 'Ban Biên tập YTS MindCare',
    createdAt: '2026-11-12T08:00:00.000Z',
    updatedAt: '2026-11-12T08:00:00.000Z'
  },
  {
    id: 'art-family-listening',
    title: 'Khi cha mẹ và con cái nhìn hai hướng: Nói sao để cuộc trò chuyện không thành tranh cãi?',
    slug: 'khi-cha-me-va-con-cai-nhin-hai-huong',
    categoryId: 'cat-family',
    categoryName: 'Gia đình và sự thấu hiểu',
    summary:
      'Gợi ý cách diễn đạt nhu cầu theo thông điệp "Con cảm thấy..." thay vì đổ lỗi, giúp người lớn dễ lắng nghe bạn hơn.',
    content: `Ở tuổi THPT, mong muốn được tự chủ của bạn lớn lên rất nhanh, trong khi cha mẹ vẫn giữ thói quen lo lắng và bảo vệ. Sự lệch nhịp này dễ khiến cả hai phía thấy mệt mỏi.

Thử dùng cấu trúc 3 phần khi chia sẻ:
1. Nêu sự việc khách quan: "Khi nghe so sánh điểm với bạn khác..."
2. Nói cảm xúc thật của mình: "...con thấy rất áp lực và buồn, vì con cũng đang cố gắng mỗi ngày."
3. Đề xuất điều bạn mong muốn: "Con rất cần ba mẹ lắng nghe con kể về chỗ con đang gặp khó trước khi góp ý."

Chọn thời điểm cả hai không đang vội hay nóng giận. Nếu lần đầu chưa trọn vẹn, bạn hoàn toàn có thể viết một bức thư ngắn hoặc nhờ giáo viên chủ nhiệm, chuyên viên tư vấn học đường làm cầu nối.`,
    readingTimeMinutes: 4,
    featured: false,
    status: 'published',
    coverVariant: 'horizon-bridge',
    references: [
      'UNICEF – Helping Adolescents and Parents Communicate',
      'Bộ GD&ĐT – Tài liệu Công tác tư vấn tâm lý cho học sinh phổ thông'
    ],
    disclaimer: 'Nội dung tham khảo kỹ năng giao tiếp gia đình.',
    authorDisplay: 'Ban Biên tập YTS MindCare',
    createdAt: '2026-11-14T08:00:00.000Z',
    updatedAt: '2026-11-14T08:00:00.000Z'
  },
  {
    id: 'art-when-to-ask-help',
    title: 'Khi nào một cảm xúc buồn không còn là "chuyện nhỏ" và bạn nên tìm người giúp đỡ?',
    slug: 'khi-nao-can-tim-su-giup-do',
    categoryId: 'cat-help',
    categoryName: 'Khi nào cần tìm kiếm sự giúp đỡ?',
    summary:
      'Tìm sự hỗ trợ không phải là yếu đuối. Nhận biết các tín hiệu kéo dài để kết nối kịp thời với chuyên viên hoặc người lớn đáng tin cậy.',
    content: `Mỗi người đều có những ngày buồn, chán nản hay mất động lực. Nhưng nếu các dấu hiệu dưới đây kéo dài hơn 2 tuần và ảnh hưởng rõ rệt đến việc học, giấc ngủ hay sinh hoạt hàng ngày, bạn xứng đáng nhận được sự lắng nghe từ người có chuyên môn:

- Mất ngủ liên tục hoặc ngủ li bì nhưng vẫn kiệt sức.
- Không còn hứng thú với cả những điều trước đây bạn từng rất thích.
- Thường xuyên thấy trống rỗng, tự ti nặng nề hoặc thu mình khỏi bạn bè, gia đình.
- Có suy nghĩ muốn làm đau bản thân hoặc cảm thấy không an toàn.

Bạn không cần phải tự gánh một mình. Bạn có thể bắt đầu bằng việc nói chuyện với ba mẹ, thầy cô tin cậy, nhân viên y tế trường, hoặc gửi yêu cầu kết nối chuyên viên ngay trên YTS MindCare.`,
    readingTimeMinutes: 3,
    featured: true,
    status: 'published',
    coverVariant: 'lighthouse-calm',
    references: [
      'WHO – Adolescent Mental Health Fact Sheet',
      'Tổng đài Quốc gia Bảo vệ Trẻ em 111'
    ],
    disclaimer: 'Bài viết giúp nhận biết nhu cầu hỗ trợ, không dùng để tự chẩn đoán.',
    authorDisplay: 'Ban Biên tập YTS MindCare',
    createdAt: '2026-11-16T08:00:00.000Z',
    updatedAt: '2026-11-16T08:00:00.000Z'
  }
];

// Synthetic non-real specialist profile strictly for preview mode when Firebase is not configured
export const PREVIEW_SEED_SPECIALISTS: Specialist[] = [
  {
    id: 'spec_preview_1',
    uid: 'preview-spec-1',
    fullName: 'Cô Nguyễn Thị Minh An (Mẫu)',
    workEmail: 'specialist.demo1@vts-mindcare.local',
    title: 'Chuyên viên Tâm lý học đường',
    specialty: 'Áp lực học tập & Điều hòa cảm xúc',
    role: 'SPECIALIST',
    status: 'active',
    availability: 'online',
    canHandleTickets: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    createdBy: 'system',
    updatedAt: '2026-11-01T00:00:00.000Z'
  },
  {
    id: 'spec_preview_2',
    uid: 'preview-spec-2',
    fullName: 'Thầy Trần Hoàng Nam (Mẫu)',
    workEmail: 'specialist.demo2@vts-mindcare.local',
    title: 'Cán bộ Tham vấn học đường',
    specialty: 'Kỹ năng sống & Quan hệ bạn bè',
    role: 'SPECIALIST',
    status: 'active',
    availability: 'offline',
    canHandleTickets: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    createdBy: 'system',
    updatedAt: '2026-11-01T00:00:00.000Z'
  }
];
