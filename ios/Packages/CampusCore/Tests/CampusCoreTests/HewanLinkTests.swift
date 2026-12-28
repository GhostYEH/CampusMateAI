import Foundation
import Testing
@testable import CampusCore

@Suite("Hewan classroom links")
struct HewanLinkTests {
    @Test func opensTheMainSiteWithoutCredentials() throws {
        let origin = "https://campus.example:8443/"
        #expect(HewanLink.destination(origin: origin)?.absoluteString == "https://campus.example:8443/classroom")
        let url = try #require(HewanLink.destination(origin: origin, courseID: "a /1?#"))
        #expect(url.absoluteString == "https://campus.example:8443/courses/a%20%2F1%3F%23/classroom")
        #expect(HewanLink.destination(origin: origin, courseID: "课")?.absoluteString.hasSuffix("/courses/%E8%AF%BE/classroom") == true)
        #expect(url.query == nil)
        #expect(url.fragment == nil)
    }

    @Test func rejectsUntrustedOriginsAndDotSegments() {
        for origin in ["", "https://user:pw@campus.example", "https://campus.example/path",
                       "https://campus.example?key=secret", "https://campus.example#unsafe",
                       "https://campus.example:65536", "file:///foo", "http://campus.example"] {
            #expect(HewanLink.destination(origin: origin, allowLocalDebug: true) == nil)
        }
        for id in ["", " ", ".", "..", "a\\b", "c\n"] {
            #expect(HewanLink.destination(origin: "https://campus.example", courseID: id) == nil)
        }
    }

    @Test func localHTTPRequiresExplicitDebugMode() {
        let site = "http://127.0.0.1:5174"
        #expect(HewanLink.destination(origin: site) == nil)
        #expect(HewanLink.destination(origin: site, allowLocalDebug: true)?.absoluteString == "\(site)/classroom")
        #expect(HewanLink.destination(origin: "http://localhost.example", allowLocalDebug: true) == nil)
    }
}
