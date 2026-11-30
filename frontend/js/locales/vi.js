const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const NUMBER_FORMATTER = new Intl.NumberFormat("vi-VN");

export const VI = {
  app: {
    brand: "SCMS",
    title: "SCMS — Hệ thống Quản lý Câu lạc bộ Sinh viên",
    topbarContext: "Câu lạc bộ và hoạt động sinh viên",
    checkingSession: "Đang kiểm tra phiên đăng nhập…",
    signedOut: "Chưa đăng nhập",
    menuButton: "Danh mục",
    closeMenu: "Đóng danh mục",
    workspaceLabel: "Không gian",
  },
  auth: {
    eyebrow: "Hệ thống Quản lý Câu lạc bộ Sinh viên",
    loginTitle: "Đăng nhập",
    loginLead: "Quay lại không gian câu lạc bộ và hoạt động của bạn.",
    registerTitle: "Tạo tài khoản sinh viên",
    registerLead: "Chỉ thu thập thông tin cần thiết để bắt đầu.",
    emailLabel: "Email",
    emailPlaceholder: "sinhvien@example.edu.vn",
    fullNameLabel: "Họ và tên",
    fullNamePlaceholder: "Nguyễn Văn A",
    passwordLabel: "Mật khẩu",
    passwordPlaceholder: "Nhập mật khẩu",
    showPassword: "Hiện mật khẩu",
    hidePassword: "Ẩn mật khẩu",
    signInButton: "Đăng nhập",
    signingIn: "Đang đăng nhập…",
    registerButton: "Tạo tài khoản",
    registering: "Đang tạo tài khoản…",
    registerSuccess: "Tạo tài khoản thành công. Vui lòng đăng nhập để tiếp tục.",
    switchToRegister: "Chưa có tài khoản? Tạo tài khoản",
    switchToLogin: "Đã có tài khoản? Đăng nhập",
    signOutButton: "Đăng xuất",
    logoutConfirmTitle: "Xác nhận đăng xuất",
    logoutConfirmBody: "Bạn có chắc muốn đăng xuất khỏi phiên làm việc hiện tại?",
    logoutConfirmAction: "Đăng xuất",
    signingOut: "Đang đăng xuất…",
    signedOutSuccess: "Đã đăng xuất thành công.",
    signOutFailed: (msg) => `Đăng xuất thất bại: ${msg}. Phiên đăng nhập vẫn đang hoạt động.`,
    loadDataError: (msg) => `Không thể tải dữ liệu: ${msg}`,
    emailInvalid: "Vui lòng nhập địa chỉ email hợp lệ.",
    passwordMinLength: "Mật khẩu phải có ít nhất 8 ký tự.",
    fullNameRequired: "Vui lòng nhập họ và tên.",
  },
  nav: {
    personalSpace: "Cá nhân",
    managerSpace: "Quản lý câu lạc bộ",
    adminSpace: "Quản trị hệ thống",
    rolePrefix: "Vai trò:",
    spaceSwitchLabel: "Chuyển không gian làm việc",
    studentOverview: "Tổng quan",
    studentClubs: "Khám phá câu lạc bộ",
    studentPropose: "Đề xuất thành lập câu lạc bộ",
    studentRequests: "Đơn của tôi",
    studentEvents: "Khám phá sự kiện",
    studentRegistrations: "Sự kiện của tôi",
    studentTasks: "Công việc của tôi",
    studentAi: "Trợ lý AI",
    managerOverview: "Tổng quan quản lý",
    managerApplications: "Đơn gia nhập",
    managerMembers: "Thành viên",
    managerEvents: "Quản lý sự kiện",
    managerTasks: "Công việc tổ chức",
    adminPending: "Duyệt thành lập câu lạc bộ",
  },
  roles: {
    ADMIN: "Quản trị hệ thống",
    STUDENT: "Sinh viên",
    MANAGER: "Quản lý câu lạc bộ",
    MEMBER: "Thành viên",
  },
  statuses: {
    PENDING: "Chờ xử lý",
    APPROVED: "Đã phê duyệt",
    REJECTED: "Đã từ chối",
    ACTIVE: "Đang hoạt động",
    LEFT: "Đã rời câu lạc bộ",
    REMOVED: "Đã bị gỡ tư cách",
    SUSPENDED: "Tạm ngưng",
    DRAFT: "Bản nháp",
    PUBLISHED: "Đã công bố",
    CANCELLED: "Đã hủy",
    COMPLETED: "Đã hoàn thành",
    REGISTERED: "Đã đăng ký",
    TODO: "Cần làm",
    IN_PROGRESS: "Đang làm",
    DONE: "Đã hoàn thành",
    SUCCEEDED: "Thành công",
    FAILED: "Thất bại",
    RUNNING: "Đang xử lý",
  },
  visibility: {
    PUBLIC_STUDENTS: "Công khai",
    CLUB_MEMBERS_ONLY: "Nội bộ câu lạc bộ",
  },
  aiProviders: {
    mock: "Chế độ minh họa",
    gemini: "Gemini",
  },
  aiTools: {
    list_upcoming_events: "Tra cứu sự kiện sắp diễn ra",
    get_my_registrations: "Tra cứu đăng ký của tôi",
    get_my_tasks: "Tra cứu công việc của tôi",
    get_event_progress: "Tra cứu tiến độ sự kiện",
  },
  student: {
    eyebrow: "Không gian cá nhân",
    title: "Không gian câu lạc bộ của tôi",
    lead: "Khám phá câu lạc bộ, đăng ký sự kiện, theo dõi công việc và hỏi trợ lý AI.",
    statClubs: "Câu lạc bộ đang tham gia",
    statRegs: "Sự kiện đã đăng ký",
    statTasks: "Công việc được giao",
    statPendingApps: "Đơn đang chờ xử lý",
    quickEvents: "Khám phá sự kiện",
    quickPropose: "Đề xuất thành lập câu lạc bộ",
    quickAi: "Hỏi trợ lý AI",
    discoverTitle: "Khám phá câu lạc bộ đang hoạt động",
    discoverLead: "Đơn gia nhập sẽ được Quản lý câu lạc bộ xem xét và phê duyệt.",
    discoverSearchLabel: "Tìm câu lạc bộ",
    discoverSearchPlaceholder: "Nhập tên hoặc lĩnh vực câu lạc bộ…",
    loadingClubs: "Đang tải danh sách câu lạc bộ…",
    noClubsAvailable: "Chưa có câu lạc bộ nào đang hoạt động.",
    noClubsMatched: "Không tìm thấy câu lạc bộ phù hợp với từ khóa.",
    activeMemberBadge: "Đang là thành viên",
    pendingAppBadge: "Đơn gia nhập đang chờ xử lý",
    removedNote: "Không thể nộp lại đơn sau khi đã bị gỡ tư cách thành viên trong V1.",
    joinMotivationLabel: "Lý do muốn tham gia (không bắt buộc)",
    joinMotivationPlaceholder: "Chia sẻ ngắn gọn mục tiêu hoặc sở thích của bạn…",
    joinSubmitButton: "Gửi đơn gia nhập",
    submittingJoin: "Đang gửi đơn gia nhập…",
    joinSubmitted: "Đã gửi đơn gia nhập thành công.",
    proposeTitle: "Đề xuất thành lập câu lạc bộ",
    proposeLead: "Câu lạc bộ chỉ được tạo sau khi Quản trị hệ thống phê duyệt.",
    clubNameLabel: "Tên câu lạc bộ",
    clubNamePlaceholder: "Nhập tên dự kiến",
    categoryLabel: "Lĩnh vực",
    categoryPlaceholder: "Ví dụ: Công nghệ, Nghệ thuật, Cộng đồng",
    missionLabel: "Mục tiêu hoạt động",
    missionPlaceholder: "Mô tả đối tượng và giá trị của câu lạc bộ",
    initialPlanLabel: "Kế hoạch ban đầu",
    initialPlanPlaceholder: "Mô tả hoạt động và cách vận hành dự kiến",
    proposeSubmit: "Gửi yêu cầu",
    proposeNote: "Khi được phê duyệt, người đề xuất sẽ trở thành Quản lý câu lạc bộ đầu tiên.",
    submittingProposal: "Đang gửi yêu cầu thành lập câu lạc bộ…",
    proposalSubmitted: "Đã gửi yêu cầu thành lập câu lạc bộ thành công.",
    myRequestsTitle: "Yêu cầu thành lập câu lạc bộ của tôi",
    myRequestsLead: "Theo dõi trạng thái các đề xuất đã gửi.",
    loadingRequests: "Đang tải danh sách yêu cầu…",
    noRequests: "Bạn chưa gửi yêu cầu thành lập câu lạc bộ nào.",
    initialPlanSummary: "Kế hoạch ban đầu",
    myClubsTitle: "Câu lạc bộ của tôi",
    myClubsLead: "Các câu lạc bộ bạn đang tham gia hoặc quản lý.",
    noMyClubs: "Bạn chưa tham gia câu lạc bộ nào.",
    myAppsTitle: "Đơn gia nhập câu lạc bộ của tôi",
    myAppsLead: "Lịch sử các đơn đã gửi (bao gồm đơn đã duyệt hoặc bị từ chối).",
    noMyApps: "Bạn chưa gửi đơn gia nhập nào.",
    noMotivation: "Không có ghi chú lý do.",
    myMembershipsTitle: "Tư cách thành viên của tôi",
    myMembershipsLead: "Thành viên có thể rời câu lạc bộ; Quản lý câu lạc bộ không thể tự rời trong V1.",
    noMemberships: "Chưa có lịch sử tư cách thành viên.",
    leaveClubButton: "Rời câu lạc bộ",
    leaveConfirmTitle: "Xác nhận rời câu lạc bộ",
    leaveConfirmBody: (name) =>
      `Bạn có chắc muốn rời câu lạc bộ "${name}"? Lịch sử tham gia vẫn được lưu lại.`,
    leaveConfirmAction: "Xác nhận rời",
    leavingClub: "Đang xử lý rời câu lạc bộ…",
    leftClubSuccess: "Bạn đã rời câu lạc bộ.",
    eventsTitle: "Khám phá sự kiện",
    eventsLead: "Đăng ký sự kiện công khai hoặc sự kiện nội bộ của câu lạc bộ bạn tham gia.",
    filterVisibilityLabel: "Phạm vi hiển thị",
    filterVisibilityAll: "Tất cả",
    filterClubLabel: "Câu lạc bộ",
    filterClubAll: "Tất cả câu lạc bộ",
    filterUpcomingLabel: "Chỉ hiện sự kiện sắp diễn ra",
    loadingEvents: "Đang tải danh sách sự kiện…",
    noEvents: "Chưa có sự kiện nào phù hợp.",
    eventDetailButton: "Xem chi tiết",
    eventRegisterButton: "Đăng ký tham gia",
    eventFullButton: "Đã hết chỗ",
    eventCancelRegButton: "Hủy đăng ký",
    registeringEvent: "Đang đăng ký tham gia…",
    registeredEvent: "Đăng ký tham gia sự kiện thành công.",
    cancellingReg: "Đang hủy đăng ký…",
    cancelledReg: "Đã hủy đăng ký tham gia sự kiện.",
    cancelRegConfirmTitle: "Xác nhận hủy đăng ký",
    cancelRegConfirmBody: (title) =>
      `Bạn muốn hủy đăng ký sự kiện "${title}"? Chỗ trống sẽ được trả lại ngay nếu còn trong thời hạn hủy.`,
    cancelRegConfirmAction: "Xác nhận hủy",
    eventDetailTime: "Thời gian:",
    eventDetailWindow: "Cửa sổ đăng ký:",
    eventDetailCancelDeadline: "Hạn hủy đăng ký:",
    eventDetailLocation: "Địa điểm:",
    eventDetailSeats: "Số lượng đã đăng ký:",
    noCancelDeadline: "Không giới hạn riêng",
    myRegsTitle: "Sự kiện của tôi",
    myRegsLead: "Theo dõi lịch sử đăng ký và hủy đăng ký trước thời hạn.",
    filterRegStatusLabel: "Trạng thái đăng ký",
    noRegs: "Bạn chưa đăng ký sự kiện nào.",
    myTasksTitle: "Công việc của tôi",
    myTasksLead: "Các công việc được giao trong câu lạc bộ của bạn.",
    filterTaskStatusLabel: "Trạng thái công việc",
    noMyTasks: "Bạn chưa được giao công việc nào.",
    dueLabel: "Hạn hoàn thành:",
    taskStatusSelectLabel: "Trạng thái công việc",
    taskUpdateButton: "Cập nhật trạng thái",
    updatingTask: "Đang cập nhật trạng thái công việc…",
    taskUpdated: "Đã cập nhật trạng thái công việc.",
  },
  manager: {
    eyebrow: "Không gian quản lý câu lạc bộ",
    title: "Quản lý câu lạc bộ",
    lead: "Quyền quản lý chỉ áp dụng trong phạm vi câu lạc bộ bạn đang chọn.",
    selectClubLabel: "Câu lạc bộ đang quản lý",
    statPendingApps: "Đơn gia nhập chờ duyệt",
    statMembers: "Thành viên đang hoạt động",
    statEvents: "Sự kiện của câu lạc bộ",
    appsTitle: "Đơn gia nhập chờ duyệt",
    appsLead: "Chỉ hiển thị các đơn thuộc câu lạc bộ bạn đang quản lý.",
    noPendingApps: "Không có đơn gia nhập nào đang chờ duyệt.",
    approveButton: "Phê duyệt",
    rejectButton: "Từ chối",
    savingDecision: "Đang lưu quyết định…",
    decisionSaved: "Đã lưu quyết định xét duyệt.",
    alreadyProcessed: "Đơn này đã được xử lý trước đó. Đã tải lại trạng thái mới nhất.",
    rejectAppModalTitle: "Từ chối đơn gia nhập",
    rejectAppModalBody: "Nhập lý do cụ thể để sinh viên biết cần bổ sung nội dung gì.",
    rejectReasonLabel: "Lý do từ chối",
    rejectReasonPlaceholder: "Nhập lý do từ chối…",
    rejectReasonRequired: "Vui lòng nhập lý do từ chối.",
    membersTitle: "Danh sách thành viên câu lạc bộ",
    membersLead: "Danh sách thành viên đang hoạt động trong câu lạc bộ.",
    memberColName: "Họ và tên",
    memberColRole: "Vai trò",
    memberColStatus: "Trạng thái",
    memberColJoined: "Ngày tham gia",
    noMembers: "Chưa có thành viên nào.",
    eventsTitle: "Quản lý sự kiện của câu lạc bộ",
    eventsLead: "Tạo bản nháp, chỉnh sửa, công bố, hủy sự kiện và theo dõi người tham dự.",
    filterEventStatusLabel: "Lọc theo trạng thái sự kiện",
    eventClubLabel: "Câu lạc bộ",
    eventTitleLabel: "Tên sự kiện",
    eventTitlePlaceholder: "Nhập tên sự kiện",
    eventLocationLabel: "Địa điểm",
    eventLocationPlaceholder: "Phòng / Hội trường",
    eventVisibilityLabel: "Phạm vi tham dự",
    eventCapacityLabel: "Số người tối đa",
    eventStartsLabel: "Thời gian bắt đầu",
    eventEndsLabel: "Thời gian kết thúc",
    eventRegOpensLabel: "Mở đăng ký từ",
    eventRegClosesLabel: "Đóng đăng ký lúc",
    eventCancelDeadlineLabel: "Hạn hủy đăng ký (không bắt buộc)",
    eventDescLabel: "Mô tả chi tiết",
    eventDescPlaceholder: "Nội dung chương trình và lưu ý cho người tham dự",
    createDraftBtn: "Tạo sự kiện nháp",
    saveEventBtn: "Lưu thay đổi sự kiện",
    cancelEditBtn: "Hủy chỉnh sửa",
    savingEvent: "Đang lưu thay đổi sự kiện…",
    creatingEvent: "Đang tạo sự kiện nháp…",
    eventUpdated: "Đã cập nhật sự kiện.",
    eventCreated: "Đã tạo sự kiện nháp.",
    eventTimeInvalid: "Thời gian kết thúc phải sau thời gian bắt đầu.",
    eventRegWindowInvalid: "Thời gian đóng đăng ký phải sau thời gian mở đăng ký.",
    noClubEvents: "Câu lạc bộ này chưa có sự kiện nào.",
    editButton: "Chỉnh sửa",
    publishButton: "Công bố",
    cancelEventButton: "Hủy sự kiện",
    participantsButton: "Người tham dự",
    tasksButton: "Công việc",
    publishConfirmTitle: "Xác nhận công bố sự kiện",
    publishConfirmBody: (title) =>
      `Công bố sự kiện "${title}"? Sau khi công bố, sinh viên có thể đăng ký trong cửa sổ thời gian đã chọn.`,
    publishConfirmAction: "Công bố sự kiện",
    cancelEventModalTitle: "Xác nhận hủy sự kiện",
    cancelEventModalBody: (title) =>
      `Nhập lý do hủy sự kiện "${title}". Các đăng ký hiện tại sẽ được hủy theo quy tắc hệ thống.`,
    cancelEventReasonLabel: "Lý do hủy sự kiện",
    cancelEventReasonPlaceholder: "Nhập lý do hủy…",
    eventPublished: "Đã công bố sự kiện.",
    eventCancelled: "Đã hủy sự kiện.",
    editingEventStatus: (title, statusText) => `Đang chỉnh sửa "${title}" (${statusText}).`,
    participantsTitle: (title) => `Người tham dự — ${title}`,
    noParticipants: "Chưa có người tham dự nào.",
    participantColName: "Họ và tên",
    participantColStatus: "Trạng thái",
    participantColTime: "Thời điểm đăng ký",
    taskBoardTitle: "Bảng công việc tổ chức",
    taskBoardNamedTitle: (title) => `Bảng công việc — ${title}`,
    taskProgressSummary: (p) =>
      `Tổng: ${formatNumber(p.total)} | Cần làm: ${formatNumber(p.todo)} | Đang làm: ${formatNumber(p.in_progress)} | Hoàn thành: ${formatNumber(p.done)} (${p.completion_percentage}%)`,
    taskTitleLabel: "Tên công việc",
    taskTitlePlaceholder: "Nhập tên công việc",
    taskAssigneeLabel: "Người nhận (thành viên đang hoạt động)",
    taskAssigneeLabelShort: "Người nhận",
    taskUnassigned: "Chưa phân công",
    taskDueLabel: "Hạn hoàn thành (không bắt buộc)",
    taskDescLabel: "Hướng dẫn chi tiết (không bắt buộc)",
    taskDescPlaceholder: "Mô tả công việc cần thực hiện",
    createTaskBtn: "Giao công việc",
    saveTaskBtn: "Lưu thay đổi công việc",
    savingTask: "Đang lưu công việc…",
    creatingTask: "Đang tạo công việc…",
    taskUpdated: "Đã cập nhật công việc.",
    taskCreated: "Đã tạo công việc mới.",
    editReassignBtn: "Sửa / Phân công lại",
    markDoneBtn: "Đánh dấu hoàn thành",
    taskMarkedDone: "Đã đánh dấu công việc hoàn thành.",
    editingTaskStatus: (title) => `Đang chỉnh sửa công việc "${title}".`,
    noEventTasks: "Sự kiện này chưa có công việc nào.",
    missingEventDetails: "Không tìm thấy thông tin sự kiện. Vui lòng tải lại danh sách.",
  },
  admin: {
    eyebrow: "Quản trị hệ thống",
    title: "Duyệt yêu cầu thành lập câu lạc bộ",
    lead: "Chỉ các yêu cầu đang ở trạng thái chờ xử lý mới có thể phê duyệt hoặc từ chối.",
    statPending: "Yêu cầu đang chờ duyệt",
    pendingTitle: "Danh sách chờ phê duyệt",
    pendingLead: "Kiểm tra tên, lĩnh vực, mục tiêu và kế hoạch ban đầu trước khi quyết định.",
    loadingPending: "Đang tải danh sách yêu cầu…",
    noPending: "Không có yêu cầu nào đang chờ duyệt.",
    approveButton: "Duyệt thành lập",
    rejectButton: "Từ chối",
    approveConfirmTitle: "Xác nhận phê duyệt thành lập câu lạc bộ",
    approveConfirmBody: (name) =>
      `Phê duyệt yêu cầu "${name}"? Hệ thống sẽ tạo câu lạc bộ mới và cấp quyền Quản lý cho người đề xuất trong cùng một giao dịch.`,
    approveConfirmAction: "Phê duyệt",
    rejectModalTitle: "Từ chối yêu cầu thành lập câu lạc bộ",
    rejectModalBody: "Nhập lý do cụ thể để sinh viên biết cần chỉnh sửa nội dung nào.",
    savingDecision: "Đang lưu quyết định…",
    decisionSaved: "Đã lưu quyết định xử lý.",
  },
  ai: {
    title: "Trợ lý SCMS",
    lead: "Tra cứu sự kiện sắp diễn ra, đăng ký của bạn, công việc được giao hoặc tiến độ sự kiện.",
    conversationsTitle: "Hội thoại của tôi",
    newConversationBtn: "Hội thoại mới",
    loadingConversations: "Đang tải danh sách hội thoại…",
    noConversations: "Chưa có hội thoại nào được lưu.",
    loadingConversationDetail: "Đang tải nội dung hội thoại…",
    emptyHistory: "Hãy đặt câu hỏi để bắt đầu cuộc trò chuyện mới.",
    inputLabel: "Câu hỏi",
    inputPlaceholder: "Ví dụ: Tôi có những công việc nào cần làm?",
    submitButton: "Gửi câu hỏi",
    asking: "Đang truy xuất dữ liệu và trả lời…",
    emptyPromptError: "Vui lòng nhập câu hỏi cho trợ lý.",
    roleUser: "Bạn",
    roleAssistant: "Trợ lý SCMS",
    toolsPrefix: "Công cụ đã gọi:",
    fastpathBadge: "Xử lý nhanh · 0 token",
    suggestions: [
      "Tổng quan hoạt động của tôi",
      "Liệt kê các sự kiện sắp diễn ra",
      "Tôi đã đăng ký những sự kiện nào?",
      "Tôi có những công việc nào cần làm?",
      "Hướng dẫn sử dụng trợ lý",
    ],
  },
  sectionMeta: {
    student: {
      overview: {
        title: "Tổng quan hoạt động",
        lead: "Những thông tin bạn cần chú ý hôm nay.",
      },
      clubs: {
        title: "Khám phá câu lạc bộ",
        lead: "Tìm kiếm và gửi đơn gia nhập câu lạc bộ phù hợp với bạn.",
      },
      propose: {
        title: "Đề xuất thành lập câu lạc bộ",
        lead: "Gửi đề xuất để Quản trị hệ thống xem xét và phê duyệt.",
      },
      requests: {
        title: "Đơn và thành viên của tôi",
        lead: "Theo dõi đề xuất thành lập câu lạc bộ, đơn gia nhập và tư cách thành viên.",
      },
      events: {
        title: "Khám phá sự kiện",
        lead: "Đăng ký sự kiện công khai hoặc sự kiện nội bộ của câu lạc bộ bạn tham gia.",
      },
      registrations: {
        title: "Sự kiện của tôi",
        lead: "Theo dõi lịch sử đăng ký và hủy đăng ký trước thời hạn.",
      },
      tasks: {
        title: "Công việc của tôi",
        lead: "Các công việc được giao trong câu lạc bộ của bạn.",
      },
      ai: {
        title: "Trợ lý SCMS",
        lead: "Tra cứu sự kiện, đăng ký, công việc và tiến độ nhanh chóng.",
      },
    },
    manager: {
      overview: {
        title: "Tổng quan quản lý",
        lead: "Theo dõi nhanh đơn gia nhập, thành viên và sự kiện của câu lạc bộ.",
      },
      applications: {
        title: "Đơn gia nhập chờ duyệt",
        lead: "Chỉ hiển thị các đơn thuộc câu lạc bộ bạn đang quản lý.",
      },
      members: {
        title: "Danh sách thành viên",
        lead: "Danh sách thành viên đang hoạt động trong câu lạc bộ.",
      },
      events: {
        title: "Quản lý sự kiện",
        lead: "Tạo, chỉnh sửa, công bố, hủy sự kiện và xem người tham dự.",
      },
      tasks: {
        title: "Công việc tổ chức",
        lead: "Phân công và theo dõi tiến độ công việc của từng sự kiện.",
      },
    },
    admin: {
      pending: {
        title: "Duyệt yêu cầu thành lập câu lạc bộ",
        lead: "Chỉ các yêu cầu đang ở trạng thái chờ xử lý mới có thể phê duyệt hoặc từ chối.",
      },
      clubs: {
        title: "Quản lý câu lạc bộ",
        lead: "Theo dõi tất cả câu lạc bộ, tạm ngưng hoạt động hoặc kích hoạt lại.",
      },
      audit: {
        title: "Nhật ký hệ thống",
        lead: "Theo dõi các thao tác quản trị và thay đổi quan trọng kèm mã truy vết.",
      },
    },
  },
  common: {
    previous: "Trước",
    next: "Sau",
    pageSummary: (page, totalPages, total) =>
      `Trang ${formatNumber(page)} / ${formatNumber(totalPages)} (${formatNumber(total)} mục)`,
    confirm: "Xác nhận",
    cancel: "Quay lại",
    close: "Đóng",
    unknownError: "Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.",
    networkError: "Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.",
    timeoutError: "Yêu cầu quá thời gian chờ. Vui lòng thử lại.",
  },
  errorCodes: {
    INVALID_CREDENTIALS: "Email hoặc mật khẩu không đúng.",
    ORIGIN_NOT_ALLOWED: "Origin hiện tại chưa được phép gọi API xác thực.",
    EMAIL_ALREADY_REGISTERED: "Email này đã được đăng ký tài khoản.",
    CLUB_REQUEST_ALREADY_REVIEWED: "Yêu cầu thành lập câu lạc bộ này đã được xử lý trước đó.",
    DUPLICATE_ACTIVE_MEMBERSHIP: "Bạn đã là thành viên đang hoạt động của câu lạc bộ này.",
    DUPLICATE_PENDING_APPLICATION: "Bạn đã có đơn gia nhập đang chờ xét duyệt tại câu lạc bộ này.",
    REMOVED_MEMBERSHIP_REAPPLICATION_DENIED:
      "Tài khoản đã bị gỡ tư cách thành viên nên không thể nộp lại đơn trong V1.",
    MANAGER_LEAVE_NOT_ALLOWED: "Quản lý câu lạc bộ cuối cùng không thể tự rời câu lạc bộ.",
    ACTIVE_ASSIGNED_TASKS_EXIST:
      "Không thể rời câu lạc bộ khi bạn vẫn còn công việc đang được giao.",
    EVENT_CAPACITY_FULL: "Sự kiện đã hết chỗ. Hệ thống không hỗ trợ danh sách chờ trong V1.",
    DUPLICATE_EVENT_REGISTRATION: "Bạn đã đăng ký sự kiện này trước đó.",
    EVENT_MEMBERS_ONLY: "Đây là sự kiện nội bộ, chỉ dành cho thành viên đang hoạt động của câu lạc bộ.",
    EVENT_REGISTRATION_WINDOW_CLOSED: "Sự kiện hiện không nằm trong thời gian mở đăng ký.",
    CANCELLATION_DEADLINE_PASSED: "Đã quá thời hạn cho phép hủy đăng ký sự kiện.",
    INVALID_TASK_ASSIGNEE: "Chỉ có thể phân công cho thành viên đang hoạt động của câu lạc bộ tổ chức.",
    AI_TURN_IN_PROGRESS: "Trợ lý đang xử lý câu hỏi này. Vui lòng đợi hoàn tất.",
    AI_IDEMPOTENCY_KEY_REUSED: "Yêu cầu bị trùng khóa với nội dung khác. Vui lòng gửi lại câu hỏi.",
    AI_PROVIDER_TIMEOUT: "Nhà cung cấp AI phản hồi quá thời gian. Bạn có thể xem dữ liệu trực tiếp ở các mục bên cạnh.",
    AI_PROVIDER_UNAVAILABLE: "Trợ lý AI hiện tạm thời không khả dụng. Vui lòng thử lại sau.",
    AI_TOOL_BUDGET_EXCEEDED: "Câu hỏi vượt quá giới hạn truy xuất dữ liệu của một lượt. Vui lòng hỏi ngắn gọn hơn.",
    AI_TOOL_VALIDATION_ERROR: "Tham số truy vấn AI không hợp lệ.",
    AI_CONFIGURATION_ERROR: "Cấu hình AI trên máy chủ chưa hợp lệ.",
  },
};

export function translateStatus(status) {
  return VI.statuses[status] || status || "";
}

export function translateRole(role) {
  return VI.roles[role] || role || "";
}

export function translateVisibility(visibility) {
  return VI.visibility[visibility] || visibility || "";
}

export function translateToolName(toolName) {
  return VI.aiTools[toolName] || toolName || "";
}

export function translateApiError(error) {
  if (!error) return VI.common.unknownError;
  if (error.errorCode && VI.errorCodes[error.errorCode]) {
    return VI.errorCodes[error.errorCode];
  }
  if (error.isTimeout) return VI.common.timeoutError;
  if (error.status === undefined && error.name === "TypeError") {
    return VI.common.networkError;
  }
  if (error.status === 401) return VI.auth.emailInvalid && (error.message || "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (error.status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (error.status === 404) return "Không tìm thấy tài nguyên được yêu cầu.";
  return error.message || VI.common.unknownError;
}

export function parseUtcDate(isoString) {
  if (!isoString) return null;
  if (isoString instanceof Date) {
    return Number.isNaN(isoString.getTime()) ? null : isoString;
  }
  const raw = String(isoString).trim();
  if (!raw) return null;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const normalized = /^\d{4}-\d{2}-\d{2}T/.test(raw) && !hasZone ? `${raw}Z` : raw;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(isoString) {
  if (!isoString) return "";
  const date = parseUtcDate(isoString);
  if (!date) return String(isoString);
  return DATE_TIME_FORMATTER.format(date);
}

export function formatNumber(value) {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? NUMBER_FORMATTER.format(num) : String(value ?? "");
}
