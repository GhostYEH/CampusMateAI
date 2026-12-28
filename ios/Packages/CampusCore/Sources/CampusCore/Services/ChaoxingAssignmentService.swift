import Foundation

public struct ChaoxingAssignmentService: Sendable {
    private let client: APIClient

    public init(client: APIClient) { self.client = client }

    public func content(taskID: String) async throws -> ChaoxingAssignmentContent {
        let json = try await client.request(path: "chaoxing/assignments/\(taskID.pathComponent)/content")
        return try ChaoxingAssignmentContent(json: json)
    }
}
