import Foundation

/// The browser signs in separately. Never copy query strings, tokens, or upload names.
public enum HewanLink {
    public static func destination(origin: String, courseID: String? = nil,
                                   allowLocalDebug: Bool = false) -> URL? {
        let address = origin.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !address.isEmpty, !address.contains("\\"),
              var parts = URLComponents(string: address, encodingInvalidCharacters: false),
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              ["", "/"].contains(parts.percentEncodedPath),
              let host = parts.host?.lowercased(), !host.isEmpty,
              (1...65535).contains(parts.port ?? 443) else { return nil }
        let local = ["localhost", "127.0.0.1", "[::1]", "::1"].contains(host)
        guard parts.scheme?.lowercased() == "https"
                || (allowLocalDebug && local && parts.scheme?.lowercased() == "http") else { return nil }

        if let courseID {
            guard courseID.nonEmpty != nil, courseID != ".", courseID != "..",
                  !courseID.contains("\\"), courseID.rangeOfCharacter(from: .controlCharacters) == nil else { return nil }
            let safe = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
            guard let segment = courseID.addingPercentEncoding(withAllowedCharacters: safe) else { return nil }
            parts.percentEncodedPath = "/courses/\(segment)/classroom"
        } else {
            parts.percentEncodedPath = "/classroom"
        }
        return parts.url
    }
}
