import Foundation
import Testing
@testable import CampusCore

@Suite("Governed workflows")
struct AgentWorkflowTests {
    @Test func runEventsRejectCrossRunAndGapsWithoutAdvancingResumeCursor() throws {
        var timeline = AgentTimeline(runID: "r")
        try timeline.append(["id": "e1", "sequence": 1, "run_id": "r", "summary": "已开始"])
        try timeline.append(["id": "e1", "sequence": 1, "run_id": "r"])
        #expect(timeline.events.count == 1)
        #expect(throws: (any Error).self) { try timeline.append(["id": "e3", "sequence": 3, "run_id": "r"]) }
        #expect(throws: (any Error).self) { try timeline.append(["id": "e2", "sequence": 2, "run_id": "other"]) }
        #expect(timeline.sequence == 1)
        #expect(timeline.lastEventID == "e1")
    }
    @Test func independentRunControlsUseFreshKeysWhileOneRetryKeepsItsKey() async throws {
        let server = WorkflowRequestRecorder()
        let client = APIClient(baseURL: URL(string: "https://example.com/api/v1/")!) { request in await server.respond(request) }
        await client.restore(Session(tokens: TokenPair(accessToken: "a", refreshToken: "r"), user: UserProfile(id: "u", username: "u")))
        let pending = GovernedOperation(path: "agent-runs/r/pause", body: [:])
        _ = try await pending.perform(client: client); _ = try await pending.perform(client: client)
        let next = GovernedOperation(path: "agent-runs/r/pause", body: [:]); _ = try await next.perform(client: client)
        let keys = await server.keys
        #expect(keys.count == 3); #expect(keys[0] == keys[1]); #expect(keys[1] != keys[2])
    }
    @Test func goalCreationCarriesItsKeyInTheDeclaredBodyField() async throws {
        let client = APIClient(baseURL: URL(string: "https://example.com/api/v1/")!) { request in
            let body = try JSONValue(data: request.httpBody ?? Data())
            #expect(body["idempotency_key"].text == "goal-key")
            return HTTPResponse(data: Data("{}".utf8), statusCode: 200)
        }
        await client.restore(Session(tokens: TokenPair(accessToken: "a", refreshToken: "r"), user: UserProfile(id: "u", username: "u")))
        _ = try await GovernedOperation(path: "student-goals", body: ["name": "复习", "category": "academic"], key: "goal-key", keyInBody: true).perform(client: client)
    }
}

private actor WorkflowRequestRecorder {
    var keys: [String] = []
    func respond(_ request: URLRequest) -> HTTPResponse {
        keys.append(request.value(forHTTPHeaderField: "Idempotency-Key") ?? "")
        return HTTPResponse(data: Data("{}".utf8), statusCode: 200)
    }
}
