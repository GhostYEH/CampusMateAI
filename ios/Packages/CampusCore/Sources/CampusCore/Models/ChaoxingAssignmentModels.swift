import Foundation

/// 学习通作业快照。只保留题干、选项和逐题对错，不包含学生原始作答或教师评语。
public struct ChaoxingAssignmentContent: Sendable, Equatable {
    public let taskID: String
    public let courseID: String?
    public let status: String
    public let available: Bool
    public let current: Bool
    public let resultsAvailable: Bool
    public let resultsComplete: Bool
    public let gradedCount: Int
    public let wrongCount: Int
    public let fetchedAt: String?
    public let questions: [ChaoxingAssignmentQuestion]

    public init(json: JSONValue) throws {
        guard let taskID = json["task_id"].string?.nonEmpty else {
            throw ChaoxingAssignmentError.invalidResponse("作业内容缺少 task_id")
        }
        self.taskID = taskID
        self.courseID = json["course_id"].string?.nonEmpty
        self.status = json["status"].string ?? ""
        self.available = json["available"].bool ?? false
        self.current = json["current"].bool ?? false
        self.resultsAvailable = json["results_available"].bool ?? false
        self.resultsComplete = json["results_complete"].bool ?? false
        self.gradedCount = json["graded_count"].int ?? 0
        self.wrongCount = json["wrong_count"].int ?? 0
        self.fetchedAt = json["fetched_at"].string?.nonEmpty
        self.questions = json["questions"].array?.map { ChaoxingAssignmentQuestion(json: $0) } ?? []
    }

    public var hasPartialResults: Bool { resultsAvailable && !resultsComplete }
}

public struct ChaoxingAssignmentQuestion: Sendable, Equatable, Identifiable {
    public let number: Int
    public let stem: String
    public let options: [String]
    public let isCorrect: Bool?

    public var id: Int { number }

    public init(json: JSONValue) {
        self.number = json["number"].int ?? 0
        self.stem = json["stem"].string ?? ""
        self.options = json["options"].array?.compactMap(\.string) ?? []
        self.isCorrect = json["is_correct"].bool
    }
}

public enum ChaoxingAssignmentError: LocalizedError, Sendable, Equatable {
    case invalidResponse(String)

    public var errorDescription: String? {
        switch self {
        case .invalidResponse(let detail): detail
        }
    }
}

public enum ChaoxingAssignmentPresentation {
    public static func message(for error: any Error, fallback: String) -> String {
        if let api = error as? APIError {
            switch api.statusCode {
            case 401, 403: return "登录状态已失效，请重新登录"
            case 404: return "这项作业不存在"
            case 409: return "当前状态不允许该操作，请刷新后重试"
            case 422: return "请求内容不合法"
            case 503: return "作业服务暂不可用"
            default: return api.message.isEmpty ? fallback : api.message
            }
        }
        return (error as? LocalizedError)?.errorDescription ?? fallback
    }
}
