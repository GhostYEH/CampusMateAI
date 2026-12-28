import Foundation
import Testing
@testable import CampusCore

@Suite("Chaoxing assignment review")
struct ChaoxingAssignmentTests {
    @Test func contentKeepsOnlyGradingFlagsAndQuestionText() throws {
        let content = try ChaoxingAssignmentContent(json: [
            "task_id": "task-1",
            "course_id": "course-1",
            "status": "ended",
            "available": true,
            "current": true,
            "results_available": true,
            "results_complete": false,
            "graded_count": 2,
            "wrong_count": 1,
            "questions": [
                ["number": 1, "stem": "题干一", "options": ["A. 甲", "B. 乙"], "is_correct": true],
                ["number": 2, "stem": "题干二", "options": ["A. 甲", "B. 乙"], "is_correct": false],
                ["number": 3, "stem": "题干三", "options": [], "is_correct": .null],
            ],
        ])
        #expect(content.taskID == "task-1")
        #expect(content.courseID == "course-1")
        #expect(content.hasPartialResults)
        #expect(content.gradedCount == 2)
        #expect(content.wrongCount == 1)
        #expect(content.questions.count == 3)
        #expect(content.questions[0].isCorrect == true)
        #expect(content.questions[1].isCorrect == false)
        #expect(content.questions[2].isCorrect == nil)
    }

    @Test func snapshotUsesReadOnlyEndpoint() async throws {
        let client = APIClient(baseURL: URL(string: "https://example.com/api/v1/")!) { request in
            #expect(request.url?.absoluteString == "https://example.com/api/v1/chaoxing/assignments/task%20%2F1/content")
            #expect(request.httpMethod == "GET")
            #expect(request.httpBody == nil)
            let payload = #"{"task_id":"task /1","available":false,"questions":[]}"#
            return HTTPResponse(data: Data(payload.utf8), statusCode: 200)
        }
        await client.restore(Session(tokens: TokenPair(accessToken: "a", refreshToken: "r"),
                                     user: UserProfile(id: "u", username: "u")))
        let content = try await ChaoxingAssignmentService(client: client).content(taskID: "task /1")
        #expect(!content.available)
        #expect(content.questions.isEmpty)
    }
}
