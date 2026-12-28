import Foundation

public struct AgentTimeline: Codable, Sendable {
    public let runID: String
    public private(set) var events: [JSONValue] = []
    public private(set) var sequence = 0
    public var lastEventID: String? { events.last?["id"].string }
    public init(runID: String) { self.runID = runID }
    public mutating func append(_ event: JSONValue) throws {
        guard event["run_id"].text == runID, let next = event["sequence"].int, next > 0, event["id"].string?.nonEmpty != nil else {
            throw APIError(code: "AGENT_EVENT_INVALID", message: "运行事件身份不一致，请重新读取记录。")
        }
        guard next > sequence else { return }
        guard next == sequence + 1 else { throw APIError(code: "AGENT_EVENT_GAP", message: "运行事件缺失，正在重新读取。") }
        events.append(event); sequence = next
    }
}

/// One object represents one intent. Network retry reuses it; a new user action creates a new object.
public struct GovernedOperation: Codable, Sendable, Equatable {
    public let key: String
    public let path: String
    public let body: JSONValue
    public let keyInBody: Bool
    public init(path: String, body: JSONValue, key: String = UUID().uuidString, keyInBody: Bool = false) { self.key = key; self.path = path; self.body = body; self.keyInBody = keyInBody }
    public func perform(client: APIClient) async throws -> JSONValue {
        var requestBody = body
        if keyInBody { var fields = body.object ?? [:]; fields["idempotency_key"] = .string(key); requestBody = .object(fields) }
        return try await client.request(.post, path: path, body: requestBody, headers: ["Idempotency-Key": key])
    }
}
